---
title: 标签：UI
description: 与「UI」相关的文章共 4 篇
hideArticleMeta: true
---

# 标签：UI

共 **4** 篇文章：

- [Compose 与 View 混排的生命周期对齐：ViewCompositionStrategy、视图池与 AndroidView 复用](/Android/Compose/Compose%E4%B8%8EView%E6%B7%B7%E6%8E%92%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F%E4%B8%8E%E5%A4%8D%E7%94%A8%E6%9C%BA%E5%88%B6.html) — 拆解 ComposeView 嵌入 Fragment、RecyclerView 时的生命周期错位根因，对比 ViewCompositionStrategy 四种销毁策略与 PoolingContainer 机制，剖析 LazyColumn 中 AndroidView 的 onReset/onRelease 复用路径，并给出嵌套滚动、WindowInsets 与单测验证方案。
- [Predictive Back 预测性返回手势与 OnBackPressedDispatcher 实战](/Android/PredictiveBack%E9%A2%84%E6%B5%8B%E6%80%A7%E8%BF%94%E5%9B%9E%E4%B8%8EOnBackPressedDispatcher%E5%AE%9E%E6%88%98.html) — 解析 Android 13-16 预测性返回机制与 OnBackPressedDispatcher 原理，涵盖 targetSdk 36 兼容变更、hasEnabledCallbacks 动画冲突、BackEventCompat 进度动画、Fragment 与 Compose 协同及 Dialog 迁移。
- [WindowInsets 与 Edge-to-Edge 适配实战](/Android/WindowInsets%E4%B8%8EEdge-to-Edge%E9%80%82%E9%85%8D%E5%AE%9E%E6%88%98.html) — 解析 Android 15/16 强制 Edge-to-Edge 后的 WindowInsets 分发机制与常见遮挡问题，涵盖 enableEdgeToEdge、ViewGroup 兄弟视图消费陷阱、installCompatInsetsDispatch 修复、Compose Scaffold 消费链以及 IME 键盘动画联动。
- [ActivityThread线程(UI主线程)](</Android/ActivityThread%E7%BA%BF%E7%A8%8B(UI%E4%B8%BB%E7%BA%BF%E7%A8%8B).html>) — 区别： 普通线程只需要prepare就可以了，而主线程使用的是prepareMainLooper。 prepareMainLooper虽然也需要调用prepare方法，其特殊之处在于该线程不允许退出。除此之外没有本质的区别。 普通线程生成一个与Looper绑定?
