---
title: 'WindowInsets 与 Edge-to-Edge 适配实战'
description: '解析 Android 15/16 强制 Edge-to-Edge 后的 WindowInsets 分发机制与常见遮挡问题，涵盖 enableEdgeToEdge、ViewGroup 兄弟视图消费陷阱、installCompatInsetsDispatch 修复、Compose Scaffold 消费链以及 IME 键盘动画联动。'
categories: [Android]
tags: [android, UI, Compose, Framework, WindowInsets, Edge-to-Edge]
created: 2026-11-29
---

# WindowInsets 与 Edge-to-Edge 适配实战

将工程的 `targetSdk` 升级到 35（Android 15）或 36（Android 16）后，许多应用在首轮回归测试里就会遇到一组集中爆发的界面问题：顶部标题栏文字被状态栏图标压住、底部提交按钮落入系统手势条或三键导航栏下方、横屏时列表内容贴进摄像头挖孔区，或者局部页面在软键盘弹出后输入框直接被挡住。

这些问题的直接诱因是系统改变了窗口默认边界：**应用不再被限制在状态栏与导航栏之间的安全矩形内，而是默认延伸到整块屏幕物理边界（Edge-to-Edge）**。真正决定 UI 是否遮挡、留白是否重复以及键盘动画是否跟手的，是底层的 `WindowInsets` 分发与消费模型。下面从系统策略演进、View 分发树源码陷阱、Jetpack Compose 消费链以及 IME 键盘动画同步四个维度，梳理完整的适配原理与工程实践。

---

## 1. Android 15/16 强制 Edge-to-Edge 的系统变更

在 Android 14 及更早版本中，是否开启全面屏边到边显示由应用主动决定；只要 `Activity` 不调用相关窗口标志，系统会自动把应用内容区限制在系统栏内侧，并由窗口背景填充状态栏与导航栏区域。从 Android 15 开始，这一默认行为被彻底反转。

### 1.1 `targetSdk` 35 与 36 的行为演进

当应用的 `targetSdk` 达到 35 并运行在 Android 15 设备上时，系统会为非浮动窗口（Non-floating Window，例如普通 `Activity`）默认强制启用 Edge-to-Edge。同时，挖孔屏适配属性 `layoutInDisplayCutoutMode` 也会一并收紧：原本配置的 `DEFAULT`、`SHORT_EDGES` 或 `NEVER` 模式都会被系统按 `LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS` 解释，允许页面内容延伸至刘海或挖孔区域。

为给存量老项目留出过渡窗口，Android 15 曾短暂提供了一个主题属性 `android:windowOptOutEdgeToEdgeEnforcement` 用于临时回退旧行为；但到了 **Android 16（`targetSdk` 36）**，该属性已被正式废弃并忽略，应用无法再通过主题开关逃避适配。

| 系统版本 / TargetSDK            | 默认窗口边界               | 挖孔屏模式解释                | 三键导航栏对比度保护                   | 临时退出机制                             |
| :------------------------------ | :------------------------- | :---------------------------- | :------------------------------------- | :--------------------------------------- |
| API 29 - 34（`targetSdk < 35`） | 避让系统栏（除非主动开启） | 按 Manifest / Window 属性生效 | 遵循 `isNavigationBarContrastEnforced` | 默认即非 Edge-to-Edge                    |
| Android 15（`targetSdk = 35`）  | 强制 Edge-to-Edge          | 非浮动窗口按 `ALWAYS` 处理    | 系统默认开启半透明背景保护             | 支持 `windowOptOutEdgeToEdgeEnforcement` |
| Android 16（`targetSdk >= 36`） | 强制 Edge-to-Edge          | 非浮动窗口按 `ALWAYS` 处理    | 系统默认开启半透明背景保护             | 已移除，不可退出                         |

::: warning 不要用旧属性兜底新版本适配
即使应用目前仅将 `targetSdk` 升至 35，也不建议依赖 `windowOptOutEdgeToEdgeEnforcement="true"` 作为长期方案。一旦 Activity 内部调用了 `enableEdgeToEdge()`，该退出属性会立即失效；且升级 `targetSdk = 36` 时仍需全量清理页面遮挡问题。
:::

### 1.2 `enableEdgeToEdge()` 与 `SystemBarStyle` 底层原理

