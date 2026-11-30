---
title: 'Android 生命周期与 Flow 协同：repeatOnLifecycle、WhileSubscribed 与一次性事件防丢实战'
description: '解析 Android 生命周期与 Kotlin Flow 协同中的后台资源泄漏与事件丢失问题，涵盖 launchWhenStarted 弃用原因、repeatOnLifecycle 状态机、WhileSubscribed(5000) 防抖机制、Channel 一次性事件投递及 Turbine 单测。'
categories: [Android]
tags: [android, kotlin, Flow, ViewModel, Channel, Compose, Fragment]
created: 2026-11-30
---

# Android 生命周期与 Flow 协同：repeatOnLifecycle、WhileSubscribed 与一次性事件防丢实战

把 `LiveData` 替换成 Kotlin `Flow` 之后，工程里经常出现两类线上问题：一类是页面退到后台后，定位监听、WebSocket 或传感器采集仍在持续回调，电量和流量异常上涨；另一类是把 Toast、弹窗或路由跳转放进 `SharedFlow(replay = 0)` 后，用户在接口请求返回前恰好切到后台或旋转了屏幕，回到前台时提示和跳转直接消失。

这些问题并不是 `Flow` 本身有缺陷，而是因为 `Flow` 作为 Kotlin 协程原语，本身不知道 Android 的 `ON_START`、`ON_STOP` 与 Fragment 视图生命周期边界。要把数据流安全地接到 UI 上，需要同时理清下游收集器的生命周期控制、上游冷流转热流的共享窗口，以及一次性 UI 事件的缓冲与消费模型。

---

## 1. 为什么直接 collect 和 launchWhenStarted 都会出问题

在 View 体系或早期协程迁移代码里，最常见的两种收集写法分别是直接用 `lifecycleScope.launch` 收集，以及调用 `lifecycleScope.launchWhenStarted`。这两种写法在不同阶段都会留下隐患。

### 1.1 `lifecycleScope.launch` 直接收集的后台泄漏与耗电

先看一段在 `Activity` 中收集位置流或实时行情流的写法：

```kotlin
// 隐患写法：退到后台后上游流不会停止
class TrackingActivity : AppCompatActivity() {
    private val viewModel: TrackingViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        lifecycleScope.launch {
            viewModel.locationFlow.collect { location ->
                updateMapMarker(location)
            }
        }
    }
}
```

`lifecycleScope` 底层绑定的 `Job` 只有在宿主进入 `Lifecycle.State.DESTROYED`（即 `ON_DESTROY`）时才会被 `LifecycleController` 取消。当用户按 Home 键把应用切到后台、或者锁屏时，`Activity` 只会走到 `ON_STOP`，`lifecycleScope` 依然处于活跃状态。

如果 `locationFlow` 是一个封装了 `LocationManager` 或传感器回调的冷流（`callbackFlow`），下游的 `collect` 协程没有被取消，上游的 `awaitClose` 就不会触发。结果是应用在后台继续占用定位硬件并高频唤醒 CPU，同时下游还在对不可见的视图树执行 UI 更新。

### 1.2 `launchWhenStarted` 的暂停假象与弃用原因

为了解决后台更新 UI 的问题，`lifecycle-runtime-ktx` 早期提供了 `launchWhenCreated`、`launchWhenStarted` 和 `launchWhenResumed`。但从 2.6.0 版本开始，这三个 API 已经全部被标记为 `@Deprecated`。

原因在于它们底层使用的是 `PausingDispatcher` 与 `DispatchQueue`，实现的是**挂起调度器而非取消协程**：

```mermaid
flowchart LR
    A["Activity 进入 ON_STOP"] --> B["LifecycleController 标记 DispatchQueue 为 paused"]
    B --> C["PausingDispatcher.isDispatchNeeded 返回 true"]
    C --> D["下游 collect 的恢复回调被压入队列等待"]
    D --> E["上游 callbackFlow / channelFlow 协程仍处于 Active"]
    E --> F["回调监听未注销, 缓冲区持续堆积数据"]
```

