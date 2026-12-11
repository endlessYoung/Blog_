---
title: '为什么两条通知打开了同一个页面：PendingIntent 的匹配碰撞与令牌契约'
description: '从两条通知打开同一页面的故障切入，剖析 PendingIntent 在 system_server 中的令牌与权限委托机制，拆解 Intent.filterEquals 忽略 extras 引发的匹配碰撞，并梳理 Android 12 至 15 的可变性约束、后台启动限制与验证方案。'
categories: [Android]
tags: [android, PendingIntent, Intent, Binder, Notification, Framework]
created: 2026-12-11
---

# 为什么两条通知打开了同一个页面：PendingIntent 的匹配碰撞与令牌契约

在做 Android 通知栏、桌面微件（AppWidget）或 `AlarmManager` 定时任务时，几乎所有工程师都遇到过两类看似违背直觉的线上故障：

1. **两条通知串数据或“哑火”**：后台连续推送了“订单 A”和“订单 B”两条通知，各自携带了不同的 `order_id` Extra。结果用户点开订单 A 的通知，跳转的却是订单 B 的详情页；或者改用了 `FLAG_CANCEL_CURRENT` 之后，点订单 B 正常了，再点订单 A 却毫无反应；
2. **升级 `targetSdk` 后崩溃或静默失效**：升到 Android 12 直接抛出 `IllegalArgumentException`；升到 Android 14 又因为 `FLAG_MUTABLE` 搭配隐式 `Intent` 崩溃；好不容易把 Flag 补齐，某些通过 `AlarmManager` 或跨应用回调拉起的页面，在 Android 14/15 上却被系统静默拦截。

这些现象表面上是 API 参数没传对，本质上是开发者习惯性地把 `PendingIntent` 当成了“装在本地内存里的 `Intent` 包装器”。事实上，**`PendingIntent` 从来不是数据的容器，而是跨进程指向 `system_server` 内部记录的一枚 Binder 权限令牌（Capability Token）。**

下面顺着 AOSP 跨进程令牌模型、`Intent.filterEquals` 碰撞根因、可变性与劫持防护、Android 14/15 后台启动限制（BAL），以及 `dumpsys` 与 Robolectric 验证手段，把这套契约完整拆解清楚。

---

## 1. 跨进程令牌本质：`PendingIntent` 为何能存活于进程之外

把一个普通 `Intent` 发给 `NotificationManager` 或 `AlarmManager` 时，为什么不直接传 `Intent` 本身，而必须套一层 `PendingIntent`？因为普通 `Intent` 只是被动的数据载体，一旦宿主进程被回收，或者需要在另一个特权不足的进程（如桌面、SystemUI）里以“当前应用的身份”触发动作，单纯的 `Intent` 既无法证明发起方身份，也无法越过组件导出限制。

### 1.1 客户端只是句柄，实体住在 `system_server`

打开 `android.app.PendingIntent` 的源码会发现，客户端进程里持有的字段非常轻量，核心只有两个 Binder 相关引用：

- `mTarget: IIntentSender`：指向系统进程中 `IIntentSender.Stub` 实现类的代理引用；
- `mWhitelistToken: IBinder`：用于豁免临时后台启动/电源白名单校验的令牌引用。

当 `PendingIntent` 通过 `Parcel` 跨进程传给 `NotificationManagerService` 或外部应用时，它的 `writeToParcel()` 方法**并不会序列化你传入的 `Intent` 和 `Bundle` extras**，而是只写入 `mTarget.asBinder()` 这一个 Binder 句柄：

```java
// android.app.PendingIntent
@Override
public void writeToParcel(Parcel out, int flags) {
    out.writeStrongBinder(mTarget.asBinder());
}
```

真正存储目标 `Intent`、创建者身份和生命周期状态的实体，是运行在 `system_server` 进程内的 `PendingIntentRecord`（位于 `com.android.server.am.PendingIntentRecord`，继承自 `IIntentSender.Stub`），并由 `PendingIntentController` 统一托管。

`PendingIntentController` 内部维护了一张核心哈希表：

```java
// com.android.server.am.PendingIntentController
final HashMap<PendingIntentRecord.Key, WeakReference<PendingIntentRecord>> mIntentSenderRecords
        = new HashMap<>();
```

这张表的生命周期解释了为什么 `PendingIntent` 能跨越应用死亡：

