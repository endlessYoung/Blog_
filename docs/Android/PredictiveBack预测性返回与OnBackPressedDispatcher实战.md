---
title: 'Predictive Back 预测性返回手势与 OnBackPressedDispatcher 实战'
description: '解析 Android 13-16 预测性返回机制与 OnBackPressedDispatcher 原理，涵盖 targetSdk 36 兼容变更、hasEnabledCallbacks 动画冲突、BackEventCompat 进度动画、Fragment 与 Compose 协同及 Dialog 迁移。'
categories: [Android]
tags: [android, UI, Compose, Fragment, Framework, Predictive-Back, OnBackPressedDispatcher]
created: 2026-12-01
---

# Predictive Back 预测性返回手势与 OnBackPressedDispatcher 实战

把工程的 `targetSdk` 升到 36（Android 16），或者在清单文件中配置 `android:enableOnBackInvokedCallback="true"` 后，许多应用会集中暴露两类线上问题：一类是原本写在 `Activity` 或 `Dialog` 里的 `onBackPressed()` 与 `KeyEvent.KEYCODE_BACK` 监听在手势返回时彻底不再触发，导致编辑确认弹窗失效、页面直接退出；另一类是在首页注册了一个“双击退出应用”或埋点用的 `OnBackPressedCallback`，结果整台设备在该页面上的系统返回桌面预览动画直接消失。

这两个现象背后指向同一套架构变更：Android 把返回事件从过去的“按键抬起后同步分发”改造成了“手势发起前提前声明归属（Ahead-of-Time）”。只有系统在手指刚触及屏幕边缘时就明确知道这次返回归系统还是归应用，窗口管理器才能实时渲染跨应用、回桌面的跟手预览动画。下面从系统策略演进、AndroidX 桥接源码机制、跨 UI 框架协同以及迁移排查清单四个方面把这条链路梳理清楚。

---

## 1. 为什么传统 `onBackPressed()` 与 `KEYCODE_BACK` 会失效

要理解新旧 API 的断层，必须先看清全面屏手势引入之后，系统窗口动画面临的时序困境。

### 1.1 从同步按键拦截到提前声明模型

在三键导航时代，用户点击返回键是一个离散事件。系统只需要在 `ACTION_UP` 时派发一个 `KeyEvent.KEYCODE_BACK` 给当前焦点窗口，由 `Activity.onBackPressed()` 逐层询问子组件是否消费；如果应用不消费，系统再执行退出动画。整个过程是**事后同步决策**。

全面屏侧滑手势打破了这个假设。当用户手指从屏幕左右边缘向内滑动时，在手指松开之前，系统并不知道用户最终会不会完成返回，也不知道这次返回是要回到桌面、回到上一个 `Activity`，还是被当前页面内部拦截（例如收起搜索框或回退 `WebView` 历史记录）。如果等手指抬起才询问应用，侧滑过程中的“窗口缩小露桌面”动画就无从谈起。

为此，Android 13（API 33）引入了平台级接口 `OnBackInvokedDispatcher` 与 `OnBackInvokedCallback`，要求应用**提前向当前窗口声明自己此刻是否需要接管返回**：

- 当窗口没有注册任何活跃的 `OnBackInvokedCallback` 时，系统在手指刚滑入边缘的瞬间就知道“这次返回归系统管”，可以立刻启动跨进程预览动画；
- 当应用注册了活跃回调时，系统把控制权交给应用，不再播放系统级的退出预览，而是将滑动进度实时透传给应用自己的动画回调。

### 1.2 Android 13 到 Android 16 的系统策略演进

从首次引入到全面默认开启，这套机制经历了四个版本周期的过渡：

| 系统版本 / `targetSdk`          | `enableOnBackInvokedCallback` 默认值 | 开发者选项开关   | 旧 API（`onBackPressed` / `KEYCODE_BACK`）行为            |
| :------------------------------ | :----------------------------------- | :--------------- | :-------------------------------------------------------- |
| Android 13 - 14（API 33-34）    | `false`                              | 需手动开启       | 仅在显式配置 `true` 且开启开发者选项时失效                |
| Android 15（API 35）            | `false`                              | 已移除，默认生效 | 只要 Manifest 配置 `true`，即触发预测动画并跳过旧 API     |
| Android 16（`targetSdk >= 36`） | `true`                               | 无需开关         | 系统默认忽略 `onBackPressed()` 与 `KEYCODE_BACK` 手势派发 |

