---
title: 标签：JVM
description: 与「JVM」相关的文章共 4 篇
hideArticleMeta: true
---

# 标签：JVM

共 **4** 篇文章：

- [为什么堆内存还剩一半，JVM 却先触发 Full GC 或进程被强杀](/Java/JVM%E5%A0%86%E5%A4%96%E5%86%85%E5%AD%98OOM%E4%B8%8EG1%E5%A4%A7%E5%AF%B9%E8%B1%A1%E6%8E%92%E6%9F%A5.html) — 剖析堆利用率尚低时 JVM 突发 Full GC 或遭容器 OOM-Killer 强杀的两类根因：堆内 G1 Humongous 连续 Region 碎片化与 To-Space 耗尽，以及堆外 DirectByteBuffer 滞后回收、Metaspace 泄漏与 glibc Arena 膨胀，并给出 NMT、GC 日志与可复现排查路径。
- [Java 虚拟线程底层机制、Pinning 排查与高并发迁移实战](/Java/Java%E8%99%9A%E6%8B%9F%E7%BA%BF%E7%A8%8B%E5%BA%95%E5%B1%82%E6%9C%BA%E5%88%B6%E4%B8%8EPinning%E6%8E%92%E6%9F%A5%E5%AE%9E%E6%88%98.html) — 剖析 Java 虚拟线程（Virtual Threads）的 Continuation 栈帧切分与 ForkJoinPool FIFO 调度机制，对比 JDK 21 与 JDK 24（JEP 491）下 synchronized 锁钉住行为变化，并给出 JFR 监控、jcmd 线程转储、ScopedValue 替代 ThreadLocal 及 Semaphore 限流实战方案。
- [JVM](/Java/JVM%E6%A6%82%E8%BF%B0.html) — Java虚拟机（JVM）是Java程序的运行时环境，它抽象了底层硬件和操作系统的差异，使得Java程序可以在不同平台上运行。JVM的“分布”可以理解为JVM在不同操作系统和硬件平台上的实现，以及JVM的结构和各个部分的功能分布。
- [JVM分区](/Java/JVM%E5%88%86%E5%8C%BA.html) — JVM内存的管理与分区对于理解Java应用程序的性能、垃圾回收（GC）机制以及内存调优非常关键。JVM内存主要分为以下几个区域，每个区域都有特定的用途和管理机制。