1. 当你的 App 调用 `PendingIntent.getActivity(...)` 并把它塞进 `Notification` 发给 `NotificationManagerService` 后，即使你的 App 进程随后被系统 `lmkd` 杀掉，只要通知栏的 `NotificationRecord`（或 `AlarmManager` 里的 `Alarm`、`AppWidgetHost` 里的远程视图）还强引用着这个 `IIntentSender` 的 Binder 代理，内核 Binder 驱动就不会释放对侧的 `PendingIntentRecord`，`WeakReference<PendingIntentRecord>` 也就一直有效；
2. 反过来，一旦没有任何客户端或系统服务持有该 Binder 引用，JVM GC 回收后，`PendingIntentController` 的清理逻辑会顺势移除这张表里的失效条目，避免 `system_server` 内存无限膨胀。

### 1.2 身份代持与权限委托链路

当用户最终点击通知栏卡片时，真正调用 `PendingIntent.send()` 的进程是 **SystemUI**，而不是你的 App。如果此时直接以 SystemUI 的身份去启动你 App 内部一个 `android:exported="false"` 的 `OrderDetailActivity`，或者读取你 App 私有的 `FileProvider` URI，按 Android 权限模型原本是行不通的。

`PendingIntentRecord.sendInner()` 用一次经典的 Binder 身份切换解决了这个问题：

```mermaid
sequenceDiagram
    participant App as "业务 App 进程"
    participant PIC as "PendingIntentController (system_server)"
    participant NMS as "NotificationManagerService"
    participant UI as "SystemUI 进程"
    participant ATMS as "ActivityTaskManagerService"

    App->>PIC: "getActivity(requestCode, intent, flags)"
    PIC-->>App: "返回 PendingIntent (IIntentSender 代理)"
    App->>NMS: "notify(id, notification + PendingIntent)"
    Note over App: "即使此时业务 App 进程被系统回收"
    NMS->>UI: "下发通知数据与 IIntentSender 句柄"
    UI->>PIC: "用户点击 -> PendingIntent.send()"
    Note over PIC: "Binder.clearCallingIdentity() 切换为创建方 UID"
    PIC->>ATMS: "以业务 App 的 UID 与权限发起 startActivity"
    Note over PIC: "Binder.restoreCallingIdentity() 恢复调用方身份"
    ATMS-->>App: "拉起进程并启动目标 Activity (含非导出组件)"
```

在 `PendingIntentRecord.sendInner()` 内部，系统在关键调用前执行 `Binder.clearCallingIdentity()`，将当前 Binder 线程的调用者 UID/PID 临时剥离，转而以创建该 `PendingIntentRecord` 时记录下来的 `uid` 和 `callingPackage` 去执行 `startActivity`、`sendBroadcast` 或 `startService`，结束后再通过 `Binder.restoreCallingIdentity()` 还原。

::: warning 能力令牌的本质与安全后果
正因为 `PendingIntent` 会以**创建方自己的 UID 和权限**去执行目标动作，它本质上是一张“加盖了你公章的空白或固定支票”。你把 `PendingIntent` 交给谁，谁就能以你的名义调起你的非导出组件、消费你的 URI 授权。这也是后文 Android 12 到 15 不断收紧 `FLAG_IMMUTABLE`、`FLAG_MUTABLE` 和后台启动权限的根本原因。
:::

---

## 2. 为什么两条通知会打开同一个页面：`Key` 结构与 `Intent.filterEquals` 碰撞

理解了 `mIntentSenderRecords` 这张全局哈希表后，开篇的“两条通知串数据”问题就非常直观了。它不是异步并发 Bug，而是哈希表查找时发生了 Key 碰撞。

### 2.1 `PendingIntentRecord.Key` 的组成与 `Intent.filterEquals` 的盲区

每当应用调用 `PendingIntent.getActivity()`、`getBroadcast()` 或 `getService()` 时，`PendingIntentController.getIntentSender()` 都会先构造一个 `PendingIntentRecord.Key` 去 `mIntentSenderRecords` 里查重。

这个 `Key` 的 `equals()` 与 `hashCode()` 决定性字段主要包括：

| 维度        | 具体参与比较的字段                                                            | 工程影响                                          |
| :---------- | :---------------------------------------------------------------------------- | :------------------------------------------------ |
| 调用方身份  | `type`（Activity/Broadcast/Service 等）、`packageName`、`featureId`、`userId` | 不同应用或不同组件类型绝不会碰撞                  |
| 区分码      | `requestCode`、`who`                                                          | **最常用的手工防碰撞开关**                        |
| 目标意图    | `requestIntent`（调用 `Intent.filterEquals`）、`requestResolvedType`          | **只看路由骨架，完全忽略 `extras`**               |
| 结构性 Flag | 过滤掉更新/取消控制位后的 `flags`                                             | `FLAG_IMMUTABLE` 与 `FLAG_MUTABLE` 会生成不同 Key |