对于尚未升级到 Android 15 的旧设备，为了保证所有系统版本表现一致（避免开发机在 Android 15 正常、线上 Android 12 出现黑条或状态栏不透明），应当在 `Activity.onCreate()` 的 `super.onCreate()` 之前显式调用 AndroidX Activity 提供的 `enableEdgeToEdge()`：

```kotlin
class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.auto(
                lightScrim = Color.TRANSPARENT,
                darkScrim = Color.TRANSPARENT
            ),
            navigationBarStyle = SystemBarStyle.auto(
                lightScrim = Color.argb(0xe6, 0xFF, 0xFF, 0xFF),
                darkScrim = Color.argb(0x80, 0x1b, 0x1b, 0x1b)
            )
        )
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
    }
}
```

`enableEdgeToEdge()` 内部主要做了三件事：

1. **取消装饰视图默认内边距**：通过 `WindowCompat.setDecorFitsSystemWindows(window, false)` 告知 `DecorView` 不再自动为系统栏预留 `padding`，让根布局直接铺满全屏。
2. **按系统版本配置系统栏背景与图标反色**：通过 `WindowInsetsControllerCompat` 设置 `isAppearanceLightStatusBars` 与 `isAppearanceLightNavigationBars`，确保浅色背景下状态栏图标自动切为深色，深色背景下切为浅色。
3. **处理三键导航栏对比度保护**：手势导航栏默认全透明；但在三键导航模式下，若底部内容颜色与导航按键相近会导致按键看不清。API 29+ 上 `window.isNavigationBarContrastEnforced` 默认为 `true`，系统会自动叠加一层半透明遮罩（Scrim）。如果你的页面底部已经自带高对比度的底栏（如 `BottomNavigationView`），且希望导航栏完全透明，可以在 `super.onCreate()` 之后显式关闭它：

```kotlin
if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
    window.isNavigationBarContrastEnforced = false
}
```

::: info 废弃 API 提示
在早期的窗口适配代码中，常见 `window.statusBarColor`、`window.navigationBarColor` 以及 `decorView.setSystemUiVisibility(...)`。这些 API 在 Android 15 中均已废弃且在强制 Edge-to-Edge 模式下不再改变系统栏底色，统一迁移至 `enableEdgeToEdge()` 与 `WindowInsetsControllerCompat` 即可。
:::

---

## 2. View 体系下的 WindowInsets 分发机制与历史陷阱

开启 Edge-to-Edge 之后，页面不再被动接受系统预留的空白，而是由 `ViewRootImpl` 把屏幕四边被系统 UI 占用的尺寸封装成 `WindowInsets`，沿视图树向下分发，由业务视图决定自己避让哪些边、是否消耗掉对应的插槽尺寸。

### 2.1 WindowInsets 树的自顶向下分发与消费

每次窗口首次附着（`ViewRootImpl.dispatchApplyInsets`）或系统栏、软键盘状态发生变化时，`WindowInsets` 会从 `DecorView` 开始递归调用 `ViewGroup.dispatchApplyWindowInsets(insets)`，逐层传递给子 View。

```mermaid
flowchart TD
    A["ViewRootImpl.dispatchApplyInsets"] --> B["DecorView.dispatchApplyWindowInsets"]
    B --> C["Root ViewGroup"]
    C --> D["子视图 A: TopToolbar"]
    C --> E["子视图 B: BottomBar / FragmentContainer"]
    D -->|"返回 CONSUMED"| F{"系统版本分界"}
    F -->|"API <= 29: 停止向后续兄弟分发"| G["子视图 B 收不到 WindowInsets"]
    F -->|"API >= 30: 每个子视图独立接收副本"| H["子视图 B 正常收到原始 WindowInsets"]
```

在这个分发模型中，`OnApplyWindowInsetsListener` 的返回值具有决定性语义：

- **返回未消费部分**：如果父容器只处理了顶部状态栏的 `top` 边距，可以通过 `WindowInsetsCompat.Builder(insets).setInsets(...).build()` 或 `insets.inset(left, top, right, bottom)` 扣减掉已占用的像素后继续向下返回，让子视图在此基础上处理剩余的导航栏或键盘边距。
- **返回 `WindowInsetsCompat.CONSUMED`**：明确声明当前视图树分支已经处理完所有窗口边距，无需继续向下传递。

### 2.2 经典痛点：ViewPager2 / 同级 Fragment 的 Insets 丢失问题

