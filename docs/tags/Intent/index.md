---
title: 标签：Intent
description: 与「Intent」相关的文章共 3 篇
hideArticleMeta: true
---

# 标签：Intent

共 **3** 篇文章：

- [为什么两条通知打开了同一个页面：PendingIntent 的匹配碰撞与令牌契约](/Android/PendingIntent%E8%B7%A8%E8%BF%9B%E7%A8%8B%E4%BB%A4%E7%89%8C%E4%B8%8E%E5%8C%B9%E9%85%8D%E6%9C%BA%E5%88%B6.html) — 从两条通知打开同一页面的故障切入，剖析 PendingIntent 在 system_server 中的令牌与权限委托机制，拆解 Intent.filterEquals 忽略 extras 引发的匹配碰撞，并梳理 Android 12 至 15 的可变性约束、后台启动限制与验证方案。
- [Intent发送数据的上限](/Android/Intent%E5%8F%91%E9%80%81%E6%95%B0%E6%8D%AE%E7%9A%84%E4%B8%8A%E9%99%90.html) — Intent携带信息的大小其实是受到Binder的限制（包括Binder的大小和缓存两种限制）。数据以Parcel对象的形式存放在Binder缓存区中。如果数据或返回值比缓存区域大，那么会抛出TransactionTooLargeException异常。
- [Intent](/Android/Intent.html) — 即意图，分为显式意图和隐式意图 | 元素名称 | 设置方法|说明与用途| | --------|-------|---------| | Component|setComponent|组件,指定意图的来源与目标| | Action |setAction |动作?
