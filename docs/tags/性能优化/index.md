---
title: 标签：性能优化
description: 与「性能优化」相关的文章共 11 篇
hideArticleMeta: true
---

# 标签：性能优化

共 **11** 篇文章：

- [为什么堆内存还剩一半，JVM 却先触发 Full GC 或进程被强杀](/Java/JVM%E5%A0%86%E5%A4%96%E5%86%85%E5%AD%98OOM%E4%B8%8EG1%E5%A4%A7%E5%AF%B9%E8%B1%A1%E6%8E%92%E6%9F%A5.html) — 剖析堆利用率尚低时 JVM 突发 Full GC 或遭容器 OOM-Killer 强杀的两类根因：堆内 G1 Humongous 连续 Region 碎片化与 To-Space 耗尽，以及堆外 DirectByteBuffer 滞后回收、Metaspace 泄漏与 glibc Arena 膨胀，并给出 NMT、GC 日志与可复现排查路径。
- [Compose 与 View 混排的生命周期对齐：ViewCompositionStrategy、视图池与 AndroidView 复用](/Android/Compose/Compose%E4%B8%8EView%E6%B7%B7%E6%8E%92%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F%E4%B8%8E%E5%A4%8D%E7%94%A8%E6%9C%BA%E5%88%B6.html) — 拆解 ComposeView 嵌入 Fragment、RecyclerView 时的生命周期错位根因，对比 ViewCompositionStrategy 四种销毁策略与 PoolingContainer 机制，剖析 LazyColumn 中 AndroidView 的 onReset/onRelease 复用路径，并给出嵌套滚动、WindowInsets 与单测验证方案。
- [KV Cache、GQA 与 PagedAttention：大模型推理的显存与带宽边界](/Ai/KVCache%E4%B8%8EPagedAttention%E6%8E%A8%E7%90%86%E6%9C%BA%E5%88%B6.html) — 剖析大模型推理为何在解码阶段先撞上显存带宽墙，推导 KV Cache 显存占用与 Roofline 算术强度边界，拆解 MHA、GQA 与 MLA 的架构压缩原理，并结合 PagedAttention 分页块表、前缀缓存与 Chunked Prefill 给出工程量化与指标排查方法。
- [Kotlin 结构化并发、取消协作与异常传播底层实战](/Kotlin/Kotlin%E7%BB%93%E6%9E%84%E5%8C%96%E5%B9%B6%E5%8F%91%E4%B8%8E%E5%8F%96%E6%B6%88%E5%8D%8F%E4%BD%9C%E6%9C%BA%E5%88%B6%E5%AE%9E%E6%88%98.html) — 深入剖析 Kotlin 协程结构化并发与 Job 树状态机，拆解 CancellationException 被吞、launch(SupervisorJob()) 失效、finally 挂起清理与 NonCancellable 边界、async 异常传播及回调取消协作机制，附聚合单测。
- [Java 虚拟线程底层机制、Pinning 排查与高并发迁移实战](/Java/Java%E8%99%9A%E6%8B%9F%E7%BA%BF%E7%A8%8B%E5%BA%95%E5%B1%82%E6%9C%BA%E5%88%B6%E4%B8%8EPinning%E6%8E%92%E6%9F%A5%E5%AE%9E%E6%88%98.html) — 剖析 Java 虚拟线程（Virtual Threads）的 Continuation 栈帧切分与 ForkJoinPool FIFO 调度机制，对比 JDK 21 与 JDK 24（JEP 491）下 synchronized 锁钉住行为变化，并给出 JFR 监控、jcmd 线程转储、ScopedValue 替代 ThreadLocal 及 Semaphore 限流实战方案。
- [R8 全模式优化、Keep 规则陷阱与包体积瘦身实战](/Android/R8%E5%85%A8%E6%A8%A1%E5%BC%8F%E4%BC%98%E5%8C%96%E4%B8%8EKeep%E8%A7%84%E5%88%99%E5%AE%9E%E6%88%98.html) — 剖析 AGP 8.0 默认开启 R8 Full Mode 后的代码裁剪、优化与混淆机制，拆解 Signature 泛型擦除、反射崩溃及宽泛 Keep 规则导致的包体积膨胀问题，结合 keepattributes、条件规则 -if、资源严格裁剪及 apkanalyzer 排查给出可落地的治理方案。
- [Compose Snapshot 状态系统与重组优化实战](/Android/Compose/ComposeSnapshot%E4%B8%8E%E9%87%8D%E7%BB%84%E4%BC%98%E5%8C%96.html) — 深入剖析 Jetpack Compose Snapshot 状态快照与重组优化机制。涵盖 StateRecord 多版本隔离、RecomposeScope 作用域划分与 inline 容器陷阱、编译器稳定性推断与 Strong Skipping Mode，以及延迟状态读取和 Compiler Metrics 排查方案。
- [ART 并发复制 GC、CMC 机制与线程安全点停顿](/Android/ART%E5%B9%B6%E5%8F%91%E5%A4%8D%E5%88%B6GC%E3%80%81CMC%E6%9C%BA%E5%88%B6%E4%B8%8E%E7%BA%BF%E7%A8%8B%E5%AE%89%E5%85%A8%E7%82%B9%E5%81%9C%E9%A1%BF.html) — 在 Android 现代移动端应用的高性能演进过程中，流畅度治理始终是各工程团队的核心关注点。当我们翻开系统监控日志或在线 APM 告警，常能看到类似这样的反常现象： 界面在列表滑动或动画展开时出现了肉眼可见的顿挫与跳帧，系统丢帧指标亮起红灯。然而开发者检索日志，
- [EAS 能效调度、CPUFreq 调频延迟与 Task Cgroup 核迁移](/Android/EAS%E8%83%BD%E6%95%88%E8%B0%83%E5%BA%A6%E3%80%81CPUFreq%E8%B0%83%E9%A2%91%E5%BB%B6%E8%BF%9F%E4%B8%8ETask%20Cgroup%E6%A0%B8%E8%BF%81%E7%A7%BB.html) — 在 Android 性能调优与卡顿治理的深度实践中，许多资深工程师都曾面对过一组极具迷惑性的监控数据： 当线上用户或线下自动化测试频繁上报滑动卡顿、丢帧告警时，我们调取设备全局状态与 APM 指标，往往会发现系统呈现出一种“看似极度闲暇”的假象： - 全局 CPU 使用率仅在 20% 到 30% 之
- [ANR 底层剖析：Input 超时、同步屏障泄漏与优先级反转](/Android/ANR%E5%BA%95%E5%B1%82%E5%89%96%E6%9E%90%EF%BC%9AInput%E8%B6%85%E6%97%B6%E3%80%81%E5%90%8C%E6%AD%A5%E5%B1%8F%E9%9A%9C%E6%B3%84%E6%BC%8F%E4%B8%8E%E4%BC%98%E5%85%88%E7%BA%A7%E5%8F%8D%E8%BD%AC.html) — 在 Android 移动端稳定性治理中，ANR（Application Not Responding，应用无响应）是仅次于 Crash 的核心指标。它直接关联到 Google Play 的坏账率考核与国内各大应用商店的体验分级评定。 在日常排查中，
- [冷启动底层剖析：Zygote 孵化、Page Fault 与 Baseline Profile](/Android/%E5%86%B7%E5%90%AF%E5%8A%A8%E5%BA%95%E5%B1%82%E5%89%96%E6%9E%90%EF%BC%9AZygote%E5%AD%B5%E5%8C%96%E3%80%81Page%20Fault%E4%B8%8EBaseline%20Profile.html) — 在移动端体验治理中，冷启动速度直接决定了用户对应用性能的第一印象。 不少工程团队在启动优化上投入了大量精力： - 重构 Application.onCreate()，将非核心 SDK 剥离并推迟初始化； - 使用并行任务图将耗时操作拆分至工作线程池；