关键陷阱就在 `Intent.filterEquals(Intent other)` 的实现上。查看 `android.content.Intent` 源码，它的等价判定逻辑只有短短几行：

```java
// android.content.Intent#filterEquals
public boolean filterEquals(Intent other) {
    if (other == null) {
        return false;
    }
    if (!Objects.equals(this.mAction, other.mAction)) return false;
    if (!Objects.equals(this.mData, other.mData)) return false;
    if (!Objects.equals(this.mType, other.mType)) return false;
    if (!Objects.equals(this.mIdentifier, other.mIdentifier)) return false; // API 29+
    if (!Objects.equals(this.mPackage, other.mPackage)) return false;
    if (!Objects.equals(this.mComponent, other.mComponent)) return false;
    if (!Objects.equals(this.mCategories, other.mCategories)) return false;
    return true;
}
```

可以看到，`filterEquals()` **完全不比较 `mExtras`**（也不比较 `mClipData` 或 `Intent` 的 `mFlags`）。

于是，下面这段再常见不过的业务代码，在 `system_server` 眼里生成的其实是**完全相同的 `Key`**：

```kotlin
// 反例：两条通知的 requestCode 都是 0，filterEquals 完全一致
fun buildOrderNotification(context: Context, orderId: String): Notification {
    val intent = Intent(context, OrderDetailActivity::class.java).apply {
        putExtra("order_id", orderId) // 仅 extras 不同，不参与 Key 比较
    }
    val pendingIntent = PendingIntent.getActivity(
        context,
        0, // 固定 requestCode = 0
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    return NotificationCompat.Builder(context, "order_channel")
        .setSmallIcon(R.drawable.ic_order)
        .setContentTitle("订单状态更新")
        .setContentIntent(pendingIntent)
        .build()
}
```

当订单 `"1001"` 和订单 `"1002"` 先后调用这个函数时，第二次调用会在 `mIntentSenderRecords` 中命中第一次留下的 `PendingIntentRecord`。接下来会发生什么，完全取决于你传入的控制 Flag。

### 2.2 四大控制 Flag 在碰撞时的行为分化

在 `PendingIntentController.getIntentSender()` 中，系统会先把 `FLAG_CANCEL_CURRENT`、`FLAG_NO_CREATE`、`FLAG_UPDATE_CURRENT` 从 `Key.flags` 中剥离再查表，查到已有记录后按不同分支处理：

```mermaid
flowchart TD
    A["调用 PendingIntent.getActivity(requestCode, intent, flags)"] --> B["构造 Key (剥离 UPDATE / CANCEL / NO_CREATE 控制位)"]
    B --> C{"mIntentSenderRecords 是否命中?"}
    C -- "未命中" --> D{"是否包含 FLAG_NO_CREATE?"}
    D -- "是" --> E["直接返回 null"]
    D -- "否" --> F["新建 PendingIntentRecord 并存入哈希表"]
    C -- "命中已有 Record" --> G{"检查控制 Flag"}
    G -- "FLAG_CANCEL_CURRENT" --> H["将旧 Record 标记 canceled 并从表移除，再新建一条 Record"]
    G -- "FLAG_UPDATE_CURRENT" --> I["复用原 Record 实例，仅原地替换其 intent 中的 extras"]
    G -- "未传上述两项 (如仅 FLAG_IMMUTABLE)" --> J["原样返回旧 Record，本次新传入的 extras 被静默丢弃"]
```

这直接解释了开篇提到的三种诡异表现：

- **使用 `FLAG_UPDATE_CURRENT`**：系统把旧 `PendingIntentRecord` 里的 `extras` 原地改成了 `order_id = "1002"`。第一条和第二条通知持有的是同一个 `IIntentSender` 句柄，于是**两条通知点开全都是订单 1002**；
- **使用 `FLAG_CANCEL_CURRENT`**：系统注销了订单 1001 的 `PendingIntentRecord` 并新发了一张令牌给订单 1002。如果第一条通知还在通知栏挂着，用户去点第一条通知时，由于令牌已被吊销（`canceled = true`），**点击第一条通知直接毫无反应**；
- **只传 `FLAG_IMMUTABLE`（不传 Update 也不传 Cancel）**：系统直接把订单 1001 的旧令牌原样返回，订单 1002 的 `extras` 被直接忽略，于是**两条通知点开全都是订单 1001**。

至于另外两个常见 Flag，语义边界也应区分清楚：

