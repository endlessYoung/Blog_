---
title: 'Compose 与 View 混排的生命周期对齐：ViewCompositionStrategy、视图池与 AndroidView 复用'
description: '拆解 ComposeView 嵌入 Fragment、RecyclerView 时的生命周期错位根因，对比 ViewCompositionStrategy 四种销毁策略与 PoolingContainer 机制，剖析 LazyColumn 中 AndroidView 的 onReset/onRelease 复用路径，并给出嵌套滚动、WindowInsets 与单测验证方案。'
categories: [Android]
tags: [android, Compose, Fragment, RecyclerView, UI, 性能优化]
created: 2026-12-17
---

# Compose 与 View 混排的生命周期对齐：ViewCompositionStrategy、视图池与 AndroidView 复用

在存量 Android 工程向 Jetpack Compose 渐进迁移的过程中，单页内同时存在传统 `View` 与 Compose 组合树几乎是常态：`Fragment` 的 XML 布局里嵌了一块 `ComposeView`，`RecyclerView` 的部分列表项已经改写成 Compose，或者 `LazyColumn` 里包着一个还没来得及重写的 `WebView`、`MapView` 或播放器视图。

这种混排模式在线上最常暴露两类隐蔽故障：

1. **状态莫名清空或泄漏**：`Fragment` 压入回退栈后返回，页面里的 `ComposeView` 内部 `remember` 状态（例如折叠态、列表滚动位置）被清空，或者在快速切换 `ViewPager2` 时触发已销毁视图的回调异常；
2. **滚动掉帧与跨项数据污染**：在 `RecyclerView` 里嵌 `ComposeView`，快速滑动时列表掉帧明显，甚至滑回来的卡片上残留了上一条数据的展开状态；反过来在 `LazyColumn` 里嵌 `AndroidView` 时，每次滑出屏幕再滑回都会重新走一遍 `factory` 创建重型原生视图。

两类问题的共同根源在于生命周期与复用模型的错位：**传统 View 体系按窗口挂载（Attach/Detach）与 `ViewHolder` 回收池管理对象生存期，而 Compose 运行时按 Slot Table 组合树与 `LifecycleOwner` 驱动 `Composition` 作用域。** 两者在跨界处如果没有显式对齐，就会出现过早销毁、过晚释放或复用串态。

---

## 1. `ComposeView` 的宿主边界：`ViewCompositionStrategy` 如何决定销毁时机

把 Compose 接入传统 View 树时，入口是 `ComposeView`（继承自 `AbstractComposeView`）。开发者通常只关心 `setContent { ... }`，却容易忽略一个事实：`Composition` 并不是在调用 `setContent` 的瞬间就会立刻随 View 一起释放，它的销毁完全取决于 `ViewCompositionStrategy` 对宿主事件的订阅规则。

### 1.1 `AbstractComposeView` 与 `WindowRecomposer` 的绑定链路

`ComposeView` 内部并不维护独立的渲染线程，而是依附于宿主窗口根部的 `Recomposer`。其创建与销毁遵循以下链路：

1. **延迟创建组合（`ensureCompositionCreated`）**：调用 `setContent` 只是把传入的 `@Composable` Lambda 缓存起来；当 `ComposeView` 执行 `onAttachedToWindow()`（或者开发者主动调用 `createComposition()`）时，才会真正通过 `WindowRecomposerPolicy` 向上查找根视图绑定的 `Recomposer` 和 `ViewTreeLifecycleOwner`，并构造 `WrappedComposition`。
2. **由策略接管销毁（`installFor`）**：在 `AbstractComposeView` 初始化阶段，系统会调用当前 `ViewCompositionStrategy` 的 `installFor(view: AbstractComposeView)` 方法，返回一个用于解绑监听的回调。一旦策略监测到触发条件满足，就会调用 `view.disposeComposition()` 释放组合树、取消与组合绑定的协程作用域（`rememberCoroutineScope`）并触发所有 `RememberObserver.onForgotten()`。