在实际项目中，最容易在低版本真机上复现的诡异 Bug 是：**在 `ViewPager2` 或多 Fragment 容器中，第一个 Tab 页面的顶部正常避让了状态栏，切换到第二个 Tab 时页面内容却直接顶到了状态栏下面；或者顶部 `Toolbar` 消耗了边距后，底部的悬浮按钮完全收不到底部导航栏高度。**

根源就在上图展示的 Android 系统历史差异：

- **Android 10（API 29）及以下**：`ViewGroup.dispatchApplyWindowInsets()` 在遍历子 View 时，只要前一个子 View 返回的 `WindowInsets.isConsumed()` 为 `true`（或旧版 `fitsSystemWindows="true"` 把边距消耗了），`ViewGroup` 就会直接 `break` 跳出循环，**导致同级后面的兄弟 View 根本收不到 `onApplyWindowInsets` 回调**。
- **Android 11（API 30）及以上**：AOSP 修改了 `ViewGroup.dispatchApplyWindowInsets()` 的循环逻辑，不再因某个子 View 消费了 `WindowInsets` 而中断对其他兄弟 View 的分发。

为解决这种版本割裂，`androidx.core:core`（1.16.0 及以上版本）提供了 `ViewGroupCompat.installCompatInsetsDispatch(rootView)`，它会在 API 29 及以下设备上拦截根容器的 Insets 分发逻辑，将 API 30+ 的“同级独立分发”行为向后兼容移植到老系统上。

```kotlin
// 在 Activity.onCreate 设置内容视图后，对根容器安装兼容分发器
val rootView = findViewById<ViewGroup>(R.id.main_root)
ViewGroupCompat.installCompatInsetsDispatch(rootView)

// 顶部栏只处理状态栏与横屏挖孔，并返回 CONSUMED 防止子 View 重复处理
ViewCompat.setOnApplyWindowInsetsListener(topAppBar) { view, windowInsets ->
    val bars = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
    )
    view.updatePadding(left = bars.left, top = bars.top, right = bars.right)
    WindowInsetsCompat.CONSUMED
}

// 同级底部按钮即使位于 topAppBar 之后，在 API 29 以下也能稳定收到 windowInsets
ViewCompat.setOnApplyWindowInsetsListener(bottomActionBar) { view, windowInsets ->
    val bars = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
    )
    view.updateLayoutParams<ViewGroup.MarginLayoutParams> {
        leftMargin = bars.left
        rightMargin = bars.right
        bottomMargin = bars.bottom
    }
    WindowInsetsCompat.CONSUMED
}
```

::: tip 使用位掩码 `or` 而不是数学加法
获取边距时，务必使用 `WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()` 传入单个 `getInsets()` 调用。该方法内部会对同一方向上的多个矩形取最大值（并集），避免状态栏与前置摄像头挖孔处于同一侧时发生高度叠加翻倍。
:::

### 2.3 避坑：`fitsSystemWindows` 与初始 Padding 叠加

在自定义监听器里，很多开发者习惯直接写：

```kotlin
// 错误示范：每次重新分发都会在当前 padding 上再次累加
ViewCompat.setOnApplyWindowInsetsListener(contentView) { v, insets ->
    val top = insets.getInsets(WindowInsetsCompat.Type.statusBars()).top
    v.setPadding(v.paddingLeft, v.paddingTop + top, v.paddingRight, v.paddingBottom)
    insets
}
```

只要页面发生一次软键盘弹出、分屏切换或动态修改系统栏显隐，`View` 就会再次收到 `onApplyWindowInsets`，上面的代码会让 `paddingTop` 越加越大，整个页面向下不断漂移。

正确的做法是在首次绑定监听器时记录 XML 中声明的原始 `padding`（或 `margin`）快照，每次回调都基于这份初始快照做绝对计算：

```kotlin
data class InitialPadding(val left: Int, val top: Int, val right: Int, val bottom: Int)

fun View.applySystemBarPadding(
    applyTop: Boolean = false,
    applyBottom: Boolean = false,
    applyHorizontal: Boolean = true
) {
    val initial = InitialPadding(paddingLeft, paddingTop, paddingRight, paddingBottom)
    ViewCompat.setOnApplyWindowInsetsListener(this) { view, windowInsets ->
        val bars = windowInsets.getInsets(
            WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
        )
        view.setPadding(
            if (applyHorizontal) initial.left + bars.left else initial.left,
            if (applyTop) initial.top + bars.top else initial.top,
            if (applyHorizontal) initial.right + bars.right else initial.right,
            if (applyBottom) initial.bottom + bars.bottom else initial.bottom
        )
        windowInsets
    }
    // 确保 View 附着到 Window 后主动触发一次 Insets 请求
    if (isAttachedToWindow) {
        ViewCompat.requestApplyInsets(this)
    } else {
        addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
            override fun onViewAttachedToWindow(v: View) {
                v.removeOnAttachStateChangeListener(this)
                ViewCompat.requestApplyInsets(v)
            }
            override fun onViewDetachedFromWindow(v: View) = Unit
        })
    }
}
```

