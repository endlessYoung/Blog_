---
title: 'RAG 混合检索、RRF 融合与 Cross-Encoder Rerank 重排实战'
description: '剖析单路向量检索在专有名词、版本号与精确标识符召回上的盲区，拆解 BM25 词法打分与 Dense Embedding 语义召回的互补机制、RRF 倒数排名融合公式与 k 参数边界、Cross-Encoder 交叉注意力重排延迟取舍，以及 Query 改写与 RAGAS 检索/忠实度评测方案。'
categories: [Agent]
tags: [agent, RAG, Embedding, Rerank, 混合检索, 幻觉评测]
created: 2026-12-07
---

# RAG 混合检索、RRF 融合与 Cross-Encoder Rerank 重排实战

检索增强生成（RAG）系统进入真实业务库后，最常遇到两类“换更大的 Embedding 模型也治不好”的检索退化：

1. **精确信号丢失**：用户搜索错误码 `ERR_CONNECTION_RESET`、接口名 `setDecorFitsSystemWindows`、合同编号或版本号 `v2.14.3` 时，纯稠密向量检索返回了一批“语义看似相关”的段落，却漏掉了包含精确字面值的文档；
2. **排序错位与上下文噪声**：排查日志发现，正确答案其实已经进入 Top-30 召回集，但它排在第 14 位。如果只截取 Top-5 喂给大模型，模型因为缺少关键依据直接拒答或编造；如果硬塞 Top-20 进上下文，无关片段里的相似表述反而干扰生成，导致幻觉率上升、TTFT 和 Token 成本同步上涨。

这两类问题的根源在于把检索当成了单一的“向量余弦相似度 Top-K”。工程上稳定的 RAG 检索链路，需要把**词法与语义的双路召回**、**量纲无关的排名融合（RRF）**、**精细交互的重排（Rerank）**以及**可量化的离线评测**拆开协同。

---

## 先建立整体认识：RAG 到底在做什么

如果第一次接触 RAG，可以先把它理解成：**大模型回答问题之前，先去一个外部知识库里查资料，再根据查到的资料组织答案。**

例如，你正在做一个 Android 技术 Agent，知识库里有 10 万个文档片段，包含 Binder、Activity、前台服务、系统版本变更和项目开发记录。用户问：

> Android 15 对前台服务有哪些限制？

系统不能把 10 万个片段全部塞进 Prompt，而是要先从中找出少量最相关的资料。这个过程就是检索增强生成（Retrieval-Augmented Generation，RAG）。

可以把完整链路拆成四步：

1. **召回（Retrieval）**：从大量文档中找出一批可能相关的候选片段。
2. **融合（Fusion）**：如果用了多种检索方式，就把各路候选合并，减少单一路径的盲区。
3. **重排（Rerank）**：更细致地判断候选片段与当前问题的相关程度，调整顺序并过滤低分结果。
4. **生成（Generation）**：把最终筛选出的资料连同用户问题交给大模型，让它基于证据回答。

```mermaid
flowchart TD
    A["用户提问"] --> B["检索知识库"]
    B --> C["召回候选文档"]
    C --> D["融合与重排"]
    D --> E["筛选相关上下文"]
    E --> F["LLM 根据资料生成答案"]
```

这里有一个必须先建立的认识：**大模型的生成能力和检索系统的找资料能力是两回事。** 如果知识库里有正确答案，但检索阶段没有把它找出来，后面的模型再强也无法可靠地引用这份资料；反过来，如果塞给模型大量无关内容，也会增加上下文噪声、延迟和成本。

本文后续会围绕同一个 Android 技术知识库案例，逐步解释 BM25、Embedding、RRF 和 Rerank 分别负责什么，以及它们为什么要组合使用。

---
## 1. 为什么单路向量检索会在工程场景失灵

只依赖 Dense Embedding 做召回，本质上是把整段文本压缩进一个固定维度的浮点向量里。压缩带来泛化能力，也必然丢掉字面细节。

### 1.1 Dense Bi-Encoder 的语义压缩与字面盲区

主流检索向量模型采用双塔结构（Bi-Encoder）：查询文本 $q$ 与文档片段 $d$ 各自独立经过编码器映射到向量空间，检索阶段只计算内积或余弦相似度 $\cos(E(q), E(d))$。这种解耦结构让文档向量可以离线预计算并存入 HNSW/IVF 索引，在线检索只需毫秒级；但它存在两个固有局限：