::: warning 在 `setContent` 之前配置策略
如果在 `Fragment` 或自定义容器里覆盖默认的 `ViewCompositionStrategy`，务必在调用 `setContent` 之前执行 `setViewCompositionStrategy(...)`。虽然之后调用也会卸载旧策略并安装新策略，但在组合已创建或附加状态下切换策略，容易错过先前的 `Attach` 或生命周期对齐时机。
:::

### 1.2 内置策略对比与选型边界

Compose UI（`androidx.compose.ui.platform`）内置了四种 `ViewCompositionStrategy`，它们对应截然不同的宿主语义：

![ViewCompositionStrategy 三种销毁策略对比](./assets/compose-view-interop/view-composition-strategy-lifecycle.jpg)

| 策略实现                                        | 触发 `disposeComposition()` 的条件                                                                                       | 适用宿主场景                                                            | 误用风险                                                                                                  |
| :---------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| `DisposeOnDetachedFromWindow`                   | `onViewDetachedFromWindow` 立即触发                                                                                      | 独立挂载、不会被移入回收池且无临时脱离窗口的普通 View                   | 在 `Fragment` 回退栈切换或 `RecyclerView` 滑出屏幕时过早销毁状态                                          |
| `DisposeOnDetachedFromWindowOrReleasedFromPool` | 非池化容器下 `Detach` 即销毁；位于 `PoolingContainer` 内时延后至 `onRelease()` 或容器整体 `Detach`（Compose 1.2 起默认） | `Activity` 内常规视图、`RecyclerView` / `ViewPager2` 列表项             | 在 `Fragment` 中若视图被临时脱离或与 `viewLifecycleOwner` 脱节时，销毁时机不如 View 生命周期确定          |
| `DisposeOnViewTreeLifecycleDestroyed`           | `ViewTreeLifecycleOwner` 进入 `ON_DESTROY` 状态时销毁                                                                    | `Fragment`、`Navigation` 回退栈页面、与 `viewLifecycleOwner` 绑定的视图 | 若放在非 `Fragment` 的长生命周期 `Activity` 根视图中，动态移除该 `ComposeView` 后不会随 `Detach` 立即释放 |
| `DisposeOnLifecycleDestroyed(lifecycleOwner)`   | 显式指定的 `LifecycleOwner` 触发 `ON_DESTROY`                                                                            | 生命周期跨越多轮窗口挂载的悬浮窗、`LifecycleService` 或共享视图         | 传错 `LifecycleOwner`（例如在 `Fragment` 中误传 `this` 而非 `viewLifecycleOwner`）会导致内存泄漏          |

### 1.3 `Fragment` 双生命周期下的状态丢失与泄漏陷阱

`Fragment` 与 `Activity` 最大的结构差异在于它同时拥有两套生命周期：**`Fragment` 实例生命周期**（从 `onCreate` 到 `onDestroy`）与 **`Fragment` 视图生命周期**（从 `onCreateView` 到 `onDestroyView`）。

当 `Fragment A` 通过 `Navigation` 或 `FragmentTransaction.replace()` 进入回退栈时，`Fragment A` 的实例依然存活在内存中，但它的根视图会被执行 `onDestroyView()` 并从窗口移除。这里存在两个常见错误写法：

1. **只靠默认策略处理复杂 `Fragment` 视图过渡**：在部分转场动画、`ViewPager2` 预加载页切换或动态 `removeView/addView` 期间，视图可能发生短暂的 `Detach` 而 `viewLifecycleOwner` 尚未销毁；如果使用了 `DisposeOnDetachedFromWindow`，组合树会在转场瞬间被提前销毁，导致 `remember` 状态意外归零。
2. **错误绑定 `Fragment` 自身生命周期**：在 `Fragment` 中若调用 `setViewCompositionStrategy(DisposeOnLifecycleDestroyed(this))`（传入 `Fragment` 自身而非 `viewLifecycleOwner`），当 `Fragment` 进入回退栈、`onDestroyView()` 已经把视图树销毁时，`Fragment` 的 `ON_DESTROY` 却迟迟不会触发，`WrappedComposition` 会继续持有已销毁的 `ComposeView` 及内部窗口引用，造成明确的内存泄漏。

