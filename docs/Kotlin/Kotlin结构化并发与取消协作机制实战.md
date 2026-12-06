---
title: 'Kotlin 结构化并发、取消协作与异常传播底层实战'
description: '深入剖析 Kotlin 协程结构化并发与 Job 树状态机，拆解 CancellationException 被吞、launch(SupervisorJob()) 失效、finally 挂起清理与 NonCancellable 边界、async 异常传播及回调取消协作机制，附聚合单测。'
categories: [Kotlin]
tags: [kotlin, 协程, Job, 并发, 性能优化]
created: 2026-12-06
---

# Kotlin 结构化并发、取消协作与异常传播底层实战

线上 Kotlin / Android 工程接入协程后，最常见却又最隐蔽的两类稳定性问题，往往发生在页面退出或并发请求降级的时候：

1. 用户已经退出详情页，`viewModelScope` 按理已经触发 `cancel()`，但后台的重试请求、压缩任务或分批入库仍在继续跑，甚至在几十秒后回调已经销毁的依赖对象；
2. 首页聚合接口并发拉取用户信息、Banner 和推荐列表，其中推荐列表的 `async` 挂了，即便在 `await()` 外包了一层 `try / catch`，整个页面的请求还是瞬间全军覆没；或者有人顺手写了一句 `viewModelScope.launch(SupervisorJob())`，以为加上了容错隔离，结果发现页面销毁时这个协程根本停不下来。

这两类问题都指向同一个底层事实：Kotlin 协程并不是“抛出去就不管”的异步回调，而是建立在 **`Job` 父子状态机** 与 **协作式取消协议** 之上的结构化并发体系。写错一个上下文参数或吞掉一个 `CancellationException`，整棵协程树的取消传播和异常隔离都会失效。

下面从 `Job` 树的状态流转、取消协作的源码机制、资源清理边界、异常传播规则到并发聚合实战，把这套机制拆开讲透。

---

## 1. 结构化并发的本质：`Job` 树与双向状态机

在没有结构化并发之前，线程和回调的生命周期是“谁启动、谁祈祷它别泄漏”。Kotlin 协程通过 `CoroutineScope`、`CoroutineContext` 和 `Job` 三者的绑定关系，把并发任务的生命周期收敛成一棵显式的树。

### 1.1 `JobSupport` 状态机与父子绑定约束

调用 `launch` 或 `async` 创建协程时，构建器会先从父级 `CoroutineScope.coroutineContext` 中取出 `Job`（如果存在），再将它与新创建的子 `Job`（`StandaloneCoroutine` 或 `DeferredCoroutine`）连接起来。核心动作发生在 `AbstractCoroutine.initParentJob()`：子协程向父 `Job` 调用 `parent.attachChild(this)`，拿回一个 `ChildHandle`。

这条双向链路强制维持三个不变量：

1. **父等子完成**：父协程代码体执行完最后一个语句时，不会立刻进入 `Completed`，而是停留在 `Completing` 状态，等待所有直属子 `Job` 完成。
2. **取消向下级联**：对父 `Job` 调用 `cancel()`，会沿着登记的 `ChildHandle` 链表逐级向下通知所有子孙协程取消。
3. **异常向上传播**：普通子协程抛出的未捕获非 `CancellationException` 异常，会通过 `childCancelled(cause)` 向上报告给父 `Job`；父 `Job` 收到后先取消自己与其余兄弟协程，等所有子协程清理完毕后再把异常交给外层处理。

`JobSupport` 内部的典型状态流转如下：

```mermaid
stateDiagram-v2
    [*] --> New: "CoroutineStart.LAZY 创建"
    [*] --> Active: "默认立即启动"
    New --> Active: "start() / join()"
    Active --> Completing: "自身协程体执行完毕 (等待子 Job)"
    Completing --> Completed: "全部子 Job 完成"
    Active --> Cancelling: "cancel() 或子协程未捕获异常"
    Completing --> Cancelling: "子协程未捕获异常"
    Cancelling --> Cancelled: "全部子 Job 结束并完成清理"
```

::: info 为什么 `Completing` 阶段仍可能转为 `Cancelling`
很多开发者误以为父协程的 lambda 执行到末尾大括号就结束了。实际上，只要还有子协程处于 `Active`，父 `Job` 就一直处于 `Completing` 状态。若某个子协程在此时抛出未捕获异常，父 `Job` 依然会被拉入 `Cancelling`，并取消其他尚未结束的兄弟协程。
:::

