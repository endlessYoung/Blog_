---
title: 'Agent Context Engineering：KV Cache 前缀稳定、工具结果裁剪与上下文压缩实战'
description: '剖析长程 AI Agent 的上下文腐烂与 KV Cache 缓存失效问题，详解前缀缓存三段式分层、append-only 历史设计、工具输出头尾保留与磁盘落盘卸载、Observation Masking 与结构化 Compaction 策略取舍，并给出 Python 预算控制实现。'
categories: [Agent]
tags: [agent, Context-Engineering, KV-Cache, Compaction, Tool-Use]
created: 2026-12-02
---

# Agent Context Engineering：KV Cache 前缀稳定、工具结果裁剪与上下文压缩实战

多轮工具调用型 Agent 上线运行后，通常会在第 8 到 15 轮集中暴露两类典型退化：一类是延迟和账单呈非线性上升——单轮耗时从 2 秒涨到 12 秒，查看账单明细会发现 `cached_tokens` 命中率长期接近 0%；另一类是推理质量下滑——明明第 2 轮已经读过的约束条件或第 4 轮已经失败过的命令，到了第 12 轮模型却视而不见，反复触发相同工具进入死循环。

把上下文窗口从 128K 换到 200K 甚至 1M 往往不能消除这些问题。原因在于，单轮对话时代的“Prompt Engineering”只关心一段静态指令怎么写，而长程 Agent 面对的是每轮动态追加工具定义、工具观测输出和历史状态的状态机。围绕这个状态机的信息编排与生命周期管理，就是 Anthropic 工程团队在实践总结中提出的 **Context Engineering（上下文工程）**：在有限的注意力预算内，每一步只向模型提供信噪比最高、结构稳定的最小 Token 集合。

---

## 1. 为什么大窗口依然会失真：上下文腐烂与注意力预算

把所有历史原封不动塞进长窗口，会在计算成本和模型检索准确率两个维度同时产生负收益。

### 1.1 Prefill 成本、KV Cache 占用与 Lost in the Middle

Transformer 自回归推理分为 **Prefill（预填充）** 与 **Decode（逐 Token 生成）** 两个阶段。在 Prefill 阶段，模型必须对全部输入 Token 计算自注意力并生成每一层的 Key/Value 缓存张量（KV Cache）。随着上下文长度 $n$ 增长，不仅注意力计算开销随序列长度呈二次方趋势上升，显存中常驻的 KV Cache 体积也随 $n$ 线性膨胀，直接拉高首 Token 延迟（TTFT）。

更棘手的是模型在长上下文中的位置偏置。Nelson F. Liu 等人在 _Lost in the Middle_（TACL 2024）中对多种主流长上下文模型做了多文档检索与键值定位实验，发现模型对信息的召回准确率呈明显的 **U 形曲线**：当关键信息位于上下文开头（系统指令区域）或结尾（最近几轮对话）时，模型能够稳定命中；一旦关键事实被后续大量低密度内容推到上下文中段，准确率就会大幅滑坡，甚至低于不提供检索上下文的基线表现。这种随无效 Token 累积导致的推理退化，在工程上常被称为 **Context Rot（上下文腐烂）**。

### 1.2 工具调用膨胀如何挤占有效信息

在软件工程或运维排障类 Agent 中，真正塞满窗口的通常不是用户的提问或模型的思考文本，而是环境观测（Observation）。Tobias Lindenbauer 等人（JetBrains Research）在 _The Complexity Trap_ 中对 SWE-bench 轨迹做了统计：在标准工具循环里，**环境与工具返回的原始输出平均占用了约 84% 的上下文 Token**。

一次无约束的 `grep` 检索、一条返回全量堆栈的 `pytest` 失败输出、或者一个带几十个字段的 JSON 接口响应，单次就可能吃掉 5,000 到 20,000 个 Token。连续调用五六个工具后，最初的系统约束和用户目标就被淹没在大量中间态日志里，模型既要为这些历史噪声支付 Prefill 算力，注意力又会被无关关键字分散。