这段扩展函数里还有一个细节：`requestApplyInsets()` 保护。如果监听器是在 `Fragment.onViewCreated` 或异步数据返回后动态挂载的，View 可能尚未挂载到 Window，或者已经错过首轮 Insets 分发；监听 `onViewAttachedToWindow` 并在附着时补发一次 `ViewCompat.requestApplyInsets`，能彻底消除页面切换偶发不生效的问题。

### 2.4 刘海屏（DisplayCutout）与横屏避让

竖屏状态下，挖孔通常位于状态栏高度范围内，处理 `systemBars()` 时大多已经顺带避开了。但在横屏模式下，左右两侧之一是摄像头挖孔（`displayCutout`），而另一侧往往没有系统栏（三键导航栏可能在一侧，手势横条仍在屏幕底边）。如果只取 `systemBars()` 而漏掉 `displayCutout()`，横屏时列表项左侧的头像或标题文字就会直接被前置摄像头挡住。

因此，除非业务明确需要像视频播放器那样全画幅铺满挖孔区，常规业务容器的左右边距都建议统一按 `systemBars() or displayCutout()` 合并计算。

---

## 3. Jetpack Compose 中的 WindowInsets 消费链

Jetpack Compose 放弃了 View 树的回调式分发，改用基于 `Modifier` 与 `ModifierLocal` 隐式传递的响应式消费模型。理解这套传递规则，是解决 Compose 页面“双重留白”和列表底部截断的关键。

### 3.1 `Scaffold` 的 `contentWindowInsets` 与 `innerPadding` 契约

在 Material 3 中，`Scaffold` 默认会通过 `contentWindowInsets = ScaffoldDefaults.contentWindowInsets` 收集当前窗口的 `systemBars` 边距，并结合 `topBar` 与 `bottomBar` 的测量高度，把汇总后的安全内边距作为 `PaddingValues` 传给内容区域的 Lambda 参数（通常命名为 `innerPadding`）。

但这里存在一个极其容易被忽略的契约：**`Scaffold` 只负责计算并传递 `innerPadding`，既不会替你把这段内边距应用到子组件上，也不会自动把它标记为“已消费”。**

```kotlin
Scaffold(
    topBar = {
        TopAppBar(title = { Text("消息列表") })
    }
) { innerPadding ->
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            // 1. 声明 innerPadding 对应的窗口边距已被消费，防止内部子项二次留白
            .consumeWindowInsets(innerPadding),
        // 2. 通过 contentPadding 应用边距，使列表项可滚动穿过导航栏下方
        contentPadding = innerPadding
    ) {
        items(50) { index ->
            ListItem(headlineContent = { Text("消息条目 #$index") })
        }
    }
}
```

为什么既要传 `contentPadding = innerPadding`，又要加 `Modifier.consumeWindowInsets(innerPadding)`？

因为在 Compose 底层，`Modifier.windowInsetsPadding(...)`、`Modifier.systemBarsPadding()`、`Modifier.imePadding()` 等修饰符都会读取节点树上方传下来的**已消费 Insets 集合（Consumed WindowInsets）**，并在应用自身边距前减去已被上层消费掉的尺寸。如果你只把 `innerPadding` 传给了 `LazyColumn` 的 `contentPadding` 而没有调用 `consumeWindowInsets(innerPadding)`，一旦某个列表项或者子页面内部使用了 `navigationBarsPadding()` 或 `imePadding()`，子组件感知不到外层 `Scaffold` 已经留出过底部空间，就会再额外垫出一整块空白。

### 3.2 `Modifier.consumeWindowInsets` 与嵌套容器双重留白

围绕 `Scaffold` 与子布局的组合，日常开发中有两种最常见也最清晰的配合模式：