### 1.2 为什么 `launch(SupervisorJob())` 会打破结构化并发

日常 Code Review 中，最容易出现的一类“以为自己懂结构化并发”的错误写法是这样：

```kotlin
// 反例：传入新建的 SupervisorJob()，同时破坏了父子取消和异常隔离
fun loadDashboard(viewModelScope: CoroutineScope) {
    viewModelScope.launch(SupervisorJob()) {
        launch { fetchUserProfile() }
        launch { fetchRecommendations() } // 抛出 IOException
    }
}
```

这段代码会同时触发两个预期之外的后果：

1. **彻底脱离 `viewModelScope` 的生命周期**：`launch` 的第一个参数是 `context: CoroutineContext`，它与 `viewModelScope.coroutineContext` 做 `+` 合并时，新传入的 `SupervisorJob()` 会覆盖原有的 `viewModelScope.coroutineContext[Job]`。新 `SupervisorJob()` 没有父节点，因此当页面关闭、`viewModelScope` 被取消时，这个外层 `launch` 根本收不到取消通知。
2. **内部的异常隔离也没生效**：`SupervisorJob()` 只保护它的**直属子协程**（也就是外层那个 `launch` 本身）。外层 `launch` 内部创建的仍然是普通 `StandaloneCoroutine`（普通 `Job`），所以里面再起两个子 `launch` 时，`fetchRecommendations()` 抛异常照样会把兄弟 `fetchUserProfile()` 一并取消。

下表对比了几种常见作用域与 `Job` 组合的真实行为边界：

| 写法                                    | 是否继承外层 `Job`            | 子协程异常是否取消兄弟     | 适用场景                                           |
| :-------------------------------------- | :---------------------------- | :------------------------- | :------------------------------------------------- |
| `coroutineScope { ... }`                | 是（挂起等待内部全部完成）    | 是（一损俱损）             | 强关联并发步骤，任一失败即整体中止                 |
| `supervisorScope { ... }`               | 是（挂起等待内部全部完成）    | 否（直属子协程各自独立）   | 页面聚合、多路降级请求                             |
| `CoroutineScope(SupervisorJob() + ...)` | 否（需手动管理并 `cancel()`） | 否（直属子协程各自独立）   | 组件级作用域（如 `ViewModel`、`Service` 托管容器） |
| `scope.launch(SupervisorJob()) { ... }` | **否（父子链已断）**          | **是（内部仍是普通 Job）** | **反模式，禁止使用**                               |

如果要在已有的 `scope` 内把一个子协程从 `viewModelScope` 改成“父取消仍传播，但兄弟之间互不牵连”，唯一正确的内联构造方式是 `supervisorScope { ... }`；只有当你明确希望创建一条与当前作用域**共享线程池但生命周期独立**的新根作用域时，才会使用单独持有的 `CoroutineScope(SupervisorJob() + ...)`，并在宿主销毁时显式调用 `cancel()`。

---

## 2. 取消是协作式的：为什么协程“cancel 了却停不下来”

调用 `job.cancel()` 并不等同于强杀线程。JVM 早已废弃不安全的 `Thread.stop()`，因为强行中断线程会把共享锁和内存数据结构留在半成品状态。Kotlin 协程选择了**协作式取消（Cooperative Cancellation）**。

### 2.1 `Job.cancel()` 究竟做了什么

当你对一个正在运行的协程调用 `job.cancel()` 时，底层只做了两件事：

1. 将该 `Job` 的状态原子切换为 `Cancelling`，记录一个 `CancellationException` 作为取消原因；
2. 沿所有已注册的取消回调或挂起恢复点唤醒协程。

如果协程此刻正在挂起，且所使用的挂起函数支持取消（`kotlinx.coroutines` 提供的 `delay`、`withContext`、`Channel.receive`、`Flow.collect` 以及基于 `suspendCancellableCoroutine` 封装的网络请求等），它会在恢复执行前或挂起瞬间检查 `Job` 状态并抛出 `CancellationException`。

但如果协程代码里正在执行纯 CPU 循环、或者调用了不支持协程取消的阻塞式 Java I/O（如 `InputStream.read()`、`Thread.sleep()`、同步 JDBC 查询），协程既没有进入可取消挂起点，也没有主动检查 `isActive`，那么 `job.cancel()` 之后它会一直处于 `Cancelling` 状态跑完整个函数体，直到结束才变为 `Cancelled`。

