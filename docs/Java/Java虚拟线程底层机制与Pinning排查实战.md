---
title: 'Java 虚拟线程底层机制、Pinning 排查与高并发迁移实战'
description: '剖析 Java 虚拟线程（Virtual Threads）的 Continuation 栈帧切分与 ForkJoinPool FIFO 调度机制，对比 JDK 21 与 JDK 24（JEP 491）下 synchronized 锁钉住行为变化，并给出 JFR 监控、jcmd 线程转储、ScopedValue 替代 ThreadLocal 及 Semaphore 限流实战方案。'
categories: [Java]
tags: [java, 并发, JVM, ForkJoinPool, ThreadLocal, 性能优化]
created: 2026-12-05
---

# Java 虚拟线程底层机制、Pinning 排查与高并发迁移实战

把一个 I/O 密集型 Spring Boot 或 Netty/Tomcat 服务迁移到 JDK 21 的虚拟线程（Virtual Threads）后，线上压测经常出现反直觉的结果：简单接口的 QPS 确实拉上去了，但某些包含数据库连接池、缓存加载或老旧 SDK 调用的链路，吞吐量不仅没有提升，P99 延迟反而比原来使用固定线程池时高出数倍，甚至触发连接池超时和内存告警。

这类退化并不是因为虚拟线程不够“轻量”，而是把平台线程时代建立的并发假设直接套用到了虚拟线程上。虚拟线程改变了**阻塞的代价**与**线程数量的量级**，却没有取消底层的 OS 线程绑定条件、下游连接上限，以及每个线程独立持有的内存引用。要安全地把高并发服务迁入虚拟线程模型，需要先把它的调度模型、栈帧切分、载体线程钉住（Pinning）与上下文传递机制拆开看清楚。

---

## 1. 为什么平台线程池在 I/O 密集场景受限

在传统的 `java.lang.Thread`（即平台线程）模型下，JVM 里的每一个 `Thread` 实例都与操作系统的内核线程呈 1:1 映射。这种映射在面对高并发 I/O 时存在两个硬约束：

1. **内存与上下文切换成本高**：每创建一个平台线程，操作系统通常会预留约 1 MB 的原生线程栈空间（`-Xss`）。单机承载上万个并发请求时，仅线程栈本身就会吃掉数 GB 的进程虚拟内存与常驻内存；线程调度与上下文切换也完全依赖内核调度器，陷入内核态保存和恢复寄存器状态会带来明显的 CPU 开销。
2. **吞吐量受利特尔法则（Little's Law）锁死**：假设单次请求耗时 $W = 50\text{ ms}$（其中 49 ms 在等下游 HTTP 或 SQL 返回），服务器配置了 $N = 200$ 个工作线程，那么系统的理论并发吞吐上限就是 $\lambda = N / W = 200 / 0.05 = 4,000\text{ req/s}$。想再往上扩并发，要么硬加线程数直到内存与调度拖垮节点，要么把整套代码重写为 `CompletableFuture` 或 WebFlux 响应式回调——代价是堆栈跟踪断裂、调试困难，且传染整条调用链。

虚拟线程（JEP 444，JDK 21 正式发布）采用的是由 JVM 在用户态实现的 `M:N` 调度模型：大量虚拟线程（`M`）复用少量平台线程（`N`，称为载体线程 **Carrier Thread**）。当虚拟线程执行阻塞 I/O 时，JVM 自动把它从载体线程上卸载下来，让载体线程立刻去执行队列里的下一个虚拟线程，从而保留同步阻塞式的代码写法，同时获得接近异步非阻塞的资源利用率。

---

## 2. 虚拟线程的底层调度：Continuation 与 ForkJoinPool

一个虚拟线程本质上由两部分组成：**一段可挂起恢复的执行续体（`Continuation`）**，以及**一个负责分发任务的调度器（`Scheduler`）**。

### 2.1 `Continuation` 挂载、卸载与堆上栈帧复制

传统方法调用把局部变量、操作数栈和返回地址压在操作系统分配的连续栈内存里，线程阻塞时由内核挂起整条栈。虚拟线程不能独占内核栈，它的调用栈由 JVM 拆分成按需增长的 `StackChunk` 对象，存放在 **Java 堆（Heap）** 中。

一次典型的阻塞 I/O 流转过程如下：