在 `Fragment` 中托管 `ComposeView` 时，最稳妥的做法是显式绑定 `DisposeOnViewTreeLifecycleDestroyed`：

```kotlin
class OrderDetailFragment : Fragment() {

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        return ComposeView(requireContext()).apply {
            // 对齐 Fragment 的 viewLifecycleOwner：临时 detach 不销毁，onDestroyView 时确定释放
            setViewCompositionStrategy(
                ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed
            )
            setContent {
                OrderDetailScreen()
            }
        }
    }
}
```

对于用 XML 布局加载、通过 `ViewBinding` 拿到的 `<androidx.compose.ui.platform.ComposeView>`，同样应在 `onViewCreated` 设置 `setContent` 之前完成 `setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)`。同时需要把业务状态收敛到 `ViewModel` 或 `SavedStateHandle` 中，只把纯瞬态 UI 交互留在 `remember` 里，这样 `Fragment` 从回退栈重建视图时才能无缝恢复业务数据。

---

## 2. `RecyclerView` 中的 `ComposeView`：为什么不再每滑出屏幕就重建组合

在 Compose 1.2 之前，在 `RecyclerView` 的 `ViewHolder` 里直接嵌套 `ComposeView` 曾有一个著名的性能瓶颈：只要列表项滑出屏幕，`RecyclerView` 把它移入 `RecycledViewPool` 时会触发 `onDetachedFromWindow()`，旧版默认策略 `DisposeOnDetachedFromWindow` 会立刻销毁整个 `Composition`。等用户继续滑动、`ViewHolder` 从复用池里被捞出来重新 `onBindViewHolder` 时，Compose 不得不从零重建整棵 Slot Table。

### 2.1 `PoolingContainer` 协议如何拦截 `onDetachedFromWindow`

为了在不破坏原有 `Detach` 语义的前提下解决列表复用开销，AndroidX 引入了 `androidx.customview:customview-poolingcontainer` 协议库，并将 `DisposeOnDetachedFromWindowOrReleasedFromPool` 设为 `ComposeView` 的默认策略。

这套协议的协作方式非常克制：

1. **容器声明池化身份**：`RecyclerView`（1.3.0+）和 `ViewPager2` 在初始化时，会通过 `PoolingContainer.setPoolingContainer(this, true)` 在自身视图上打上 Tag 标记。
2. **子节点向父链探测**：当 `ComposeView` 收到 `onDetachedFromWindow()` 时，`DisposeOnDetachedFromWindowOrReleasedFromPool` 不会直接调用 `disposeComposition()`，而是调用 `isWithinPoolingContainer` 沿 `parent` 链向上检查是否存在池化容器：
   - 如果**不在**池化容器内，按普通视图处理，立即执行 `disposeComposition()`；
   - 如果**位于**池化容器内，则保留当前的 `Composition` 不动，仅等待池化容器通知释放。
3. **精准释放触发点**：当 `RecycledViewPool` 已满而丢弃多余的 `ViewHolder`、调用 `RecycledViewPool.clear()` / `setAdapter(null)`，或者 `RecyclerView` 自身从窗口 `Detach` 时，`RecyclerView` 会向目标子视图分发 `PoolingContainer.callPoolingContainerOnRelease(view)`，此时注册在 `ComposeView` 上的 `PoolingContainerListener.onRelease()` 才真正执行 `disposeComposition()`。

::: tip 在 `onCreateViewHolder` 预热组合与清理
在滚动性能敏感的长列表中，可以在 `ViewHolder` 创建 `ComposeView` 后主动调用 `composeView.createComposition()`（需确保在 Attached 或提供可解析上下文的环境中合理使用；若视图尚未 Attach，Compose 会在首次 Attach 时自动创建），避免在 `onBindViewHolder` 帧内叠加繁重的初始组合开销。
:::