---

## 2. KV Cache 与 Prompt Caching 的前缀稳定设计

在长程 Agent 里，决定 TTFT 与 Token 账单上限的首要工程因素往往不是模型单价，而是 **Prompt Caching（前缀缓存）命中率**。

### 2.1 Provider 侧前缀匹配规则与成本结构

主流大模型推理网关都在服务端对计算好的输入前缀 KV Cache 做了跨请求复用，但它们的命中前提都极其严格——**必须从第 0 个 Token 开始逐字节或逐块完全匹配**：

| 维度                       | Anthropic Prompt Caching                                  | OpenAI Prompt Caching                                |
| :------------------------- | :-------------------------------------------------------- | :--------------------------------------------------- |
| 前缀校验顺序               | 严格按 `Tools -> System -> Messages` 顺序求前缀           | 自动匹配请求最前端的最长连续相同前缀                 |
| 触发阈值与粒度             | 支持最多 4 个显式 `cache_control` 断点（`ephemeral`）     | 最少需达到 1,024 tokens，随后按 128 tokens 递增命中  |
| 缓存生命周期               | 默认 TTL 为 5 分钟（命中时自动续期），可选 1 小时         | 活跃期间常驻，通常在 5-10 分钟无访问后清理           |
| 计费差异（相对基础输入价） | 5 分钟写入约 1.25x，缓存读取约 0.1x                       | 命中缓存的输入 Token 最高可享大幅折扣（低至约 0.1x） |
| 可观测字段                 | `cache_creation_input_tokens` / `cache_read_input_tokens` | `usage.prompt_tokens_details.cached_tokens`          |

当缓存命中时，推理集群可以跳过前置数万个 Token 的 Prefill 计算，只对本轮新追加的几百个 Token 计算注意力并写入 KV Cache。一旦前缀在靠前位置哪怕变动一个字符，从变动点往后的整段上下文缓存都会失效，退化为全量重算。

### 2.2 破坏前缀缓存的三个高频反模式

线上排查 `cached_tokens` 归零时，九成以上的问题都来自以下三种写法：

1. **在 System Prompt 头部拼接动态变量**
   把 `当前时间: 2026-12-02 14:05:12`、`trace_id`、实时天气或用户当前打开的 Tab 列表放在 System Prompt 第一段。由于请求按秒变化，每轮请求从第 1 行起前缀就不再一致，后面的工具定义与对话历史永远无法复用缓存。
2. **每轮动态增删或无序序列化 Tool Schema**
   在 Anthropic 的前缀链路上，`Tools` 排在 `System` 之前。如果网关每轮根据意图检索只注入一部分工具，或者序列化 JSON Schema 时字典键顺序不固定，只要工具列表发生变化，不仅工具层缓存失效，后面紧跟的 System Prompt 和几十轮 Messages 也会一并失效。工程上更稳妥的做法是保持工具 Schema 列表静态且按名称排序；工具确实过多时，通过路由元数据或分阶段加载隔离，而不是每轮随意增删前缀工具定义。
3. **原地修改（Mutate）早期消息**
   为了“节省 Token”，有些框架会在第 6 轮时回过头去改写第 2 轮某条消息的文本，或者直接把第 1 轮消息替换成新摘要。这种就地改写破坏了消息列表的只追加（Append-Only）特性，导致从被改写位置开始到末尾的所有 KV Cache 全部失效。

::: warning 注意静态前缀与检索注入的位置关系
在 RAG + Agent 混合场景中，如果每轮都把最新检索到的 Chunk 插入 System Prompt 模板中间，同样会击穿后续整个对话历史的缓存。动态检索结果应当作为当前轮次 `user` 或 `tool` 消息的后缀追加到序列末尾，而不是塞进 System Prompt。
:::