从 Android 16 开始，只要应用将 `targetSdk` 设为 36 并运行在 Android 16 及以上设备上，`android:enableOnBackInvokedCallback` 默认变为 `true`。此时即使你没有在 Manifest 里写任何配置，所有依赖重写 `Activity.onBackPressed()`、`Dialog.onBackPressed()` 或拦截 `KeyEvent.KEYCODE_BACK` 的手势返回逻辑都会被系统直接绕过。

::: warning 谨慎使用 `enableOnBackInvokedCallback="false"` 临时回退
针对尚未完成迁移的存量项目，Android 16 允许在 `<application>` 或单个 `<activity>` 上显式声明 `android:enableOnBackInvokedCallback="false"` 来暂时关闭预测性返回并恢复旧回调。但这只是迁移期的临时降级手段，配置为 `false` 后系统预览动画会全部禁用，且后续平台版本规划会逐步收紧该回退开关，新功能和核心页面应统一迁移至 `OnBackPressedDispatcher`。
:::

---

## 2. `OnBackPressedDispatcher` 与平台 `OnBackInvokedDispatcher` 的桥接机制

为了兼容 Android 13 以下旧系统以及已有大量 `OnBackPressedCallback` 代码的工程，AndroidX Activity 在 `OnBackPressedDispatcher` 内部完成了一层对上透明的桥接。理解这层桥接，就能直接解释为什么一个空回调会把系统动画全部吞掉。

### 2.1 责任链调度与 `hasEnabledCallbacks` 动态注册

在 `ComponentActivity` 中，开发者通过 `onBackPressedDispatcher.addCallback(owner, callback)` 注册的回调，会被存入一个后进先出（LIFO）的双端队列 `ArrayDeque<OnBackPressedCallback>` 中。当同时存在多个启用的回调时，**最后添加且处于 `isEnabled == true` 状态的回调优先拦截事件**。

从 `androidx.activity:activity:1.6.0` 开始，`OnBackPressedDispatcher` 在 API 33+ 设备上通过内部方法 `updateBackInvokedCallbackState()` 与窗口的 `OnBackInvokedDispatcher` 保持同步，整体流转如下：

```mermaid
flowchart LR
    A["新增 / 移除回调或切换 isEnabled"] --> B["OnBackPressedDispatcher 计算 hasEnabledCallbacks()"]
    B --> C{"是否存在至少一个 enabled 回调?"}
    C -- "true (且尚未向系统注册)" --> D["向 Window OnBackInvokedDispatcher 注册 PRIORITY_DEFAULT 回调"]
    C -- "false (且此前已向系统注册)" --> E["从 Window OnBackInvokedDispatcher 注销回调"]
    D --> F["用户侧滑返回: 走应用内 OnBackPressedCallback 进度与拦截"]
    E --> G["用户侧滑返回: 系统直接播放回桌面 / 跨 Activity 预览动画"]
```

核心逻辑可以概括为：AndroidX 并不会把每个 `OnBackPressedCallback` 一对一注册给系统窗口，而是自己维护一个聚合代理 `OnBackInvokedCallback`（在 Android 14+ 上实际是 `OnBackAnimationCallback`），并以 `OnBackInvokedDispatcher.PRIORITY_DEFAULT` 优先级注册给窗口。

只要队列里**哪怕只有一个** `OnBackPressedCallback` 的 `isEnabled` 为 `true`，`hasEnabledCallbacks()` 就返回 `true`，AndroidX 就会把代理回调挂在系统窗口上；只有当队列里所有回调都变为 `isEnabled = false`（或随 `LifecycleOwner` 进入 `ON_DESTROY` 被自动移除）时，AndroidX 才会主动调用 `unregisterOnBackInvokedCallback()`。

::: info 为什么绑定 `LifecycleOwner` 不会在 `ON_STOP` 时注销回调？
`addCallback(lifecycleOwner, callback)` 会在宿主 `ON_START` 时将回调激活或入队、在 `ON_DESTROY` 时彻底移除，而真正控制是否向系统窗口声明占用权的是 `callback.isEnabled`。因此，在可见页面中仅仅依赖 `Lifecycle` 自动管理是不够的，业务状态不再需要拦截时必须同步更新 `isEnabled`。
:::

