---
title: '为什么堆内存还剩一半，JVM 却先触发 Full GC 或进程被强杀'
description: '剖析堆利用率尚低时 JVM 突发 Full GC 或遭容器 OOM-Killer 强杀的两类根因：堆内 G1 Humongous 连续 Region 碎片化与 To-Space 耗尽，以及堆外 DirectByteBuffer 滞后回收、Metaspace 泄漏与 glibc Arena 膨胀，并给出 NMT、GC 日志与可复现排查路径。'
categories: [Java]
tags: [java, JVM, GC, Native内存, 内存管理, 性能优化]
created: 2026-12-18
---

# 为什么堆内存还剩一半，JVM 却先触发 Full GC 或进程被强杀

生产环境排查 Java 服务内存故障时，有两类现场最容易误导判断：

1. **堆监控显示还剩 40% 空闲，服务却突然发生长停顿或 OOM**：`jstat` 或 Grafana 面板里 Heap 使用率刚到 55%~60%，GC 日志却连续打印 `Pause Young (Concurrent Start) (G1 Humongous Allocation)`，随后出现 `to-space exhausted` 或退化成 `Pause Full (G1 Compaction Pause)`，甚至直接抛出 `OutOfMemoryError: Java heap space`；
2. **JVM 堆远未触及 `-Xmx`，容器却因 Exit Code 137 突然重启**：日志里没有任何 Java 层 OOM 堆栈，宿主机 `dmesg` 显示进程触发了 Linux `oom-killer`，或者应用先报出 `Cannot reserve ... bytes of direct buffer memory`、`Metaspace` 溢出。

这两类故障分别踩中了两个常见的认知偏差：**第一类把“堆总空闲字节数”等同于“可分配的连续 Region”，忽略了 G1 对大对象的连续空间要求；第二类把 `-Xmx` 当成 JVM 进程的内存上限，忽略了堆外直接内存、GC 原生元数据与 C 库分配器的碎片开销。**

---

## 1. 堆内视角：为什么 G1 在空闲 40% 时提前触发 Full GC

G1（Garbage-First）把整块 Java 堆切分成 2048 个左右的等大区域（Region），每个 Region 大小为 2 的幂（1 MB 到 32 MB 之间）。对于绝大多数业务对象，G1 通过 TLAB（Thread Local Allocation Buffer）在 Eden Region 里碰撞指针分配，不需要全局锁，也不要求跨 Region 连续。

一旦单个对象的大小跨过阈值，这套快速分配路径就会失效。

### 1.1 Humongous 阈值与跨 Region 分配规则

在 G1 中，只要**单个对象（包括对象头与对齐填充）的大小 ≥ Region 大小的 50%**，它就会被判定为 **Humongous Object（大对象）**。默认情况下，JVM 根据初始/最大堆估算 Region 大小，例如：

- `-Xmx` 为 2 GB 时，Region 默认通常为 1 MB，超过 **512 KB** 的 `byte[]` 或大集合底层数组即成为大对象；
- `-Xmx` 为 4 GB 时，Region 默认通常为 2 MB，触发阈值为 **1 MB**；
- `-Xmx` 为 8 GB 时，Region 默认通常为 4 MB，触发阈值为 **2 MB**。

![G1 大对象 Humongous 分配与连续空间碎片化](./assets/jvm-memory-oom-g1-humongous/g1-humongous-fragmentation.jpg)

大对象绕过 Eden 和 Survivor，直接在老年代逻辑空间中申请**地址连续**的一组 Region：

- 大小在 `[0.5 * Region, 1 * Region]` 之间的对象，独占 1 个标记为 `Humongous Starts` 的 Region；
- 大小超过 1 个 Region 的对象，需要申请 $N = \lceil \text{size} / \text{RegionSize} \rceil$ 个物理地址连续的 Region，首块标记为 `Humongous Starts`，后续块标记为 `Humongous Continues`。

