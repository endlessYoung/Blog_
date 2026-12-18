---
title: 标签：GC
description: 与「GC」相关的文章共 3 篇
hideArticleMeta: true
---

# 标签：GC

共 **3** 篇文章：

- [为什么堆内存还剩一半，JVM 却先触发 Full GC 或进程被强杀](/Java/JVM%E5%A0%86%E5%A4%96%E5%86%85%E5%AD%98OOM%E4%B8%8EG1%E5%A4%A7%E5%AF%B9%E8%B1%A1%E6%8E%92%E6%9F%A5.html) — 剖析堆利用率尚低时 JVM 突发 Full GC 或遭容器 OOM-Killer 强杀的两类根因：堆内 G1 Humongous 连续 Region 碎片化与 To-Space 耗尽，以及堆外 DirectByteBuffer 滞后回收、Metaspace 泄漏与 glibc Arena 膨胀，并给出 NMT、GC 日志与可复现排查路径。
- [ART 并发复制 GC、CMC 机制与线程安全点停顿](/Android/ART%E5%B9%B6%E5%8F%91%E5%A4%8D%E5%88%B6GC%E3%80%81CMC%E6%9C%BA%E5%88%B6%E4%B8%8E%E7%BA%BF%E7%A8%8B%E5%AE%89%E5%85%A8%E7%82%B9%E5%81%9C%E9%A1%BF.html) — 在 Android 现代移动端应用的高性能演进过程中，流畅度治理始终是各工程团队的核心关注点。当我们翻开系统监控日志或在线 APM 告警，常能看到类似这样的反常现象： 界面在列表滑动或动画展开时出现了肉眼可见的顿挫与跳帧，系统丢帧指标亮起红灯。然而开发者检索日志，
- [GC算法](/Java/GC%E7%AE%97%E6%B3%95.html) — 同一段内存上的标记-清除、复制和整理，以及分代、卡表和三色标记。
