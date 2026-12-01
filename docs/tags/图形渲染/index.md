---
title: 标签：图形渲染
description: 与「图形渲染」相关的文章共 3 篇
hideArticleMeta: true
---

# 标签：图形渲染

共 **3** 篇文章：

- [BufferQueue 跨进程状态机、SurfaceFlinger 合成节拍与 HWC 硬件直通](/Android/BufferQueue%E8%B7%A8%E8%BF%9B%E7%A8%8B%E7%8A%B6%E6%80%81%E6%9C%BA%E3%80%81SurfaceFlinger%E5%90%88%E6%88%90%E8%8A%82%E6%8B%8D%E4%B8%8EHWC%E7%A1%AC%E4%BB%B6%E7%9B%B4%E9%80%9A.html) — 在 Android 移动应用性能优化的漫长探索中，“掉帧”与“卡顿”始终是直接冲击用户核心体验的高频痛点。为了攻克这一难题，工程团队往往会在 UI 主线程与渲染管线上倾注大量心力：重构复杂布局、消除嵌套层级、优化列表 ViewHolder 的绑定逻辑，并将密集的业务计算彻底从主线程剥离。
- [RenderThread 硬件加速、Shader 编译停顿与 GPU Fence 回压](/Android/RenderThread%E7%A1%AC%E4%BB%B6%E5%8A%A0%E9%80%9F%E3%80%81Shader%E7%BC%96%E8%AF%91%E5%81%9C%E9%A1%BF%E4%B8%8EGPU%20Fence%E5%9B%9E%E5%8E%8B.html) — 在 Android 性能调优与掉帧治理的实战中，许多开发者都经历过这样一种困惑： 在线上 APM 监控或线下自动化测试中，系统频繁报告界面掉帧（Janky Frame）。我们使用 Perfetto 或 Systrace 打开卡顿现场，查看主线程的执行轨迹，
- [Choreographer、VSYNC 偏移与三重缓冲机制](/Android/Choreographer%E3%80%81VSYNC%E5%81%8F%E7%A7%BB%E4%B8%8E%E4%B8%89%E9%87%8D%E7%BC%93%E5%86%B2%E6%9C%BA%E5%88%B6.html) — 在 Android 设备中，90Hz、120Hz 甚至 144Hz 的高刷新率屏幕已广泛普及。 但在实际开发与性能治理中，经常会遇到一个现象： 在 120Hz 模式下，页面滑动依然偶发卡顿；抓取系统 Trace 发现，某些帧的主线程耗时仅 6ms（低于 8.33ms 预算），