- **稀缺 Token 与专有名词坍缩**：错误码、内部业务 ID、函数签名、参数缩写往往在预训练语料中出现频率极低，分词器会将其切碎为多个无语义的子词（Subword）。池化层（Mean Pooling 或 `[CLS]`）把整段语义平均到一个 768 或 1536 维向量后，这些局部精确标识符的权重很容易被周围通用描述淹没。
- **非对称表达的几何失真**：查询通常只有几个词（如“Android 15 前台服务类型限制”），而文档 Chunk 可能长达 500 个 Token 且混杂多个小节。短查询在局部方向上容易与只包含“Android 14”或“后台限制”的通用段落产生相近余弦值，却分辨不出版本号差异。

### 1.2 BM25 词法检索的互补边界与分词陷阱

与向量空间相反，BM25（Best Matching 25）基于倒排索引与词项统计，天然擅长捕获精确字面匹配。对于查询 $Q$ 中的词项 $q_i$ 和文档 $D$，Okapi BM25 的打分公式如下：

$$
\text{score}(D, Q) = \sum_{i=1}^{n} \text{IDF}(q_i) \cdot \frac{f(q_i, D) \cdot (k_1 + 1)}{f(q_i, D) + k_1 \cdot \left(1 - b + b \cdot \frac{|D|}{\text{avgdl}}\right)}
$$

其中：

- $\text{IDF}(q_i)$ 衡量词项在全库中的稀缺度，像 `的`、`配置` 这类高频词权重极低，而 `ERR_CONNECTION_RESET`、`kswapd` 这类罕见标识符权重极高；
- $f(q_i, D)$ 是词频，参数 $k_1$（通常取 `1.2 ~ 2.0`）控制词频饱和度，防止同一个词在长文档里堆砌刷分；
- $|D| / \text{avgdl}$ 是文档长度与平均文档长度之比，参数 $b$（通常取 `0.75`）用于惩罚过长文档。

两类召回方式的能力边界可以直接对照：

| 维度              | BM25 稀疏词法检索                | Dense Embedding 稠密向量检索     |
| :---------------- | :------------------------------- | :------------------------------- |
| 精确标识符/错误码 | **极强**，依托 IDF 精准命中      | **较弱**，子词切分与池化后易混淆 |
| 同义词与跨语言    | **很弱**，无法匹配“卡顿”与“掉帧” | **很强**，语义空间天然聚集       |
| 否定词与版本修饰  | 仅看词共现，容易忽略“不支持”     | 单向量平均后同样容易弱化否定词   |
| 索引与在线延迟    | 倒排索引体积小，CPU 检索极快     | HNSW 内存占用高，需向量索引支撑  |

::: warning 中文技术文档的 BM25 分词陷阱
英文按空格和标点切词即可工作，但中文技术知识库如果直接套用默认通用分词器，常会把驼峰命名（`onBackPressedDispatcher`）、版本号（`v2.14.3`）或错误码切碎，甚至把专业术语拆成单字。工程落地时应先用正则预保护路径、错误码、版本号和英文标识符，再对纯中文片段配合领域自定义词典分词。
:::


### 1.3 用同一个问题看懂两种检索方式

假设知识库里有下面几段资料：

| 文档 | 内容摘要 |
| :--- | :--- |
| A | `ERR_CONNECTION_RESET` 错误码的排查步骤 |
| B | Android 网络连接异常的常见原因 |
| C | 网络请求失败时如何检查 DNS、代理和超时 |
| D | Android 15 前台服务类型与权限变化 |

现在分别用两种问法搜索：

- 查询一：`ERR_CONNECTION_RESET`
- 查询二：手机网络突然断开，应该怎么排查？

对于查询一，BM25 很容易命中 A，因为错误码是一个明确、稀有的字面标识符。Embedding 也可能找到相关资料，但它未必能稳定地区分这个错误码与其他网络错误。

对于查询二，用户没有使用文档中的专业术语。BM25 可能因为词面不一致而漏掉 B、C；Embedding 则有机会理解“手机网络突然断开”和“网络连接异常”“网络请求失败”在语义上的接近关系。

这说明两种方法解决的是不同问题：

- BM25 更像传统搜索引擎：重点看查询词是否出现在文档中，以及这些词有多稀有。
- Embedding 更像语义匹配：把文本编码成向量，再根据向量距离寻找表达不同但意思接近的内容。

Embedding 不是让计算机真正像人一样理解句子，而是通过模型训练，让语义相近的文本在向量空间中更接近。它擅长处理表达差异，但精确错误码、函数名、版本号等标识符仍然需要词法检索补足。

---

## 2. 混合检索（Hybrid Search）与 RRF 融合机制

既然词法检索和向量检索各自覆盖不同的召回盲区，主流生产架构普遍采用双路并发召回、融合截断后再精排的漏斗结构：