### 2.2 常驻回调吞掉系统动画的常见根因与修复

一线开发中最常遇到的问题，是在根页面（如 `MainActivity`）注册了一个始终启用的回调：

```kotlin
// 反例：isEnabled 永远为 true，导致回桌面预测性动画彻底失效
class MainActivity : AppCompatActivity() {
    private var lastBackTime = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val now = SystemClock.elapsedRealtime()
                if (now - lastBackTime < 2000L) {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                } else {
                    lastBackTime = now
                    Toast.makeText(this@MainActivity, "再按一次退出", Toast.LENGTH_SHORT).show()
                }
            }
        })
    }
}
```

在未启用预测性返回的旧版本上，这种写法虽然能工作；但在启用之后，因为 `OnBackPressedCallback` 构造时传入了 `true`，`hasEnabledCallbacks()` 在用户首次侧滑前就是 `true`。结果是系统完全不敢播放回桌面预览动画，而是把控制权死死交给应用，直到用户松手才弹出 Toast。更糟糕的是，如果用户在 2 秒内没有第二次按下，回调依然保持 `true`，整个首页永远失去了系统级预测动画。

根据业务诉求不同，这类问题有两类标准解法：

1. **状态驱动切换 `isEnabled`（适用于 WebView、侧滑抽屉、多选态等有明确开关状态的组件）**：
   只在状态确实需要拦截时将 `isEnabled` 设为 `true`，一旦条件解除（例如 `WebView` 退回到首屏、`canGoBack()` 为 `false`），立即置为 `false`。

```kotlin
// 正例：WebView 仅在存在可回退历史时占用返回键
class WebContainerActivity : AppCompatActivity() {
    private lateinit var webView: WebView

    private val webBackCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
            if (webView.canGoBack()) {
                webView.goBack()
                isEnabled = webView.canGoBack()
            } else {
                isEnabled = false
                onBackPressedDispatcher.onBackPressed()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        onBackPressedDispatcher.addCallback(this, webBackCallback)

        webView.webViewClient = object : WebViewClient() {
            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                webBackCallback.isEnabled = view?.canGoBack() == true
            }
        }
    }
}
```

2. **纯观测不拦截（适用于 Android 16+ 根页面退出埋点）**：
   过去很多团队在首页拦截返回仅仅是为了上报一条“用户返回退出 App”的埋点，随后再放行。在 Android 16（API 36）中，官方新增了 `OnBackInvokedDispatcher.PRIORITY_SYSTEM_NAVIGATION_OBSERVER` 优先级。注册在该优先级上的回调只做只读通知，**不会阻止系统播放回桌面预览动画**：

```kotlin
if (Build.VERSION.SDK_INT >= 36) {
    onBackInvokedDispatcher.registerOnBackInvokedCallback(
        OnBackInvokedDispatcher.PRIORITY_SYSTEM_NAVIGATION_OBSERVER
    ) {
        // 仅用于埋点或只读状态清理，系统仍正常执行 back-to-home 动画
        analyticsTracker.logAppExitByBackGesture()
    }
}
```

对于“双击退出应用”这类交互本身，Android 设计规范已不建议在主导航根页阻断系统返回手势；如果业务确实强依赖该逻辑，也应在首次提示的 2 秒窗口结束后通过定时任务重置状态，或只在特定非根页面启用，避免长期锁死根 Activity 的系统动画。

---

## 3. 多框架协同：View、Fragment、Dialog 与 Jetpack Compose

实际工程很少只有单一技术栈，往往同时混用传统 View、Fragment、模态弹窗和 Compose 页面。不同容器对返回事件与手势进度的接管方式有显著差异，一旦某一层选错 API，就会出现拦截丢失或动画撕裂。

### 3.1 View 与 `OnBackPressedCallback` 的进度驱动动画

从 `androidx.activity:activity:1.8.0` 开始，`OnBackPressedCallback` 新增了三个用于跟踪手势过程的虚方法，配合 `BackEventCompat` 即可在 View 体系中实现跟手缩放、位移或渐隐动画，而无需手动去解析屏幕边缘的 `MotionEvent`：