当页面低于 `STARTED` 状态时，`PausingDispatcher` 只是把下游协程恢复后要执行的任务放进队列暂停，**上游生产者协程既没有收到 `CancellationException`，也不会执行 `finally` 或 `awaitClose` 释放资源**。如果上游是带缓冲的 `Channel` 或高频数据流，后台期间积压的事件还会在页面回到前台的瞬间集中爆发；如果上游是冷流，硬件监听或网络连接在后台其实一直挂着。

::: warning 不要用 launchWhenStarted 替代 repeatOnLifecycle
虽然 `launchWhenStarted` 表面上阻止了后台期间执行 `collect { ... }` 代码块里的 UI 操作，但它无法让上游冷流停止生产。新代码和存量重构都应统一迁移到 `repeatOnLifecycle` 或 `collectAsStateWithLifecycle`。
:::

---

## 2. `repeatOnLifecycle` 与 Fragment `viewLifecycleOwner` 机制

要让上游数据流在页面可见时启动、不可见时彻底取消并释放资源，需要在 `STARTED` 与 `STOPPED` 边界上重建与销毁收集协程。

### 2.1 `repeatOnLifecycle` 的启动—取消循环状态机

`Lifecycle.repeatOnLifecycle(state)` 的内部结构并不复杂：它注册了一个 `LifecycleEventObserver`，并在目标生命周期到达与离开时反复启动和取消子协程。

以最常用的 `Lifecycle.State.STARTED` 为例，它的核心事件流转如下：

1. 当前 `Lifecycle` 至少达到 `STARTED`（收到 `ON_START` 事件）时，内部通过传入的 `CoroutineScope` 启动一个新的子协程执行传入的 `block`。
2. 当 `Lifecycle` 跌破 `STARTED`（收到 `ON_STOP` 事件）时，立刻调用 `launchedJob?.cancel()` 并等待其结束，将 `launchedJob` 置空。上游 `Flow` 在此时收到取消信号，触发 `catch`（非取消异常除外）、`onCompletion` 以及 `callbackFlow.awaitClose`。
3. 用户再次回到该页面（再次收到 `ON_START`）时，重新启动一个新的子协程执行 `block`，再次对上游 `Flow` 发起订阅。
4. 直到宿主进入 `ON_DESTROY`，状态机移除监听并恢复外部挂起中的 `repeatOnLifecycle` 调用。

使用 `repeatOnLifecycle` 时有两个必须注意的写错点：

```kotlin
// 错误写法：repeatOnLifecycle 会挂起直到 ON_DESTROY，第二个收集块永远执行不到
lifecycleScope.launch {
    repeatOnLifecycle(Lifecycle.State.STARTED) {
        viewModel.uiState.collect { renderState(it) }
    }
    repeatOnLifecycle(Lifecycle.State.STARTED) {
        viewModel.events.collect { handleEvent(it) }
    }
}

// 正确写法：在同一个 repeatOnLifecycle 块内用 launch 并发收集多个流
lifecycleScope.launch {
    repeatOnLifecycle(Lifecycle.State.STARTED) {
        launch { viewModel.uiState.collect { renderState(it) } }
        launch { viewModel.events.collect { handleEvent(it) } }
    }
}
```

因为 `repeatOnLifecycle` 本身是一个会一直挂起到 `Lifecycle.State.DESTROYED` 才返回的挂起函数，在它之后写的顺序代码要等到页面销毁时才会运行。如果确实只需要收集一条流，可以直接使用 `Flow.flowWithLifecycle(lifecycle, Lifecycle.State.STARTED)` 链式操作符，它内部就是对单条流做了一次 `callbackFlow` + `repeatOnLifecycle` 封装。

### 2.2 Fragment 中为什么必须用 `viewLifecycleOwner`

在 `Activity` 里，`this` 就是唯一的 `LifecycleOwner`；但在 `Fragment` 中同时存在两套生命周期：`Fragment` 实例自身的 `lifecycle`（从 `onCreate` 到 `onDestroy`）和视图树的 `viewLifecycleOwner.lifecycle`（从 `onCreateView` 到 `onDestroyView`）。

当 Fragment A 通过 `FragmentTransaction.replace()` 跳转到 Fragment B 并加入返回栈时，Fragment A 会回调 `onDestroyView()` 销毁视图，但实例本身停留在 `CREATED` 状态，并没有执行 `onDestroy()`。如果收集协程错误地绑定在 Fragment 自身的 `lifecycleScope` 上，就会触发两类常见故障：