```mermaid
flowchart LR
    Q["原始 Query"] --> RW["Query 改写 / 拆解"]
    RW --> B["BM25 倒排检索 Top-M"]
    RW --> D["Dense 向量检索 Top-M"]
    B --> RRF["RRF 倒数排名融合"]
    D --> RRF
    RRF -->|"去重取 Top-N (如 40~60)"| RR["Cross-Encoder Rerank 重排"]
    RR -->|"阈值过滤取 Top-K (如 5~8)"| LLM["上下文组装与生成"]
```

### 2.1 为什么不能直接把 BM25 分数与余弦相似度相加

在实现混合检索时，最容易踩的坑是试图用线性加权合并原始分数：`score = 0.3 * bm25 + 0.7 * cosine`。这种写法在绝大多数情况下会失效，原因在于两套系统的分数分布完全不兼容：

1. **量纲与上界不同**：归一化向量的余弦相似度落在 $[-1, 1]$（正相关结果通常集中在 `0.45 ~ 0.85` 窄区间内），而 BM25 分数没有固定上界，查询包含 2 个罕见词时最高分可能是 `28.5`，只包含 1 个常见词时最高分可能只有 `3.1`。直接相加会让 BM25 主导全部排序。
2. **Min-Max / Z-Score 归一化的脆弱性**：即便在单次请求的候选集内做 `min-max` 归一化，只要其中一条召回流里第 1 名恰好是一个极端离群高分（例如某篇文档重复出现同一错误码 15 次），归一化后其余第 2~20 名的分数都会被压缩到接近 `0`，导致该路召回在融合时彻底失去区分度；当候选集较小时，`min-max` 还会把“完全不相关的尾部文档”硬拉伸到固定区间，引入噪声。

### 2.2 RRF（Reciprocal Rank Fusion）原理与 $k$ 参数边界

为了绕开分数尺度不可比的难题，Cormack 等人在 SIGIR 2009 提出了 **RRF（倒数排名融合）**。它完全丢弃原始打分数值，只依赖文档在各路检索结果中的**名次（Rank）**：

$$
\text{RRF}(d) = \sum_{r \in R} \frac{w_r}{k + \text{rank}_r(d)}
$$

其中 $R$ 是检索器集合，$\text{rank}_r(d)$ 是文档 $d$ 在第 $r$ 路结果中的名次（从 `1` 开始计数），$w_r$ 为该路权重（默认均等为 `1.0`），$k$ 为平滑常数（论文推荐默认值为 `60`）。

理解常数 $k$ 的工程意义非常关键：

- **为什么默认值是 `60`**：当 $k = 60$ 时，第 1 名的得分是 $1/61 \approx 0.01639$，第 2 名是 $1/62 \approx 0.01613$，相差仅约 `1.6%`。这意味着**同时在两路召回中排在第 2~3 名的文档**（$2/62 = 0.03226$），其融合得分能够稳稳超过**只在单路排第 1 名、另一路未进榜的文档**（$0.01639$）。
- **$k$ 过小的风险**：如果把 $k$ 调成 `1`，第 1 名得分 $1/2 = 0.5$，第 2 名骤降到 $1/3 = 0.333$，此时只要某篇文档在单路侥幸排第 1，双路都在第 3 名（$2/4 = 0.5$）才能勉强追平，算法会退化成“看谁单路排第一”，失去多路交叉印证的意义。
- **候选池 $M$ 的截取边界**：RRF 要求各路召回传出的候选数量 $M$ 足够宽（通常取最终交付量 $K$ 的 `5 ~ 10` 倍，如 `M = 50`）。如果只取每路 Top-5 就做 RRF，大量在单路排第 6~15 名、但两路互补命中的高价值片段根本没有机会进入融合池；此外，对于未出现在某路 Top-$M$ 中的文档，该路贡献直接记为 `0`（不参与求和），避免人为赋予极小分值产生偏差。

### 2.3 用一组搜索结果手算 RRF

先不看代码，直接看两路检索的排名。假设用户搜索“Android 15 前台服务限制”，BM25 和 Dense 分别返回：

| 文档 | BM25 排名 | Dense 排名 |
| :--- | ---: | ---: |
| A：前台服务 API 精确说明 | 1 | 未进入 Top-M |
| B：Android 15 前台服务变更 | 2 | 2 |
| C：Android 14 前台服务说明 | 3 | 未进入 Top-M |
| D：Android 15 后台执行行为分析 | 未进入 Top-M | 1 |
| E：前台服务权限配置 | 未进入 Top-M | 3 |

使用默认平滑常数 $k=60$，并假设两路权重都是 $1$：

- A 只在 BM25 排第 1：$1/(60+1) \\approx 0.01639$。
- B 在两路都排第 2：$1/(60+2)+1/(60+2) \\approx 0.03226$。
- D 只在 Dense 排第 1：$1/(60+1) \\approx 0.01639$。