- **`FLAG_ONE_SHOT`**：令牌在首次调用 `send()` 后自动失效，后续再次调用会抛出 `PendingIntent.CanceledException`。适合一次性闹钟或一次性验证码确认，但**切忌用于需要支持多次点击的常驻通知**（例如“不自动消失的常驻进度条通知”，点一次之后再点就失效）；
- **`FLAG_NO_CREATE`**：只查不建。常用于检测某个 `AlarmManager` 定时任务是否已经注册过。注意查表时传入的 `Intent` 路由骨架、`requestCode` 以及可变性 Flag（`FLAG_IMMUTABLE` / `FLAG_MUTABLE`）**必须与创建时完全一致**，否则会因 `Key` 不匹配而误判为 `null`。

### 2.3 工程上彻底消除碰撞的两种方案

要让不同业务实体的 `PendingIntent` 在 `system_server` 中拥有各自独立的 `PendingIntentRecord`，只有两条正交路径：**让 `requestCode` 唯一，或者让 `Intent.filterEquals()` 返回 `false`。**

#### 方案一：确定性的 `requestCode` 分配策略

最稳妥的做法是为每类业务实体生成独立的 `requestCode`。但实践中有一个高频暗坑：很多人直接写 `orderId.hashCode()`。对于短字符串或 UUID，`String.hashCode()` 的 32 位空间在高频通知下仍存在哈希碰撞概率（生日悖论在约 $7.7 \times 10^4$ 个实体时碰撞率就达 50%），且如果项目里多个模块（订单通知、IM 消息通知、定时提醒）各自用业务 ID 取 `hashCode()`，不同模块之间也可能发生数字撞车。

建议采用**显式的整数编码空间或带盐值的稳定哈希**：

- 若业务实体本身有数据库自增主键或服务端 64 位整数 ID，且需要长期与 `NotificationManager.notify(id, ...)` 的通知 ID 保持映射，可用业务前缀做分区偏移或维护持久化映射表；
- 若仅需在单次会话或通知生命周期内唯一，且用 `PendingIntent` 携带完整上下文，推荐同时结合下面的方案二。

#### 方案二：通过 `setData(Uri)` 或 `setIdentifier()` 改变 `filterEquals` 签名

如果不希望到处维护无冲突的 `requestCode` 号段，可以直接在 `Intent` 上注入唯一标识符，从源头让 `filterEquals()` 返回 `false`：

- **通用方案（全 API 兼容）**：为 `Intent` 设置专有的 `Uri`，例如 `intent.data = Uri.parse("app://notification/order/$orderId")`；
- **Android 10+（API 29+）方案**：直接调用 `intent.identifier = "order:$orderId"`。`identifier` 是专门为了在不污染 `Uri data` 的前提下区分 `Intent` 身份而新增的字段。

::: tip `intent.setData()` 清空 MIME Type 的隐藏陷阱
如果你的 `Intent` 本身设置了 `type`（例如打开某个文档或图片，`intent.type = "application/pdf"`），千万不要在 `setType()` 之后再单独调用 `intent.data = ...`。查看 `Intent.setData()` 源码可知，**`setData()` 会把 `mType` 强制置为 `null`**，反之 `setType()` 也会清空 `mData`。正确做法是统一调用 `intent.setDataAndType(uri, mimeType)`。另外，对于显式指定了 `ComponentName` 的 `Intent`，即使附带了自定义 scheme 的 `data`，系统也不会要求目标 `Activity` 在 `AndroidManifest.xml` 里声明对应 `<intent-filter>`；但若目标页面本身用到了 Navigation DeepLink 解析 `intent.data`，就应优先使用规范的深链 URI 或改用 `requestCode` 区分。
:::

下面给出一个结合 `PendingIntentCompat` 与版本自适应去重键的工厂实现：

```kotlin
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.PendingIntentCompat

object NotificationIntentFactory {

    /**
     * 为不同业务实体构建互不碰撞的不可变 PendingIntent。
     * 即使调用方固定传 requestCode = 0，也能通过 identifier / data 隔离系统表中的 Key。
     */
    fun createActivityIntent(
        context: Context,
        targetIntent: Intent,
        uniqueKey: String,
        requestCode: Int = 0,
        flags: Int = PendingIntent.FLAG_UPDATE_CURRENT
    ): PendingIntent {
        val isolatedIntent = Intent(targetIntent).apply {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                identifier = uniqueKey
            } else if (data == null) {
                // 仅在未占用 data 时注入合成 URI，避免覆盖已有 data/type
                data = Uri.Builder()
                    .scheme("app")
                    .authority(context.packageName)
                    .appendPath("pending-intent")
                    .appendPath(uniqueKey)
                    .build()
            }
        }

        // PendingIntentCompat 在 isMutable = false 时会自动在 API 23+ 补充 FLAG_IMMUTABLE
        return requireNotNull(
            PendingIntentCompat.getActivity(
                context,
                requestCode,
                isolatedIntent,
                flags,
                /* isMutable = */ false
            )
        )
    }
}
```