- **重复注册收集器**：每次从返回栈退回 Fragment A，都会重新回调 `onViewCreated()`。如果之前在 `onViewCreated()` 里写的是 `lifecycleScope.launch { viewLifecycleOwner.repeatOnLifecycle(...) }` 或直接 `lifecycleScope.launch { flow.collect(...) }`，旧协程并不会随着 `onDestroyView()` 销毁；多次往返后，同一个页面上会同时挂着多个存活的收集协程，造成逻辑重复执行。
- **访问已销毁视图崩溃**：如果 `repeatOnLifecycle` 绑定的是 Fragment 自身的 `lifecycle` 而不是 `viewLifecycleOwner.lifecycle`，在视图已经销毁或尚未初始化的窗口期收到状态变更时，访问 ViewBinding 引用会直接抛出 `IllegalStateException` 或 `NullPointerException`。

在 Fragment 中，作用域和状态机都必须指向 `viewLifecycleOwner`：

```kotlin
class OrderDetailFragment : Fragment(R.layout.fragment_order_detail) {
    private val viewModel: OrderDetailViewModel by viewModels()

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch {
                    viewModel.uiState.collect { state -> bindState(state) }
                }
                launch {
                    viewModel.uiEffects.collect { effect -> handleEffect(effect) }
                }
            }
        }
    }
}
```

当 Fragment A 被替换入栈、进入 `onDestroyView` 时，`viewLifecycleOwner.lifecycleScope` 会被彻底取消；等用户按返回键重建视图重新走到 `onViewCreated` 时，再重新建立唯一一份收集关系，不会残留旧协程。

### 2.3 Jetpack Compose 中的 `collectAsStateWithLifecycle`

在 Jetpack Compose 中，很多项目最初使用的是 `androidx.compose.runtime` 自带的 `collectAsState()`。`collectAsState()` 内部基于 `LaunchedEffect` 运行，只跟随组合（Composition）的进入和退出而启停：当用户按 Home 键切到后台时，Compose 节点并未离开组合树，`collectAsState()` 依然保持对上游 `Flow` 的订阅。

引入 `androidx.lifecycle:lifecycle-runtime-compose` 后，应当改用 `collectAsStateWithLifecycle()`：

```kotlin
@Composable
fun OrderDetailRoute(
    viewModel: OrderDetailViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    OrderDetailScreen(state = uiState)
}
```

`collectAsStateWithLifecycle` 默认参数为 `minActiveState = Lifecycle.State.STARTED`、`lifecycleOwner = LocalLifecycleOwner.current`、`context = EmptyCoroutineContext`。它底层同样调用 `lifecycle.repeatOnLifecycle(minActiveState)`，在页面退到后台（`ON_STOP`）时取消对上游的收集，回到前台（`ON_START`）时重新订阅。对于非 `StateFlow` 的普通 `Flow<T>`，由于没有 `.value` 同步初始值，调用时需要显式传入 `initialValue`。

::: tip 多平台与测试时的 Dispatcher 传递
如果上游状态更新全部发生在非主线程，且希望减少切换到主线程队列带来的微弱延迟，或者在受限的 Compose 测试环境中需要同步调度，可以按需传入 `context = Dispatchers.Main.immediate`；不过对于常规 `StateFlow` 状态渲染，使用默认的 `EmptyCoroutineContext` 即可与 `LaunchedEffect` 保持一致的主线程安全语义。
:::

---

## 3. `SharingStarted.WhileSubscribed(5000)` 的防抖原理与冷热流衔接

当 UI 层用 `repeatOnLifecycle(STARTED)` 在 `ON_STOP` 时果断取消了收集，上游数据源就会面临一个直接问题：**屏幕旋转或深浅色模式切换时，`Activity` 会经历一次快速的 `ON_STOP -> ON_DESTROY -> ON_CREATE -> ON_START` 重建流程。如果上游每次看到收集器归零就立刻断开数据库查询或网络订阅，旋转一下屏幕岂不是要重新请求一次接口？**

这就是 `ViewModel` 层使用 `stateIn` 时配置 `SharingStarted.WhileSubscribed(5000)` 的原因。