### 1.2 内部尾碎片与外部不连续空闲

大对象同时带来两种不同维度的空间浪费，这也是堆利用率看似不高却触发回收甚至压垮堆的直接原因：

1. **内部尾碎片（Internal Fragmentation）**：如果 Region 大小为 2 MB，业务代码频繁构造 2.1 MB 的序列化缓存数组，每个对象都需要占用 2 个连续 Region（共 4 MB），最后一个 Region 里剩余的 1.9 MB 无法分配给任何其他对象。100 个这样的对象实际有效载荷只有 210 MB，却锁死了 **400 MB** 堆空间，将近一半容量成了不可用的尾碎片。
2. **外部不连续空闲（External Fragmentation）**：随着部分老年代对象存活或部分 1-Region 大对象被回收，堆里会留下大量彼此隔开的单个 `Free` Region。此时监控统计“总空闲堆 > 40%”，但当请求新分配一个 3 MB（需要 2 个连续 Region）的大对象时，分配器找不到相邻的两个空闲块。
3. **连锁退化路径**：
   - 当 Humongous 分配触发 IHOP（Initiating Heap Occupancy Percent，JDK 9+ 默认开启 `-XX:+G1UseAdaptiveIHOP`，初始阈值 45%）时，G1 会提前触发 `Pause Young (Concurrent Start) (G1 Humongous Allocation)`；
   - 如果年轻代晋升和大对象同时抢占剩余整块 Region，导致复制阶段找不到可用的空闲块容纳存活对象，就会在日志里打印 **`Evacuation Failure (to-space exhausted)`**；
   - 疏散失败后若仍无法腾出连续空间，G1 只能触发单/多线程的 **`Pause Full (G1 Compaction Pause)`** 进行全堆 STW 整理搬移，停顿时间从毫秒级跳升至数秒；如果整理后可用连续块依然不够，便直接抛出 `OutOfMemoryError: Java heap space`。

::: info Eager Reclaim（急切回收）能救回哪些大对象
自 JDK 8u40 起，G1 引入了大对象急切回收机制：在常规 Young GC 阶段，如果某个 `Humongous` 对象满足以下全部条件，无需等待耗时的并发标记即可直接回收：

1. 属于**基本类型数组**（如 `byte[]`、`int[]`，日志中标记为 `type array 1`）等不含引用的对象，且不作为被跨 Region 引用的目标，或指向它的 Remembered Set 记录数为 0（`remset 0`）或极少可快速扫描验证；
2. 栈上局部变量与代码根引用（`code roots 0`）未再持有它。

反过来说，一旦大对象被全局缓存、静态 Map 或老年代长生命周期对象引用，或者本身是包含大量对象引用的 `Object[]`（例如超大 `HashMap` 扩容后的 `Node[]` 桶数组，容量达到数百万级时极易超过 Region 一半），Eager Reclaim 就会失效，只能依赖并发标记或 Full GC 处理。
:::

### 1.3 可复现验证与 GC 日志判读

下面这段极简代码可以在本地用 JDK 21 直接复现“堆空闲率接近一半时，分配连续大对象触发并发周期与 `Full GC`”的现象（以 64 MB 堆、2 MB Region 为例，大对象阈值为 1 MB）：

```java
import java.util.ArrayList;
import java.util.List;

public class G1HumongousRepro {
    public static void main(String[] args) {
        // 64 MB 堆 / 2 MB Region => 共 32 个 Region，>= 1 MB 即为 Humongous
        List<byte[]> slots = new ArrayList<>();
        for (int i = 0; i < 28; i++) {
            slots.add(new byte[1050 * 1024]); // 每个 1.05 MB，各占 1 个 2 MB Region
        }
        for (int i = 1; i < slots.size(); i += 2) {
            slots.set(i, null); // 间隔释放，制造不连续的 1-Region 空洞
        }

        // 此时存活数据仅 14.7 MB（占用 14 个 Region = 28 MB），堆空闲约 56%
        List<byte[]> bigList = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            bigList.add(new byte[3100 * 1024]); // 每个需 2 个连续 Region（4 MB）
        }
        System.out.println("Done. Live bigList=" + bigList.size());
    }
}
```

