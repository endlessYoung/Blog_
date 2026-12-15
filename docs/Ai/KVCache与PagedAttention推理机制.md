---
title: 'KV Cache、GQA 与 PagedAttention：大模型推理的显存与带宽边界'
description: '剖析大模型推理为何在解码阶段先撞上显存带宽墙，推导 KV Cache 显存占用与 Roofline 算术强度边界，拆解 MHA、GQA 与 MLA 的架构压缩原理，并结合 PagedAttention 分页块表、前缀缓存与 Chunked Prefill 给出工程量化与指标排查方法。'
categories: [Ai]
tags: [ai, LLM, Transformer, KV-Cache, PagedAttention, 性能优化]
created: 2026-12-15
---

# KV Cache、GQA 与 PagedAttention：大模型推理的显存与带宽边界

部署一个 8B 或 70B 参数的大语言模型时，线上经常出现两个看似矛盾的现象：

1. **GPU 算力表显示空闲，生成速度却提不上去**：单路请求流式输出时，A100/H100 的 Tensor Core 利用率只有个位数，但 `nvidia-smi` 的显存控制器带宽已经跑满，每秒生成的 Token 数死死卡在几十个；
2. **权重明明只占了一半显存，并发一上来就 OOM 或大量排队**：以 Llama-3-8B（BF16 权重约 16 GB）为例，放在 80 GB 显存的 A100 上，看似还有 60 多 GB 余量，但一旦上下文拉长到 32K 且并发请求增加，推理引擎很快开始拒绝新请求，甚至触发显存换出（Swapping）导致尾延迟飙升。

这两个现象指向同一组底层约束：**自回归推理的性能上限，在单步解码时受限于 HBM 显存带宽，在并发扩展时受限于 KV Cache 的显存容量与碎片率。** 理解这一点，才能看懂为什么现代推理系统会同时在模型架构（GQA / MLA）、显存管理（PagedAttention / Prefix Caching）和调度策略（Continuous Batching / Chunked Prefill）三个层面做协同设计。

---

## 1. 为什么自回归解码先撞上显存带宽墙

Decoder-only Transformer 的推理过程由两个计算特征截然不同的阶段组成：**Prefill（预填充）** 与 **Decode（自回归解码）**。两者的硬件瓶颈差异，可以通过 Roofline 模型直接量化。

![LLM 推理两阶段：Prefill vs Decode 瓶颈对比](./assets/kv-cache-paged-attention/prefill-vs-decode-roofline.jpg)

### 1.1 Prefill 与 Decode 的算术强度差异

Roofline 模型用**算术强度（Arithmetic Intensity，单位 $\text{FLOPs/Byte}$）**衡量一个算子是算力受限（Compute-Bound）还是显存带宽受限（Memory-Bound）：

$$\text{Arithmetic Intensity} = \frac{\text{浮点运算量 (FLOPs)}}{\text{HBM 显存访存量 (Bytes)}}$$

以单张 NVIDIA A100 80GB SXM 为例，BF16 Tensor Core 峰值算力约 $312\ \text{TFLOPs/s}$，HBM2e 显存带宽约 $2.0\ \text{TB/s}$，两者的比值即**硬件拐点（Ridge Point）**：

$$\text{Ridge Point}_{\text{A100}} = \frac{312 \times 10^{12}}{2.0 \times 10^{12}} = 156\ \text{FLOPs/Byte}$$

只要某个算子的算术强度低于 $156\ \text{FLOPs/Byte}$，计算单元就会一直等待数据从 HBM 搬运到片上 SRAM，GPU 算力无法吃满。

现在对比线性层 $Y = X W$（权重矩阵 $W \in \mathbb{R}^{d \times d}$，采用 BF16 存储，每个元素 2 Bytes）在两个阶段的表现：

- **Prefill 阶段**：一次性输入长度为 $S$（例如 $S = 2048$）的 Prompt，此时输入是矩阵 $X \in \mathbb{R}^{S \times d}$，执行矩阵乘矩阵（GEMM）。运算量约 $2 S d^2$ FLOPs，权重访存量为 $2 d^2$ Bytes（忽略相对较小的激活读写），算术强度约为 $S$（即上千 $\text{FLOPs/Byte}$），远高于硬件拐点 $156$。因此 **Prefill 阶段是 Compute-Bound**，决定了首字延迟 **TTFT（Time To First Token）**。
- **Decode 阶段**：自回归每次只吐出 1 个新 Token，在单请求（$B = 1$）场景下，输入退化为向量 $x \in \mathbb{R}^{1 \times d}$，执行矩阵乘向量（GEMV）。运算量仅 $2 d^2$ FLOPs，但依然需要把完整的 $2 d^2$ Bytes 权重从 HBM 搬进片上缓存，算术强度骤降至约 $1\ \text{FLOPs/Byte}$，不到 A100 拐点的百分之一。

