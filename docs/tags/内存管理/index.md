---
title: 标签：内存管理
description: 与「内存管理」相关的文章共 3 篇
hideArticleMeta: true
---

# 标签：内存管理

共 **3** 篇文章：

- [为什么堆内存还剩一半，JVM 却先触发 Full GC 或进程被强杀](/Java/JVM%E5%A0%86%E5%A4%96%E5%86%85%E5%AD%98OOM%E4%B8%8EG1%E5%A4%A7%E5%AF%B9%E8%B1%A1%E6%8E%92%E6%9F%A5.html) — 剖析堆利用率尚低时 JVM 突发 Full GC 或遭容器 OOM-Killer 强杀的两类根因：堆内 G1 Humongous 连续 Region 碎片化与 To-Space 耗尽，以及堆外 DirectByteBuffer 滞后回收、Metaspace 泄漏与 glibc Arena 膨胀，并给出 NMT、GC 日志与可复现排查路径。
- [Linux Kswapd 水位线、ZRAM 压缩惩罚与 Direct Reclaim 停顿](/Android/Linux%20Kswapd%E6%B0%B4%E4%BD%8D%E7%BA%BF%E3%80%81ZRAM%E5%8E%8B%E7%BC%A9%E6%83%A9%E7%BD%9A%E4%B8%8EDirect%20Reclaim%E5%81%9C%E9%A1%BF.html) — 在 Android 应用的性能工程与高刷体验治理中，流畅度永远是技术团队最为看重的核心指标之一。在很多工程师的直觉模型中，内存与卡顿之间的因果链条通常非常单一： “只要应用没有发生剧烈的 Java 堆内存泄漏，内存占用没有触碰系统设定的单进程上限，
- [Android lmkd 与 PSI 水位决策机制](/Android/Android%20lmkd%E4%B8%8EPSI%E6%B0%B4%E4%BD%8D%E5%86%B3%E7%AD%96%E6%9C%BA%E5%88%B6.html) — 在日常使用 Android 手机或开发大型 App 时，几乎所有人都遭遇过这种令人匪夷所思的体验： “手机明明配备了 8GB 甚至 12GB 的超大运存，前台只开了一个相机或大型游戏，切回微信或后台应用仅仅过了两分钟，应用居然直接被系统杀掉重新冷启动了。” 面对这一现象，