在 OpenJDK 21 上加上 `-Xlog:gc,gc+humongous=debug` 运行：

```bash
java -Xms64m -Xmx64m -XX:+UseG1GC -XX:G1HeapRegionSize=2m \
     -Xlog:gc,gc+humongous=debug G1HumongousRepro
```

实际观察到的关键日志片段如下：

```text
[0.085s][debug][gc,humongous] GC(0) Humongous region 13 (object size 1075216 @ 0x00000000fda00000) remset 0 code roots 0 marked 0 reclaim candidate 1 type array 1
[0.086s][info ][gc          ] GC(0) Pause Young (Concurrent Start) (G1 Humongous Allocation) 30M->28M(64M) 2.024ms
...
[0.100s][info ][gc          ] GC(12) Pause Young (Normal) (G1 Humongous Allocation) 36M->36M(64M) 0.365ms
[0.102s][info ][gc          ] GC(13) Pause Full (G1 Compaction Pause) 36M->36M(64M) 1.512ms
[0.106s][info ][gc          ] GC(14) Pause Full (G1 Compaction Pause) 36M->36M(64M) 4.188ms
```

从日志可以读出三个排查信号：

1. `object size 1075216`（约 1.025 MB）越过了 1 MB 阈值，触发 `G1 Humongous Allocation` 与 `Concurrent Start`；
2. 第 12~14 次 GC 时堆用量仅 **`36M(64M)`（利用率 56%，还剩 44% 空闲）**，但因为没有足够连续的 2-Region 空洞，G1 连续触发了两次 STW 的 `Pause Full (G1 Compaction Pause)` 才完成整理与分配；
3. 如果日志出现 `reclaim candidate 0`，通常是因为该大对象正在被老年代引用或已进入标记不可急切回收状态。

**工程收敛手段**：

- **拉高或对齐 Region 大小**：通过 `-XX:G1HeapRegionSize=16m`（或 32m，最大支持 32 MB，JDK 22+ 扩展至支持更大的堆配置）把大对象阈值拉高到 8 MB / 16 MB，让常见 1~4 MB 的报文或缓冲区退回常规 Eden 回收路径；需注意 Region 变大后单块回收粒度变粗，可能略微影响停顿预测精度。
- **切分或池化超大缓冲区**：检查 `ByteArrayOutputStream` 自动倍增、`Files.readAllBytes()` 读取整文件、导出 Excel/JSON 拼接超大字符串等代码，改为流式分块输出（Chunked）或定长 `ByteBuffer` 池化复用，避免在 50% Region 边界附近反复抖动。
- **切换无连续大对象 Region 约束的收集器**：在 JDK 21+ 环境下，若延迟敏感且业务确有大量 2~32 MB 的中大型瞬态数组，可评估分代 ZGC（`-XX:+UseZGC -XX:+ZGenerational`），ZGC 的大页面按需映射且支持并发重定位，不会因为 Region 连续性不足触发长 STW Full GC。

---

## 2. 进程视角：`-Xmx` 之外的 RSS 账本与容器强杀

另一类常见事故与堆内碎片无关：**Java 堆利用率平稳在 50% 以下，但进程实际占用的物理内存（RSS）持续逼近容器的 `memory.max`（Cgroup v2）或 `memory.limit_in_bytes`（Cgroup v1），最终被内核直接发出 `SIGKILL`（Exit Code 137），JVM 连生成 `hs_err_pid` 或堆转储的机会都没有。**

![容器内存上限、JVM 进程 RSS 与 -Xmx 堆边界](./assets/jvm-memory-oom-g1-humongous/jvm-rss-vs-heap-boundary.jpg)

### 2.1 容器环境下 JVM 进程的实际内存构成