::: info 单请求 Decode 的物理速度上限
即便忽略 Attention 和激活读写，仅搬运模型权重这一项，单请求 Decode 的理论吞吐上限就被锁死在：

$$\text{Max Tokens/s} \approx \frac{\text{HBM 带宽}}{\text{权重总字节数} + \text{单步 KV 读取字节数}}$$

对于 16 GB 权重的 8B 模型，在 $2.0\ \text{TB/s}$ 带宽的 A100 上，单请求理论极限约 $125\ \text{tokens/s}$；如果是在带宽约 $1.0\ \text{TB/s}$ 的消费级 RTX 4090 上，极限约 $62\ \text{tokens/s}$。算力再强，只要带宽不变、Batch 为 1，单步解码就快不起来。
:::

### 1.2 提高 Batch Size 为何会撞上显存容量墙

要让 Decode 阶段的算术强度逼近硬件拐点，最直接的办法是**增大并发 Batch Size $B$**：一次从 HBM 读入权重后，同时给 $B$ 个请求做矩阵乘，权重读取被 $B$ 个请求摊薄，算术强度随之放大约 $B$ 倍。

但增大 $B$ 很快会遇到第二堵墙：**KV Cache 的显存占用与带宽消耗会随并发数 $B$ 和序列长度 $S$ 线性膨胀。** 当权重读写的开销被摊薄后，读取每个请求各自独立的历史 KV Cache 会反过来成为新的显存容量与带宽瓶颈。

---

## 2. KV Cache 显存账本：如何精确估算容量边界

自回归生成第 $t$ 个 Token 时，Attention 需要计算当前 Query $q_t$ 与所有历史 Key $K_{1:t}$ 的点积，再对历史 Value $V_{1:t}$ 加权求和：

$$\text{Attention}(q_t, K_{1:t}, V_{1:t}) = \text{softmax}\left(\frac{q_t K_{1:t}^\top}{\sqrt{d_h}}\right) V_{1:t}$$

由于因果掩码（Causal Mask）保证了历史 Token 对应的 $K_i, V_i\ (i < t)$ 不会受后续新 Token 影响，推理引擎会将每一层算好的 $K$ 和 $V$ 缓存在 HBM 中，避免每步重复对前 $t-1$ 个 Token 做投影计算，这就是 **KV Cache**。它把解码单步的投影计算复杂度从 $O(t)$ 降到了 $O(1)$，代价是用显存空间换时间。

### 2.1 精确容量公式与主流模型账单

对于一个包含 $L$ 层、每层有 $n_{\text{kv}}$ 个 KV 注意力头、单头维度为 $d_h$ 的模型，单个 Token 在所有层占用的 KV Cache 字节数为：

$$\text{KV}_{\text{per\_token}} = 2 \times L \times n_{\text{kv}} \times d_h \times \text{sizeof}(\text{dtype})$$

其中系数 $2$ 对应 Key 和 Value 两份张量。当并发数为 $B$、平均序列长度为 $S$ 时，总 KV Cache 显存为 $\text{KV}_{\text{per\_token}} \times B \times S$。

下表按 BF16（2 Bytes）精度给出几款常见开源模型的 KV 占用对比：

| 模型              | 层数 $L$ | Q 头数 $n_q$ | KV 头数 $n_{\text{kv}}$ | 头维度 $d_h$ | 单 Token KV（BF16） | 32K 上下文单请求 KV | 128 并发 × 8K 总 KV |
| :---------------- | :------: | :----------: | :---------------------: | :----------: | :-----------------: | :-----------------: | :-----------------: |
| Llama-2-7B (MHA)  |    32    |      32      |           32            |     128      |       512 KB        |       16.0 GB       |      512.0 GB       |
| Llama-3-8B (GQA)  |    32    |      32      |            8            |     128      |       128 KB        |       4.0 GB        |      128.0 GB       |
| Llama-3-70B (GQA) |    80    |      64      |            8            |     128      |       320 KB        |       10.0 GB       |      320.0 GB       |
| Qwen2.5-7B (GQA)  |    28    |      28      |            4            |     128      |        56 KB        |       1.75 GB       |       56.0 GB       |