- `handleOnBackStarted(backEvent: BackEventCompat)`：手势刚开始触发时回调一次，适合初始化硬件加速层或记录起始状态；
- `handleOnBackProgressed(backEvent: BackEventCompat)`：随着手指拖动持续回调，提供 `progress`（`0.0f` 到 `1.0f` 的插值进度）、`touchX`、`touchY` 以及 `swipeEdge`（`BackEventCompat.EDGE_LEFT` 或 `EDGE_RIGHT`）；
- `handleOnBackCancelled()`：用户把手指滑回屏幕边缘并松开取消返回时回调，必须在这里把 View 动画属性复位；
- `handleOnBackPressed()`：用户滑动越过阈值并松手确认返回时回调，执行真正的关闭或退栈动作。

```kotlin
class DetailPanelViewHolder(
    private val panelView: View,
    private val onDismissed: () -> Unit
) {
    val backCallback = object : OnBackPressedCallback(false) {
        private var maxShiftPx = 0f

        override fun handleOnBackStarted(backEvent: BackEventCompat) {
            maxShiftPx = panelView.resources.displayMetrics.density * 48f
        }

        override fun handleOnBackProgressed(backEvent: BackEventCompat) {
            val progress = backEvent.progress
            val direction = if (backEvent.swipeEdge == BackEventCompat.EDGE_LEFT) 1f else -1f
            // 随手势进度微缩并向滑动方向偏移，提示即将关闭当前面板
            val scale = 1f - 0.08f * progress
            panelView.scaleX = scale
            panelView.scaleY = scale
            panelView.translationX = direction * maxShiftPx * progress
            panelView.alpha = 1f - 0.2f * progress
        }

        override fun handleOnBackPressed() {
            resetVisualState()
            isEnabled = false
            onDismissed()
        }

        override fun handleOnBackCancelled() {
            panelView.animate()
                .scaleX(1f)
                .scaleY(1f)
                .translationX(0f)
                .alpha(1f)
                .setDuration(150L)
                .start()
        }

        private fun resetVisualState() {
            panelView.scaleX = 1f
            panelView.scaleY = 1f
            panelView.translationX = 0f
            panelView.alpha = 1f
        }
    }
}
```

### 3.2 `FragmentManager` 与 AndroidX Transition 协同条件

很多项目迁移到 `Fragment 1.7.0+` 后，发现 `FragmentManager` 并没有自动展示可跟手拖拽（Seekable）的预测性返回转场。问题通常出在**转场动画 API 版本不匹配**。

`FragmentManager` 内部已经向宿主 `Activity` 的 `OnBackPressedDispatcher` 注册了 `OnBackPressedCallback`，并且只在其自身回退栈非空（`backStackEntryCount > 0`）或存在子栈需要弹出时将 `isEnabled` 设为 `true`。但要让系统把“手指滑动进度”直接映射成上一个 Fragment 逐渐露出的跟手转场，必须同时满足三个条件：

1. **依赖版本达标**：`androidx.fragment:fragment-ktx` 需在 `1.7.0` 及以上，`androidx.transition:transition` 需在 `1.5.0` 及以上（如果使用 Navigation Component，则需 `2.8.0` 及以上）；
2. **使用支持 Seeking 的动画载体**：必须使用属性动画 `Animator`（通过 `setCustomAnimations` 配置 `res/animator/*.xml`）或 **AndroidX Transition**（`androidx.transition.Transition` 及 Material Motion 如 `MaterialSharedAxis`、`MaterialFadeThrough`），并且转场执行过程中需开启 `setReorderingAllowed(true)`；
3. **避开不支持预测进度的旧动画 API**：传统的补间动画 `android.view.animation.Animation`（`res/anim/*.xml`）以及系统框架包 `android.transition.Transition` 都不支持按进度反向寻址（Seeking），一旦混用，`FragmentManager` 只能退化为手势结束后再硬切播放动画。