`-Xmx` 约束的只是 **Java Heap** 的最大值，而不是 JVM 操作系统进程的总内存。一个运行中的 Java 进程实际向操作系统申请并驻留的物理内存（RSS），由以下几大块共同组成：

| 内存区域                   | 核心控制参数                                           | 是否受 `-Xmx` 限制 | NMT（Native Memory Tracking）归属          | 典型泄漏或膨胀诱因                                                                  |
| :------------------------- | :----------------------------------------------------- | :----------------- | :----------------------------------------- | :---------------------------------------------------------------------------------- |
| **Java Heap**              | `-Xms` / `-Xmx`                                        | 是                 | `Java Heap`                                | 业务对象滞留、缓存未设上限                                                          |
| **Metaspace 与类空间**     | `-XX:MaxMetaspaceSize`、`-XX:CompressedClassSpaceSize` | 否                 | `Metaspace` / `Class`                      | 动态代理/Groovy 脚本/反射生成的类加载器未卸载                                       |
| **JIT CodeCache**          | `-XX:ReservedCodeCacheSize`（默认最高 240 MB）         | 否                 | `Code`                                     | 分层编译缓存大量热点方法、字节码增强膨胀                                            |
| **GC 原生元数据**          | 由堆大小与 Region/卡表决定                             | 否                 | `GC`、`GCCardSet`                          | G1 Remembered Set（RSet）、跨代引用卡表与标记位图                                   |
| **线程栈**                 | `-Xss`（Linux x64 默认通常 1 MB）                      | 否                 | `Thread`                                   | 失控的平台线程池、未收敛的阻塞线程数（注意虚拟线程栈在堆内，仅 Carrier 为平台线程） |
| **DirectByteBuffer**       | `-XX:MaxDirectMemorySize`                              | 否                 | `Other`（JDK 17+）/ `Internal`（JDK 8~11） | Netty 堆外内存未 `release()`、Cleaner 滞后回收                                      |
| **MappedByteBuffer / JNI** | 无 JVM 统一上限                                        | 否                 | **不在 NMT 统计内（盲区）**                | `FileChannel.map`、RocksDB/Kafka/JNI 本地库分配                                     |
| **glibc malloc Arena**     | `MALLOC_ARENA_MAX`                                     | 否                 | **不在 NMT 统计内（盲区）**                | 多线程高频小块 Native 分配导致的 Arena 保留页未归还                                 |

需要注意 **GC 原生元数据（`GC`）** 的真实体量：在实测 OpenJDK 21 启动 G1 时，即便仅配置了 128 MB 堆，NMT 统计到的 `GC` 模块就已提交（committed）了约 61 MB 原生内存；在大堆（如 16 GB~32 GB）且跨 Region 引用密集的业务里，G1 的 Remembered Set 和位图吃掉数 GB 堆外内存并不少见。

### 2.2 `DirectByteBuffer` 为什么会提前 OOM 或拖垮 RSS

通过 `ByteBuffer.allocateDirect(size)` 申请堆外内存时，JDK 内部调用 `Unsafe.allocateMemory`（底层即 C 的 `malloc`），并在 Java 堆上只创建一个几十字节的 `DirectByteBuffer` 壳对象，同时向 `jdk.internal.ref.Cleaner` 注册一个虚引用（`PhantomReference`）清理回调。

这会引发两个在生产环境反复出现的故障模式：

1. **堆外上限先爆，堆却几乎是空的**：`-XX:MaxDirectMemorySize` 未显式设置时，HotSpot 默认将其设为与 `-Xmx` 相等的值（注意：这不意味着两者共享同一份空间，而是**各自独立可以占满 `-Xmx` 大小的内存**，总峰值可能翻倍）。用以下代码在 OpenJDK 21 上验证（限制 `-Xmx128m -XX:MaxDirectMemorySize=16m`）：