### 2.3 三段式上下文布局与前缀指纹检测

为了让前缀命中率在多轮执行中保持稳定，可以将单次请求上下文固定拆分为三段：

```mermaid
flowchart LR
    A["1. 静态前缀层: 固定 Tool Schema + System 规则 + 项目规范"] --> B["2. 会话稳定层 (Append-Only): 已固化历史消息 + 缓存断点"]
    B --> C["3. 动态后缀层: 实时时间 + 本轮检索片段 + 最新用户输入"]
```

只有把变化频率最低的内容放在最前方，把每轮都会变的上下文压在最末尾，前面的静态层和已提交历史层才能持续命中缓存。

在进入线上联调之前，可以在单元测试中加一层轻量级的前缀指纹校验，用递增哈希验证任意两轮连续请求之间到底哪一层发生了断裂：

```python
import hashlib
import json
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class PromptSegments:
    tools: list[dict[str, Any]]
    system_prompt: str
    history_messages: list[dict[str, Any]]
    dynamic_suffix: str


def compute_prefix_hashes(segments: PromptSegments) -> dict[str, str]:
    """按 Tools -> System -> History 链式计算前缀指纹，用于定位 KV Cache 失效边界。"""
    h = hashlib.sha256()
    h.update(json.dumps(segments.tools, sort_keys=True, ensure_ascii=False).encode("utf-8"))
    tools_hash = h.hexdigest()[:12]

    h.update(segments.system_prompt.encode("utf-8"))
    system_hash = h.hexdigest()[:12]

    h.update(json.dumps(segments.history_messages, sort_keys=True, ensure_ascii=False).encode("utf-8"))
    history_hash = h.hexdigest()[:12]

    return {
        "tools_prefix": tools_hash,
        "system_prefix": system_hash,
        "history_prefix": history_hash,
    }
```

只要相邻两轮的 `dynamic_suffix` 发生变化而前三项指纹完全一致，就能在本地直接确认本轮上下文拼接没有破坏底层 KV Cache 前缀。

---

## 3. 工具输出（Tool Result）两级治理：头尾保留与落盘卸载

控制好前缀顺序后，下一个直接决定上下文健康度的是工具返回值。

### 3.1 为什么不能简单截断头部或尾部

很多早期脚手架会直接写一句 `output[:4000]` 来限制工具返回值长度，这在工程上经常引发误判：

- **只保留头部（Head-only）**：遇到编译输出、Gradle 日志或 `pytest` 堆栈时，前 4,000 个字符往往全是环境初始化日志和已经通过的测试用例，真正报错的 `AssertionError` 和最后几行栈帧在末尾被直接切掉。模型看不到报错原因，只能猜一个修复方案重试。
- **只保留尾部（Tail-only）**：遇到长配置文件或大段 SQL 查询结果时，表头字段名、文件开头的导入声明或报错最初的 Root Cause 被丢弃，模型只能看到孤立的数值或半截栈帧。

### 3.2 Artifact Offloading 实现：落盘存根与行级指针

更可靠的做法是实施 **Artifact Offloading（工具输出落盘卸载）**：

1. 为单次 Tool Result 设定内联字符/Token 上限（例如 4,000 字符，约合 1,000-1,300 tokens）；
2. 未超限时原样返回；一旦超限，将完整原文持久化到本地工作区或对象存储（以 `tool_call_id` 命名）；
3. 返回给模型上下文的不是被砍断的残文，而是一段**头尾保留 + 落盘指针存根**——前 35% 保留结构头部与初始信息，后 65% 保留结尾报错与状态汇总，中间标注省略字节数和完整文件路径。如果模型后续确实需要查看中间某一段，再按行号范围按需调用文件读取工具。

