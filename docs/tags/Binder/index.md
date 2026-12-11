---
title: 标签：Binder
description: 与「Binder」相关的文章共 4 篇
hideArticleMeta: true
---

# 标签：Binder

共 **4** 篇文章：

- [为什么两条通知打开了同一个页面：PendingIntent 的匹配碰撞与令牌契约](/Android/PendingIntent%E8%B7%A8%E8%BF%9B%E7%A8%8B%E4%BB%A4%E7%89%8C%E4%B8%8E%E5%8C%B9%E9%85%8D%E6%9C%BA%E5%88%B6.html) — 从两条通知打开同一页面的故障切入，剖析 PendingIntent 在 system_server 中的令牌与权限委托机制，拆解 Intent.filterEquals 忽略 extras 引发的匹配碰撞，并梳理 Android 12 至 15 的可变性约束、后台启动限制与验证方案。
- [Binder 异步事务队列积压与 oneway 回压机制](/Android/Binder%E5%BC%82%E6%AD%A5%E4%BA%8B%E5%8A%A1%E9%98%9F%E5%88%97%E7%A7%AF%E5%8E%8B%E4%B8%8Eoneway%E5%9B%9E%E5%8E%8B%E6%9C%BA%E5%88%B6.html) — 在 Android 系统的多进程架构与组件化工程实践中，进程间通信（IPC）是维系系统服务运转与跨进程业务协同的核心纽带。为了避免跨进程调用阻塞调用方的前台线程，Android 接口定义语言（AIDL）提供了一个极具诱惑力的关键字：oneway。 在很多开发者的直觉模型中，
- [Binder 内核映射与 1MB 内存限制真相](/Android/Binder%E5%86%85%E6%A0%B8%E6%98%A0%E5%B0%84%E4%B8%8E1MB%E5%86%85%E5%AD%98%E9%99%90%E5%88%B6%E7%9C%9F%E7%9B%B8.html) — 在 Android 开发与线上稳定性治理中，几乎每一位资深工程师都遭遇过这样一个经典的系统级异常：android.os.TransactionTooLargeException。 面对这个异常，业界流传着一句几乎人尽皆知的八股文定论：“Binder 跨进程调用的传输限制是 1MB，
- [Binder](/Android/Binder.html) — 在Android系统中，Binder 是一种用于进程间通信（Inter-Process Communication，IPC）的机制。应用程序是由Activity、Service、Broadcast Receiver和Content Provider四种类型的组?