### 2.2 保留组合后带来的 `ViewHolder` 状态串台陷阱

`PoolingContainer` 保住了 `Composition` 不被反复销毁，但也引入了一个极易被忽视的副作用：**既然 `Composition` 在复用池里一直活着，那么 `Composable` 内部没有显式重置的 `remember` 状态也会跟着 `ViewHolder` 一起“活到下一条数据”。**

看下面这段常见的误用代码：假设列表第 1 行的用户点开了“展开详情”开关，把 `ComposeView` 内部的 `var expanded by remember { mutableStateOf(false) }` 改成了 `true`。随后这条 `ViewHolder` 滑出屏幕进入复用池，再滑回来绑定第 18 行数据时，`expanded` 依然是 `true`：

```kotlin
// 反例：ViewHolder 复用时 ComposeView 保留了旧条目的 remember 状态
class FeedComposeViewHolder(
    private val composeView: ComposeView
) : RecyclerView.ViewHolder(composeView) {

    private var itemState by mutableStateOf<FeedItem?>(null)

    init {
        composeView.setContent {
            val item = itemState ?: return@setContent
            // 危险：没有以 item.id 隔离作用域，复用时 expanded 会串给下一条数据
            var expanded by remember { mutableStateOf(false) }
            FeedCard(
                item = item,
                expanded = expanded,
                onToggle = { expanded = !expanded }
            )
        }
    }

    fun bind(item: FeedItem) {
        itemState = item
    }
}
```

解决这个问题有两条正交路径，工程上应按状态性质区分使用：

- **路径 A（局部临时 UI 态）**：在 `setContent` 内用 `key(item.id) { ... }` 包裹带有 `remember` 的子树。当 `ViewHolder` 绑定新的 `item.id` 时，Compose 运行时会识别出 `key` 发生变更，自动丢弃旧的 `remember` Slot 并为新条目重新初始化局部状态，同时整个 `WrappedComposition` 依然无需销毁重建。
- **路径 B（业务持久态）**：像点赞、折叠态这类切出屏幕再滑回仍需保持的状态，应当彻底上提（State Hoisting）到 `Adapter` 或 `ViewModel` 的映射表中，通过 `onToggle(item.id)` 更新数据源，`ViewHolder` 只做无状态渲染。

```kotlin
// 推荐：ViewHolder 保持组合复用，用 key(item.id) 隔离局部 remember，业务态上提至外部
class FeedComposeViewHolder(
    private val composeView: ComposeView,
    private val onToggleExpand: (String) -> Unit
) : RecyclerView.ViewHolder(composeView) {

    private var uiModel by mutableStateOf<FeedUiModel?>(null)

    init {
        composeView.setContent {
            val model = uiModel ?: return@setContent
            key(model.id) {
                // 仅用于纯动画/局部瞬态的状态，随 model.id 切换安全重置
                var showTooltip by remember { mutableStateOf(false) }
                FeedCard(
                    model = model,
                    showTooltip = showTooltip,
                    onToggleExpand = { onToggleExpand(model.id) },
                    onLongPress = { showTooltip = true }
                )
            }
        }
    }

    fun bind(model: FeedUiModel) {
        uiModel = model
    }
}
```

---

## 3. `LazyColumn` 中的 `AndroidView`：用 `onReset` 与 `onRelease` 接入 Slot 复用池

把问题反过来：当页面主体已经是 Compose 的 `LazyColumn` 或 `HorizontalPager`，列表项里需要嵌入一个重型传统 View（如播放器 `PlayerView`、图表控件 `MPAndroidChart` 或富文本 `WebView`）时，性能瓶颈就会转移到 `AndroidView` 的销毁与重建上。