### 3.1 `Eagerly`、`Lazily` 与 `WhileSubscribed` 的资源模型对比

`Flow.stateIn(scope, started, initialValue)` 会启动一个位于 `scope`（通常是 `viewModelScope`）中的共享协程来收集上游冷流，并把最新结果缓存在一个 `StateFlow` 中暴露给 UI。三种常见 `SharingStarted` 策略的生命周期表现差异如下：

| 启动策略                                            | 何时启动上游流            | 最后一个收集器取消后                              | 典型适用场景                                         |
| :-------------------------------------------------- | :------------------------ | :------------------------------------------------ | :--------------------------------------------------- |
| `SharingStarted.Eagerly`                            | 调用 `stateIn` 时立即启动 | 永远不停止，直到 `viewModelScope` 销毁            | 无论页面是否展示都必须立刻拉取并常驻的数据           |
| `SharingStarted.Lazily`                             | 首个收集器出现时启动      | 永远不停止，直到 `viewModelScope` 销毁            | 懒加载一次后贯穿整个 `ViewModel` 生命周期的静态配置  |
| `SharingStarted.WhileSubscribed(stopTimeoutMillis)` | 首个收集器出现时启动      | 等待 `stopTimeoutMillis` 后若仍无收集器则停止上游 | 绑定数据库实时观察、定位、WebSocket 或常规页面状态流 |

### 3.2 为什么官方推荐 `5000ms` 超时窗口

`SharingStarted.WhileSubscribed(stopTimeoutMillis = 5_000)` 内部依赖 `MutableSharedFlow.subscriptionCount`（当前活跃订阅者数量）驱动状态转移。当订阅者数量变化时，它的决策时间线如下图所示：

```mermaid
sequenceDiagram
    participant UI as Activity / Fragment
    participant WS as WhileSubscribed(5000)
    participant Up as 上游冷流 (Room / Repo)

    UI->>WS: ON_START 开始 collect (count: 0 -> 1)
    WS->>Up: 启动上游收集协程
    Note over UI,Up: 场景 A：屏幕旋转 / 配置变更 (耗时约 200ms)
    UI->>WS: ON_STOP 取消 collect (count: 1 -> 0)
    WS->>WS: 启动 5000ms 延迟计时器，暂不取消上游
    UI->>WS: 新实例 ON_START 重新 collect (count: 0 -> 1)
    WS->>WS: 取消 5000ms 计时器，保持上游不断开
    Note over UI,Up: 场景 B：用户按 Home 退到后台 (> 5000ms)
    UI->>WS: ON_STOP 取消 collect (count: 1 -> 0)
    WS->>WS: 5000ms 到期，count 仍为 0
    WS->>Up: 取消上游流，释放监听与资源
```

这个设计同时兼顾了两个相互冲突的工程需求：

1. **抗配置变更抖动**：设备旋转、折叠屏展开合拢或系统深浅色切换时，旧界面销毁与新界面重建通常在几百毫秒内完成，`5000ms` 足够覆盖绝大多数低端机上的重建耗时（同时也对齐了系统界定应用前台切换/ANR 的常见时间阈值参考），因此上游冷流不会因为一次旋转而被迫中断重连。
2. **后台资源回收**：如果用户切去回消息或锁屏超过 5 秒，上游冷流会被正常取消，停止数据库监听或长连接心跳。

另外需要注意第二个默认参数 `replayExpirationMillis`，它的默认值是 `Long.MAX_VALUE`。这意味着即使 5 秒后上游流被停止了，`StateFlow` 里缓存的最后一次状态值**不会被重置回 `initialValue`**。用户几分钟后切回页面时，界面能立刻展示上一次的有效数据，与此同时 `WhileSubscribed` 重新拉起上游流做静默刷新，避免了“切回后台界面先闪一下 Loading 骨架屏”的割裂体验。

### 3.3 高频坑点：在函数里调用 `stateIn` 与状态相等性陷阱

实际代码审查中，围绕 `stateIn` 最容易写出两类隐蔽 Bug：

**第一类：在带参数的方法里反复调用 `stateIn`。**

```kotlin
// 错误写法：每次调用都往 viewModelScope 里新挂一个永久共享协程
fun observeOrder(orderId: String): StateFlow<OrderUiState> {
    return repository.observeOrder(orderId)
        .map { OrderUiState.Loaded(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), OrderUiState.Loading)
}
```