看清这组数字后，开篇的第二个现象就完全透明了：即便是经过 GQA 压缩的 Llama-3-8B，单条 32K 上下文请求的 KV Cache 也要吃掉 4 GB 显存；如果 80 GB 显存的 A100 扣除权重（16 GB）、激活与 CUDA Runtime 开销（约 4–6 GB），留给 KV Cache 的可用空间约 58 GB，在 32K 长度下最多只能同时塞下约 14 条请求。

### 2.2 用最小脚本验证 KV 占用与精度收益

在部署前，建议用脚本直接按模型 `config.json` 字段核算容量上限，避免凭直觉拍 `max_model_len` 和 `max_num_seqs`：

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class ModelKVSpec:
    name: str
    num_layers: int
    num_kv_heads: int
    head_dim: int
    weight_gb_bf16: float

    def kv_bytes_per_token(self, dtype_bytes: int = 2) -> int:
        # 2 对应 Key 和 Value 两个缓存张量
        return 2 * self.num_layers * self.num_kv_heads * self.head_dim * dtype_bytes

    def max_concurrent_requests(
        self,
        gpu_vram_gb: float,
        seq_len: int,
        kv_dtype_bytes: int = 2,
        gpu_utilization: float = 0.90,
        activation_reserve_gb: float = 4.0,
    ) -> int:
        usable_gb = gpu_vram_gb * gpu_utilization - self.weight_gb_bf16 - activation_reserve_gb
        if usable_gb <= 0:
            return 0
        per_req_gb = (self.kv_bytes_per_token(kv_dtype_bytes) * seq_len) / (1024**3)
        return int(usable_gb // per_req_gb)


llama3_8b = ModelKVSpec("Llama-3-8B", num_layers=32, num_kv_heads=8, head_dim=128, weight_gb_bf16=16.0)
for seq_len in (4096, 16384, 32768):
    bf16_cap = llama3_8b.max_concurrent_requests(80, seq_len, kv_dtype_bytes=2)
    fp8_cap = llama3_8b.max_concurrent_requests(80, seq_len, kv_dtype_bytes=1)
    print(f"seq_len={seq_len:5d} | BF16 KV 并发上限: {bf16_cap:3d} | FP8 KV 并发上限: {fp8_cap:3d}")
```

如果把 KV Cache 从 BF16 量化到 FP8（E4M3 / E5M2，1 Byte），同等显存下的并发上限直接翻倍，且 Decode 阶段读取 KV Cache 的带宽减半。不过 KV 量化对长上下文检索（如 Needle-in-a-Haystack）和数学推理有一定敏感度，上线前需要针对业务基准集做校准和精度回归。

---

## 3. 架构侧压缩：从 MHA 到 GQA 与 MLA

靠量化最多把字节数压到 1 Byte（FP8）或 0.5 Byte（INT4），再往下就会明显损伤表达能力。要从根源上削减 $n_{\text{kv}} \times d_h$，必须改写 Attention 架构本身。

![KV Cache 架构演进：MHA → GQA → MLA](./assets/kv-cache-paged-attention/mha-gqa-mla-kv-compression.jpg)

### 3.1 MHA → MQA → GQA：共享 KV 头的折中

- **MHA（Multi-Head Attention）**：每个 Query 头拥有一对独立的 Key 和 Value 头（$n_{\text{kv}} = n_q$）。表达能力完整，但 KV Cache 体积最大，Llama-2-7B 单 Token 就要占 512 KB。
- **MQA（Multi-Query Attention）**：所有 Query 头共享同一组 Key 和 Value（$n_{\text{kv}} = 1$）。KV 体积直接缩减为 $1/n_q$，但训练稳定性和长文本复杂推理质量容易出现退化。
- **GQA（Grouped-Query Attention）**：把 $n_q$ 个 Query 头分成 $G$ 组，每组内部共享一对 KV 头（$n_{\text{kv}} = G$）。当 $G = 1$ 时退化为 MQA，当 $G = n_q$ 时退化为 MHA。

GQA 成为 Llama-3、Qwen2.5、Mistral 等开源主力的原因很实际：以 Llama-3-8B 为例（$n_q = 32, n_{\text{kv}} = 8$），KV 显存直接降为原来的 $1/4$，而质量几乎与 MHA 持平。

::: warning GQA 与张量并行（TP）的对齐陷阱
部署 GQA 模型开启张量并行（Tensor Parallelism）时，需要留意 $n_{\text{kv}}$ 与 TP 并行度的整除关系。例如 Qwen2.5-7B 只有 $n_{\text{kv}} = 4$ 个 KV 头，如果在 8 卡上强行开 `TP=8`，每张卡分不到独立的 KV 头，推理框架只能把 KV 头复制到多张卡上，导致单卡 KV 显存无法随卡数继续线性下降。一般原则是尽量保证 $\text{TP} \le n_{\text{kv}}$，或者优先扩展数据并行（DP）。
:::

### 3.2 MLA（Multi-Head Latent Attention）：低秩联合压缩与矩阵吸收

DeepSeek-V2 / V3 提出的 **MLA** 走了另一条路径：不再简单减少 KV 头数，而是把输入隐状态 $h_t \in \mathbb{R}^{d}$ 先通过降维矩阵 $W^{DKV}$ 投影到一个极低维的**联合潜向量（Latent Vector）** $c_t^{KV} \in \mathbb{R}^{d_c}$（例如 $d_c = 512$，远小于 $n_h d_h$），**推理时只缓存 $c_t^{KV}$ 和一小段携带旋转位置编码（RoPE）的解耦 Key 向量 $k_t^R$**：

$$c_t^{KV} = W^{DKV} h_t, \qquad k_t^C = W^{UK} c_t^{KV}, \qquad v_t^C = W^{UV} c_t^{KV}$$

这里有一个关键工程技巧叫**矩阵吸收（Weight Absorption）**。如果推理时先把缓存里的 $c_t^{KV}$ 乘以 $W^{UK}$ 还原成完整的高维 $k_t^C$，显存虽然省了，但会引入额外的计算和中间张量读写。利用矩阵乘法结合律，可以直接把 $W^{UK}$ 合并进 Query 的投影权重里：

$$q_t^\top k_j^C = (W^{Q} h_t)^\top (W^{UK} c_j^{KV}) = h_t^\top \underbrace{\left((W^{Q})^\top W^{UK}\right)}_{\text{离线融合权重}} c_j^{KV}$$

同理，Value 的上投影 $W^{UV}$ 也可以吸收到 Attention 输出投影矩阵 $W^O$ 中。最终 Decode 阶段全程不需要显式还原出庞大的 $K, V$ 矩阵，只需要直接拿融合后的 Query 去和低秩潜向量 $c^{KV}$ 做点积。这也是 DeepSeek-V2/V3 能在保持接近甚至超过 MHA 表达能力的同时，将 KV Cache 压到普通 MHA 约 5%–7% 体积的核心原因。

---

## 4. 运行时显存治理：PagedAttention 与前缀缓存

解决了“每个 Token 占多大”的问题，紧接着就是“显存怎么分配”的问题。在 vLLM 提出 PagedAttention 之前，早期推理框架（如 FasterTransformer、早期的 HuggingFace TGI）大多采用**连续显存预分配**策略，结果浪费掉了一大半可用显存。

![显存分配对比：连续预分配 vs PagedAttention 分页块表](./assets/kv-cache-paged-attention/paged-attention-block-table.jpg)

### 4.1 连续预分配的三类显存浪费

因为模型在生成结束前无法预知输出长度，连续分配器只能按 `max_seq_len`（例如 4096 或 32768）为每个请求一次性申请一整块连续显存。vLLM 论文对真实线上负载的测量表明，这种分配方式会导致 **60%–80% 的 KV 显存被浪费**，浪费来自三处：

1. **预留浪费（Reservation）**：请求实际只生成了 200 个 Token，却一直霸占着为 4096 Token 预留的槽位，直到请求结束才释放；
2. **内部碎片（Internal Fragmentation）**：为了对齐或按固定大块申请而产生的槽位空洞；
3. **外部碎片（External Fragmentation）**：不同请求的 `max_seq_len` 不同，反复申请和释放后，空闲显存被切得支离破碎，总量够用却拼不出一块新的连续大内存。

### 4.2 PagedAttention：把操作系统的虚拟内存分页搬进 GPU

PagedAttention 直接借鉴了操作系统的**虚拟内存分页（Virtual Memory Paging）**思想：

- **固定大小的 KV Block**：不再按整条序列申请显存，而是把显存池预先切成大量固定大小的物理块（Physical KV Block），每个块只存 $B_{\text{block}}$ 个 Token（vLLM 默认 `block_size = 16` 或 `32`）的 Key 和 Value；
- **逻辑块与块表（Block Table）**：每个请求维护一张轻量的 `Block Table`，记录自己的逻辑块号（Logical Block 0, 1, 2...）映射到物理显存池中的哪一个物理块号（Physical Block ID），以及最后一个块当前填了多少个槽位；
- **非连续注意力核函数**：自定义 CUDA / Triton Attention Kernel 在计算时，直接查 `Block Table` 跳跃读取分散在不同物理地址上的 KV Block，无需把它们拷贝拼成连续数组。

这样一来，每条请求最多只会在**最后一个未填满的 Block** 上产生小于 `block_size` 个 Token 的内部碎片（浪费率通常压到 **4% 以下**），彻底消除了预留浪费和外部碎片。

下面的最小 PyTorch 代码演示了 `Block Table` 的按需分配与引用计数逻辑，帮助把数据流落到具体结构上：

```python
from dataclasses import dataclass, field


@dataclass
class PhysicalBlock:
    block_id: int
    ref_count: int = 0
    prefix_hash: int | None = None  # 满块后写入内容哈希，供前缀缓存复用


class KVBlockAllocator:
    def __init__(self, num_blocks: int, block_size: int = 16) -> None:
        self.block_size = block_size
        self.blocks = [PhysicalBlock(i) for i in range(num_blocks)]
        self.free_ids: list[int] = list(range(num_blocks - 1, -1, -1))
        self.prefix_cache: dict[int, int] = {}  # prefix_hash -> physical_block_id

    def allocate_or_reuse(self, prefix_hash: int | None = None) -> int:
        # 1. 命中前缀缓存：直接增加引用计数，零计算、零额外显存
        if prefix_hash is not None and prefix_hash in self.prefix_cache:
            bid = self.prefix_cache[prefix_hash]
            if self.blocks[bid].ref_count == 0 and bid in self.free_ids:
                self.free_ids.remove(bid)
            self.blocks[bid].ref_count += 1
            return bid

        # 2. 未命中：从空闲池弹出物理块（实际引擎会按 LRU 淘汰未引用的缓存块）
        if not self.free_ids:
            raise MemoryError("KV Cache physical blocks exhausted; trigger preemption.")
        bid = self.free_ids.pop()
        blk = self.blocks[bid]
        if blk.prefix_hash is not None:
            self.prefix_cache.pop(blk.prefix_hash, None)
        blk.ref_count = 1
        blk.prefix_hash = prefix_hash
        if prefix_hash is not None:
            self.prefix_cache[prefix_hash] = bid
        return bid

    def copy_on_write(self, block_id: int) -> int:
        # 多个序列共享同一个物理块时，仅在需要写入新 Token 时触发复制
        if self.blocks[block_id].ref_count == 1:
            return block_id
        self.blocks[block_id].ref_count -= 1
        return self.allocate_or_reuse(prefix_hash=None)

    def free(self, block_id: int) -> None:
        blk = self.blocks[block_id]
        blk.ref_count -= 1
        if blk.ref_count == 0:
            # 归还空闲链表尾/头；若保留 prefix_hash，可在被覆写前继续被后续请求命中
            self.free_ids.insert(0, block_id)
```

### 4.3 Prefix Caching 与 Copy-on-Write 的工程红利

物理块和逻辑块解耦后，除了消除碎片，还顺带解锁了两个极高收益的能力：

1. **Automatic Prefix Caching（APC / RadixAttention）**：在 Agent 多轮对话、带长 System Prompt 的接口、Few-shot 模板以及 RAG 场景里，大量请求的前几千个 Token 完全一致。推理引擎对每个填满的 KV Block 计算链式哈希（包含前面所有块的哈希 + 当前块 Token IDs），新请求进来时只要哈希命中，直接把 `Block Table` 指向已有物理块并将 `ref_count + 1`，**完全跳过这部分的 Prefill 计算**，TTFT 可直接下降一个数量级；
2. **写时复制（Copy-on-Write）**：在做 Parallel Sampling（`n > 1`）或 Beam Search 时，多条候选分支共享 Prompt 对应的物理块；只有当某个分支往最后一个未满块写入不同 Token 时，才触发 `copy_on_write` 分配新物理块并拷贝该块内容，避免整段 KV 的冗余复制。

::: tip Prefix Caching 的命中边界
Prefix Caching 依赖**严格的绝对前缀匹配**。哪怕 System Prompt 开头多了一个动态时间戳（例如 `Current time: 2026-12-15 11:20:05`），也会导致从 Block 0 开始的所有哈希全部失效。工程上务必把静态内容（系统指令、工具 Schema、共享文档）放在最前面，把时间戳、用户 ID、当前轮次问题放到末尾。
:::

---

## 5. 调度层协同：Continuous Batching、Chunked Prefill 与 PD 分离

即使 KV 显存已经按页管起来了，如果调度器还是按老办法“凑齐一批请求，等最长的那条生成完再一起释放”（Static Batching），短请求依然会被长请求拖死，GPU 利用率会呈锯齿状跌落。

### 5.1 Continuous Batching（迭代级调度）

Orca 与 vLLM 普及的 **Continuous Batching（Iteration-Level Scheduling）** 把调度粒度从“请求级”细化到了“单步迭代级（Iteration）”：

- 每完成一次前向传播（吐出 1 个 Token），调度器立刻检查是否有请求生成了 EOS 或达到 `max_tokens`；
- 结束的请求当场释放其占用的物理 KV Block，空出的位置在下一个 Iteration 立刻塞入排队中的新请求；
- 如果并发 Decode 过程中物理 KV Block 耗尽，调度器会触发**抢占（Preemption）**：暂停低优先级或最新进入的请求，将其 KV 块换出到 CPU 内存（Swap）或直接丢弃等待后续重算（Recompute），优先保障剩余请求跑完释放显存。

### 5.2 Chunked Prefill：消除 Prefill 对 Decode 的卡顿干扰

在 Continuous Batching 下，如果突然进来一条 16K 长度的 Prompt，传统“Prefill 优先”调度器会把整条 16K 的 Prefill 塞进一个步长里一次性算完。这会导致同一张卡上正在流式输出的几十条 Decode 请求全部停顿几百毫秒甚至数秒，表现为线上 **TPOT（Time Per Output Token） / ITL（Inter-Token Latency）尖刺**。

**Chunked Prefill**（源自 Sarathi-Serve，现已在 vLLM V1 中默认开启）的解法很直接：

- 给每个调度步设置一个全局 Token 预算（`max_num_batched_tokens`，例如 2048）；
- 把长 Prompt 切分成多个固定大小的 Chunk，与当前正在执行的 Decode Token **混拼在同一个 Batch 里执行**；
- 这样既利用 Prefill 的高计算密度把 Decode 阶段闲置的 Tensor Core 填满（Piggybacking），又把单步迭代耗时严格控制在几十毫秒内，避免长 Prompt 饿死正在流式输出的请求。

### 5.3 Prefill-Decode（PD）分离的适用边界

Chunked Prefill 在单机或中等规模集群下性价比很高，但在超长上下文（32K–128K）且对 TTFT 与 TPOT 都有严格 SLA 的大规模在线服务中，Prefill（计算密集）和 Decode（带宽与容量密集）混部在一张卡上仍会互相争抢显存和算力。

此时架构会进一步演进为 **PD 分离（Prefill-Decode Disaggregation，如 DistServe、Mooncake、vLLM Disaggregated Prefill）**：

- **Prefill 节点**：专注高算力吞吐，跑完 Prompt 后通过 RDMA / NVLink（如 NIXL / Mooncake Transfer Engine）把生成好的 KV Cache 异步传输给 Decode 节点；
- **Decode 节点**：专注高显存带宽与大 Batch 维持，不受长 Prompt 突刺干扰，并且可以针对两个阶段采用不同的并行策略（例如 Prefill 用小 TP 降低通信，Decode 用大 TP/EP 扩大总显存带宽）。

当然，PD 分离引入了跨节点 KV 传输带宽与调度复杂度：如果没有 InfiniBand / RoCE 等高速 RDMA 网络，跨机搬运几 GB 的 KV Cache 耗时反而会超过直接重算，因此在单机或普通以太网环境下，**开启 Chunked Prefill + Prefix Caching 通常是更务实的首选**。

---

## 6. 线上排查与压测验证清单

在生产环境使用 vLLM / SGLang 部署模型时，出现首字慢、流式卡顿或吞吐上不去，不要盲目调大并发参数，可以按以下指标与步骤逐项定位。

### 6.1 核心观测指标与诊断含义

以 vLLM 暴露的 Prometheus `/metrics` 接口为例，重点盯住五个指标：

```bash
# 查看当前推理节点的 KV 水位、排队、抢占与前缀缓存命中情况
curl -s http://127.0.0.1:8000/metrics | grep -E \
  "vllm:(gpu_cache_usage_perc|num_requests_running|num_requests_waiting|num_preemptions_total|prefix_cache_hit_rate)"
```

各指标对应的根因判断如下：

| 指标                            | 异常特征                               | 背后机制与排查方向                                                                                                                         |
| :------------------------------ | :------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `gpu_cache_usage_perc`          | 长期顶在 `0.95–1.0`                    | KV 显存已成硬瓶颈，新请求进不来。检查是否存在异常超长上下文、是否可开启 FP8 KV Cache，或适当调高 `--gpu-memory-utilization`（如 `0.92`）。 |
| `num_preemptions_total`         | 持续增长（非 0）                       | 物理 KV Block 耗尽触发了 Swap 或 Recompute，尾延迟会急剧恶化。需要降低 `--max-num-seqs`，或调小 `--max-model-len` 防止单请求吃穿显存池。   |
| `num_requests_waiting`          | 持续堆积但 `gpu_cache_usage_perc` 很低 | 往往不是显存不够，而是 `max_num_seqs` 或 `max_num_batched_tokens` 配得过小，或者 Prefill 阶段算力打满阻塞了准入。                          |
| `prefix_cache_hit_rate`         | 预期高复用业务却接近 `0`               | 检查 Prompt 头部是否混入了动态时间戳、随机 Request ID 或顺序不稳定的工具定义，导致块哈希从 Block 0 就全部失配。                            |
| `time_per_output_token_seconds` | P99 突然出现数百毫秒毛刺               | 检查是否关闭了 Chunked Prefill，导致长 Prompt 独占整个迭代步；或检查 `num_preemptions_total` 是否在同一时间跳升。                          |

### 6.2 压测与参数基线配置

在单卡或小规模多卡部署常见 7B–70B 模型时，一套稳健的起步配置通常包含以下显式约束：

```bash
vllm serve meta-llama/Meta-Llama-3.1-8B-Instruct \
  --dtype bfloat16 \
  --gpu-memory-utilization 0.90 \
  --max-model-len 16384 \
  --max-num-seqs 128 \
  --max-num-batched-tokens 4096 \
  --enable-prefix-caching \
  --enable-chunked-prefill \
  --kv-cache-dtype auto
```

做压测时，务必把**输入长度分布（Prompt Length）**与**输出长度分布（Output Length）**贴近真实线上流量，同时记录 `TTFT P50/P99`、`TPOT P50/P99` 和总输出吞吐（`tokens/s`）：

- 如果只压短输入短输出，测出来的往往是调度框架和网络开销，暴露不出 KV 显存墙；
- 如果把 `max_num_batched_tokens` 调大，Prefill 吞吐和 TTFT 通常会变好，但单步耗时变长会拉高 Decode 的 TPOT P99——具体取值取决于业务更在意首字响应还是流式吐字平滑度。

---

## 参考资料

1. Kwon et al., _Efficient Memory Management for Large Language Model Serving with PagedAttention_ (vLLM, SOSP 2023): https://arxiv.org/abs/2309.06180
2. Ainslie et al., _GQA: Training Generalized Multi-Query Transformer Models from Multi-Head Checkpoints_ (EMNLP 2023): https://arxiv.org/abs/2305.13245
3. DeepSeek-AI, _DeepSeek-V2: A Strong, Economical, and Efficient Mixture-of-Experts Language Model_ (Multi-Head Latent Attention): https://arxiv.org/abs/2405.04434
4. Agrawal et al., _Taming Throughput-Latency Tradeoff in LLM Inference with Sarathi-Serve_ (Chunked Prefill, OSDI 2024): https://arxiv.org/abs/2403.02310
5. Zhong et al., _DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving_ (OSDI 2024): https://arxiv.org/abs/2401.09670
6. vLLM Official Documentation — _Automatic Prefix Caching & Performance Tuning_: https://docs.vllm.ai/en/latest/