如果旧设备（API `< 29`）场景下 `targetIntent` 自身已经携带了业务 `data`（例如查看本地文件 URI），此时 `data == null` 不成立，调用方就必须配合传入业务唯一的 `requestCode`。

---

## 3. 可变性契约与劫持防护：从 Android 12 到 Android 14 的安全收紧

解决完碰撞问题，再看第二类高频线上异常：为什么自 Android 12 起，系统开始强制要求写明 `FLAG_IMMUTABLE` 或 `FLAG_MUTABLE`，到了 Android 14 更是禁止 `FLAG_MUTABLE` 搭配隐式 `Intent`？

### 3.1 `FLAG_MUTABLE` 的真实作用：`Intent.fillIn()` 合并规则

很多人误以为 `FLAG_IMMUTABLE` 指的是“以后不能用 `FLAG_UPDATE_CURRENT` 更新它”，这是对两个 Flag 作用域的严重混淆：

- **`FLAG_UPDATE_CURRENT`**：管的是**创建方（你自己）**再次调用 `PendingIntent.getActivity(...)` 时，能不能覆盖 `PendingIntentRecord` 里保存的 `extras`；
- **`FLAG_IMMUTABLE` / `FLAG_MUTABLE`**：管的是**接收方（别人或系统服务）**在调用 `pendingIntent.send(context, code, fillInIntent, ...)` 时，能不能通过传入一个新的 `fillInIntent` 来篡改或补充原 `Intent` 的内容。

当 `PendingIntent` 是 `FLAG_MUTABLE` 且接收方传入了 `fillInIntent` 时，`PendingIntentRecord.sendInner()` 内部会执行 `finalIntent.fillIn(fillInIntent, flags)`。在默认（未传入额外覆盖标志）的情况下，`Intent.fillIn()` 的合并原则是：**“填空不覆写”**——凡是原 `Intent` 里已经明确赋值的字段（如 `component`、`package`、`action`），接收方改不动；但凡是原 `Intent` 里**留空（`null`）的字段，以及 `extras` 里的键值，接收方都可以填进去**。

### 3.2 隐式 + 可变 `PendingIntent` 的提权劫持链路

设想一个早期 Android 工程里常见的写法：为了接收蓝牙状态或系统回调，代码里创建了一个**没有指定 `ComponentName` 也没有指定 `package` 的隐式 `Intent`**，并且随手给了 `FLAG_MUTABLE`（或者在 Android 12 之前的默认值就是可变）：

```kotlin
// 高危反例：隐式 Intent + FLAG_MUTABLE
val unsafeIntent = Intent("com.example.action.INTERNAL_SYNC")
val pendingIntent = PendingIntent.getBroadcast(
    context,
    0,
    unsafeIntent,
    PendingIntent.FLAG_MUTABLE
)
// 随后通过跨进程 Binder、非定向广播或三方 SDK 传递出去了
```

如果这个 `PendingIntent` 在传递途中被同设备上的恶意应用截获（例如截获了未受保护的隐式广播），攻击者拿到的虽然不是明文 `Intent`，却是一枚可填空的 `PendingIntent`：

1. 攻击者构造一个 `fillInIntent`，设置 `fillInIntent.component = ComponentName("com.example.victim", "com.example.victim.InternalDebugActivity")`（注意这个页面是 `exported="false"` 的内部页面）；
2. 或者在 `fillInIntent` 中设置 `FLAG_GRANT_READ_URI_PERMISSION`，配合指向受害者 `FileProvider` 的 `Uri`；
3. 攻击者调用 `pendingIntent.send(attackerContext, 0, fillInIntent)`；
4. `system_server` 在 `sendInner()` 中执行 `fillIn()`，发现原 `unsafeIntent` 的 `component` 为空，于是顺理成章地把恶意组件名填了进去，随后切换为**受害者 App 的 UID** 执行启动——直接绕过了 `exported="false"` 限制，完成了跨进程提权。

### 3.3 Android 12 与 Android 14 的分阶段封堵

为了彻底根治这类漏洞，Android 在两个大版本中连续收紧了创建期校验：