```mermaid
flowchart TD
    A["虚拟线程被提交到调度器"] --> B["Mount: 绑定到空闲 Carrier Thread"]
    B --> C["执行 Java 业务代码, 遇到 socket.read 等阻塞点"]
    C --> D["JDK 底层将阻塞点适配为非阻塞事件注册到 Poller"]
    D --> E["Continuation.yield: 冻结调用栈并拷贝到堆上 StackChunk"]
    E --> F["Unmount: Carrier Thread 立即释放去执行其他虚拟线程"]
    F --> G["Poller 收到内核 epoll / kqueue 就绪通知"]
    G --> H["将虚拟线程重新投递到调度器队列"]
    H --> I["Mount 到任意空闲 Carrier Thread 并恢复栈帧继续执行"]
```

有三个工程细节容易被忽略：

- **Carrier Thread 不是固定绑定的**：虚拟线程在 `yield` 后再次被唤醒时，完全可能挂载到另一条不同的载体线程上。因此，任何依赖“同一请求始终运行在同一个底层 OS 线程上”的假设（例如读取 `Thread.currentThread()` 的载体线程状态）都是不成立的。
- **栈帧按需分配，但深递归依然消耗堆内存**：刚创建的虚拟线程初始只占几百字节元数据，比 1 MB 的平台线程栈小得多；但如果代码在虚拟线程内跑几千层深递归或持有超大局部数组，对应的 `StackChunk` 依然会在 Java 堆上扩展并计入 GC 压力。
- **阻塞点由 JDK 类库透明重排**：`java.io`、`java.net`、`java.nio.channels`、`LockSupport.park()` 以及 `Thread.sleep()` 都已经在 JDK 内部重构过，在虚拟线程中调用它们不会阻塞内核线程，而是触发 `Continuation.yield()`。

### 2.2 专用 FIFO `ForkJoinPool` 与配置边界

虚拟线程默认不使用处理并行流（Parallel Stream）和 `CompletableFuture` 的 `ForkJoinPool.commonPool()`，而是由 JDK 单独维护了一个运行在 **FIFO（先入先出）** 异步模式下的 `ForkJoinPool`（`commonPool` 默认是 LIFO 模式，更适合分治计算局部性；而网络请求场景下 FIFO 能降低长尾延迟）。

该调度器默认开启的载体线程并行度等于 `Runtime.getRuntime().availableProcessors()`，可以通过以下 JVM 启动参数微调：

| 参数                                       | 默认值                        | 作用说明                                                                |
| :----------------------------------------- | :---------------------------- | :---------------------------------------------------------------------- |
| `-Djdk.virtualThreadScheduler.parallelism` | CPU 核心数                    | 调度器目标并行度，即正常情况下活跃的载体线程数量                        |
| `-Djdk.virtualThreadScheduler.maxPoolSize` | 256                           | 当出现载体线程被阻塞或 Pinning 时，调度器允许临时扩容的最大平台线程上限 |
| `-Djdk.virtualThreadScheduler.minRunnable` | `parallelism / 2`（至少为 1） | 维持活跃可运行载体线程的最小数量阈值                                    |

::: warning 虚拟线程适合 I/O 密集型，不加速 CPU 密集型任务
如果一个任务全程在做加密、压缩、矩阵计算或死循环解析 JSON，期间没有任何 `park` 或阻塞 I/O，它就不会触发 `yield`。此时调度器上的载体线程仍然只有 CPU 核心数那么多，虚拟线程既不能凭空变出更多算力，还会多出一层挂载与调度开销。
:::

---

## 3. 载体线程钉住（Pinning）：JDK 21 与 JDK 24 的分水岭

在虚拟线程刚随 JDK 21 落地时，线上最常见的吞吐量塌方原因就是 **Pinning（载体线程钉住）**。

### 3.1 为什么会出现 Pinning

虚拟线程要执行 `Unmount`，前提是 JVM 能够安全地把当前调用栈从载体线程上整段冻结并搬到堆上，且在恢复时允许换到另一个载体线程继续执行。

在 **JDK 21 到 JDK 23** 中，存在两类无法安全卸载的场景：

1. **栈上存在 Native 栈帧（JNI 或 FFM 外部函数调用）**：C/C++ 栈帧不在 JVM 的控制范围内，无法在 Java 堆上冻结与迁移，也无法安全更换 OS 线程。
2. **在 `synchronized` 代码块或 `synchronized` 方法内发生阻塞**：JVM 原有的对象监视器（Object Monitor）在底层直接记录了**载体平台线程**的持有关系。如果虚拟线程在持有 `synchronized` 锁时卸载，另一条虚拟线程恰好又调度到同一个载体线程上尝试进入同一个监视器，就会发生重入误判或死锁风险。因此 JVM 在这几个版本里选择直接“钉住”：允许进入 `synchronized`，但只要锁还没释放，内部的任何 `LockSupport.park()`、数据库驱动 socket 等待或 `Object.wait()` 都不会卸载载体线程，而是把宝贵的 OS 线程一起挂起等待。