```java
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;

public class DirectBufferOomRepro {
    public static void main(String[] args) {
        List<ByteBuffer> buffers = new ArrayList<>();
        try {
            for (int i = 1; i <= 20; i++) {
                buffers.add(ByteBuffer.allocateDirect(1024 * 1024));
            }
        } catch (OutOfMemoryError e) {
            long heapUsedMb = (Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()) / (1024 * 1024);
            System.out.println("Caught " + e + " at buffers=" + buffers.size() + ", heapUsedMB=" + heapUsedMb);
        }
    }
}
```

运行结果如下：

```text
Caught java.lang.OutOfMemoryError: Cannot reserve 1048576 bytes of direct buffer memory (allocated: 16777216, limit: 16777216) at buffers=16, heapUsedMB=1
```

Java 堆仅仅使用了 **1 MB**（不到 1%），堆外内存却已打满触发 OOM。

2. **Cleaner 滞后回收与 `-XX:+DisableExplicitGC` 陷阱**：如果 `DirectByteBuffer` 壳对象熬过几次 Young GC 晋升进了老年代，只要老年代一直没达到触发 Mixed GC / Full GC 的水位，堆外那几十 MB 甚至几 GB 的物理内存就不会被 `Cleaner` 释放。当 `Bits.reserveMemory` 发现直接内存触顶时，它的兜底动作是主动调用一次 `System.gc()`，触发全堆回收来清理死掉的虚引用。

::: warning 不要盲目配置 `-XX:+DisableExplicitGC`
很多早期调优模板会默认加上 `-XX:+DisableExplicitGC` 来禁止代码里的 `System.gc()`。在重度使用 NIO、Netty 或堆外缓存的服务中，这会直接废掉 `Bits.reserveMemory` 的最后一道自救机制——即便大量 `DirectByteBuffer` 对象早已不可达，JVM 也没有机会在溢出前唤醒 `Cleaner` 释放内存，最终直接抛出 `Direct buffer memory` OOM。如果担心 `System.gc()` 引发同步长停顿，应优先使用 **`-XX:+ExplicitGCInvokesConcurrent`**，让显式触发走并发标记周期，而不是直接禁用。
:::

### 2.3 `glibc malloc` 64 MB Arena 碎片与 NMT 盲区

实战中最棘手的一类线上问题，是**连 NMT 都看不出来的 Native 内存暴涨**：用 `jcmd <pid> VM.native_memory summary` 查看时，JVM 报告 `Total committed` 只有 1.8 GB，但操作系统层面 `ps` / `top` 看到的 `RSS` 却高达 3.6 GB。

这种情况在 Linux（尤其是基于 glibc 的发行版如 CentOS / Debian / Ubuntu 容器）中，十有八九是由以下两类 NMT 盲区引起的：

1. **glibc `ptmalloc2` 多线程 Arena 保留碎片**：为了减少多线程并发 `malloc/free` 的锁竞争，64 位系统上的 glibc 允许为不同线程创建独立的内存分配区（Arena），默认上限为 **`8 * CPU 核数`**，每个 Arena 通常以 **64 MB** 为步长通过 `mmap` 映射虚拟地址空间。当应用线程数较多，且存在频繁的 JNI 调用、`Inflater`/`Deflater`（ZIP/GZIP 解压缩）、`DirectByteBuffer` 分配释放或本地加密库操作时，即使这些小块内存随后被 `free()` 了，glibc 也往往将其保留在对应 Arena 的空闲链表（bins）中而不立刻还给内核，导致大量 **64 MB 级别的高 RSS 匿名映射段**长期挂在进程地址空间里。
2. **第三方 Native 库与 `MappedByteBuffer`**：如 RocksDB、Snappy/Zstd JNI、TensorFlow/ONNX Java Binding 自己调用的 `malloc`/`mmap`，以及 `FileChannel.map()` 产生的内存映射文件页，均绕过了 JVM 的 `os::malloc` 封装，NMT 统计表里**完全不可见**。

---

