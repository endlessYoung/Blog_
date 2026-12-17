---
title: 标签：Fragment
description: 与「Fragment」相关的文章共 7 篇
hideArticleMeta: true
---

# 标签：Fragment

共 **7** 篇文章：

- [Compose 与 View 混排的生命周期对齐：ViewCompositionStrategy、视图池与 AndroidView 复用](/Android/Compose/Compose%E4%B8%8EView%E6%B7%B7%E6%8E%92%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F%E4%B8%8E%E5%A4%8D%E7%94%A8%E6%9C%BA%E5%88%B6.html) — 拆解 ComposeView 嵌入 Fragment、RecyclerView 时的生命周期错位根因，对比 ViewCompositionStrategy 四种销毁策略与 PoolingContainer 机制，剖析 LazyColumn 中 AndroidView 的 onReset/onRelease 复用路径，并给出嵌套滚动、WindowInsets 与单测验证方案。
- [Predictive Back 预测性返回手势与 OnBackPressedDispatcher 实战](/Android/PredictiveBack%E9%A2%84%E6%B5%8B%E6%80%A7%E8%BF%94%E5%9B%9E%E4%B8%8EOnBackPressedDispatcher%E5%AE%9E%E6%88%98.html) — 解析 Android 13-16 预测性返回机制与 OnBackPressedDispatcher 原理，涵盖 targetSdk 36 兼容变更、hasEnabledCallbacks 动画冲突、BackEventCompat 进度动画、Fragment 与 Compose 协同及 Dialog 迁移。
- [Android 生命周期与 Flow 协同：repeatOnLifecycle、WhileSubscribed 与一次性事件防丢实战](/Android/Android%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F%E4%B8%8EFlow%E5%8D%8F%E5%90%8C%E5%AE%9E%E6%88%98.html) — 解析 Android 生命周期与 Kotlin Flow 协同中的后台资源泄漏与事件丢失问题，涵盖 launchWhenStarted 弃用原因、repeatOnLifecycle 状态机、WhileSubscribed(5000) 防抖机制、Channel 一次性事件投递及 Turbine 单测。
- [Fragment找不到id对应view](/Android/Fragment%E6%89%BE%E4%B8%8D%E5%88%B0id%E5%AF%B9%E5%BA%94view.html) — 在使用 viewbinding 生成页面布局时发现id为btn的自定义view发生crash报错，报错信息：
- [Fragment几种不同的commit方法](/Android/Fragment%E5%87%A0%E7%A7%8D%E4%B8%8D%E5%90%8C%E7%9A%84commit%E6%96%B9%E6%B3%95.html) — FragmentTransaction 是用于在 Android 应用中执行 Fragment 操作的类，如添加、替换、移除等
- [Activity和Fragment的低耦合通信](/Android/Activity%E5%92%8CFragment%E7%9A%84%E4%BD%8E%E8%80%A6%E5%90%88%E9%80%9A%E4%BF%A1.html)
- [Fragment转场动画](/Android/Fragment%E8%BD%AC%E5%9C%BA%E5%8A%A8%E7%94%BB.html) — 使用 FragmentTransaction 的 setCustomAnimations() 方法可以实现自定义转场动画,提交带有动画效果的 Fragment 事务。
