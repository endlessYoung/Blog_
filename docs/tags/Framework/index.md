---
title: 标签：Framework
description: 与「Framework」相关的文章共 5 篇
hideArticleMeta: true
---

# 标签：Framework

共 **5** 篇文章：

- [为什么两条通知打开了同一个页面：PendingIntent 的匹配碰撞与令牌契约](/Android/PendingIntent%E8%B7%A8%E8%BF%9B%E7%A8%8B%E4%BB%A4%E7%89%8C%E4%B8%8E%E5%8C%B9%E9%85%8D%E6%9C%BA%E5%88%B6.html) — 从两条通知打开同一页面的故障切入，剖析 PendingIntent 在 system_server 中的令牌与权限委托机制，拆解 Intent.filterEquals 忽略 extras 引发的匹配碰撞，并梳理 Android 12 至 15 的可变性约束、后台启动限制与验证方案。
- [Predictive Back 预测性返回手势与 OnBackPressedDispatcher 实战](/Android/PredictiveBack%E9%A2%84%E6%B5%8B%E6%80%A7%E8%BF%94%E5%9B%9E%E4%B8%8EOnBackPressedDispatcher%E5%AE%9E%E6%88%98.html) — 解析 Android 13-16 预测性返回机制与 OnBackPressedDispatcher 原理，涵盖 targetSdk 36 兼容变更、hasEnabledCallbacks 动画冲突、BackEventCompat 进度动画、Fragment 与 Compose 协同及 Dialog 迁移。
- [WindowInsets 与 Edge-to-Edge 适配实战](/Android/WindowInsets%E4%B8%8EEdge-to-Edge%E9%80%82%E9%85%8D%E5%AE%9E%E6%88%98.html) — 解析 Android 15/16 强制 Edge-to-Edge 后的 WindowInsets 分发机制与常见遮挡问题，涵盖 enableEdgeToEdge、ViewGroup 兄弟视图消费陷阱、installCompatInsetsDispatch 修复、Compose Scaffold 消费链以及 IME 键盘动画联动。
- [InputReader 内核采集、SocketPair 与 MotionEvent 重采样](/Android/InputReader%E5%86%85%E6%A0%B8%E9%87%87%E9%9B%86%E3%80%81SocketPair%E4%B8%8EMotionEvent%E9%87%8D%E9%87%87%E6%A0%B7.html) — 在 Android 移动设备的硬件演进历程中，“触控采样率”与“屏幕刷新率”始终是衡量终端交互体验最为直观的性能指标。从早期的 60Hz 屏幕搭配 120Hz 触控采样，到当今旗舰机型普及的 120Hz 高刷屏与 240Hz、360Hz 乃至 480Hz 的超高频触控芯片，
- [Binder 内核映射与 1MB 内存限制真相](/Android/Binder%E5%86%85%E6%A0%B8%E6%98%A0%E5%B0%84%E4%B8%8E1MB%E5%86%85%E5%AD%98%E9%99%90%E5%88%B6%E7%9C%9F%E7%9B%B8.html) — 在 Android 开发与线上稳定性治理中，几乎每一位资深工程师都遭遇过这样一个经典的系统级异常：android.os.TransactionTooLargeException。 面对这个异常，业界流传着一句几乎人尽皆知的八股文定论：“Binder 跨进程调用的传输限制是 1MB，