### 2.2 高频踩坑一：`catch (e: Exception)` 与 `runCatching` 吞掉取消信号

比死循环更隐蔽的是异常捕获把 `CancellationException` 吞掉了。在 Kotlin 标准库与 JVM 继承体系中：

```text
Throwable
 └── Exception
      └── RuntimeException
           └── IllegalStateException
                └── CancellationException
```

`CancellationException` 是 `Exception` 的子类。一旦业务代码里写出宽泛的 `try / catch`，取消信号就会在当前栈帧被拦截：

```kotlin
// 反例：重试循环吞掉了 CancellationException，页面退出后仍会死磕完 5 次重试
suspend fun fetchConfigWithRetry(): Config? {
    repeat(5) { attempt ->
        try {
            return api.getConfig()
        } catch (e: Exception) {
            Log.w("Config", "attempt $attempt failed", e)
            delay(1000L) // 下一次 delay() 才会再次抛 CancellationException，但若没有 delay 或外层还有 catch 就会继续失控
        }
    }
    return null
}
```

更隐蔽的版本藏在标准库的 `kotlin.runCatching` 里：`runCatching` 内部捕获的是 **`Throwable`**。如果在 `suspend` 函数中直接用 `runCatching { api.getConfig() }`，然后通过 `onFailure` 上报错误或返回默认值，协程被取消时也会被当作“业务失败”吞掉，不仅调用方收不到取消信号，外层 `coroutineScope` 还会误以为该分支已经正常返回。

工程上应当统一封装一个可感知取消的 `suspendRunCatching`：

```kotlin
import kotlin.coroutines.cancellation.CancellationException

inline fun <T> suspendRunCatching(block: () -> T): Result<T> {
    return try {
        Result.success(block())
    } catch (e: CancellationException) {
        // 必须原样抛出，维持结构化并发的取消传播链
        throw e
    } catch (e: Throwable) {
        Result.failure(e)
    }
}
```

::: warning 注意 `withTimeout` 抛出的 `TimeoutCancellationException`
`TimeoutCancellationException` 继承自 `CancellationException`。如果你在 `withTimeout` 内部或外层写了 `catch (e: Exception)` 且只排除了普通判断，注意区分来源：

- 如果外层协程本身被取消，里面的 `CancellationException` 必须重新抛出；
- 如果只想超时后返回降级值而非中断外层协程，优先直接使用 `withTimeoutOrNull(ms) { ... }`，不要手写 `try { withTimeout(...) } catch (e: TimeoutCancellationException)` 去和外部取消混在一起。
  :::

### 2.3 CPU 密集循环与阻塞 I/O 的四种响应手段

当协程需要执行大数组排序、日志压缩或旧版阻塞 SDK 调用时，需要根据场景选择合适的取消检查原语：

| 原语 / API         | 检查时机                    | 线程调度开销                       | 适用场景                                                                                     |
| :----------------- | :-------------------------- | :--------------------------------- | :------------------------------------------------------------------------------------------- |
| `isActive`         | 手动条件判断                | 极低（一次状态字段读取）           | `while (isActive)` 循环退出前需要收尾，不希望抛异常                                          |
| `ensureActive()`   | 手动调用处                  | 极低（状态非活跃直接抛异常）       | 密集计算分段校验，需立刻中断并沿着 `try/finally` 清理                                        |
| `yield()`          | 每次调用处                  | 较高（检查取消并让出当前线程队列） | 单线程或受限调度器上的长计算，需要给同调度器其他任务让路                                     |
| `runInterruptible` | 映射为 `Thread.interrupt()` | 中等（挂载中断监听器）             | 包裹会响应线程中断的阻塞 Java I/O（如 `BlockingQueue.take`、`Thread.sleep`、可中断 Channel） |

示例：使用 `runInterruptible` 桥接可中断的阻塞读取：

```kotlin
suspend fun readLineInterruptibly(queue: BlockingQueue<String>): String =
    runInterruptible(Dispatchers.IO) {
        // 当外部协程取消时，runInterruptible 会对当前工作线程调用 interrupt()
        // BlockingQueue.take() 收到 InterruptedException 后被外层转换为 CancellationException
        queue.take()
    }
```

需要注意 `runInterruptible` 并非万能：传统的 `Socket.getInputStream().read()` 或 `synchronized` 锁等待并不响应 `Thread.interrupt()`，遇到这类接口仍需在 `invokeOnCancellation` 中显式关闭底层 `Socket` 或 `Closeable` 来触发解除阻塞。