B 在两路结果中都表现靠前，因此融合分数最高。这正是 RRF 想利用的信号：**不同检索器都认为重要的文档，通常值得获得更靠前的位置。**

需要注意，RRF 的分数不是相关性概率，也不能解释成“0.03 就有 3% 的相关性”。它只是用于排序的融合分值。RRF 也不能判断文档内容是否真的回答了问题，它只融合各路检索排名；更细致的相关性判断要交给后面的 Reranker。

### 2.4 Python 工程实现：BM25 + Dense + 加权 RRF 融合

下面给出不依赖重型框架的纯 Python 融合实现，展示词法打分、向量检索和基于 `chunk_id` 去重的加权 RRF 合并逻辑（包含确定性平局处理）：

```python
from dataclasses import dataclass
import math
import re
from collections import Counter


@dataclass(frozen=True)
class Chunk:
    chunk_id: str
    text: str
    vector: list[float]


def tokenize_tech_text(text: str) -> list[str]:
    """保留错误码/版本号/英文标识符，并对中文按双字切片避免整句粘连。"""
    tokens: list[str] = []
    # 提取连续字母数字下划线点号组合（如 ERR_TIMEOUT, v2.14.3, setLayout）
    pattern = re.compile(r"[A-Za-z0-9_.\-]+|[\u4e00-\u9fff]+")
    for part in pattern.findall(text):
        if re.match(r"^[A-Za-z0-9_.\-]+$", part):
            tokens.append(part.lower())
        else:
            # 简单示例用 bigram；生产环境建议替换为领域词典增强的分词器
            if len(part) == 1:
                tokens.append(part)
            else:
                tokens.extend(part[i : i + 2] for i in range(len(part) - 1))
    return tokens


class SimpleBM25:
    def __init__(self, chunks: list[Chunk], k1: float = 1.5, b: float = 0.75):
        self.chunks = chunks
        self.k1 = k1
        self.b = b
        self.doc_tokens = [tokenize_tech_text(c.text) for c in chunks]
        self.doc_lens = [len(t) for t in self.doc_tokens]
        self.avgdl = sum(self.doc_lens) / max(len(self.doc_lens), 1)
        self.tfs = [Counter(t) for t in self.doc_tokens]

        df: Counter[str] = Counter()
        for tf in self.tfs:
            for term in tf:
                df[term] += 1
        n_docs = len(chunks)
        self.idf = {
            term: math.log(1.0 + (n_docs - freq + 0.5) / (freq + 0.5))
            for term, freq in df.items()
        }

    def search(self, query: str, top_m: int) -> list[tuple[str, float]]:
        q_tokens = tokenize_tech_text(query)
        scores: list[tuple[str, float]] = []
        for idx, chunk in enumerate(self.chunks):
            dl = self.doc_lens[idx]
            tf_map = self.tfs[idx]
            score = 0.0
            for qt in q_tokens:
                tf = tf_map.get(qt, 0)
                if tf == 0:
                    continue
                idf = self.idf.get(qt, 0.0)
                denom = tf + self.k1 * (1.0 - self.b + self.b * dl / max(self.avgdl, 1e-9))
                score += idf * (tf * (self.k1 + 1.0)) / denom
            if score > 0.0:
                scores.append((chunk.chunk_id, score))
        scores.sort(key=lambda x: (-x[1], x[0]))
        return scores[:top_m]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na > 0 and nb > 0 else 0.0


def dense_search(
    query_vec: list[float], chunks: list[Chunk], top_m: int
) -> list[tuple[str, float]]:
    scored = [(c.chunk_id, cosine_similarity(query_vec, c.vector)) for c in chunks]
    scored.sort(key=lambda x: (-x[1], x[0]))
    return scored[:top_m]


def rrf_fuse(
    ranked_lists: list[tuple[list[tuple[str, float]], float]],
    k: int = 60,
    top_n: int = 40,
) -> list[tuple[str, float]]:
    """对多路检索结果执行加权 RRF 融合，输入项为 ([(chunk_id, score), ...], weight)。"""
    fused_scores: dict[str, float] = {}
    best_rank: dict[str, int] = {}

    for results, weight in ranked_lists:
        if weight <= 0.0:
            continue
        for rank, (chunk_id, _) in enumerate(results, start=1):
            fused_scores[chunk_id] = fused_scores.get(chunk_id, 0.0) + weight / (k + rank)
            if chunk_id not in best_rank or rank < best_rank[chunk_id]:
                best_rank[chunk_id] = rank

    # RRF 分数相同时，优先保留单路最优排名靠前的文档，最后按 chunk_id 保证确定性
    merged = sorted(
        fused_scores.items(),
        key=lambda item: (-item[1], best_rank[item[0]], item[0]),
    )
    return merged[:top_n]
```