如果 UI 每次重组或切换订单 ID 都调用一次 `observeOrder(id)`，即便用了 `WhileSubscribed`，每次调用依然会创建一个新的 `StateFlow` 和监控 `subscriptionCount` 的协程挂在 `viewModelScope` 上，直到整个 `ViewModel` 销毁才清理。正确做法是用一个 `MutableStateFlow` 驱动参数变化，配合 `flatMapLatest` 把 `StateFlow` 收敛成 `ViewModel` 上的单个只读属性：

```kotlin
class OrderViewModel(
    private val repository: OrderRepository
) : ViewModel() {
    private val orderIdFlow = MutableStateFlow<String?>(null)

    @OptIn(ExperimentalCoroutinesApi::class)
    val uiState: StateFlow<OrderUiState> = orderIdFlow
        .filterNotNull()
        .distinctUntilChanged()
        .flatMapLatest { id -> repository.observeOrder(id) }
        .map { OrderUiState.Loaded(it) }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5_000),
            initialValue = OrderUiState.Loading
        )

    fun selectOrder(orderId: String) {
        orderIdFlow.value = orderId
    }
}
```

**第二类：直接修改可变集合导致 `StateFlow` 静默忽略更新。** `StateFlow` 默认按照结构相等（`Any.equals`）做去重。如果你在 `MutableStateFlow<MutableList<Item>>` 里直接对同一个列表实例调用 `list.add(item)` 再赋值回去，新旧引用的 `==` 结果为 `true`，`StateFlow` 不会下发任何通知。`StateFlow` 持有的状态类必须是不可变对象（`data class` 配合不可变 `List`），每次通过 `update { it.copy(...) }` 产生新实例。

---

## 4. 一次性 UI 事件（One-off Events）：防丢、防重与架构权衡

Toast 提示、Snackbar、弹出一次性确认框、页面跳转等行为属于“只应消费一次”的瞬态事件。在结合 `repeatOnLifecycle(STARTED)` 使用时，这也是最容易出现线上偶现 Bug 的环节。

### 4.1 为什么 `SharedFlow(replay = 0)` 必然丢事件

许多团队在迁移出 `LiveData` 粘性事件坑时，直觉方案是在 `ViewModel` 里声明一个无重放的 `MutableSharedFlow`：

```kotlin
// 隐患写法：后台或旋转窗口期发出的事件会直接丢失
private val _events = MutableSharedFlow<UiEvent>()
val events: SharedFlow<UiEvent> = _events.asSharedFlow()
```

当 `MutableSharedFlow` 采用默认参数（`replay = 0`，`extraBufferCapacity = 0`，`onBufferOverflow = BufferOverflow.SUSPEND`）时，它的语义是“只向当前在线的订阅者广播”。

考虑以下真实时序：

1. 用户点击“提交订单”，`viewModelScope` 发起网络请求。
2. 请求耗时 1.5 秒期间，用户接了个电话或旋转了手机，页面进入 `ON_STOP`，`repeatOnLifecycle` 取消了 `events.collect`。此时 `_events.subscriptionCount.value == 0`。
3. 后台网络请求返回成功，`viewModelScope` 调用 `_events.emit(UiEvent.NavigateToPay)`。因为没有任何活跃订阅者，`emit` 不挂起也不缓存，事件直接被丢弃。
4. 用户回到页面进入 `ON_START`，`repeatOnLifecycle` 重新连接，但跳转指令已经永远丢失，页面死停在原处。

如果反过来把 `replay` 设为 `1`，则会在每次 `ON_STOP -> ON_START`（比如切回桌面再回来、旋转屏幕）时把上一次的跳转或 Toast 再次重放一遍，重新掉回粘性事件陷阱。

### 4.2 `Channel(BUFFERED)` + `Dispatchers.Main.immediate` 的投递语义与边界

为了在无活跃收集器时暂存事件，并在被消费后立刻移除，工程上常用 `Channel` 配合 `receiveAsFlow()`：