---

## 3. 资源清理与不可取消区：`finally`、`NonCancellable` 与回调桥接

协程响应取消并抛出 `CancellationException` 后，控制流会进入 `finally` 块。这里存在两个高频陷阱：一个发生在 `finally` 内部继续调 `suspend` 函数，另一个发生在第三方异步回调包装中。

### 3.1 `finally` 中调用挂起函数为什么会二次中断

一旦协程进入 `Cancelling` 状态，`coroutineContext[Job]?.isActive` 就已经是 `false`。如果你在 `finally` 里直接调用另一个可取消的挂起函数（例如把未写完的进度写回数据库、向 `Channel` 发送结束标记、或用 `Mutex.withLock` 释放状态），这个挂起函数在入口处检测到当前 `Job` 已取消，会**立刻再次抛出 `CancellationException`**，导致后面的清理代码全部跳过。

标准解法是将**仅限于异步收尾的那几行代码**切入 `NonCancellable` 上下文：

```kotlin
suspend fun syncWithLock(mutex: Mutex, tempFile: File, repo: CacheRepo) {
    mutex.lock()
    try {
        // 正常的业务耗时逻辑，保持可取消
        val data = fetchRemoteData()
        tempFile.writeText(data)
    } finally {
        // 同步释放不挂起，直接执行即可
        if (tempFile.exists()) tempFile.delete()
        mutex.unlock()

        // 异步清理必须包在 withContext(NonCancellable) 中，否则会立刻被取消跳过
        withContext(NonCancellable) {
            repo.markSyncAborted()
        }
    }
}
```

::: warning 不要把 `NonCancellable` 当成“防止任务被取消”的开关
绝对不要写出 `scope.launch(NonCancellable) { ... }` 或在业务主逻辑外层套 `withContext(NonCancellable) { ... }`。`NonCancellable` 是一个永远处于 `Active` 且没有父节点的单例 `Job`，把它传给 `launch` 会让协程彻底脱离结构化并发；而在 `finally` 里如果包了一段可能卡死几分钟的网络请求，会导致父协程在 `Cancelling` 状态一直卡住无法完成。同步资源（流、Cursor、文件描述符）请优先使用标准库的 `.use { ... }`。
:::

### 3.2 `suspendCancellableCoroutine` 与 `invokeOnCancellation` 正确姿势

把 OkHttp、定位服务、蓝牙 GATT 或弹窗选择回调适配成挂起函数时，必须使用 `suspendCancellableCoroutine` 而不是 `suspendCoroutine`（后者完全忽略协程取消）。

以适配一个带取消能力的回调接口为例：

```kotlin
suspend fun Call.awaitResponse(): Response =
    suspendCancellableCoroutine { continuation ->
        continuation.invokeOnCancellation {
            // 注意：此回调可能直接在调用 cancel() 的任意线程同步执行，不可阻塞
            runCatching { cancel() }
        }

        enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                // 若协程已被取消（例如因 cancel() 触发了 OkHttp cancel），不再恢复异常
                if (continuation.isCancelled) return
                continuation.resumeWithException(e)
            }

            override fun onResponse(call: Call, response: Response) {
                // kotlinx.coroutines 1.9.0+ 已将带 onCancellation 的 resume 稳定化
                // 若恢复瞬间协程恰好被取消，onCancellation 回调负责关闭已打开的 Response Body，防止连接泄漏
                continuation.resume(response) { _, value, _ ->
                    value.close()
                }
            }
        })
    }
```

这里有一个生产环境极易漏掉的竞态条件：**回调返回结果与外部取消同时发生**。当 `onResponse` 在后台线程准备把 `Response` 交还给协程的那几微秒里，主线程刚好调用了 `job.cancel()`。如果只调用单参数的 `continuation.resume(response)`，返回值会被丢弃，而此时 `invokeOnCancellation` 可能已经执行过了，`Response` 里的底层流就会泄漏。使用双参数的 `continuation.resume(value) { cause, valueToClose, context -> ... }`（在 `kotlinx.coroutines` 1.9.0 中已转正为稳定 API），能保证只要 `value` 未被调用方成功接收，就会立刻回调清理函数。

---

## 4. 异常传播机制：`launch`、`async`、`supervisorScope` 与 `CoroutineExceptionHandler`