### 3.1 为什么不传 `onReset` 会导致重型原生视图反复重建

在 Compose UI 中，`AndroidView` 会创建一个名为 `AndroidViewHolder`（具体子类为 `ViewFactoryHolder`）的包装视图节点，并将其作为 `LayoutNode` 插入组合树。底层通过 `ComposeNodeLifecycleCallback` 响应运行时发出的三个生命周期钩子：`onDeactivate()`、`onReuse()` 与 `onRelease()`。

这两个重载版本在运行时的路径截然不同：

![LazyColumn 中 AndroidView 的复用与销毁路径](./assets/compose-view-interop/android-view-reuse-lifecycle.jpg)

1. **三参数基础重载 `AndroidView(factory, modifier, update)`（Compose UI 1.4 之前唯一形态）**：
   内部走的是不可复用的普通节点路径。只要 `LazyColumn` 的某个 Item 滑出可视区与预加载缓冲区，该组合节点退出活跃树时就会直接触发 `onRelease()`，`AndroidViewHolder` 释放目标 `View` 引用。等到用户回滑、新 Item 进入可视区时，即使 `contentType` 完全一致，`factory(context)` 还是会被重新执行一遍，带来整套 XML inflate、构造渲染上下文或引擎初始化的卡顿开销。
2. **五参数复用重载 `AndroidView(factory, modifier, onReset, onRelease, update)`（Compose UI 1.4+ 引入）**：
   一旦传入了非空的 `onReset` 回调，`AndroidView` 会切换为 `ReusableComposeNode` 挂载模式。当 Item 滑出 `LazyColumn` 可视区并进入 `SubcomposeLayout` 的 Slot 复用池（`SubcomposeSlotReusePolicy`）时：
   - 运行时触发 `onDeactivate()`，紧接着调用开发者传入的 `onReset(view)`；
   - `AndroidViewHolder` 连同已经实例化好的 `View` 对象会一起留在复用池中，不会被销毁；
   - 当同 `contentType` 的新 Item 滑入并命中该池化 Slot 时，运行时触发 `onReuse()`，跳过 `factory`，直接调用 `update(view)` 绑定新数据。

### 3.2 `onReset`、`onRelease` 与 `update` 的职责切分及反模式

接入 `onReset` 复用并不只是“多传一个空 Lambda”，如果清理不到位，反而会把旧条目的数据、监听器和播放状态带到下一屏。工程上需要严格划分四个回调的边界：

```kotlin
@Composable
fun VideoFeedList(
    videos: List<VideoItem>,
    modifier: Modifier = Modifier
) {
    LazyColumn(modifier = modifier) {
        items(
            items = videos,
            key = { it.id },
            // 必须显式标注 contentType，否则 LazyColumn 无法区分可复用的原生视图槽位
            contentType = { "video_player_card" }
        ) { item ->
            AndroidView(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp),
                factory = { context ->
                    // 仅负责创建空壳 View 与一次性初始化，禁止在此捕获外部可变业务状态
                    VideoPlayerView(context).apply {
                        setResizeMode(AspectRatioMode.FIT)
                    }
                },
                onReset = { view ->
                    // 节点进入复用池前触发：剥离与上一条数据相关的瞬态状态与回调
                    view.stopPlayback()
                    view.clearThumbnail()
                    view.setOnPlaybackErrorListener(null)
                    view.tag = null
                },
                onRelease = { view ->
                    // 节点彻底移出组合（如退出页面、复用池上限淘汰）时触发：释放底层重资源
                    view.releaseDecoderAndSurface()
                },
                update = { view ->
                    // 仅在绑定新数据或关联 Snapshot 状态变化时执行，务必保证幂等
                    view.setOnPlaybackErrorListener { error ->
                        reportPlayerError(item.id, error)
                    }
                    if (view.tag != item.mediaUrl) {
                        view.tag = item.mediaUrl
                        view.bindMedia(item.mediaUrl, item.coverUrl)
                    }
                }
            )
        }
    }
}
```