## 3. 线上排查路径：从现象到根因的证据链

面对“堆不高但告警/被杀”的现场，不要靠猜参数来试错，直接按“堆内 GC 日志 → JVM 内部 NMT → 操作系统 `smaps` / 分配器”三层收敛证据链。

### 3.1 开启 NMT 与基线比对（注意 JDK 版本差异）

排查堆外与 Native 增长时，需在启动参数中开启 NMT（`summary` 级别性能开销通常在 5% 以内，可用于排查环境与灰度节点；`detail` 级别会记录调用栈地址，开销略高）：

```bash
java -Xms2g -Xmx2g \
     -XX:MaxDirectMemorySize=512m \
     -XX:MaxMetaspaceSize=512m \
     -XX:NativeMemoryTracking=summary \
     -jar app.jar
```

服务稳定运行后打一次基线，过一段时间再做增量对比：

```bash
# 1. 记录基线
jcmd <pid> VM.native_memory baseline

# 2. 等待内存明显上涨后对比增量
jcmd <pid> VM.native_memory summary.diff
```

在实测 OpenJDK 21 上执行 `DirectBufferOomRepro` 并附加 `-XX:+PrintNMTStatistics` 时，观察到的关键输出片段如下：

```text
Native Memory Tracking:
Total: reserved=1649189695, committed=242647871
       malloc: 49513279 #12995
       mmap:   reserved=1599676416, committed=193134592
...
-                 Java Heap (reserved=134217728, committed=134217728)
-                        GC (reserved=64168186, committed=64168186)
-                     Other (reserved=16777216, committed=16777216)
                            (malloc=16777216 #16) (at peak)
```

::: tip 注意 NMT 在 JDK 8/11 与 JDK 17/21 之间的分类变更
很多排查文章写 `DirectByteBuffer`（`Unsafe.allocateMemory`）在 NMT 里位于 `Internal` 分类下；这在 JDK 8 与早期 JDK 11 中是对的，但在 **JDK 17 及 JDK 21**（受 JDK-8256844 变更影响）中，`Unsafe_AllocateMemory0` 已改用 `mtOther` 标签统计。从上面的 JDK 21 实测输出可以看到，16 次 1 MB 的 `allocateDirect` 正好精确落在 **`Other (malloc=16777216 #16)`** 下，而 `Internal` 只有 257 KB。比对数据时务必以当前 JDK 版本的实际分类为准。
:::

### 3.2 四步定位决策表

按以下顺序执行命令，通常 10 分钟内即可锁定内存究竟漏在堆内大对象、JVM 元数据，还是 OS/JNI 层：

| 排查阶段                   | 执行命令 / 观察信号                                                                                 | 关键指标判据                                                                                                    | 指向根因与后续动作                                                                                                                                                       |
| :------------------------- | :-------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. 确认强杀与堆外配额**  | `dmesg -T \| grep -iE "oom\|killed"`<br>`jcmd <pid> VM.flags`                                       | 出现 `Out of memory: Killed process ... total-vm / anon-rss`                                                    | 进程总 RSS 触及 Cgroup 上限；核对容器 `memory.max` 与 JVM 各区域预算                                                                                                     |
| **2. 区分堆内碎片与泄漏**  | 开启 `-Xlog:gc*,gc+humongous=debug` 观察日志                                                        | 堆利用率仅 40%~65% 时频现 `G1 Humongous Allocation`、`to-space exhausted` 或 `Pause Full (G1 Compaction Pause)` | 堆内大对象连续空间碎片化；调大 `-XX:G1HeapRegionSize` 或排查超大数组/容器分配点                                                                                          |
| **3. 核对 NMT 内部增长**   | `jcmd <pid> VM.native_memory summary.diff`                                                          | `Metaspace` / `Class` 持续增长<br>`Other`（或 JDK 8 的 `Internal`）持续增长<br>`Thread` 增长                    | 类加载器泄漏用 `jcmd <pid> GC.class_stats`；堆外缓冲用 `-Dio.netty.leakDetection.level=paranoid` 或检查 `BufferPoolMXBean`；线程数异常用 `jstack`                        |
| **4. 抓出 NMT 之外的黑洞** | `pmap -x <pid> \| sort -k3 -n \| tail -n 30`<br>`grep -E "Rss\|Pss\|Anon" /proc/<pid>/smaps_rollup` | NMT `Total committed` 远小于进程实际 `RSS`，`pmap` 中出现大量 **65536 KB (64 MB)** 匿名段（`[ anon ]`）         | glibc Arena 碎片或 JNI 泄漏；设置环境变量 `MALLOC_ARENA_MAX=2`（或 `4`）验证，或改用 `LD_PRELOAD=/usr/lib/x86_64-linux-gnu/libjemalloc.so.2` 配合 `jeprof` 采样 C 调用栈 |