```kotlin
// 模式 A：由外层 Scaffold 统一接管系统栏，内容区消费 innerPadding
Scaffold(
    topBar = { TopAppBar(title = { Text("订单详情") }) }
) { innerPadding ->
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(innerPadding)
            .consumeWindowInsets(innerPadding)
            // 此时即便子组件再调用 navigationBarsPadding()，也不会重复增加底边距
            .imePadding()
    ) {
        // 表单内容
    }
}
```

而在一些带有全屏渐变背景、自定义吸顶头图或需要逐个控件精细控制边距的页面里，更推荐采用 **模式 B**：将 `Scaffold` 的默认 `contentWindowInsets` 归零，由各层自己决定消费哪条边：

```kotlin
// 模式 B：关闭 Scaffold 默认边距收集，各模块显式声明自己的 Insets
Scaffold(
    contentWindowInsets = WindowInsets(0)
) { innerPadding ->
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(innerPadding)
    ) {
        // 沉浸式列表铺满全屏，仅内部留白
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = WindowInsets.safeDrawing
                .only(WindowInsetsSides.Vertical + WindowInsetsSides.Horizontal)
                .asPaddingValues()
        ) {
            // ...
        }
    }
}
```

::: warning 避免在默认 Scaffold 内外同时叠加 `imePadding()`
当外层 `Scaffold` 没有把 `contentWindowInsets` 设为 `WindowInsets(0)`，且没有配合 `consumeWindowInsets(innerPadding)` 时，直接在内层子布局再写 `.navigationBarsPadding()` 或 `.imePadding()`，非常容易在键盘弹起时出现底部多余 48dp~80dp 空白区域（导航栏高度被加了两次）。
:::

### 3.3 `LazyColumn` 列表内容滚动穿透底部栏

很多开发者为了图省事，会直接在 `LazyColumn` 上写 `Modifier.fillMaxSize().navigationBarsPadding()`。这样虽然不会挡住最后一个列表项，但导航栏区域会留出一块硬切的空白底条，滚动时列表内容在到达导航栏边界前就被直接裁剪掉了，失去了 Edge-to-Edge 应有的通透感。

在 Compose 中，只需要区分“**容器裁剪边界**”与“**内容安全内边距**”：

- 对滚动容器自身使用 `fillMaxSize()`，让视口贴齐屏幕底边；
- 对 `contentPadding` 传入 `WindowInsets.navigationBars.asPaddingValues()`（或 `Scaffold` 的 `innerPadding`），这样滚动过程中列表可以顺滑地从半透明手势条下方穿过去，同时用户滑到最底部时，最后一条内容依然会停在导航栏上方完整可见。

---

## 4. 软键盘（IME）联动动画与交互同步

在全面屏适配中，最考验工程细节的不是静态页面，而是带有输入框的聊天页、评论弹窗和表单页。

### 4.1 为什么 Edge-to-Edge 下 `adjustResize` 不再够用

在传统未开启 Edge-to-Edge 的时代，我们在 `AndroidManifest.xml` 里配置一行 `android:windowSoftInputMode="adjustResize"`，系统就会在键盘弹出时直接压缩应用根窗口的高度，页面底部的输入框随之“瞬移”或跟随上顶。

但在 `setDecorFitsSystemWindows(false)` 模式下（以及 `targetSdk = 35+` 强制全面屏下），应用窗口本身始终保持全屏物理尺寸。在 API 30 及以上系统中，`adjustResize` 在旧语义下已被废弃，窗口本身不再靠缩小根视图矩形来躲避键盘，而是**通过动态派发 `WindowInsets.Type.ime()` 的变化，并配合 `WindowInsetsAnimationCompat` 每一帧向应用同步键盘当前的位移进度**。

### 4.2 View 体系：`WindowInsetsAnimationCompat.Callback` 逐帧同步

在 View 体系下，如果希望聊天底部的输入框与消息列表像系统原生输入法一样，在键盘弹出或收起时保持 60fps/120fps 丝滑同步上移（而不是等键盘动画结束才突变），同时避免刚触发键盘时 `OnApplyWindowInsetsListener` 提前应用最终高度导致画面先“跳一下”再动画回来，可以组合使用 **延迟 Insets 同步模式** 与 `WindowInsetsAnimationCompat.Callback`：