写 `AndroidView` 复用逻辑时，有三个高频坑点需要逐一避开：

1. **禁止在 `factory` 外部用 `remember` 缓存 `View`**：`ReusableComposeNode` 已经由 `SubcomposeLayout` 复用池负责管理 `AndroidViewHolder` 的实例分配。如果自己再套一层 `remember`，不仅破坏池化多实例调度，还可能在并发重组或快速滑动时把同一个 `View` 同时挂到两个父节点上，直接抛出 `The specified child already has a parent`。
2. **`update` 内部隐式订阅 Snapshot 状态**：Compose 的 `AndroidViewHolder` 会在 `SnapshotStateObserver` 作用域内执行 `update(view)`。只要你在 `update` Lambda 里读取了某个高频变化的 `State`（例如播放进度条的 `progress` 或倒计时秒数），每一次状态变化都会重新触发整块 `update` 回调。对于无需全量重绑的昂贵操作（如 `webView.loadUrl(...)`、`player.setMediaItem(...)`），一定要用 `view.tag` 或业务字段比对做好幂等拦截，或者把高频变化的属性拆到独立逻辑中更新。
3. **区分 `onReset` 与 `onRelease` 的资源粒度**：`onReset` 里不能销毁 `ExoPlayer` 核心实例或调用 `WebView.destroy()`，否则下次 `onReuse` 时 View 已经处于不可用状态；但必须清除滚动位置、输入框光标/TextWatcher、图片加载请求与事件监听器。只有 `onRelease` 才是最终的销毁兜底。

---

## 4. 跨边界交互陷阱：嵌套滚动、`WindowInsets` 与焦点同步

生命周期与复用对齐之后，混排页面在真机交互上还剩三类经典边界问题：手势滚不动、状态栏间距被吞掉、软键盘关闭后焦点残留。

### 4.1 双向嵌套滚动的桥接条件

Android View 体系的嵌套滚动依赖 `NestedScrollingParent3` / `NestedScrollingChild3` 接口，而 Compose 使用 `NestedScrollConnection` / `NestedScrollDispatcher` 体系。两者默认并不互通，需要按嵌套方向分别配置：

1. **View 父容器 + Compose 子列表**（例如外层是 `CoordinatorLayout` + 可折叠 `AppBarLayout`，或者 `BottomSheetDialogFragment` 里放了一个 `ComposeView` 包裹的 `LazyColumn`）：
   如果不做桥接，手指滑到 `LazyColumn` 顶部时 `AppBarLayout` 不会折叠，或者 `BottomSheet` 无法联动拖拽收起。解决办法是在可滚动的 Composable 上挂接 `rememberNestedScrollInteropConnection()`：

```kotlin
LazyColumn(
    modifier = Modifier
        .fillMaxSize()
        .nestedScroll(rememberNestedScrollInteropConnection())
) {
    items(50) { index ->
        ListRow(index)
    }
}
```

`rememberNestedScrollInteropConnection()` 会自动通过 `LocalView.current` 定位宿主 `ComposeView`，把 Compose 消耗前后的滚动增量与 Fling 速度按 `NestedScrollingParent3` 协议向上转发给父 View 容器。

2. **Compose 父容器 + View 子列表**（例如外层是 Compose 的 `LazyColumn` 或 `ModalBottomSheet`，内部通过 `AndroidView` 嵌入了一个 `RecyclerView` 或 `NestedScrollView`）：
   在源码层面，`AndroidViewHolder` 本身已经实现了 `NestedScrollingParent3`，并内置了 `NestedScrollDispatcher` 向外层 Compose 父容器转发偏移量。但这里有一个前提：**被包裹的 Android 子 View 自身必须实现 `NestedScrollingChild`（如 `RecyclerView`、`NestedScrollView`），且 `isNestedScrollingEnabled` 为 `true`**。如果是原生 `ListView`、`ScrollView` 或未开启嵌套滚动的普通 `WebView`，由于它们不向 `NestedScrollingParent3` 分发滚动事件，依然无法联动外层 Compose 容器。同时，外层 Compose 容器也需配合 `rememberNestedScrollInteropConnection()` 来消费与衔接跨边界的 Fling 事件。