对于怀疑是 JNI 或 `DirectByteBuffer` 持续申请导致的问题，在 Linux 生产环境可以用 `async-profiler` 直接挂接 Native 分配追踪（如 `-e malloc` 或针对 `Unsafe_AllocateMemory0` 采样），无需重启进程即可拿到火焰图，比单纯靠肉眼翻代码更可靠。

### 3.3 容器环境与内存预算边界清单

为了避免新服务上线后重复踩入上述陷阱，部署前可以按以下三条硬约束校验启动脚本：

1. **不要把容器内存全给 `-Xmx`**：在 4 GiB 内存的容器里，如果把 `-Xmx` 设为 3 GiB 以上，留给 `Metaspace + CodeCache + GC RSet + 线程栈 + DirectMemory + glibc Arena + OS Page Cache` 的余量往往不足 1 GiB，极易在流量高峰期被 Cgroup 强杀。常规业务建议将 `-XX:MaxRAMPercentage` 控制在 **55%~65%**（例如 4 GiB 容器堆上限落在 2.2~2.6 GiB），并结合压测峰值观测真实 `RSS / -Xmx` 比值后再微调。
2. **显式封顶非堆关键区域**：生产环境建议显式配置 `-XX:MaxMetaspaceSize` 和 `-XX:MaxDirectMemorySize`，让本该由 JVM 管控的异常优先以可控的 `OutOfMemoryError`（配合 `-XX:+HeapDumpOnOutOfMemoryError` 与告警）暴露，而不是放任进程无限制吃光宿主/容器内存直到被 `SIGKILL` 静默杀死。
3. **控制 glibc Arena 膨胀并保留并发显式 GC**：对于高并发 I/O 或大量使用 GZIP/SSL/JNI 的容器应用，在镜像启动脚本中配置 `export MALLOC_ARENA_MAX=4`（或切换到 `jemalloc`）能显著压低多核场景下的 Native 碎片保留量；同时如无特殊理由，使用 `-XX:+ExplicitGCInvokesConcurrent` 替代 `-XX:+DisableExplicitGC`，保证 `DirectByteBuffer` 在极端水位下仍能通过并发周期唤醒 `Cleaner`。

---

## 参考资料

- [OpenJDK HotSpot Virtual Machine Garbage Collection Tuning Guide (G1 Humongous Objects)](https://docs.oracle.com/en/java/javase/21/gctuning/garbage-first-g1-garbage-collector1.html)
- [OpenJDK Native Memory Tracking (NMT) Documentation](https://docs.oracle.com/en/java/javase/21/troubleshoot/diagnostic-tools.html#GUID-1F53A50E-86FF-491D-A023-8EC4F1D1AC77)
- [JDK-8256844: Improve NMT tracking of Unsafe.allocateMemory (mtOther)](https://bugs.openjdk.org/browse/JDK-8256844)
- [GNU C Library (glibc) Tunables: glibc.malloc.arena_max](https://sourceware.org/glibc/manual/latest/html_node/Memory-Allocation-Tunables.html)