::: info 注意自定义回调对 Fragment 栈的优先级影响
如果在 `Fragment` 内部通过 `requireActivity().onBackPressedDispatcher.addCallback(viewLifecycleOwner, ...)` 注册了自己的 `OnBackPressedCallback(true)`，按照后进先出原则，你的回调会排在 `FragmentManager` 内置回调的前面，从而接管并拦截 `FragmentManager` 的自动退栈预测动画。因此，只有在需要拦截退栈（如弹出“放弃编辑确认框”）时才应开启子 Fragment 回调，其余场景交给 `FragmentManager` 自身托管即可。
:::

### 3.3 `Dialog`、`BottomSheet` 与 `ComponentDialog` 拦截失效排查

在 `targetSdk 36` 的实际迁移中，最容易漏掉的雷区是各种弹窗。许多老代码会这样阻止用户通过返回键关闭一个不可取消的加载弹窗或表单弹窗：

```kotlin
// 隐患写法：targetSdk 36 且开启手势导航时，Dialog.onBackPressed() 不会被调用
val dialog = object : Dialog(context) {
    override fun onBackPressed() {
        // 期望拦截返回键提示“正在提交请稍候”，但 Android 16 上直接失效
        showToast("正在提交，请稍候")
    }
}
```

这里有两层机制很容易被忽略：

1. **独立的窗口与 Dispatcher**：`Dialog` 会通过 `WindowManager` 挂起一个独立的子窗口，它并不复用宿主 `Activity` 的 `View` 树，也拥有自己独立的平台 `OnBackInvokedDispatcher`。如果在 `Activity` 的 `OnBackPressedDispatcher` 上注册回调，当焦点在 `Dialog` 上时是收不到返回事件的；
2. **使用 `ComponentDialog` 替代原生 `Dialog`**：从 AndroidX Activity `1.5.0` 起，官方提供了 `ComponentDialog`（`AppCompatDialog` 与 Material 的 `BottomSheetDialog` 均已继承自它）。`ComponentDialog` 实现了 `OnBackPressedDispatcherOwner` 和 `LifecycleOwner`，内部的 `onBackPressedDispatcher` 会自动桥接到该弹窗独立窗口的 `OnBackInvokedDispatcher` 上。

正确的做法是继承或使用 `ComponentDialog`（或 `BottomSheetDialog` / `DialogFragment`），通过弹窗自身的 `onBackPressedDispatcher` 注册受状态控制的 `OnBackPressedCallback`：

```kotlin
class BlockingProgressDialog(context: Context) : ComponentDialog(context) {
    private var isSubmitting = true

    private val backCallback = object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
            if (isSubmitting) {
                Toast.makeText(context, "任务提交中，暂不可返回", Toast.LENGTH_SHORT).show()
            } else {
                isEnabled = false
                dismiss()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        onBackPressedDispatcher.addCallback(this, backCallback)
    }

    fun markCompleted() {
        isSubmitting = false
        backCallback.isEnabled = false
    }
}
```

另外需要注意 `DialogFragment`：虽然它由 `FragmentManager` 管理展示，但底层承载视图的依然是它创建的 `Dialog` 窗口。如果要在 `DialogFragment` 内部拦截返回动作，应当覆盖 `onCreateDialog()` 返回 `ComponentDialog`（或直接拿到 `(requireDialog() as ComponentDialog).onBackPressedDispatcher`），而不能注册到宿主 `Activity` 的 `onBackPressedDispatcher` 上，否则焦点在弹窗窗口时事件根本不会路由到 `Activity`。

### 3.4 Jetpack Compose 中的 `BackHandler` 与 `PredictiveBackHandler`

在 Jetpack Compose 中，`androidx.activity:activity-compose` 封装了两个专门对接 `LocalOnBackPressedDispatcherOwner` 的组合函数：

- `BackHandler(enabled: Boolean, onBack: () -> Unit)`：仅关心最终是否触发返回，适合简单的抽屉收起或提示关闭；底层同样通过 `OnBackPressedCallback` 桥接，因此只要 `enabled = true` 就会关闭系统级的回桌面预测动画；
- `PredictiveBackHandler(enabled: Boolean, onBack: suspend (Flow<BackEventCompat>) -> Unit)`：在手势开始时启动协程并把 `Flow<BackEventCompat>` 传入 `onBack` 挂起函数，允许组件以纯声明式的方式驱动跟手动画。