### 4.2 `WindowInsets` 重复消费与 `consumeWindowInsets`

在 Android 15/16 强制开启 Edge-to-Edge 后，混排页面的另一大高频故障是“某一半页面拿不到状态栏或键盘高度”。

原因在于 `AbstractComposeView`（即 `ComposeView` 的父类）的默认行为：**在默认配置下，每个 `ComposeView` 会在 `WindowInsetsCompat` 层级主动消费（consume）掉所有传入的 `WindowInsets`（`consumeWindowInsets = true`）**，防止同一个窗口里的 Insets 被既有的 Compose 树和外层 View 重复叠加 padding。

当一个 Activity 或 Fragment 中存在多个并列的 `ComposeView`，或者 `ComposeView` 与传统 View（如底部的 `BottomNavigationView`、输入框）处于同一套 Insets 分发链路时，排在前面的 `ComposeView` 把 Insets 消费清空后，后续兄弟视图或嵌套子视图就拿不到系统栏或 IME 高度了。此时应当在首次组合前显式放行：

```kotlin
val headerComposeView = binding.headerComposeView.apply {
    // 禁止该 ComposeView 在 View 树层面吞掉所有 WindowInsets
    consumeWindowInsets = false
    setViewCompositionStrategy(
        ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed
    )
    setContent {
        HeaderContent()
    }
}
```

### 4.3 `AndroidView` 内 `EditText` 的焦点与软键盘脱节

在 Compose 页面中通过 `AndroidView` 嵌入原生 `EditText` 或带输入框的 `WebView` 时，经常出现调用 Compose `focusManager.clearFocus()` 后，原生输入框的光标还在闪烁、软键盘也没收起，或者列表 Item 滑出屏幕进入 `onReset` 后键盘仍然悬在半空。

这是因为软键盘（IME）的输入连接（`InputConnection`）绑定在底层的 `View` 窗口焦点上，Compose 的虚拟焦点树与原生 `View.clearFocus()` 在节点进入复用池或被快速移除时并不总是同步释放。因此在 `onReset` 以及宿主 Composable 的 `DisposableEffect` 退出清理中，若原生视图持有焦点，应主动触发一次平台层的清理：

```kotlin
AndroidView(
    factory = { context -> AppCompatEditText(context) },
    onReset = { editText ->
        if (editText.hasFocus()) {
            editText.clearFocus()
        }
        editText.setText("")
    },
    update = { editText ->
        // 绑定最新文本与校验状态
    }
)
```

---

## 5. 可复现的自动化验证方案

生命周期策略与节点复用是否生效，不能只靠肉眼滑动页面验证。借助 `createAndroidComposeRule<ComponentActivity>()`（可运行在 JVM Robolectric 或 Instrumentation 测试中），我们可以直接对 `ComposeView` 策略释放时机以及 `AndroidView` 的 `factory / onReset / onRelease` 调用次数做确定性断言。

下面的测试用例验证了两个核心行为：一是开启 `onReset` 后，节点在复用池切换（使用 `ReusableContent` 或 `LazyColumn` 滚出可视区）时不会重复触发 `factory`；二是 `ComposeView` 挂入宿主窗口中的 `PoolingContainer` 后，脱离父容器不会提前触发 `DisposableEffect.onDispose`，直到调用 `callPoolingContainerOnRelease()` 才释放：