```kotlin
class CheckoutViewModel : ViewModel() {
    private val _events = Channel<CheckoutEvent>(capacity = Channel.BUFFERED)
    val events = _events.receiveAsFlow()

    fun submitOrder() {
        viewModelScope.launch {
            val result = submitUseCase()
            if (result.isSuccess) {
                _events.send(CheckoutEvent.NavigateToSuccess(result.orderId))
            } else {
                _events.send(CheckoutEvent.ShowError("提交失败，请重试"))
            }
        }
    }
}
```

`Channel.BUFFERED` 默认提供容量为 64 的环形缓冲区（也可以按需指定 `Channel.UNLIMITED`），当页面处于 `ON_STOP`、没有收集器在线时，`send()` 写入缓冲区后直接返回，等界面回到 `ON_START` 重新收集时再按顺序取出投递。

但这里还有一个极少被注意到的**线程调度时间窗漏洞**：

在 UI 层收集 `Channel` 时，标准的 `lifecycleScope.launch` 默认使用的是 `Dispatchers.Main`（在 Android 上对应 `Handler` 向主线程 `MessageQueue` 尾部 post 消息）。假设主线程正在处理 `Channel` 取数后的恢复回调，调度器把恢复任务投递到消息队列；在下一条消息真正执行 `handleEvent` 之前，系统恰好先行分发了一个 `ON_STOP` 生命周期事件，或者 Fragment 已经执行了 `onSaveInstanceState`。此时事件已经从 `Channel` 中出队了，但执行 `handleEvent` 时页面已失活（或触发 `FragmentManager` 状态丢失异常），事件依然可能丢失。

因此在收集一次性 `Channel` 事件时，需要显式切换到 `Dispatchers.Main.immediate`：

```kotlin
viewLifecycleOwner.lifecycleScope.launch {
    viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
        withContext(Dispatchers.Main.immediate) {
            viewModel.events.collect { event ->
                handleEvent(event)
            }
        }
    }
}
```

`Dispatchers.Main.immediate` 在当前已经处于主线程时，会同步立即执行恢复逻辑，消除“已出队但被塞到 `MessageQueue` 队列尾部等待”的异步空窗。在 Jetpack Compose 中，同样可以在 `LaunchedEffect(lifecycleOwner)` 内部嵌套 `lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) { withContext(Dispatchers.Main.immediate) { ... } }`。

::: info Channel 方案的两个固有约束

1. **单消费者限制**：`Channel` 是点对点队列语义，`receiveAsFlow()` 虽然可以多次调用，但多个收集器同时活跃时会竞争抢占事件，每条事件只会被其中一个收集器拿到。如果有两个独立的 UI 组件同时需要响应同一个事件，不能共用一条 `Channel`。
2. **进程被杀不持久化**：`Channel` 仅存在于 `ViewModel` 内存中，如果应用在后台被系统回收重建，未消费的通道事件会随进程消失。
   :::

### 4.3 Google 官方推荐的“事件转状态”（State-based Event Modeling）

正因为 `Channel` 存在“单消费者”和“无法保证下游渲染动作真正完成”的边界，Android 官方架构指南更推荐在复杂业务和 Compose 页面中把一次性事件建模成 **UI 状态的一部分（State-based Event）**，通过显式的消费回调闭环消除竞态：

```kotlin
data class UserMessage(
    val id: Long,
    val text: String
)

data class CheckoutUiState(
    val isSubmitting: Boolean = false,
    val messages: List<UserMessage> = emptyList(),
    val pendingOrderId: String? = null
)

class CheckoutStateViewModel : ViewModel() {
    private val _uiState = MutableStateFlow(CheckoutUiState())
    val uiState: StateFlow<CheckoutUiState> = _uiState.asStateFlow()

    fun onSubmitSuccess(orderId: String) {
        _uiState.update { it.copy(pendingOrderId = orderId) }
    }

    fun onNavigatedToOrder() {
        _uiState.update { it.copy(pendingOrderId = null) }
    }

    fun showMessage(text: String) {
        _uiState.update { state ->
            val msg = UserMessage(id = UUID.randomUUID().mostSignificantBits, text = text)
            state.copy(messages = state.messages + msg)
        }
    }

    fun onMessageShown(messageId: Long) {
        _uiState.update { state ->
            state.copy(messages = state.messages.filterNot { it.id == messageId })
        }
    }
}
```