理解了取消传播，再来看非 `CancellationException`（如 `IOException`、`IllegalArgumentException`）在协程树中的流向。

### 4.1 普通 `Job` 与 `SupervisorJob` 的异常路由差异

先看两种父节点在收到子协程异常时的决策差异：

```mermaid
flowchart TD
    subgraph Normal["普通 Job / coroutineScope"]
        P1["父 Job (Active)"]
        C1["子协程 A: 正常执行"]
        C2["子协程 B: 抛出 IOException"]
        C2 -->|"1. childCancelled(IOException) 返回 true"| P1
        P1 -->|"2. 取消自身及兄弟 A"| C1
        P1 -->|"3. 等 A/B 收尾后向上抛出或交给根处理器"| H1["调用方 / 根 CEH"]
    end

    subgraph Supervisor["SupervisorJob / supervisorScope"]
        P2["SupervisorJob (Active)"]
        S1["子协程 A: 继续正常运行"]
        S2["子协程 B: 抛出 IOException"]
        S2 -->|"1. childCancelled() 返回 false (不向上取消)"| P2
        S2 -->|"2. 子协程 B 作为独立异常根自行处理"| H2["子协程自身的 CEH 或 Deferred.await()"]
    end
```

核心区别就在于父 `Job` 的 `childCancelled(cause: Throwable): Boolean` 方法：

- 普通 `Job` 返回 `true`，表示“我接管这个异常并取消整棵子树”；
- `SupervisorJob` 返回 `false`，表示“父节点不替你兜底，也不会因此连坐其他子协程”。

### 4.2 为什么包住了 `deferred.await()` 依然会导致整个作用域崩溃

这是工程里被问到最多的问题之一：

```kotlin
// 反例：虽然在 await() 外写了 try / catch，但外层 coroutineScope 照样崩溃
suspend fun loadWithFallback(): Pair<User, List<Item>> = coroutineScope {
    val userDeferred = async { fetchUser() }
    val recDeferred = async { throw IOException("推荐服务超时") }

    val user = userDeferred.await()
    val recs = try {
        recDeferred.await()
    } catch (e: IOException) {
        emptyList()
    }
    user to recs
}
```

原因在于执行时序：当 `recDeferred` 内部抛出 `IOException` 的那一刻，哪怕外层代码还没走到 `recDeferred.await()`（或者正在等待 `userDeferred.await()`），`DeferredCoroutine` 已经立刻向父 `coroutineScope` 调用了 `parent.childCancelled(IOException)`。`coroutineScope` 内部是一个普通 `ScopeCoroutine`，它收到通知后马上把自己置为 `Cancelling`、取消掉 `userDeferred`，并在所有子协程收尾后把 `IOException` 重新从 `coroutineScope { ... }` 抛出去。外层的 `try / catch` 根本拦不住父子链上的这次级联取消。

把上面的 `coroutineScope` 换成 `supervisorScope` 后，`recDeferred` 抛异常时 `SupervisorCoroutine.childCancelled` 返回 `false`，`userDeferred` 不受任何影响；直到执行 `recDeferred.await()` 时，异常才会在 `try / catch` 里被真正捕获并返回 `emptyList()`。

::: tip 使用 `supervisorScope + async` 时的隐藏要求
在 `supervisorScope` 里通过 `async` 启动的子任务，异常被暂存在 `Deferred` 对象中。如果你启动了一个 `async` 却因为前面的分支提前 `return` 而**始终没有调用它的 `await()`**，那么这个异常既不会立刻崩溃，也可能在被忽略后难以观测（且任务若还在运行不会自动结束）。因此，如果分支可能提前返回，应在 `supervisorScope` 结束前统一清理或改用 `launch`。
:::

### 4.3 `CoroutineExceptionHandler` 为什么常常“不生效”

很多人在子协程里加上 `CoroutineExceptionHandler`（简称 `CEH`），测试发现 App 照样崩溃，甚至 `CEH` 的回调一行日志都没打出来。`CEH` 的生效必须同时满足三个条件：