如果并发请求大量涌入一个带 `synchronized` 的连接池（例如某些旧版 JDBC 驱动、日志框架 Appender 或自研缓存加载方法），调度器里有限的载体线程会迅速被全部钉死，后续即使是非阻塞的普通虚拟线程也排不上载体线程，整个服务表现为 CPU 接近 0% 但接口全部超时。

### 3.2 JDK 24（JEP 491）如何解除 `synchronized` 钉住

在 **JDK 24** 中落地的 **JEP 491（Synchronize Virtual Threads without Pinning）** 彻底重写了 JVM 内部的监视器持有模型：

- JVM 不再把对象监视器的持有权和重入计数绑定到载体平台线程，而是直接关联到**虚拟线程自身**。
- 当虚拟线程在 `synchronized` 块内执行阻塞操作或调用 `Object.wait()` 时，它可以先释放载体线程完成 `Unmount`；等锁可用或 I/O 就绪后，再重新挂载到任意载体线程上继续持有该监视器。

不同版本下的行为差异可以对照如下：

| 阻塞时所处的执行上下文                         | JDK 21 – JDK 23 行为           | JDK 24+（JEP 491）行为                   |
| :--------------------------------------------- | :----------------------------- | :--------------------------------------- |
| `ReentrantLock` 临界区内阻塞                   | 正常 Unmount，不钉住           | 正常 Unmount，不钉住                     |
| `synchronized` 方法或代码块内阻塞              | **发生 Pinning**，占住载体线程 | **正常 Unmount**，不再钉住               |
| `synchronized` 内调用 `Object.wait()`          | **发生 Pinning**，占住载体线程 | **正常 Unmount**，不再钉住               |
| JNI / FFM Native 方法执行中阻塞                | **发生 Pinning**               | **仍然 Pinning**（原生栈帧无法安全迁移） |
| 类初始化阶段（静态代码块或静态变量初始化）阻塞 | **发生 Pinning**               | **仍然 Pinning**                         |

::: info 关于 `-Djdk.tracePinnedThreads` 的版本变化
在 JDK 21–23 中，常用 `-Djdk.tracePinnedThreads=full` 或 `short` 在控制台打印 Pinning 堆栈。但在 JDK 24 中，随着 `synchronized` 钉住被消除，**该系统属性已被移除**（且在 JDK 21 上开启 `full` 模式也存在引发额外死锁/日志阻塞的已知风险）。生产环境无论哪个版本，都应以 **JFR（Java Flight Recorder）** 作为标准的诊断手段。
:::

### 3.3 线上 Pinning 与线程状态诊断实战

当怀疑线上服务存在 Pinning 或虚拟线程积压时，有两套无侵入诊断工具可以直接使用。

**1. 使用 JFR 采集 `jdk.VirtualThreadPinned` 事件**

`jdk.VirtualThreadPinned` 事件默认阈值通常为 `20ms`（即载体线程被钉住超过 20 毫秒时记录一次包含完整调用栈的事件）。可以通过 `jcmd` 在不停机的情况下开启一段 60 秒的飞行记录：

```bash
# 1. 查找目标 Java 进程 PID
jcmd -l

# 2. 启动 60 秒 JFR 录制（profile 配置或默认配置均包含虚拟线程相关事件）
jcmd <pid> JFR.start name=vt-pin settings=profile duration=60s filename=/tmp/vt-pin.jfr

# 3. 录制完成后，直接用 jfr CLI 过滤 Pinning 与提交失败事件
jfr print --events jdk.VirtualThreadPinned,jdk.VirtualThreadSubmitFailed /tmp/vt-pin.jfr
```

在输出堆栈里，重点看紧邻底层 `park()` 之上的第一个业务方法或三方库方法：

- 若当前生产环境停留在 **JDK 21 LTS**，且栈帧中出现旧版 JDBC 驱动、Apache HttpClient 4.x 或自研同步缓存的 `synchronized`，需要将其替换为 `java.util.concurrent.locks.ReentrantLock`，或升级到已适配虚拟线程的驱动版本。
- 若已经运行在 **JDK 24+**，一旦看到 `jdk.VirtualThreadPinned`，则基本可以锁定为 JNI 原生调用阻塞或类的静态初始化块中执行了耗时操作。