::: info 什么时候调整 $w_{\text{bm25}}$ 与 $w_{\text{dense}}$ 的权重比
绝大多数知识库场景下使用均等权重 `1.0 : 1.0` 再交给后续 Reranker 精排即可。如果业务高度偏向精确代码库、报错日志或法规条文编号检索，且暂时未部署 Reranker，可将 $w_{\text{bm25}}$ 调高到 `1.2 ~ 1.5`；反之面对口语化问答或跨语种检索，则适当提高 $w_{\text{dense}}$。
:::

---

## 3. Cross-Encoder Rerank 重排：用有限算力换精确排序

RRF 融合解决了“两路都没丢、候选都进池”的问题，但它依然没有看过查询和文档之间的细粒度语义关系——一篇同时命中了关键词、但实际讲的是“旧版已废弃配置”的文档，在 RRF 里照样可能排在第一。把真正最匹配的那几条顶到 Top-5，靠的是 **Rerank（重排模型）**。

### 3.1 Bi-Encoder、Late Interaction 与 Cross-Encoder 的算力取舍

三类检索打分范式的结构差异决定了它们的精度与耗时上限：

1. **Bi-Encoder（双塔召回）**：$q$ 和 $d$ 互不交互，只在最后做一次向量内积。单次打分耗时接近 $O(1)$，适合百万级语料初筛，但无法捕捉局部词对关系。
2. **Cross-Encoder（交叉编码重排）**：把查询与文档拼成同一条序列 `[CLS] q [SEP] d [SEP]` 送入 Transformer（如 `bge-reranker-v2-m3`、`Cohere Rerank`），让 $q$ 的每一个 Token 与 $d$ 的每一个 Token 在每一层 Self-Attention 中充分交互，最后由分类头输出相关性 Logit。计算复杂度随候选数量 $N$ 与序列总长平方 $O(N \cdot (L_q + L_d)^2)$ 增长，只能作用在召回漏斗收口后的几十条候选上，但排序准确率显著高于双塔模型。
3. **Late Interaction（如 ColBERT / BGE-M3 Multi-Vector）**：折中方案。离线时保留文档中每个 Token 的隐状态向量（而非压成一个向量），在线时计算查询每个 Token 对文档所有 Token 的最大相似度之和（MaxSim）：

$$
S_{\text{MaxSim}}(q, d) = \sum_{i=1}^{|q|} \max_{j=1}^{|d|} \left( E_q^{(i)} \cdot E_d^{(j)} \right)
$$

它在保持离线可索引的同时保留了词级细粒度对齐，代价是向量存储体积会按文档平均 Token 数膨胀数十倍（需配合量化压缩）。工程上大多数中小规模 RAG 系统选择 **Bi-Encoder + BM25 粗排，Cross-Encoder 精排**，架构更简单，存储成本也更可控。

### 3.2 用直观方式理解 Bi-Encoder 与 Cross-Encoder

可以把两种模型的差异理解成“分别做摘要再比对”和“把问题与资料放在一起逐句审阅”。

**Bi-Encoder（双塔模型）**分别编码 Query 和 Document：

```text
用户问题 ──> Query Encoder ──> 查询向量 ─┐
                                         ├─> 相似度计算
文档内容 ──> Doc Encoder   ──> 文档向量 ─┘
```

文档向量可以提前计算并建立索引，所以面对几十万甚至更多文档时，召回效率较高。但问题和文档在编码阶段没有直接交互，模型主要依赖两个独立向量的整体相似度。

**Cross-Encoder（交叉编码模型）**则把问题和候选文档拼接后一起输入模型：

```text
[CLS] 用户问题 [SEP] 候选文档 [SEP]
                 │
                 ▼
          Transformer 联合编码
                 │
                 ▼
           相关性评分 Logit
```

例如，问题是“Android 15 对前台服务类型有什么限制”，候选文档可能分别是：

- 文档 A：介绍 Android 前台服务的一般用法。
- 文档 B：介绍 Android 14 的前台服务限制。
- 文档 C：具体说明 Android 15 新增的前台服务类型限制。

三个文档都包含“Android”“前台服务”“限制”等词。双塔模型可能认为它们整体语义都比较接近；Cross-Encoder 则能在联合编码时，让问题中的“Android 15”“类型”与文档中的具体描述发生更细粒度的交互，从而更有机会把 C 排在前面。

它的代价是每个候选文档都要与当前 Query 一起经过模型计算，无法像文档向量那样提前为所有可能的问题预计算结果。因此它适合处理召回阶段筛出的几十个候选，而不是直接扫描整个知识库。

### 3.3 延迟预算、Token 截断与低分拒答阈值

在上线 Cross-Encoder 时，有四个容易忽略的工程边界直接决定响应延迟和回答质量：