1. **仅对 `launch`（以及 `actor`）的未捕获异常生效**：`async` 的设计契约是把异常保存在 `Deferred` 里等调用方 `await()`，即使给根 `async` 传了 `CEH`，`CEH` 也不会触发。
2. **必须安装在异常最终冒泡停止的“根位置”**：
   - 在普通 `Job` 树里，子协程把异常交给父协程，父协程再往上交，直到没有父节点或遇到 `SupervisorJob` 为止。因此下面写法中的 `ceh` **完全无效**：
     ```kotlin
     // 无效写法：异常传播到外层 launch，而外层 launch 没有安装 ceh
     scope.launch {
         launch(ceh) {
             throw IllegalStateException("boom")
         }
     }
     ```
   - 有效写法是安装在最外层根作用域或根 `launch` 上：`val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main + ceh)`。
3. **`SupervisorJob` 的直属子 `launch` 会自己处理异常**：因为 `SupervisorJob.childCancelled` 返回 `false`，它的直属子 `launch` 自己就是“异常传播终点”。因此：
   - `supervisorScope { launch(ceh) { throw ... } }` 中，`ceh` **会触发**；
   - `CoroutineScope(SupervisorJob() + ceh).launch { throw ... }` 中，子 `launch` 继承了上下文里的 `ceh`，**也会触发**。

如果异常到达了根 `launch` 却依然没有找到任何 `CEH`，JVM 上就会交由 `Thread.uncaughtExceptionHandler` 处理（在 Android 上直接导致进程 Crash，并把异常打印到 Crash 日志）。

---

## 5. 工程实战：可取消的并发聚合器与单元测试验证

把上述规则落地到一个真实的工程场景：封装一个页面聚合用例，同时拉取 **强依赖的用户资料**，以及 **弱依赖的 Banner 与推荐列表**，满足以下契约：

- 任一弱依赖请求失败或超时，不影响强依赖主流程和其他弱依赖分支，各自降级返回默认值；
- 若强依赖 `fetchUser()` 失败，整个 `supervisorScope` 主动取消未完成的弱依赖子协程并向上抛出业务异常；
- 若外部调用方（如用户退出页面导致 `viewModelScope` 取消）触发取消，所有子协程与超时任务必须立即停止，`CancellationException` 绝不能被降级逻辑吞掉。

### 5.1 并发聚合器的参考实现

```kotlin
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.supervisorScope
import kotlinx.coroutines.withTimeoutOrNull

data class DashboardUiModel(
    val user: UserProfile,
    val banners: List<Banner>,
    val recommendations: List<RecommendItem>,
)

class LoadDashboardUseCase(
    private val userRepo: UserRepository,
    private val bannerRepo: BannerRepository,
    private val recommendRepo: RecommendRepository,
) {
    suspend operator fun invoke(userId: String): DashboardUiModel = supervisorScope {
        // 弱依赖并行启动，单路超时 1.5s，异常降级为空列表
        val bannersDeferred = async {
            fetchOptional(timeoutMs = 1_500L, fallback = emptyList()) {
                bannerRepo.fetchBanners(userId)
            }
        }
        val recommendDeferred = async {
            fetchOptional(timeoutMs = 1_500L, fallback = emptyList()) {
                recommendRepo.fetchRecommendations(userId)
            }
        }

        // 强依赖同步等待：若 fetchUser 失败，取消尚未结束的弱依赖再向上抛出异常
        val user = try {
            userRepo.fetchUser(userId)
        } catch (e: Throwable) {
            coroutineContext.cancelChildren()
            throw e
        }

        DashboardUiModel(
            user = user,
            banners = bannersDeferred.await(),
            recommendations = recommendDeferred.await(),
        )
    }

    private suspend inline fun <T> fetchOptional(
        timeoutMs: Long,
        fallback: T,
        crossinline block: suspend () -> T,
    ): T {
        return try {
            withTimeoutOrNull(timeoutMs) {
                block()
            } ?: fallback
        } catch (e: CancellationException) {
            // 外部协程或 supervisorScope 取消时，绝不吞掉取消信号
            throw e
        } catch (_: Throwable) {
            fallback
        }
    }
}
```

这里有两处细节值得留意：

1. `withTimeoutOrNull(timeoutMs)` 内部在超时后会向内层块抛出 `TimeoutCancellationException`，但 `withTimeoutOrNull` 自己会捕获**属于自己这次超时**的 `TimeoutCancellationException` 并返回 `null`；如果是由**外部**触发的 `CancellationException`（例如用户退出页面），它会穿透 `withTimeoutOrNull` 来到 `catch (e: CancellationException)` 并被原样 `throw e`，从而保证整体取消不被降级逻辑截断。
2. `userRepo.fetchUser` 失败时主动调用 `coroutineContext.cancelChildren()`，因为 `supervisorScope` 本身在有未完成子协程时仍会挂起等待子协程收尾，主动取消能避免强依赖失败后还要白白等弱依赖跑完 1.5 秒。