在 Compose UI 侧，通过 `LaunchedEffect` 消费队首消息，并在展示完成后立刻通知 `ViewModel` 移除该状态：

```kotlin
@Composable
fun CheckoutScreen(
    uiState: CheckoutUiState,
    snackbarHostState: SnackbarHostState,
    onMessageShown: (Long) -> Unit,
    onNavigateOrder: (String) -> Unit,
    onNavigated: () -> Unit
) {
    val currentMessage = uiState.messages.firstOrNull()
    if (currentMessage != null) {
        LaunchedEffect(currentMessage.id) {
            snackbarHostState.showSnackbar(currentMessage.text)
            onMessageShown(currentMessage.id)
        }
    }

    val pendingOrderId = uiState.pendingOrderId
    if (pendingOrderId != null) {
        LaunchedEffect(pendingOrderId) {
            onNavigateOrder(pendingOrderId)
            onNavigated()
        }
    }
}
```

这种写法最大的价值在于**消费权完全交由渲染层确认**：即使在 `showSnackbar` 挂起展示到一半时发生了屏幕旋转，旧协程被取消，`onMessageShown` 没有被调用，新屏幕重建后依然能接着把这条还没看完的提示完整展示出来，不会丢也不会错乱；关键的 `pendingOrderId` 甚至可以顺手存入 `SavedStateHandle`，跨过后台进程回收。

两种方案在实际工程中的选型边界可以归纳如下：

| 维度                | `Channel(BUFFERED)` + `Main.immediate` | 状态化事件（`UiState` + 消费回调）           |
| :------------------ | :------------------------------------- | :------------------------------------------- |
| 写法复杂度          | 低，发射与接收接近传统回调直觉         | 中等，需要定义事件 ID 与消费确认方法         |
| 旋转/后台不丢事件   | 支持（由 `Channel` 缓冲暂存）          | 支持，且可确认 UI 真正完成展示后再清除       |
| 多订阅者支持        | 不支持（多订阅者会竞争抢占）           | 天然支持（所有订阅者看到一致的状态快照）     |
| 关键跳转/弹窗可靠性 | 存在极窄的进程被杀丢失窗口             | 可配合 `SavedStateHandle` 持久化关键跳转标记 |
| 适用场景            | 简单的单页面 Toast、震动、局部触发命令 | 核心交易跳转、Snackbar 队列、多组件联动提示  |

---

## 5. 可验证的协程流单元测试：Turbine 与 TestDispatcher 实战

写完 `WhileSubscribed(5000)` 和 `Channel` 逻辑后，不能只靠手动旋转真机来碰运气，需要用可重复执行的单元测试覆盖旋转窗口、后台超时回收以及事件防丢路径。

### 5.1 `UnconfinedTestDispatcher` 与 `StandardTestDispatcher` 的选择

在使用 `kotlinx-coroutines-test`（`runTest`）测试 `StateFlow` 时，两个测试调度器的核心差异在于调度时机：

- **`StandardTestDispatcher`（`runTest` 默认）**：通过 `launch` 启动的协程不会立刻执行，而是先进入测试调度器队列，必须显式调用 `runCurrent()` 或 `advanceUntilIdle()` 才会推进。它适合验证 `Loading -> Success` 等中间状态序列，不会漏掉中间帧。
- **`UnconfinedTestDispatcher`**：启动协程后立即抢占执行，直到遇到第一个挂起点才交出控制权。它适合在后台挂起收集热流（比如 `backgroundScope.launch(UnconfinedTestDispatcher(testScheduler))`）时直接断言最新 `value`，省去反复写 `runCurrent()` 的样板代码。

### 5.2 用 Turbine 验证 `WhileSubscribed` 超时与事件不丢失

配合 Cash App 开源的 `app.cash.turbine:turbine` 库，我们可以直接在 JVM 单测中控制虚拟时钟（`advanceTimeBy`），精确验证前面讨论的所有时间窗口行为：