1. **控制输入候选规模 $N$**：假设模型在单张 T4/L4 GPU 上批处理 32 对 `(query, 512-token chunk)` 耗时约 `80 ~ 150 ms`。若把 $N$ 放宽到 `200`，不仅耗时翻倍挤压 TTFT 预算，提升却微乎其微（因为正确答案绝大部分已在 RRF 的 Top-40 内）。建议固定在 `N = 30 ~ 60`，最终取 `K = 5 ~ 8` 交给 LLM。
2. **严防隐式截断丢掉答案**：常见 Cross-Encoder（基于 XLM-RoBERTa / BERT 架构）通常有 `512` Token 的位置编码上限，少数长上下文重排模型支持 `8192` Token。如果上游 Chunking 切了 `1000` 个字，直接塞给 `512` 上限的 Reranker，后半段正文会被静默截断——答案恰好在后半段时，Reranker 会给出极低分。因此 **Chunk 长度（含拼接的标题元数据）必须严格小于 Reranker 的 `max_length - len(query) - 特殊Token`**。
3. **设置最低相关性阈值，避免“硬凑 Top-K”诱导幻觉**：很多系统无论 Rerank 最高分是多少，都固定取 `Top-5` 塞进 Prompt。当用户问了一个知识库里根本没有的问题时，这 5 条强行塞进去的低分片段会诱使 LLM 强行牵强附会。工程上应对 Cross-Encoder 输出做 Sigmoid 映射（或基于验证集分布标定 Logit 阈值），**低于阈值的候选全部丢弃；若过滤后剩余 `0` 条，直接走拒答或兜底检索分支，不进入常规 RAG 生成**。
4. **“小块检索、大块返回”（Parent Document Retrieval）**：为了对齐 Reranker 的长度限制并提升语义聚焦度，可以对小粒度子块（如 256~384 Tokens）做检索和 Rerank，命中后再通过 `parent_id` 映射到所属完整章节或相邻窗口上下文合并去重送给 LLM，既保住重排精度，又不破坏上下文完整性。

---

## 4. Query 改写与多跳分解：解决检索入口信息不足

即使后半段混合检索和重排做得再严谨，如果入口处的 Query 本身信息残缺或存在指代歧义，两路召回都会一起跑偏。进入检索前，通常需要针对三种典型问法做轻量级 Query 处理：

| 问法类型            | 原始 Query 示例                                             | 失效原因                                                          | 处理策略                                                   |
| :------------------ | :---------------------------------------------------------- | :---------------------------------------------------------------- | :--------------------------------------------------------- |
| 多轮指代与省略      | “那它在 Android 15 上还会被杀吗？”                          | 缺少主语“它”，检索完全失焦                                        | 结合最近 $N$ 轮对话做 **Standalone Query Rewrite**         |
| 口语描述与术语鸿沟  | “App 切后台之后返回键预测动画没了怎么回事？”                | 用户口语与文档专业术语（`enableOnBackInvokedCallback`）词汇不重合 | **HyDE** 生成假设文档片段做 Dense 检索，或同义术语扩展     |
| 多实体/对比型复杂问 | “对比 `CoroutineScope` 与 `supervisorScope` 的异常传播差异” | 单条 Query 在向量空间被拉到两个概念中间，两头不讨好               | **Query Decomposition** 拆解为两条独立子查询并发检索后融合 |

::: warning HyDE（假设性文档嵌入）的使用边界
HyDE（Gao et al., ACL 2023）先让 LLM 根据问题生成一段“假设存在的标准回答”，再拿这段回答去检索向量库，能够有效缓解短问句与长文档之间的表述风格差异。但工程中有两条硬约束不能忽略：

1. **不要把 HyDE 生成的文本直接拿去跑 BM25**：模型在假设回答里可能会编造出不存在的类名、参数名或版本数字，送进词法索引反而会高权重匹配到错误文档；HyDE 更适合只喂给 Dense 向量路，BM25 仍使用原始或纠偏后的 Query。
2. **按需路由而非全量开启**：HyDE 会为每次检索额外增加一次 LLM 生成 RTT。对于包含明确错误码、API 名称的精确查询，或 P95 延迟要求严苛的链路，应通过轻量意图分类直接跳过改写与 HyDE。
   :::

---

## 5. 可观测性与幻觉评测：用指标替代“体感调优”

RAG 上线后最常见的工作方式是“改一下 Chunk 大小、换一个 Rerank 权重，手动问三五句觉得不错就发布”。没有可量化的拆分评测，团队根本无法判断一次回答出错究竟是**没搜到（检索问题）**，还是**搜到了却答偏（生成问题）**。

### 5.1 检索侧指标与生成侧指标拆分归因

