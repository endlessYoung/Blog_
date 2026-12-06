---
title: 标签：kotlin
description: 与「kotlin」相关的文章共 33 篇
hideArticleMeta: true
---

# 标签：kotlin

共 **33** 篇文章：

- [Kotlin 结构化并发、取消协作与异常传播底层实战](/Kotlin/Kotlin%E7%BB%93%E6%9E%84%E5%8C%96%E5%B9%B6%E5%8F%91%E4%B8%8E%E5%8F%96%E6%B6%88%E5%8D%8F%E4%BD%9C%E6%9C%BA%E5%88%B6%E5%AE%9E%E6%88%98.html) — 深入剖析 Kotlin 协程结构化并发与 Job 树状态机，拆解 CancellationException 被吞、launch(SupervisorJob()) 失效、finally 挂起清理与 NonCancellable 边界、async 异常传播及回调取消协作机制，附聚合单测。
- [Android 生命周期与 Flow 协同：repeatOnLifecycle、WhileSubscribed 与一次性事件防丢实战](/Android/Android%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F%E4%B8%8EFlow%E5%8D%8F%E5%90%8C%E5%AE%9E%E6%88%98.html) — 解析 Android 生命周期与 Kotlin Flow 协同中的后台资源泄漏与事件丢失问题，涵盖 launchWhenStarted 弃用原因、repeatOnLifecycle 状态机、WhileSubscribed(5000) 防抖机制、Channel 一次性事件投递及 Turbine 单测。
- [从重复请求到SingleFlight](/Android/%E4%BB%8E%E9%87%8D%E5%A4%8D%E8%AF%B7%E6%B1%82%E5%88%B0SingleFlight.html) — 用一个可操作的 Feed 实验室说明，为什么相同的刷新会叠在一起，SingleFlight 合并的是进行中的任务，以及 Room Flow 为什么只负责把数据库的变化交给 UI。
- [拆解 CoroutineScheduler：少量 CPU 线程如何支撑十万协程](/Kotlin/CoroutineScheduler%E5%BA%95%E5%B1%82%E7%BC%96%E6%8E%92.html) — 很多人在初学 Kotlin 协程时，都听过这样一句宣传语：“协程是轻量级线程，一台设备能轻松并发运行数十万个协程。” 然而只要稍加探究源码，就会发现一个令人困惑的矛盾事实： 在 Dispatchers.Default 调度器底层，线程池的线程数其实默认就等于设备的 CPU 核心数。
- [协程上下文](/Kotlin/%E5%8D%8F%E7%A8%8B%E4%B8%8A%E4%B8%8B%E6%96%87.html) — CoroutineContext 是一个协程的运行环境容器，决定协程的生命周期、运行线程、错误处理机制等核心行为。它由若干个元素组成。
- [Channel](/Kotlin/Channel.html) — Channel 是一种热流（Hot Stream） 的通信机制，类似于Go语言中的channel。它允许协程之间进行数据传递和同步。Channel可以被多个生产者和消费者共享，支持双向通信。
- [高并发场景下的协程调度与调优](/Kotlin/%E9%AB%98%E5%B9%B6%E5%8F%91%E5%9C%BA%E6%99%AF%E4%B8%8B%E7%9A%84%E5%8D%8F%E7%A8%8B%E8%B0%83%E5%BA%A6%E4%B8%8E%E8%B0%83%E4%BC%98.html) — | 特性 | withContext() | launch() | |:--------------:|:-----------------------------:|:----------------------------------:| | 是否为挂起函?
- [Mutex](/Kotlin/Mutex.html) — Mutex 是一个轻量级的同步原语，是kt协程中用于实现互斥锁的工具，它通过确保同一时刻只有一个协程能访问某个资源，避免竟态条件和数据不一致的问题。工作原理类似于传统的线程互斥锁。是协程级别的，不会阻塞线程，而是挂起当前协程直到锁被释放。
- [协程Job](/Kotlin/%E5%8D%8F%E7%A8%8BJob.html) — Job 是协程的生命周期管理者。每一个协程都有一个关联的 Job, Job 可以用来控制协程的 执行、取消、等待等操作。
- [coroutineContext](/Kotlin/coroutineContext.html) — coroutineContext 是一个 CoroutineContext 类型的对象，它是一个不可变的集合，能够存储和访问协程的多个不同上下文元素。每个元素在协程执行时都有特定的作用，允许你灵活控制协程的行为。
- [协程的异常处理](/Kotlin/%E5%8D%8F%E7%A8%8B%E7%9A%84%E5%BC%82%E5%B8%B8%E5%A4%84%E7%90%86.html) — 被取消的协程会挂在起点抛出 CancellationException 并且会被协程的机制忽略。 协程构建器有两种形式：自动传播异常（launch：启动不返回值的协程） 或 向用户暴露异常（async 与 produce: 启动协程并期望返回结果）。当构建器用?
- [协程生命周期](/Kotlin/%E5%8D%8F%E7%A8%8B%E7%94%9F%E5%91%BD%E5%91%A8%E6%9C%9F.html) — 协程中的执行任务由job代表。其能控制协程的生命周期。job可以通过状态来反映协程的执行进程。
- [操作符重载](/Kotlin/%E6%93%8D%E4%BD%9C%E7%AC%A6%E9%87%8D%E8%BD%BD.html) — 在Kotlin中，操作符重载（Operator Overloading）允许你为类定义或修改运算符的行为。通过定义特定的函数，你可以自定义一些常见的运算符（如 +, -, *, / 等）的行为。Kotlin使用operator关键字来标记这些函数，以表明它们是?
- [类别名](/Kotlin/%E7%B1%BB%E5%88%AB%E5%90%8D.html) — 在Kotlin中，类别名（type alias）是一种功能，它允许为现有的类型创建别名，以便简化代码或提高可读性。 typealias 关键字用于定义类别名。
- [类型擦除](/Kotlin/%E7%B1%BB%E5%9E%8B%E6%93%A6%E9%99%A4.html) — 类型擦除(Type Erasure) 是Java 和 Kotlin 中的一种机制。在编译时，泛型信息(类型参数)会被移除或者擦除，从而使得在运行时无法直接获取泛型的具体类型。
- [序列](/Kotlin/%E5%BA%8F%E5%88%97.html) — 在kotlin中， 序列(Sequence) 是一个支持 惰性计算 的集合类型，类似于java的Stream API。序列的主要特点是，它会延迟计算，只在有需要的时候才执行计算，这使得其特别适合处理大型集合或者链式调用中的中间操作。
- [中缀函数](/Kotlin/%E4%B8%AD%E7%BC%80%E5%87%BD%E6%95%B0.html) — 在kotlin中，中缀函数是一种特殊类型的函数，可以使用中缀符号（不需要点符合和圆括号）来调用函数。
- [协程作用域](/Kotlin/%E5%8D%8F%E7%A8%8B%E4%BD%9C%E7%94%A8%E5%9F%9F.html) — 在Android开发中，Kotlin的协程提供了强大的异步编程能力，而不同的协程作用域用于管理协程的生命周期。以下是Android中常用的协程作用域及其区别：
- [逆变和协变](/Kotlin/%E9%80%86%E5%8F%98%E5%92%8C%E5%8D%8F%E5%8F%98.html) — 逆变与协变用来描述类型转换后的继承关系
- [Flow](/Kotlin/Flow.html) — kotlin的 Flow 是kotlin协程库的一部分，用于处理异步数据流。类似于RxJava的observable，但是基于Kotlin协程，提供了更简洁的处理异步数据流的方式。
- [reified](/Kotlin/reified.html) — 在Kotlin中，reified是一个特殊的关键字，用于修饰内联函数中的类型参数。这使得在函数内部可以访问类型参数的具体类型。通常情况下，由于类型擦除（type erasure），在运行时是无法直接获取泛型类型参数的具体类型的。reified关键字解决了这个问?
- [范围表达式](/Kotlin/%E8%8C%83%E5%9B%B4%E8%A1%A8%E8%BE%BE%E5%BC%8F.html) — Kotlin 的范围表达式（Range Expressions）用于表示一个区间，可以用于检查某个值是否在某个范围内、遍历该范围内的所有值、生成序列等操作。范围表达式主要通过 .. 运算符创建，并且支持多种类型，包括整数、字符等。
- [泛型](/Kotlin/%E6%B3%9B%E5%9E%8B.html) — Kotlin 的泛型（Generics）提供了一种方式，使类型参数化，允许编写更加通用和可重用的代码。 泛型在 Kotlin 中的使用和 Java 类似，但也有一些独特的特性和改进。下面是对 Kotlin 泛型的详细介绍，包括泛型类、泛型函数、型变（协变与逆变?
- [内联函数](/Kotlin/%E5%86%85%E8%81%94%E5%87%BD%E6%95%B0.html) — 当 makeTest() 被inline 修饰时， 在 main() 中原来调用 makeTest() 的地方被替换成了 makeTest() 里面的代码。 也就是说在编译时期，把调用这个函数的地方用这个函数的方法体进行替换
- [作用域函数](/Kotlin/%E4%BD%9C%E7%94%A8%E5%9F%9F%E5%87%BD%E6%95%B0.html) — Kotlin中，有一些用于扩展 & 方便开发者编码的内置函数，能大大提高开发者的开发效率, 主要有以下几种：
- [集合](/Kotlin/%E9%9B%86%E5%90%88.html) — 集合是用于处理一组对象的容器。常见的集合有三种类型。列表类、Set类、Map类。
- [by lazy和lazy](/Kotlin/by%20lazy%E5%92%8Clazy.html) — 委托模式是软件设计模式中的一项基本技巧。在委托模式中，有两个对象参与处理同一个请求，接受请求的对象将请求委托给另一个对象来处理。委托模式是一项基本技巧，许多其他的模式，如状态模式、策略模式、访问者模式本质上是在更特殊的场合采用了委托模式。
- [kotlin中的挂起函数](/Kotlin/Kotlin%E4%B8%AD%E7%9A%84%E6%8C%82%E8%B5%B7%E5%87%BD%E6%95%B0.html) — 在Kotlin中，可以使用suspend关键字标记函数，以指示它们可以被暂停和恢复。这些函数是长时间运行的函数，可以在协程中使用，是协程生态系统的核心部分。 许多库（如retrofit、room）在其API中使用这些挂起函数从网络或数据库加载数据。
- [Object关键字](/Kotlin/Object%E5%85%B3%E9%94%AE%E5%AD%97.html) — object 关键字在 Kotlin 中用于定义单例对象，即只有一个实例的类。它为该实例的全局访问点的创建提供了便利。
- [初始化数组](/Kotlin/%E5%88%9D%E5%A7%8B%E5%8C%96%E6%95%B0%E7%BB%84.html)
- [可见性修饰符](/Kotlin/%E5%8F%AF%E8%A7%81%E6%80%A7%E4%BF%AE%E9%A5%B0%E7%AC%A6.html) — Kotlin 是一种功能强大且简洁的编程语言，以其现代特性和清晰的语法而闻名。其中在代码组织和安全性方面扮演重要角色的一个关键因素是可见性修饰符。本文将探讨 Kotlin 中的可见性修饰符是什么以及它们在 Kotlin 中的工作原理，通过简单的代码示例帮助您理?
- [扩展函数](/Kotlin/%E6%89%A9%E5%B1%95%E5%87%BD%E6%95%B0.html)
- [协程](/Kotlin/%E5%8D%8F%E7%A8%8B.html) — 协程是一个轻量化线程，协程Coroutine是最新式的并发编程范式，它是纯编程语言层面的东西，不受制于操作系统。