```kotlin
@OptIn(ExperimentalCoroutinesApi::class)
class OrderViewModelFlowTest {

    @Test
    fun `WhileSubscribed stays active across quick rotation and cancels after 5000ms`() = runTest {
        var activeSubscriptions = 0
        val upstream = callbackFlow {
            activeSubscriptions++
            trySend("order-v1")
            awaitClose { activeSubscriptions-- }
        }

        val stateFlow = upstream.stateIn(
            scope = backgroundScope,
            started = SharingStarted.WhileSubscribed(stopTimeoutMillis = 5_000),
            initialValue = "init"
        )

        // 1. 首次订阅，上游激活
        val firstCollector = launch(UnconfinedTestDispatcher(testScheduler)) {
            stateFlow.collect {}
        }
        assertEquals(1, activeSubscriptions)
        assertEquals("order-v1", stateFlow.value)

        // 2. 模拟屏幕旋转：ON_STOP 取消收集，300ms 后新页面 ON_START 重新订阅
        firstCollector.cancel()
        advanceTimeBy(300)
        runCurrent()
        assertEquals(1, activeSubscriptions) // 5000ms 未到，上游未断开

        val secondCollector = launch(UnconfinedTestDispatcher(testScheduler)) {
            stateFlow.collect {}
        }
        advanceTimeBy(5_000)
        runCurrent()
        assertEquals(1, activeSubscriptions) // 重新订阅后计时器已取消，上游依然存活

        // 3. 模拟退到后台超过 5000ms，验证上游流被彻底释放
        secondCollector.cancel()
        advanceTimeBy(5_001)
        runCurrent()
        assertEquals(0, activeSubscriptions)
    }

    @Test
    fun `buffered channel retains event emitted while UI has no active collector`() = runTest {
        val viewModel = CheckoutViewModel()

        // 模拟页面处于 ON_STOP 时发起请求并产生事件
        val eventsBeforeAttach = Channel<String>(Channel.BUFFERED)
        eventsBeforeAttach.send("NavigateToSuccess")

        // 页面回到 ON_START 后使用 Turbine 开始收集
        eventsBeforeAttach.receiveAsFlow().test {
            assertEquals("NavigateToSuccess", awaitItem())
            cancelAndIgnoreRemainingEvents()
        }
    }
}
```

注意点有三处：

- 使用 `backgroundScope` 而非 `this`（`TestScope`）来承载 `stateIn` 的内部共享协程，这样测试函数结束时 `runTest` 会自动清理 `backgroundScope`，不会因为内部无限流未结束而报 `UncompletedCoroutinesError`。
- 验证 `WhileSubscribed(5000)` 释放资源时，虚拟时间需推进到 `5_001` 毫秒（或 `advanceTimeBy(5_000); runCurrent()`），确保延迟任务真正越过边界并执行 `awaitClose`。
- 在没有注入自定义调度器的真实 `ViewModel` 测试中，记得通过 `Dispatchers.setMain(testDispatcher)` / `Dispatchers.resetMain()` 配置 JUnit Rule 来接管 `viewModelScope` 使用的主线程调度器。

---

## 参考资料

- [Android Developers: Use Kotlin coroutines with lifecycle-aware components](https://developer.android.com/topic/libraries/architecture/coroutines)
- [Android Developers: StateFlow and SharedFlow](https://developer.android.com/kotlin/flow/stateflow-and-sharedflow)
- [Android Developers: UI events handling](https://developer.android.com/topic/architecture/ui-layer/events)
- [AndroidX Lifecycle `RepeatOnLifecycle.kt` Source](https://cs.android.com/androidx/platform/frameworks/support/+/androidx-main:lifecycle/lifecycle-runtime/src/commonMain/kotlin/androidx/lifecycle/RepeatOnLifecycle.kt)
- [AndroidX Lifecycle Compose `FlowExt.kt` (`collectAsStateWithLifecycle`)](https://cs.android.com/androidx/platform/frameworks/support/+/androidx-main:lifecycle/lifecycle-runtime-compose/src/commonMain/kotlin/androidx/lifecycle/compose/FlowExt.kt)
- [Kotlinx Coroutines `SharingStarted.WhileSubscribed` API Reference](https://kotlinlang.org/api/kotlinx.coroutines/kotlinx-coroutines-core/kotlinx.coroutines.flow/-sharing-started/-companion/-while-subscribed.html)
- [Cash App Turbine: A small testing library for kotlinx.coroutines Flow](https://github.com/cashapp/turbine)