参考 RAGAS 等主流评测框架的拆分思路，应把评测集拆成**检索准确率**与**生成忠实度**两层独立监控：

1. **检索侧（需要标注了 `relevant_chunk_ids` 的评测集）**
   - `Recall@K`（或 `HitRate@K`）：正确答案是否在最终送入 LLM 的 Top-$K$ 中。它是召回层的底线指标——Recall 不达标，调 Prompt 毫无意义。
   - `MRR`（Mean Reciprocal Rank）与 `NDCG@K`：衡量正确答案排得有多靠前。由于大模型存在 _Lost in the Middle_ 效应，把最关键证据排在第 1 位比排在第 6 位能明显降低生成失真，Reranker 优化的直接收益就体现在 MRR 与 NDCG 的抬升上。
2. **生成侧（无参考或带参考的 LLM-as-a-Judge 评测）**
   - `Context Precision / Context Recall`：送入 LLM 的候选集里有效片段占比是多少（信噪比），以及标准答案所需事实是否都被召回片段覆盖。
   - `Faithfulness（忠实度）`：把模型生成的回答拆解为若干条原子陈述（Atomic Claims），逐条核对是否能从召回的 Context 中直接推断出来。忠实度低说明模型发生了**越界幻觉**（自行脑补了文档里没写的内容）。
   - `Answer Relevance（回答相关性）`：生成的回答是否正面回应了原始问题，是否存在答非所问或过度拒答。

### 5.2 用一个小例子理解 Recall@K、MRR 和 NDCG

假设某个问题的标注数据中，有 3 个真正相关的文档：A、B、C。检索系统返回的前 5 个结果是：

```text
排名：  1   2   3   4   5
文档：  X   A   Y   B   Z
```

**Recall@5** 看的是正确文档找回了多少。这里找回 A、B 两篇，标准答案共有 3 篇：

$
Recall@5 = \\frac{2}{3} \\approx 0.667
$

**MRR@5** 只看第一个正确结果排在哪里。这里第一个正确文档 A 排在第 2 位：

$
RR@5 = \\frac{1}{2} = 0.5
$

如果评测集有多个问题，MRR 就是每个问题 Reciprocal Rank 的平均值。

**NDCG@5** 不只看有没有找到，还会给排在前面的相关文档更高权重。相关文档排第 1 位，比排第 5 位贡献更大；它还能扩展到多级相关性标注，而不只是“相关/不相关”两档。

三者关注点不同：

- Recall@K：正确资料有没有被找回来？
- MRR：第一个正确结果排得靠不靠前？
- NDCG：整体排序是否把更相关的资料放在更前面？

因此，调混合检索时通常要先保证召回覆盖率，再观察 Rerank 是否改善了排序。只看最终回答是否“听起来正确”，无法定位究竟是召回漏了资料，还是生成阶段没有正确使用资料。

### 5.3 Python 实现：离线指标计算与检索 Trace 埋点

下面给出可直接接入 CI 回归测试的检索指标计算脚本（`Recall@K`、`MRR`、`NDCG@K`），以及一条完整的生产链路可观测 Trace 结构定义：

