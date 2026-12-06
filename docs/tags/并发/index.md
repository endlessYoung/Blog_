---
title: 标签：并发
description: 与「并发」相关的文章共 4 篇
hideArticleMeta: true
---

# 标签：并发

共 **4** 篇文章：

- [Kotlin 结构化并发、取消协作与异常传播底层实战](/Kotlin/Kotlin%E7%BB%93%E6%9E%84%E5%8C%96%E5%B9%B6%E5%8F%91%E4%B8%8E%E5%8F%96%E6%B6%88%E5%8D%8F%E4%BD%9C%E6%9C%BA%E5%88%B6%E5%AE%9E%E6%88%98.html) — 深入剖析 Kotlin 协程结构化并发与 Job 树状态机，拆解 CancellationException 被吞、launch(SupervisorJob()) 失效、finally 挂起清理与 NonCancellable 边界、async 异常传播及回调取消协作机制，附聚合单测。
- [Java 虚拟线程底层机制、Pinning 排查与高并发迁移实战](/Java/Java%E8%99%9A%E6%8B%9F%E7%BA%BF%E7%A8%8B%E5%BA%95%E5%B1%82%E6%9C%BA%E5%88%B6%E4%B8%8EPinning%E6%8E%92%E6%9F%A5%E5%AE%9E%E6%88%98.html) — 剖析 Java 虚拟线程（Virtual Threads）的 Continuation 栈帧切分与 ForkJoinPool FIFO 调度机制，对比 JDK 21 与 JDK 24（JEP 491）下 synchronized 锁钉住行为变化，并给出 JFR 监控、jcmd 线程转储、ScopedValue 替代 ThreadLocal 及 Semaphore 限流实战方案。
- [ART Monitor 锁膨胀、Linux Futex 挂起与优先级反转](/Android/ART%20Monitor%E9%94%81%E8%86%A8%E8%83%80%E3%80%81Linux%20Futex%E6%8C%82%E8%B5%B7%E4%B8%8E%E4%BC%98%E5%85%88%E7%BA%A7%E5%8F%8D%E8%BD%AC.html) — 在 Android 移动端性能工程与流畅度治理的实践中，多线程并发安全与界面响应性能常常处于微妙的博弈之中。为了防止共享状态在并发读写时出现数据错乱，工程师最直接、最熟悉的防护手段就是使用互斥锁——无论是在 Java 中给方法或代码块加上 synchronized，
- [拆解 CoroutineScheduler：少量 CPU 线程如何支撑十万协程](/Kotlin/CoroutineScheduler%E5%BA%95%E5%B1%82%E7%BC%96%E6%8E%92.html) — 很多人在初学 Kotlin 协程时，都听过这样一句宣传语：“协程是轻量级线程，一台设备能轻松并发运行数十万个协程。” 然而只要稍加探究源码，就会发现一个令人困惑的矛盾事实： 在 Dispatchers.Default 调度器底层，线程池的线程数其实默认就等于设备的 CPU 核心数。