```kotlin
class DeferringImeAnimator(
    private val containerView: View,
    private val bottomBar: View
) : WindowInsetsAnimationCompat.Callback(DISPATCH_MODE_STOP),
    OnApplyWindowInsetsListener {

    private var deferredInsets = false
    private var lastInsets: WindowInsetsCompat? = null

    override fun onApplyWindowInsets(
        v: View,
        windowInsets: WindowInsetsCompat
    ): WindowInsetsCompat {
        lastInsets = windowInsets
        // 动画进行中时暂不按最终 IME 高度直接设置 padding，仅保留系统导航栏高度
        val typeMask = if (deferredInsets) {
            WindowInsetsCompat.Type.systemBars()
        } else {
            WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
        }
        val target = windowInsets.getInsets(typeMask)
        containerView.updatePadding(bottom = target.bottom)
        return WindowInsetsCompat.CONSUMED
    }

    override fun onPrepare(animation: WindowInsetsAnimationCompat) {
        if ((animation.typeMask and WindowInsetsCompat.Type.ime()) != 0) {
            // 键盘动画即将开始，先冻结静态 padding 更新
            deferredInsets = true
        }
    }

    override fun onProgress(
        insets: WindowInsetsCompat,
        runningAnimations: MutableList<WindowInsetsAnimationCompat>
    ): WindowInsetsCompat {
        val imeAnimation = runningAnimations.firstOrNull {
            (it.typeMask and WindowInsetsCompat.Type.ime()) != 0
        } ?: return insets

        // 计算当前帧键盘与底部系统栏的差值位移，直接作用到 translationY 实现零重排跟手
        val imeHeight = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
        val navHeight = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom
        val offset = (imeHeight - navHeight).coerceAtLeast(0)
        bottomBar.translationY = -offset.toFloat()
        return insets
    }

    override fun onEnd(animation: WindowInsetsAnimationCompat) {
        if (deferredInsets && (animation.typeMask and WindowInsetsCompat.Type.ime()) != 0) {
            deferredInsets = false
            bottomBar.translationY = 0f
            // 动画结束后补发一次最终态 Insets，落实真实布局高度
            lastInsets?.let { ViewCompat.dispatchApplyWindowInsets(containerView, it) }
        }
    }
}
```

使用时将同一个实例同时注册为监听器与动画回调即可：

```kotlin
val imeAnimator = DeferringImeAnimator(containerView = rootLayout, bottomBar = inputBar)
ViewCompat.setOnApplyWindowInsetsListener(rootLayout, imeAnimator)
ViewCompat.setWindowInsetsAnimationCallback(rootLayout, imeAnimator)
```

这里有两个关键的工程参数值得注意：

1. **为什么构造参数传 `DISPATCH_MODE_STOP`**：当父容器已经接管了整体 `translationY` 同步动画时，停止把动画回调继续传给子树，可以避免子控件再重复触发冗余的帧计算；如果子布局里还有另一个需要独立响应键盘进度的控件，则应改用 `DISPATCH_MODE_CONTINUE_ON_SUBTREE`。
2. **为什么动画过程中改 `translationY` 而不是 `padding`**：每帧修改 `paddingBottom` 会触发整棵视图树的 `requestLayout()` 重新测量与摆放，在中低端设备上极易掉帧；而在 `onProgress` 中修改 `translationY` 只走渲染属性更新，不触发重排，动画结束再通过 `onEnd` 把状态落实到布局 `padding` 上。

### 4.3 Compose 体系：`WindowInsets.union` 与 `imeNestedScroll()`

在 Jetpack Compose 中，底部的 `WindowInsetsAnimation` 同步机制已经被内建到 `WindowInsets.ime` 状态中——只要 `AndroidManifest.xml` 中对应 `Activity` 保留了 `android:windowSoftInputMode="adjustResize"`，Compose 会自动在每一帧键盘动画期间更新 `WindowInsets.ime` 的像素值。

针对常见的底部输入框（未弹键盘时停在导航栏上方，弹起键盘后平滑顶在键盘上方），最稳妥的组合方式有两种：

```kotlin
// 写法一：利用 union 取导航栏与键盘高度的逐边最大值，语义最直观
Row(
    modifier = Modifier
        .fillMaxWidth()
        .background(MaterialTheme.colorScheme.surface)
        .windowInsetsPadding(WindowInsets.navigationBars.union(WindowInsets.ime))
        .padding(horizontal = 16.dp, vertical = 8.dp)
) {
    // TextField 与发送按钮
}

// 写法二：借助 Compose 消费链，navigationBarsPadding 先消费底栏，imePadding 自动扣除已消费部分
Row(
    modifier = Modifier
        .fillMaxWidth()
        .background(MaterialTheme.colorScheme.surface)
        .navigationBarsPadding()
        .imePadding()
        .padding(horizontal = 16.dp, vertical = 8.dp)
) {
    // TextField 与发送按钮
}
```