编写 `PredictiveBackHandler` 时，必须用 `try / catch (e: CancellationException)` 显式处理手势取消场景：当用户在中途撤销返回手势时，系统会取消收集 `progress` 流并抛出 `CancellationException`，若不捕获复原状态，UI 就会停留在半缩放或半透明的卡死状态：

```kotlin
@Composable
fun PredictiveDismissibleSheet(
    visible: Boolean,
    onDismiss: () -> Unit,
    content: @Composable () -> Unit
) {
    var swipeProgress by remember { mutableFloatStateOf(0f) }

    PredictiveBackHandler(enabled = visible) { progress: Flow<BackEventCompat> ->
        try {
            progress.collect { backEvent ->
                swipeProgress = backEvent.progress
            }
            // 流正常结束代表用户松手确认了返回手势
            swipeProgress = 0f
            onDismiss()
        } catch (e: CancellationException) {
            // 手势被取消，恢复初始视觉状态；注意若需要协程语义收尾，勿吞掉非手势取消异常
            swipeProgress = 0f
            throw e
        }
    }

    if (visible) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    val scale = 1f - 0.1f * swipeProgress
                    scaleX = scale
                    scaleY = scale
                    alpha = 1f - 0.25f * swipeProgress
                }
        ) {
            content()
        }
    }
}
```

::: warning 注意 `enabled` 参数与条件渲染的一致性
如果在页面中使用了 `if (showSheet) { PredictiveBackHandler(enabled = true) { ... } }`，一定要保证 `showSheet` 变为 `false` 时该组件确实离开组合树；更稳妥的做法是把状态直接绑定到 `enabled = showSheet` 上，避免因为动画退场期间组件仍驻留组合树而继续抢占底层 `OnBackPressedDispatcher` 队列头部。
:::

---

## 4. 线上迁移与回归验证清单

当团队准备将存量工程的 `targetSdk` 升级到 35/36，或者系统性治理手势返回兼容性时，建议按以下四步进行静态扫描与真机回归：

1. **静态清理遗留拦截入口**：
   在全工程代码库检索 `override fun onBackPressed`、`@Override public void onBackPressed` 以及 `KeyEvent.KEYCODE_BACK`。所有位于 `Activity`、`Fragment`、`Dialog` 和自定义 `View` 中的重写点，都必须迁移为 `OnBackPressedDispatcher` + `OnBackPressedCallback` 或 `ComponentDialog`；
2. **核查三方库与 Jetpack 最低版本**：
   确认 `androidx.activity`（建议 `>= 1.9.0`）、`androidx.fragment`（`>= 1.7.0`）、`androidx.transition`（`>= 1.5.0`）、`androidx.navigation`（`>= 2.8.0`）以及 Material Components / Compose 版本均已纳入预测性返回支持矩阵；检查三方弹窗、广告 SDK、网页容器是否私自调用了旧版 `onBackPressed` 或持有常驻返回拦截；
3. **审计根页面回调的 `isEnabled` 开关**：
   在首页及各个一级 Tab 页面，打开 Android 15/16 设备的手势导航，从屏幕边缘向内慢速滑动但不松手，观察是否能正常拉出系统回桌面缩放预览动画。如果窗口纹丝不动直到松手才响应，说明当前活跃的 `OnBackPressedDispatcher` 中仍有 `isEnabled == true` 的回调未释放；
4. **验证四条核心边界路径**：
   对每个接入 `PredictiveBackHandler` 或 `OnBackPressedCallback` 进度回调的页面，分别验证：**边缘滑入并松手确认**、**边缘滑入后反方向滑回取消**（重点检查控件缩放/透明度/位移是否完整复位、协程异常是否合理传播）、**弹窗叠加态下返回**（确认弹窗关闭后宿主页面状态不受污染）、以及**左侧与右侧双向边缘滑入**（确认 `swipeEdge` 方向计算对称正确）。

---

## 参考资料

- [Add support for the predictive back gesture | Android Developers](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture)
- [Provide custom back navigation | Android Developers](https://developer.android.com/guide/navigation/custom-back)
- [Behavior changes: Apps targeting Android 16 or higher | Android Developers](https://developer.android.com/about/versions/16/behavior-changes-16)