```kotlin
@RunWith(AndroidJUnit4::class)
class ComposeViewInteropContractTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun androidView_withOnReset_reusesInstanceAcrossContentUpdates() {
        var factoryCount = 0
        var resetCount = 0
        var releaseCount = 0
        var updateCount = 0
        var reuseKey by mutableIntStateOf(1)

        composeRule.setContent {
            // 模拟 LazyColumn 复用池对同类型节点的槽位复用
            ReusableContent(key = reuseKey) {
                AndroidView(
                    factory = { context ->
                        factoryCount++
                        TextView(context)
                    },
                    onReset = { view ->
                        resetCount++
                        view.text = ""
                    },
                    onRelease = {
                        releaseCount++
                    },
                    update = { view ->
                        updateCount++
                        view.text = "Item #$reuseKey"
                    }
                )
            }
        }

        composeRule.runOnIdle {
            assertEquals(1, factoryCount)
            assertEquals(0, resetCount)
            assertEquals(0, releaseCount)
            assertEquals(1, updateCount)
        }

        // 触发复用键变化，验证跳过 factory、走 onReset + update 复用路径
        reuseKey = 2
        composeRule.runOnIdle {
            assertEquals(1, factoryCount)
            assertEquals(1, resetCount)
            assertEquals(0, releaseCount)
            assertEquals(2, updateCount)
        }
    }

    @Test
    fun composeView_insidePoolingContainer_disposesOnlyOnPoolRelease() {
        var disposedCount = 0
        lateinit var parentPool: FrameLayout
        lateinit var composeView: ComposeView

        composeRule.activityRule.scenario.onActivity { activity ->
            parentPool = FrameLayout(activity).apply {
                PoolingContainer.setPoolingContainer(this, true)
            }
            composeView = ComposeView(activity).apply {
                // 默认策略即为 DisposeOnDetachedFromWindowOrReleasedFromPool
                setContent {
                    DisposableEffect(Unit) {
                        onDispose { disposedCount++ }
                    }
                }
            }
            parentPool.addView(composeView)
            activity.setContentView(parentPool)
        }

        composeRule.runOnIdle {
            assertEquals(0, disposedCount)
        }

        // 模拟 ViewHolder 滑出屏幕脱离窗口，此时因处于 PoolingContainer 内，Composition 应保持存活
        composeRule.activityRule.scenario.onActivity {
            parentPool.removeView(composeView)
        }
        composeRule.runOnIdle {
            assertEquals(0, disposedCount)
        }

        // 模拟 RecycledViewPool 淘汰或清理，显式通知释放池化资源
        composeRule.activityRule.scenario.onActivity {
            PoolingContainer.callPoolingContainerOnRelease(composeView)
        }
        composeRule.runOnIdle {
            assertEquals(1, disposedCount)
        }
    }
}
```

::: info 在真实 `Fragment` 场景下补充测试
若要验证 `DisposeOnViewTreeLifecycleDestroyed` 在回退栈中的表现，建议配合 `FragmentScenario` 执行 `moveToState(Lifecycle.State.CREATED)` 或通过 `FragmentTransaction.replace().addToBackStack(null)` 触发 `onDestroyView()`，并断言 `DisposableEffect` 的 `onDispose` 回调计数精确为 `1`。
:::

---

## 参考资料

1. [Android Developers - Interoperability APIs (ComposeView & ViewCompositionStrategy)](https://developer.android.com/develop/ui/compose/migrate/interoperability-apis/compose-in-views)
2. [Android Developers - Using Views in Compose (AndroidView reuse with onReset & onRelease)](https://developer.android.com/develop/ui/compose/migrate/interoperability-apis/views-in-compose)
3. [Android Developers - PoolingContainer (androidx.customview.poolingcontainer)](https://developer.android.com/reference/kotlin/androidx/customview/poolingcontainer/package-summary)
4. [Android Developers - Nested scrolling interoperability in Jetpack Compose](https://developer.android.com/develop/ui/compose/touch-input/pointer-input/scroll#nested-scrolling-interop)
5. [AOSP Compose UI - ComposeNodeLifecycleCallback API Reference](https://developer.android.com/reference/kotlin/androidx/compose/runtime/ComposeNodeLifecycleCallback)