- **Android 12（`targetSdk >= 31`）**：调用任何 `PendingIntent.getXxx()` 必须显式包含 `FLAG_IMMUTABLE` 或 `FLAG_MUTABLE` 之一，否则立即抛出 `IllegalArgumentException`；
- **Android 14（`targetSdk >= 34`）**：直接禁止创建同时满足 **`FLAG_MUTABLE` + 隐式 `Intent`（`component == null && package == null`）** 的 `PendingIntent`（带有 `FLAG_NO_CREATE` 的查询除外）。如果强行创建，系统会直接崩溃并提示：`Targeting U+ (version 34 and above) disallows creating or retrieving a PendingIntent with FLAG_MUTABLE, an implicit Intent within...`。

正确的修复方式并不是去加绕过标记 `PendingIntent.FLAG_ALLOW_UNSAFE_IMPLICIT_INTENT`（该标志只应在极少数必须依赖系统隐式契约的历史接口中临时兜底），而是遵循两条硬性规则：

1. **默认一律使用 `FLAG_IMMUTABLE`**；
2. **只有在平台明确要求回填数据时，才使用 `FLAG_MUTABLE`，且必须先用 `setComponent()` 或 `setPackage(context.packageName)` 将基础 `Intent` 显式化**。

工程中真正合法需要 `FLAG_MUTABLE` 的场景其实非常有限，主要集中在以下几类：

- **通知栏内联回复（`RemoteInput`）与气泡（Bubble）**：SystemUI 需要把用户输入的文本放进 `fillInIntent` 的 `RemoteInput` 结果 Bundle 中再回传给你的接收器；
- **桌面微件列表项模板（`RemoteViews.setPendingIntentTemplate`）**：主框架定义一个基础显式模板 `PendingIntent`，列表每一行通过 `setOnClickFillInIntent()` 补充各自的行号与 ID；
- **需要系统回填状态码的异步回调**：如 `SmsManager.sendTextMessage()`、`PackageInstaller.Session.commit()`、`PendingIntent` 形式的位置更新回调（`FusedLocationProviderClient` 需向 `fillInIntent` 写入 `LocationResult`）。

```kotlin
// 正确示例：需要回填位置或内联回复时，显式锁定接收包名 + FLAG_MUTABLE
val replyIntent = Intent(context, MessageReplyReceiver::class.java).apply {
    action = ACTION_INLINE_REPLY
    setPackage(context.packageName) // 显式指定目标组件/包名，防止被 fillIn 篡改投递去向
}

val replyPendingIntent = PendingIntentCompat.getBroadcast(
    context,
    conversationId.hashCode(),
    replyIntent,
    PendingIntent.FLAG_UPDATE_CURRENT,
    /* isMutable = */ true
)
```

---

## 4. 后台启动限制（BAL）：Android 14/15 为何拦截 `PendingIntent` 拉起页面

就算避开了 `filterEquals` 碰撞，也补齐了显式 `FLAG_IMMUTABLE`，很多团队在适配 Android 14（API 34）和 Android 15（API 35）时，还是会遇到一个棘手的问题：

> 跨应用集成或系统服务（如自定义无障碍服务、伴侣设备通知、蓝牙外设协议或某三方进程）持有一个由我们 App 创建的 `PendingIntent`，调用 `pendingIntent.send()` 后，日志里打印了 `Background activity launch blocked`，目标 `Activity` 根本没弹出来。

### 4.1 从“单向隐式继承”到“双向显式 Opt-in”

过去，只要创建方（Creator）或发送方（Sender）任意一方拥有后台启动 `Activity` 的豁免权限（BAL Exemption，例如创建方此刻正处于前台可见状态，或拥有 `SYSTEM_ALERT_WINDOW` 等特权），`PendingIntent` 在触发时就能顺带拉起页面。这导致恶意后台应用只要诱骗前台应用发送一个回调，或者利用正常应用提前创建的 `PendingIntent`，就能从后台强行弹窗抢占焦点。

从 **Android 14（API 34）** 开始并由 **Android 15（API 35）** 进一步收紧，系统把 Creator 与 Sender 的 BAL 授权彻底拆开，改为**双向显式 Opt-in 模型**：

| 角色                  | 控制 API（`ActivityOptions`）                                                    | 含义与作用                                                                                                                 |
| :-------------------- | :------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| **发送方（Sender）**  | `setPendingIntentBackgroundActivityStartMode(mode)`（API 34+）                   | 发送方在调用 `PendingIntent.send(..., options)` 时声明：是否允许动用**发送方自身**的后台启动权限去拉起这个 `PendingIntent` |
| **创建方（Creator）** | `setPendingIntentCreatorBackgroundActivityStartMode(mode)`（API 34/35 语义强化） | 创建方在调用 `PendingIntent.getActivity(..., options)` 时声明：是否允许将**创建方**的后台启动权限借给将来的发送方使用      |