**2. 使用 `jcmd Thread.dump_to_file` 排查百万级线程积压**

传统的 `jstack` 或 `jcmd <pid> Thread.print` 只面向平台线程，不仅会漏掉处于卸载状态的虚拟线程，在线程数达到数万级时还容易把输出通道卡死。JDK 21 提供了专门的异步文件转储命令：

```bash
# 导出为纯文本树状视图（按 ThreadContainer 层级分组）
jcmd <pid> Thread.dump_to_file -format=text /tmp/threads.txt

# 导出为结构化 JSON（便于配合 jq 统计各堆栈上的阻塞数量）
jcmd <pid> Thread.dump_to_file -format=json /tmp/threads.json
```

利用 JSON 输出可以快速统计当前究竟有多少条虚拟线程停在同一个下游等待点上（例如全部卡在某张数据库表的连接获取上）。

---

## 4. 迁移实战中的三大工程陷阱与重构策略

解决了 Pinning 之后，在真实业务迁移中还经常踩中以下三个结构性问题。

### 4.1 反模式：把虚拟线程放进“线程池”复用

习惯了 `Executors.newFixedThreadPool` 的开发者，常会在迁移时试图创建“固定大小的虚拟线程池”来限制并发度，甚至用 Apache Commons Pool 去池化虚拟线程。

这是完全错误的做法：

- 平台线程池存在的意义，是分摊 OS 线程昂贵的创建与销毁成本；而虚拟线程只是堆上的一个轻量级 Java 对象，用完即弃，**绝不应该被池化**。
- 正确用法是 **One-task-one-virtual-thread（每个任务一个虚拟线程）**：直接通过 `Executors.newVirtualThreadPerTaskExecutor()` 为每个请求或子任务创建独立的虚拟线程，任务结束即回收。

### 4.2 用 `Semaphore` 重建下游背压（Backpressure）

那为什么不能无限制地放任虚拟线程去请求数据库或下游微服务？因为过去“200 个平台线程”其实隐式地替整个服务充当了**并发限流器**——同一时间最多只有 200 个请求能打到数据库、Redis 或内存缓存构建逻辑上。

一旦换成 `newVirtualThreadPerTaskExecutor()`，上游瞬间打进 10,000 个请求就会真的派生出 10,000 个并发虚拟线程。如果下游连接池只有 50 个连接，或者某次缓存击穿同时触发了上万次昂贵计算，就会直接把数据库连接打满或把本机堆内存撑爆。

正确的做法是：**不再用线程池大小限制并发，而是针对稀缺资源显式引入 `Semaphore` 做背压控制**。

```java
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;

public class DownstreamClient {
    // 对外部核心依赖或高内存消耗操作设置明确的并发上限
    private final Semaphore concurrencyLimit = new Semaphore(64);

    public String queryOrderWithBackpressure(String orderId) throws InterruptedException {
        // 虚拟线程在 Semaphore.acquire() 上等待时会正常 Unmount，不会占用 Carrier Thread
        concurrencyLimit.acquire();
        try {
            return executeBlockingRpcOrSql(orderId);
        } finally {
            concurrencyLimit.release();
        }
    }

    private String executeBlockingRpcOrSql(String orderId) {
        // 模拟阻塞式数据库或 RPC 调用
        return "order-" + orderId;
    }

    public static void main(String[] args) {
        var client = new DownstreamClient();
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < 10_000; i++) {
                final String id = String.valueOf(i);
                executor.submit(() -> client.queryOrderWithBackpressure(id));
            }
        }
    }
}
```

当 `concurrencyLimit` 耗尽时，第 65 到第 10,000 个虚拟线程会在 `acquire()` 上直接 `park` 并让出载体线程，整个系统的载体线程依然保持健康，同时下游资源也不会被瞬时流量冲垮。

### 4.3 `ThreadLocal` 内存膨胀与 `ScopedValue` 替代方案

在平台线程池中，线程只有几百条，且很多框架把 `SimpleDateFormat`、大型 `byte[]` 缓冲区、Jackson `ObjectMapper` 或 MDC 上下文放进 `ThreadLocal` 里作为“线程内缓存”复用。

切换到每请求一个虚拟线程的模型后，这套写法会立刻反噬：