### 5.2 用 `kotlinx-coroutines-test` 验证取消与降级契约

对于取消协作与超时逻辑，靠手工点击页面很难覆盖竞态条件，建议直接用 `kotlinx-coroutines-test` 的 `runTest` 写单元测试验证行为边界：

```kotlin
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

@OptIn(ExperimentalCoroutinesApi::class)
class LoadDashboardUseCaseTest {

    @Test
    fun `optional branch failure degrades without cancelling siblings`() = runTest {
        val useCase = LoadDashboardUseCase(
            userRepo = FakeUserRepo { UserProfile("u1", "Alice") },
            bannerRepo = FakeBannerRepo { throw IOException("network down") },
            recommendRepo = FakeRecommendRepo { listOf(RecommendItem("item-1")) },
        )

        val result = useCase("u1")

        assertEquals("Alice", result.user.name)
        assertTrue(result.banners.isEmpty())
        assertEquals(1, result.recommendations.size)
    }

    @Test
    fun `cancelling parent job propagates to hanging child immediately`() = runTest {
        var childCleanedUp = false
        val useCase = LoadDashboardUseCase(
            userRepo = FakeUserRepo { UserProfile("u1", "Alice") },
            bannerRepo = FakeBannerRepo {
                try {
                    awaitCancellation()
                } finally {
                    childCleanedUp = true
                }
            },
            recommendRepo = FakeRecommendRepo { emptyList() },
        )

        val job = launch { useCase("u1") }
        runCurrent()
        job.cancel(CancellationException("user left screen"))
        job.join()

        assertTrue("取消父协程后，挂起的子协程必须进入 finally 清理", childCleanedUp)
    }

    @Test
    fun `optional branch triggers fallback when exceeding timeout`() = runTest {
        val useCase = LoadDashboardUseCase(
            userRepo = FakeUserRepo { UserProfile("u1", "Alice") },
            bannerRepo = FakeBannerRepo {
                kotlinx.coroutines.delay(5_000L)
                listOf(Banner("late"))
            },
            recommendRepo = FakeRecommendRepo { emptyList() },
        )

        // runTest 自动推进虚拟时间，无需真实等待 1.5s
        val result = useCase("u1")
        assertTrue(result.banners.isEmpty())
    }
}
```

---

## 6. 排查与 Code Review 自检清单

上线前或排查协程泄漏与异常崩溃时，可以按下面五条逐项核对：

1. **检查所有 `suspend` 函数里的 `try / catch` 与 `runCatching`**：是否把 `CancellationException` 一并捕获并吞掉了？业务通用捕获必须显式 `if (e is CancellationException) throw e`。
2. **检查 `launch` / `async` 的 `context` 参数**：是否错误传入了新建的 `Job()`、`SupervisorJob()` 或 `NonCancellable`，从而切断了外层作用域的父子绑定？
3. **检查 `finally` 块中的 `suspend` 调用**：同步释放用 `use {}` 或普通方法，只有必须在取消后继续执行的异步收尾才用极小粒度的 `withContext(NonCancellable) { ... }` 包裹。
4. **检查密集计算与阻塞式 Java I/O**：长时间不挂起的循环是否按需检查 `ensureActive()` / `yield()`，阻塞库调用是否用 `runInterruptible` 或 `invokeOnCancellation` 对接底层关闭。
5. **检查 `CoroutineExceptionHandler` 的挂载位置**：是否误挂在了 `async` 或普通父协程内部的子 `launch` 上，而不是安装在根 `CoroutineScope` 或 `SupervisorJob` 的直属子协程上。

---

## 参考资料

- [Kotlin Official Docs: Cancellation and timeouts](https://kotlinlang.org/docs/cancellation-and-timeouts.html)
- [Kotlin Official Docs: Coroutine exceptions handling](https://kotlinlang.org/docs/exception-handling.html)
- [Android Developers: Best practices for coroutines in Android](https://developer.android.com/kotlin/coroutines/coroutines-best-practices)
- [kotlinx.coroutines API: CancellableContinuation.resume](https://kotlinlang.org/api/kotlinx.coroutines/kotlinx-coroutines-core/kotlinx.coroutines/-cancellable-continuation/resume.html)