```python
from pathlib import Path


def offload_tool_output(
    call_id: str,
    raw_text: str,
    artifact_dir: Path,
    max_inline_chars: int = 4000,
    head_ratio: float = 0.35,
) -> str:
    """超长工具输出落盘，上下文仅保留头尾关键片段与文件路径指针。"""
    if len(raw_text) <= max_inline_chars:
        return raw_text

    artifact_dir.mkdir(parents=True, exist_ok=True)
    safe_id = "".join(c if c.isalnum() or c in "-_" else "_" for c in call_id)
    artifact_path = artifact_dir / f"{safe_id}.log"
    artifact_path.write_text(raw_text, encoding="utf-8")

    lines = raw_text.splitlines()
    marker_budget = 260
    content_budget = max(200, max_inline_chars - marker_budget)
    head_budget = int(content_budget * head_ratio)
    tail_budget = content_budget - head_budget

    head_part = raw_text[:head_budget].rstrip()
    tail_part = raw_text[-tail_budget:].lstrip()
    omitted_chars = len(raw_text) - len(head_part) - len(tail_part)

    return (
        f"[Tool output offloaded: {len(lines)} lines, {len(raw_text)} chars -> {artifact_path}]\n"
        f"--- HEAD ---\n{head_part}\n"
        f"... [omitted {omitted_chars} chars; inspect full output via file path above] ...\n"
        f"--- TAIL ---\n{tail_part}"
    )
```

这种机制有两个直接收益：一方面单次工具输出不会把窗口直接打满；另一方面原始数据并没有被丢弃，Agent 随时可以通过偏移量或行号范围精准回读，不会因为强制截断丢失可追溯性。

---

## 4. 长程历史压缩：Observation Masking 与结构化 Compaction

即便单次工具输出受控，只要任务持续 20 轮以上，累积的多轮历史仍然会逼近窗口阈值或使推理质量下降。此时需要在历史裁剪和摘要压缩之间做选择。

### 4.1 Observation Masking 为什么常优于盲目 LLM 摘要

工程界很长一段时间的默认做法是：当历史超过某个阈值时，调用一次小模型（或主模型）把前面的对话总结成一段摘要。但 JetBrains Research 在 _The Complexity Trap_（arXiv:2508.21433）中的对照实验指出了一个容易被忽视的陷阱：

在 SWE-bench Verified 评测集上，将 **简单的 Observation Masking（观测遮蔽）** 与 **LLM 摘要压缩（LLM Summarization）** 进行对比，结果是：

- **Observation Masking 仅保留最近 $M$ 轮的完整工具输出**，将更早轮次的工具返回体替换为紧凑占位符（如 `[Observation omitted; tool_call_id=...]`），但完整保留模型的推理过程与发起过的工具调用参数；
- 相比不做管理的基线，Observation Masking **将整体执行成本降低了约一半**，同时在问题解决率上与复杂的 LLM 摘要持平甚至略高；
- **LLM 摘要反而可能诱发死循环**：有损摘要在压缩历史时容易顺手平滑掉“第 5 轮跑测试已经失败”“某个分支已经确认不可行”这类关键停止信号（Stopping Signal），导致 Agent 误以为问题尚未验证，再次重复同一轮试错，不仅没省钱还拉长了轨迹。

::: info Observation Masking 与 KV Cache 的协同关系
如果每步都改变被遮蔽的轮次边界，确实会触发被修改轮次之后的缓存失效。因此工程上不应“每走 1 轮就向前移动 1 轮遮蔽窗口”，而应采用**批处理步进（Epoch / Step-Window）**：比如允许历史自然 Append-Only 累积到 10 轮或 Token 达到 60% 阈值时，再一次性把早期观测遮蔽并重置一次缓存断点，让后续 8-10 轮继续稳定命中新前缀。
:::

### 4.2 工程选型矩阵与触发边界

三种主流历史治理机制各有适用区间，不宜只押注单一手段：