1. **缓存失去复用意义且引发内存暴涨**：100 万条虚拟线程就会创建 100 万份 `ThreadLocalMap` 副本；如果某份副本里塞了一个 16 KB 的临时数组，就会直接多占出十几 GB 的堆内存。
2. **上下文传播与泄漏风险**：`ThreadLocal` 可变（`set`/`remove` 必须严格成对出现），且子线程通过 `InheritableThreadLocal` 继承时必须整张表拷贝。

针对**“只读请求上下文向下透传”**（例如 `TraceId`、当前登录用户信息、租户 ID），OpenJDK 推出了 **`ScopedValue`**（JDK 21–24 预览，**JEP 506 在 JDK 25 正式定稿**）作为轻量级替代品：

- **不可变且生命周期严格受限**：通过 `ScopedValue.where(KEY, value).run(...)` 或 `.call(...)` 绑定值，作用域结束后自动解绑，不存在忘记 `remove()` 引起的上下文污染或泄漏。
- **结构化并发下零拷贝共享**：配合 `StructuredTaskScope` 派生成百上千个子虚拟线程时，子线程直接读取父作用域的绑定，无需像 `InheritableThreadLocal` 那样复制整个映射表。

```java
import java.util.concurrent.Callable;

public class TraceContextExample {
    // 声明为 static final 不可变键，无 set() 方法
    private static final ScopedValue<String> TRACE_ID = ScopedValue.newInstance();

    public static void handleRequest(String traceId) throws Exception {
        // JDK 24 (JEP 487) 及 JDK 25 (JEP 506) 统一采用链式 Carrier 写法
        String result = ScopedValue.where(TRACE_ID, traceId).call(() -> {
            return processBusiness();
        });
        System.out.println("Result: " + result);
    }

    private static String processBusiness() {
        // 作用域内任意深度的调用均可读取，且无法中途篡改
        String currentTrace = TRACE_ID.orElse("unknown");
        return "handled[" + currentTrace + "]";
    }
}
```

对于原本依赖 `ThreadLocal` 缓存重型对象的工具类（如旧版缓冲区、加密 Cipher 实例），迁移时应改用固定容量池（如全局有界对象池）或直接使用线程安全的无状态实现，避免为每条虚拟线程单独分配重量级对象。

---

## 5. 生产环境迁移检查清单

在把现有服务（例如 Spring Boot 3.2+ 开启 `spring.threads.virtual.enabled=true`）切到虚拟线程之前，可以按以下顺序做一轮逐项核查：

1. **锁定任务画像**：确认瓶颈确实在阻塞式网络 I/O、RPC 或 JDBC 等待，而非纯 CPU 密集计算；CPU 密集型计算保留在专用平台线程池中。
2. **核查 JDK 版本与三方依赖 Pinning**：
   - 若运行在 JDK 21–23，压测期间必须挂上 JFR 采样 `jdk.VirtualThreadPinned`，排查连接池、日志组件或缓存锁里的 `synchronized` + 阻塞调用，优先升级依赖版本或替换为 `ReentrantLock`；
   - 若运行在 JDK 24+，`synchronized` 不再触发 Pinning，重点排查 JNI 调用和静态类初始化块中的阻塞逻辑。
3. **补齐下游资源隔离**：审查数据库（HikariCP）、Redis、HTTP 客户端连接池与外部调用限流阈值，对高耗时或内存敏感链路显式加上 `Semaphore` 控制并发度。
4. **清理滥用的 `ThreadLocal`**：禁止把大对象缓冲区塞入 `ThreadLocal`，只读上下文透传优先评估迁移至 `ScopedValue`。
5. **切换监控与排障工具链**：确认监控面板已接入 JFR 虚拟线程事件（`VirtualThreadStart` / `VirtualThreadEnd` / `VirtualThreadPinned`），线上应急脚本改用 `jcmd <pid> Thread.dump_to_file` 替代 `jstack`。

---

## 参考资料

- [JEP 444: Virtual Threads（OpenJDK 官方规范，JDK 21）](https://openjdk.org/jeps/444)
- [JEP 491: Synchronize Virtual Threads without Pinning（OpenJDK 官方规范，JDK 24）](https://openjdk.org/jeps/491)
- [JEP 506: Scoped Values（OpenJDK 官方规范，JDK 25）](https://openjdk.org/jeps/506)
- [Oracle Java Documentation: Virtual Threads & Diagnostic Tools](https://docs.oracle.com/en/java/javase/21/core/virtual-threads.html)