在 Android 15 上，默认的 `MODE_BACKGROUND_ACTIVITY_START_SYSTEM_DEFINED` 对大多数跨进程委派采取保守拒绝策略：如果创建方和发送方都没有显式传入 `MODE_BACKGROUND_ACTIVITY_START_ALLOWED`，即便其中一方恰好处于前台或具备豁免条件，系统也会拒绝传递这项特权。

### 4.2 典型场景的适配做法

在实际业务中，并非所有场景都需要手动配 `ActivityOptions`，关键在于分清谁是 Sender：

1. **常规通知栏点击（SystemUI 作为 Sender）**：SystemUI 属于系统特权进程，且用户点击通知属于系统认可的显式交互瞬间，**不需要**额外设置 Creator Opt-in 即可正常拉起 Activity；
2. **`AlarmManager` 定时拉起页面**：从 Android 10 开始，后台通过闹钟或 `BroadcastReceiver` 直接弹全屏 `Activity` 就已被严格限制（仅允许高优先级全屏通知 `useFullScreenIntent` 在锁屏等合规场景触发，且 Android 14 起 `USE_FULL_SCREEN_INTENT` 对非闹钟/通话类应用默认关闭，需要引导用户授权）；
3. **合法跨应用协同跳转（Creator 主动开放或 Sender 主动授权）**：例如 SDK 或系统伴侣应用持有一个你提供的 `PendingIntent`，需要在用户与对方界面交互时打开你的页面，此时由创建方在 `PendingIntent.getActivity` 时显式声明：

```kotlin
fun createDelegatedActivityPendingIntent(
    context: Context,
    intent: Intent,
    requestCode: Int
): PendingIntent {
    val optionsBundle = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        ActivityOptions.makeBasic()
            .setPendingIntentCreatorBackgroundActivityStartMode(
                ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
            )
            .toBundle()
    } else {
        null
    }

    return PendingIntent.getActivity(
        context,
        requestCode,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        optionsBundle
    )
}
```

如果此时你是**接收别人传来的 `PendingIntent` 并准备替对方触发跳转的发送方**（例如桌面 Widget Host 或通知转发容器），则应当在调用 `pendingIntent.send()` 时传入发送方选项：

```kotlin
val senderOptions = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
    ActivityOptions.makeBasic()
        .setPendingIntentBackgroundActivityStartMode(
            ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
        )
        .toBundle()
} else {
    null
}
pendingIntent.send(context, 0, null, null, null, null, senderOptions)
```

---

## 5. 可观测性与自动化验证：`dumpsys` 排查与 Robolectric 单测

当线上或测试环境怀疑 `PendingIntent` 出现重复覆盖、旧令牌残留或 Flag 配置错误时，不要靠猜，直接去 `system_server` 里看真相，并用单测把碰撞边界锁死。

### 5.1 使用 `adb shell dumpsys activity intents` 直视内核缓存表

连接测试机或模拟器后，直接执行以下命令查看 `PendingIntentController` 当前维护的活跃 `PendingIntentRecord`：

```bash
adb shell dumpsys activity intents | findstr /C:"com.example.app"
# Linux / macOS 环境可使用 grep -A 4 "com.example.app"
```

如果把整段记录打印出来，典型的输出格式如下：

```text
ACTIVITY MANAGER PENDING INTENTS (dumpsys activity intents)
  * com.example.app: 2 items
    #0: PendingIntentRecord{7a3c91d com.example.app startActivity}
      uid=10284 packageName=com.example.app featureId=null type=startActivity flags=0x4000000
      requestCode=0 requestResolvedType=null
      requestIntent=act=android.intent.action.VIEW dat=app://com.example.app/pending-intent/order_1001 cmp=com.example.app/.OrderDetailActivity (has extras)
      sent=false canceled=false
    #1: PendingIntentRecord{3e8b102 com.example.app startActivity}
      uid=10284 packageName=com.example.app featureId=null type=startActivity flags=0x4000000
      requestCode=0 requestResolvedType=null
      requestIntent=act=android.intent.action.VIEW dat=app://com.example.app/pending-intent/order_1002 cmp=com.example.app/.OrderDetailActivity (has extras)
      sent=false canceled=false
```

排查时重点盯紧这四个字段：