| 策略                     | 保留内容                                 | 额外 LLM 调用成本 | 主要风险                               | 适用阶段                                  |
| :----------------------- | :--------------------------------------- | :---------------- | :------------------------------------- | :---------------------------------------- |
| **Tool-Result Clearing** | 仅清除已消费完毕的超大工具返回体         | 无                | 若后续还需精确原文须先落盘             | 工具返回超过单次阈值时立即执行            |
| **Observation Masking**  | 保留推理链与调用参数，遮蔽早期工具返回值 | 无                | 丢弃早期环境细节（可通过落盘路径回查） | 多轮编码、调试、命令试错（10-40 轮）      |
| **结构化 Compaction**    | 提炼固定 Schema 状态摘要并开启新会话前缀 | 1 次压缩请求      | 有损抽象可能丢失隐式约束或边缘细节     | 跨越多个大阶段、上下文逼近 75%-80% 硬上限 |

### 4.3 结构化 Compaction 状态交接与预算控制器

当任务确实跨度极大、连 Observation Masking 都无法把总上下文压在预算内时，才触发 **Compaction（会话压缩重开）**。此时最关键的是不要写一句泛化的 `"请总结上面的对话"`，而要强制模型按固定状态结构输出交接单（Handoff State），确保下列字段不丢失：

- `goal_and_constraints`：用户原始需求及不可违背的硬约束（禁止改动哪些目录、语言版本要求等）；
- `completed_actions`：已验证完成的文件修改、命令执行结果与对应提交或测试状态；
- `verified_facts`：已确认的根因、配置值、关键接口签名及对应文件路径与行号；
- `open_blockers`：当前尚未解决的报错与下一步待验证动作。

下面给出一个整合了 Token 估算、近期窗口 Observation Masking 以及硬阈值 Compaction 触发判断的预算控制器实现：

```python
from dataclasses import dataclass, field


@dataclass
class AgentTurn:
    role: str
    content: str
    tool_call_id: str | None = None
    is_tool_result: bool = False


@dataclass
class ContextBudgetManager:
    recent_raw_turns: int = 4
    estimate_chars_per_token: float = 3.2
    max_context_tokens: int = 128_000
    compact_threshold_ratio: float = 0.75
    turns: list[AgentTurn] = field(default_factory=list)

    def estimate_tokens(self, text: str) -> int:
        return max(1, int(len(text) / self.estimate_chars_per_token))

    def build_messages_with_masking(self) -> list[dict[str, str]]:
        """保留最近 N 次工具观测原文，将更早的工具输出替换为紧凑占位符。"""
        tool_indices = [i for i, t in enumerate(self.turns) if t.is_tool_result]
        protected = set(tool_indices[-self.recent_raw_turns :]) if self.recent_raw_turns > 0 else set()

        messages: list[dict[str, str]] = []
        for idx, turn in enumerate(self.turns):
            if turn.is_tool_result and idx not in protected:
                orig_tokens = self.estimate_tokens(turn.content)
                content = (
                    f"[Observation masked for tool_call_id={turn.tool_call_id}; "
                    f"original ~{orig_tokens} tokens omitted to preserve reasoning budget]"
                )
            else:
                content = turn.content
            messages.append({"role": turn.role, "content": content})
        return messages

    def needs_compaction(self, system_prompt: str) -> bool:
        """Masking 后仍逼近窗口上限时，触发结构化 Compaction 重置上下文。"""
        masked = self.build_messages_with_masking()
        total_chars = len(system_prompt) + sum(len(m["content"]) for m in masked)
        est_tokens = self.estimate_tokens("x" * total_chars)
        return est_tokens >= int(self.max_context_tokens * self.compact_threshold_ratio)
```

---

## 5. Subagent 上下文隔离与线上观测指标

即使单个会话的裁剪和压缩都做到位，某些任务在结构上就不适合放进主 Agent 的工作记忆里。

### 5.1 用子智能体隔离一次性探索噪音