这两种写法都不会产生“导航栏高度 + 键盘高度”的双重留白：写法一通过 `union` 对每个方向取 `max(navigationBars, ime)`；写法二则依赖 `navigationBarsPadding()` 先把底部导航栏高度写入消费链，随后的 `imePadding()` 仅补充剩余差值。需要留意的是，`WindowInsets.add` 执行的是**数学相加**而非取最大值，切勿错把 `union` 写成 `add`。

如果希望用户像微信、Telegram 那样在聊天列表里**向下滑动直接拖出或收起软键盘**，还可以给列表追加实验性的嵌套滚动联动修饰符（需 API 30+ 系统支持）：

```kotlin
LazyColumn(
    modifier = Modifier
        .weight(1f)
        .imeNestedScroll()
) {
    // 聊天消息条目
}
```

---

## 5. 工程迁移排查清单与常见误区

将存量中型或大型项目迁移到 `targetSdk 35/36` 强制 Edge-to-Edge 时，按以下顺序排查可以显著降低回归成本：

1. **Manifest 与窗口配置检查**
   - 确认需要支持软键盘联动或表单调整的 `Activity` 在 `AndroidManifest.xml` 中配置了 `android:windowSoftInputMode="adjustResize"`。
   - 检查是否仍有遗留的 `window.statusBarColor`、`SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN` 等旧接口，统一替换为 `enableEdgeToEdge()`。
   - 检查全屏视频或沉浸式阅读页在横屏时是否正确配置了 `displayCutout` 避让逻辑。
2. **View 体系兼容与幂等检查**
   - `minSdk < 30` 的项目，在 `Activity` 或基础 `ViewGroup` 根节点调用 `ViewGroupCompat.installCompatInsetsDispatch(rootView)`，消除 `ViewPager2` 与同级 `Fragment` 的 Insets 丢失问题。
   - 排查所有 `setOnApplyWindowInsetsListener` 回调，确保以初始 `padding` / `margin` 快照计算，禁止在回调内做无基准的增量叠加（`v.paddingTop + top`）。
   - 对于弹窗类页面（`Dialog` / `BottomSheetDialog`），注意其拥有独立的 `Window`，若需要边缘延伸或底部输入法避让，需单独配置其 `window` 的 `WindowCompat.setDecorFitsSystemWindows(dialogWindow, false)`。
3. **Compose 消费链与混合架构互操作**
   - 在 `View` 与 `ComposeView` 混排页面（例如 XML 根布局嵌套多个 `ComposeView`），若外层 View 已经通过 `OnApplyWindowInsetsListener` 消费并调整了自身边距，务必返回 `WindowInsetsCompat.CONSUMED`；否则内层 `ComposeView` 的 `WindowInsets` 仍会再次读到未被消费的系统栏高度。
   - 若通过 `Scaffold` 承载内容，使用 `contentPadding = innerPadding` 时同步搭配 `Modifier.consumeWindowInsets(innerPadding)`。
4. **命令行与真机快速验证**
   - 在同时具备手势导航、三键导航以及不同挖孔位置的设备上验证横竖屏切换、分屏模式与软键盘交互。
   - 遇到 Insets 异常时，可以通过 ADB 直接导出当前窗口的 Insets 状态树核对数值：

```bash
adb shell dumpsys window windows | grep -E "mDisplayCutout|InsetsState|insets="
```

---

## 参考资料

- [Android Developers - Display content edge-to-edge in views](https://developer.android.com/develop/ui/views/layout/edge-to-edge)
- [Android Developers - Lay out your app within window insets](https://developer.android.com/develop/ui/views/layout/insets)
- [Android Developers - Window insets in Compose](https://developer.android.com/develop/ui/compose/layouts/insets)
- [Android Developers - Behavior changes: Apps targeting Android 15 or higher (Edge-to-edge enforcement)](https://developer.android.com/about/versions/15/behavior-changes-15#edge-to-edge)
- [AndroidX Core Release Notes (`ViewGroupCompat.installCompatInsetsDispatch`)](https://developer.android.com/jetpack/androidx/releases/core)