```python
import math
from dataclasses import dataclass, asdict
import json


def recall_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    if not relevant:
        return 0.0
    hits = sum(1 for doc_id in retrieved[:k] if doc_id in relevant)
    return hits / len(relevant)


def reciprocal_rank(retrieved: list[str], relevant: set[str], k: int) -> float:
    for idx, doc_id in enumerate(retrieved[:k], start=1):
        if doc_id in relevant:
            return 1.0 / idx
    return 0.0


def ndcg_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    """二元相关性下的 NDCG@K，衡量相关文档是否排在靠前位置。"""
    if not relevant:
        return 0.0
    dcg = 0.0
    for idx, doc_id in enumerate(retrieved[:k], start=1):
        if doc_id in relevant:
            dcg += 1.0 / math.log2(idx + 1)
    ideal_hits = min(len(relevant), k)
    idcg = sum(1.0 / math.log2(idx + 1) for idx in range(1, ideal_hits + 1))
    return dcg / idcg if idcg > 0 else 0.0


def evaluate_retrieval(
    samples: list[tuple[list[str], set[str]]], k: int = 5
) -> dict[str, float]:
    n = len(samples)
    if n == 0:
        return {"recall@k": 0.0, "mrr@k": 0.0, "ndcg@k": 0.0}
    total_recall = sum(recall_at_k(ret, rel, k) for ret, rel in samples)
    total_mrr = sum(reciprocal_rank(ret, rel, k) for ret, rel in samples)
    total_ndcg = sum(ndcg_at_k(ret, rel, k) for ret, rel in samples)
    return {
        f"recall@{k}": round(total_recall / n, 4),
        f"mrr@{k}": round(total_mrr / n, 4),
        f"ndcg@{k}": round(total_ndcg / n, 4),
    }


@dataclass
class RagTraceEvent:
    trace_id: str
    query_raw: str
    query_rewritten: str
    bm25_top_ids: list[str]
    dense_top_ids: list[str]
    rrf_top_ids: list[str]
    rerank_passed: list[dict[str, float | str]]
    dropped_below_threshold: int
    rewrite_ms: float
    retrieve_ms: float
    rerank_ms: float


# 示例：在线落盘一条完整检索轨迹，用于坏例回放与漏斗诊断
sample_trace = RagTraceEvent(
    trace_id="rag-20261207-9041",
    query_raw="它开启预测性返回后为什么回调不触发？",
    query_rewritten="Android 16 targetSdk 36 开启 enableOnBackInvokedCallback 后 onBackPressed 不触发原因",
    bm25_top_ids=["doc_pb_01", "doc_pb_04", "doc_act_12"],
    dense_top_ids=["doc_pb_02", "doc_pb_01", "doc_frag_07"],
    rrf_top_ids=["doc_pb_01", "doc_pb_02", "doc_pb_04", "doc_act_12"],
    rerank_passed=[
        {"chunk_id": "doc_pb_01", "score": 0.942},
        {"chunk_id": "doc_pb_02", "score": 0.871},
    ],
    dropped_below_threshold=2,
    rewrite_ms=112.4,
    retrieve_ms=18.6,
    rerank_ms=64.2,
)
print(json.dumps(asdict(sample_trace), ensure_ascii=False))
```

::: tip 建立 100 条黄金评测集再做参数调优
构建离线评测集不必一上来追求上千条规模。先从真实线上日志中抽取 **80~150 条**有代表性的 Query，覆盖四类样本：**精确标识符/报错查询**、**跨段落语义概括**、**多轮指代追问**，以及 **20% 知识库无答案的负样本（检验拒答阈值）**。每次调整分词器、RRF 常数 $k$、Rerank 阈值或 Chunk 尺寸时，先跑一遍 `Recall@5`、`NDCG@5` 与 `Faithfulness`，能避免“修好一个坏例、打坏十个正常请求”的盲调循环。
:::


### 工程参数不是固定答案

文中的 Top-M、Top-N、Top-K、Chunk 长度和 Rerank 阈值都是常见的起始配置或示例范围，不是所有项目都应该照搬的标准答案。实际取值取决于知识库规模、文档长度、Embedding 与 Reranker 模型、GPU/CPU 资源、P95 延迟预算，以及评测集上的检索效果。

例如，候选池从 40 条扩大到 100 条，可能提高召回覆盖率，但也会增加 Rerank 耗时；最终交给 LLM 的片段从 5 条增加到 12 条，可能补充更多证据，也可能引入上下文噪声。应通过离线评测和线上 Trace 观察这些变化，而不是单纯追求更大的 K 值。

另外，Cross-Encoder 的输出分数通常是模型相关性 Logit 或经过特定映射的分值，不天然等于概率。阈值应使用目标模型和真实评测样本进行标定，不能把某个模型的 `0.8` 直接当成通用的“80% 相关”。

---

## 参考资料

1. Cormack, G. V., Clarke, C. L. A., & Buettcher, S. (2009). [Reciprocal Rank Fusion outperforms Condorcet and individual Rank Learning Methods](https://plg.uwaterloo.ca/~gvcormac/cormacksigir09-rrf.pdf). _SIGIR 2009_.
2. Robertson, S., & Zaragoza, H. (2009). [The Probabilistic Relevance Framework: BM25 and Beyond](https://www.staff.city.ac.uk/~sbrp622/papers/foundations_bm25_review.pdf). _Foundations and Trends in Information Retrieval_.
3. Gao, L., Ma, X., Lin, J., & Callan, J. (2023). [Precise Zero-Shot Dense Retrieval without Relevance Labels (HyDE)](https://arxiv.org/abs/2212.10496). _ACL 2023_.
4. Khattab, O., & Zaharia, M. (2020). [ColBERT: Efficient and Effective Passage Search via Contextualized Late Interaction over BERT](https://arxiv.org/abs/2004.12832). _SIGIR 2020_.
5. Es, S., James, J., Espinosa-Anke, L., & Schockaert, S. (2024). [RAGAS: Automated Evaluation of Retrieval Augmented Generation](https://arxiv.org/abs/2309.15217). _EACL 2024_.
6. Anthropic Engineering (2024). [Introducing Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval).
7. BAAI FlagEmbedding. [BGE-M3 & BGE-Reranker Official Repository](https://github.com/FlagOpen/FlagEmbedding).