在大型代码库定位一个跨模块 Bug 时，Agent 往往要先执行 10 次搜索、打开 8 个候选文件、排除 6 个无关调用链，最后才确定问题出在某两处实现上。如果这 18 步探索全部发生在主上下文中，即便只保留摘要，主对话也被无关文件名和试错路径填满了。

**Subagent 上下文隔离**解决的正是这个问题：

```mermaid
flowchart TB
    Main["主 Agent (高信噪比决策上下文)"] -->|"下发明确调研边界与输出 Schema"| Sub["Subagent (独立沙箱上下文)"]
    Sub -->|"多轮 grep / 读文件 / 试错 (过程噪音隔离在内)"| Sub
    Sub -->|"仅返回: 结论 + 关键文件行号 + 证据片段"| Main
```

主 Agent 把“摸排某个模块调用链”委派给拥有独立上下文窗口的 Subagent。Subagent 内部可以消耗 40,000 个 Token 去翻阅源码和日志，任务结束时只向主 Agent 返回一份 400 Token 的结构化结论（文件路径、符号名、关键行为和未决疑问）。主 Agent 既拿到了精确证据，又完全没有被探索过程中的中间垃圾污染自己的前缀缓存。

::: tip 什么时候不该拆成 Subagent
如果子任务需要频繁引用主对话里的隐式决策、或者只需 1-2 次确定性工具调用就能拿回结果，直接由主 Agent 调用工具反而更省事。Subagent 本身有冷启动 Prefill 成本，只有在“探索过程产出大量一次性中间 Token”时才值得做上下文隔离。
:::

### 5.2 生产环境关键观测指标与排查清单

上线运行后，建议在每次模型调用的 Telemetry 中记录以下五个核心指标，用于定位上下文工程缺陷：

| 指标                        | 计算方式                                    | 健康参考区间 / 异常信号                                                                                   |
| :-------------------------- | :------------------------------------------ | :-------------------------------------------------------------------------------------------------------- |
| **Prefix Cache 命中率**     | `cached_tokens / prompt_tokens`             | 多轮会话中应随轮次递增至 70%+；若长期低于 20%，优先检查头部是否混入动态时间、随机 ID 或变更了 Tool Schema |
| **工具输出 Token 占比**     | `sum(tool_tokens) / prompt_tokens`          | 持续高于 75% 时说明缺少 `Artifact Offloading` 或未启用 `Observation Masking`                              |
| **窗口水位峰值**            | `prompt_tokens / model_max_context`         | 建议将 Compaction 触发线控制在 70%-75% 以内，给单次输出与推理留足余量                                     |
| **重复调用率（Loop Rate）** | 连续或间隔重复相同 `(tool_name, args)` 占比 | 若在 Compaction 后显著上升，说明摘要 Prompt 抹掉了失败状态或已验证结论，需改为结构化 Handoff Schema       |
| **单任务 Compaction 次数**  | 单个 Task 触发状态交接的次数                | 频繁压缩（如 10 分钟内超过 3 次）往往意味着主上下文承担了过多探索型工作，应拆出 Subagent 隔离             |

把这五个指标接入 Trace 面板后，绝大多数“Agent 越跑越慢”“账单异常翻倍”“后期遗忘约束”的线上问题，都可以直接回溯到具体某一轮的前缀断裂或观测膨胀，而不再靠盲目改写 System Prompt 碰运气。

---

## 参考资料

- [Effective context engineering for AI agents — Anthropic Engineering](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents)
- [Prompt caching — Claude Platform Docs](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- [Prompt caching — OpenAI Platform Docs](https://platform.openai.com/docs/guides/prompt-caching)
- [Lost in the Middle: How Language Models Use Long Contexts (TACL 2024 / arXiv:2307.03172)](https://arxiv.org/abs/2307.03172)
- [The Complexity Trap: Simple Observation Masking Is as Efficient as LLM Summarization for Agent Context Management (arXiv:2508.21433)](https://arxiv.org/abs/2508.21433)
