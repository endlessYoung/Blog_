---
title: 标签：Compose
description: 与「Compose」相关的文章共 9 篇
hideArticleMeta: true
---

# 标签：Compose

共 **9** 篇文章：

- [Compose 与 View 混排的生命周期对齐：ViewCompositionStrategy、视图池与 AndroidView 复用](/Android/Compose/Compose%E4%B8%8EView%E6%B7%B7%E6%8E%92%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F%E4%B8%8E%E5%A4%8D%E7%94%A8%E6%9C%BA%E5%88%B6.html) — 拆解 ComposeView 嵌入 Fragment、RecyclerView 时的生命周期错位根因，对比 ViewCompositionStrategy 四种销毁策略与 PoolingContainer 机制，剖析 LazyColumn 中 AndroidView 的 onReset/onRelease 复用路径，并给出嵌套滚动、WindowInsets 与单测验证方案。
- [Predictive Back 预测性返回手势与 OnBackPressedDispatcher 实战](/Android/PredictiveBack%E9%A2%84%E6%B5%8B%E6%80%A7%E8%BF%94%E5%9B%9E%E4%B8%8EOnBackPressedDispatcher%E5%AE%9E%E6%88%98.html) — 解析 Android 13-16 预测性返回机制与 OnBackPressedDispatcher 原理，涵盖 targetSdk 36 兼容变更、hasEnabledCallbacks 动画冲突、BackEventCompat 进度动画、Fragment 与 Compose 协同及 Dialog 迁移。
- [Android 生命周期与 Flow 协同：repeatOnLifecycle、WhileSubscribed 与一次性事件防丢实战](/Android/Android%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F%E4%B8%8EFlow%E5%8D%8F%E5%90%8C%E5%AE%9E%E6%88%98.html) — 解析 Android 生命周期与 Kotlin Flow 协同中的后台资源泄漏与事件丢失问题，涵盖 launchWhenStarted 弃用原因、repeatOnLifecycle 状态机、WhileSubscribed(5000) 防抖机制、Channel 一次性事件投递及 Turbine 单测。
- [WindowInsets 与 Edge-to-Edge 适配实战](/Android/WindowInsets%E4%B8%8EEdge-to-Edge%E9%80%82%E9%85%8D%E5%AE%9E%E6%88%98.html) — 解析 Android 15/16 强制 Edge-to-Edge 后的 WindowInsets 分发机制与常见遮挡问题，涵盖 enableEdgeToEdge、ViewGroup 兄弟视图消费陷阱、installCompatInsetsDispatch 修复、Compose Scaffold 消费链以及 IME 键盘动画联动。
- [Compose Snapshot 状态系统与重组优化实战](/Android/Compose/ComposeSnapshot%E4%B8%8E%E9%87%8D%E7%BB%84%E4%BC%98%E5%8C%96.html) — 深入剖析 Jetpack Compose Snapshot 状态快照与重组优化机制。涵盖 StateRecord 多版本隔离、RecomposeScope 作用域划分与 inline 容器陷阱、编译器稳定性推断与 Strong Skipping Mode，以及延迟状态读取和 Compiler Metrics 排查方案。
- [SavedStateRegistry 与进程重建状态恢复机制](/Android/SavedStateRegistry%E4%B8%8E%E8%BF%9B%E7%A8%8B%E9%87%8D%E5%BB%BA%E7%8A%B6%E6%80%81%E6%81%A2%E5%A4%8D%E6%9C%BA%E5%88%B6.html) — 在日常 Android 业务开发中，很多工程师都有过这样的经历：订单填写页或搜索筛选页明明已经用上了 Jetpack ViewModel，在本地测试旋转屏幕、切换深浅色模式时，界面上的状态都能稳稳保留，没有任何异常。 可一旦应用上线，
- [Compose布局系统与 Modifier](/Android/Compose/Compose%E5%B8%83%E5%B1%80%E7%B3%BB%E7%BB%9F%20%26%20Modifier.html) — 文档级 · 教学级 · 指南级
- [Jetpack Compose 状态管理详解](/Android/Compose/ComposeStateManagement.html) — 在 Jetpack Compose 中，状态 (State) 是驱动 UI 更新的核心。与传统的 View 体系不同，Compose 是声明式的：UI 是状态的函数。当应用的状态发生变化时，Compose 会重新执行受影响的 Composable 函数（这个过程称为重组），从而更新 UI。
- [Compose的gradle配置](/Android/Compose/Compose%E7%9A%84gradle%E9%85%8D%E7%BD%AE.html) — Jetpack Compose 是一个用于构建原生 Android UI 的现代工具包。它使用声明式函数来构建UI组件，不需要我们使用任何xml布局。