1. **Record 数量**：明明发了两条通知，如果这里只看见 1 条 `PendingIntentRecord`，说明已经发生了 `Key` 碰撞（要么被 `FLAG_UPDATE_CURRENT` 覆盖了，要么丢掉了第二次的 `extras`）；
2. **`flags` 十六进制值**：`0x4000000` 对应 `FLAG_IMMUTABLE`（`1 << 26`），`0x2000000` 对应 `FLAG_MUTABLE`（`1 << 25`）；注意控制位 `FLAG_UPDATE_CURRENT`（`0x8000000`）并不会保留在 `Key.flags` 中，因此上面显示的是剥离后的 `0x4000000`；
3. **`requestCode` 与 `dat=` / `id=`**：核对两条记录的区分标识是否符合预期；
4. **`canceled=true`**：如果某条仍挂在通知栏或 `AlarmManager` 里的记录出现了 `canceled=true`，基本可以锁定是被后续某次 `FLAG_CANCEL_CURRENT` 或 `FLAG_ONE_SHOT` 误伤了。

### 5.2 用 Robolectric 编写碰撞与安全边界单元测试

在真实工程里，把 `NotificationIntentFactory` 的契约写进本地 JVM 单测，成本极低且收益显著。Robolectric 提供了 `ShadowPendingIntent`，可以直接绕过 `system_server` 黑盒，读取封装在 `PendingIntent` 内部的真实 `Intent`、全部 `Intent[]` 栈以及创建 Flags：

```kotlin
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.UPSIDE_DOWN_CAKE])
class NotificationIntentFactoryTest {

    private val context: Context = ApplicationProvider.getApplicationContext()

    @Test
    fun `creating two pending intents with different keys should not overwrite extras`() {
        val baseIntentA = Intent(context, TestTargetActivity::class.java).putExtra("order_id", "1001")
        val baseIntentB = Intent(context, TestTargetActivity::class.java).putExtra("order_id", "1002")

        val piA = NotificationIntentFactory.createActivityIntent(
            context = context,
            targetIntent = baseIntentA,
            uniqueKey = "order_1001"
        )
        val piB = NotificationIntentFactory.createActivityIntent(
            context = context,
            targetIntent = baseIntentB,
            uniqueKey = "order_1002"
        )

        assertNotSame(piA, piB)

        val shadowA = shadowOf(piA)
        val shadowB = shadowOf(piB)
        assertEquals("1001", shadowA.savedIntent.getStringExtra("order_id"))
        assertEquals("1002", shadowB.savedIntent.getStringExtra("order_id"))
        assertTrue((shadowA.flags and PendingIntent.FLAG_IMMUTABLE) != 0)
        assertTrue((shadowB.flags and PendingIntent.FLAG_IMMUTABLE) != 0)
    }

    @Test
    fun `updating same uniqueKey should refresh extras on matched record`() {
        val first = NotificationIntentFactory.createActivityIntent(
            context = context,
            targetIntent = Intent(context, TestTargetActivity::class.java).putExtra("step", 1),
            uniqueKey = "sync_task"
        )
        val updated = NotificationIntentFactory.createActivityIntent(
            context = context,
            targetIntent = Intent(context, TestTargetActivity::class.java).putExtra("step", 2),
            uniqueKey = "sync_task"
        )

        assertEquals(2, shadowOf(updated).savedIntent.getIntExtra("step", -1))
        assertEquals(2, shadowOf(first).savedIntent.getIntExtra("step", -1))
    }

    private class TestTargetActivity : android.app.Activity()
}
```

把这两个断言跑进 CI：第一条确保不同业务实体即使共用 `requestCode = 0` 也不会互相覆盖 `extras`，同时强制校验 `FLAG_IMMUTABLE` 没有漏掉；第二条则验证同业务 ID 的增量更新确实能走通 `FLAG_UPDATE_CURRENT` 的刷新语义。

---

## 参考资料

1. [PendingIntent | Android Developers](https://developer.android.com/reference/android/app/PendingIntent)
2. [Intent.filterEquals(Intent) | Android Developers](<https://developer.android.com/reference/android/content/Intent#filterEquals(android.content.Intent)>)
3. [Restrictions on starting activities from the background | Android Developers](https://developer.android.com/guide/components/activities/background-starts)
4. [PendingIntentCompat | AndroidX Core](https://developer.android.com/reference/androidx/core/app/PendingIntentCompat)
5. [AOSP PendingIntentController.java](https://cs.android.com/android/platform/superproject/main/+/main:frameworks/base/services/core/java/com/android/server/am/PendingIntentController.java)
6. [AOSP PendingIntentRecord.java](https://cs.android.com/android/platform/superproject/main/+/main:frameworks/base/services/core/java/com/android/server/am/PendingIntentRecord.java)
