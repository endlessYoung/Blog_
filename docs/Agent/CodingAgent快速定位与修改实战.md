---
title: 'Coding Agent 快速定位与修改实战：从仓库可导航性、检索原语到分层验证闭环'
description: '剖析 Coding Agent 改 2 行代码却消耗上万 Token 的多轮复利税根因，兼顾项目维护者与 Agent Harness 工程双视角，系统拆解仓库入口地图与声明式收口、Repo Map/ripgrep/LSP/向量 RAG 的检索边界、局部锚点补丁与分层验证闭环，以及防止隧道视野的三档读取深度决策矩阵。'
categories: [Agent]
tags: [agent, Coding-Agent, Context-Engineering, Code-Search, LSP, Tool-Use]
created: 2026-12-18
---

# Coding Agent 快速定位与修改实战：从仓库可导航性、检索原语到分层验证闭环

一个常见却经常被归咎于“模型不够聪明”的场景：给 Coding Agent 下达一条非常明确的小需求——“把顶部工具栏里隐藏的最近更新图标放开显示”。真正的有效修改只有 **2 行**（删掉一个 `v-if="false"` 和一行临时注释），但复盘轨迹时却经常看到完全不成比例的开销：

1. 先对前端配置目录做了一次全量递归列举，把未排除的 `cache/` 与 `dist/` 构建产物一并扫了进来，单次工具输出超过 200 KB 被迫截断；
2. 随后为了“稳妥理解上下文”，并行读取了顶栏样式表（600+ 行）、抽屉面板（800 行）、首页模板（580 行）、布局壳（210 行）以及一次夹杂了文档变更的 `git show` 完整 diff；
3. 直到第 4、5 轮才真正落到目标组件的 20 行代码上，前后读入超过 2,000 行无关文本。

在 [Agent Context Engineering：KV Cache 前缀稳定、工具结果裁剪与上下文压缩实战](./AgentContextEngineering与上下文压缩实战.md) 中，我们讨论的是**上下文已经膨胀之后如何止损**（前缀缓存、裁剪、Compaction）。而上面这个案例暴露的是更靠上游的问题：**如何在进入窗口之前就把搜索空间压到最小，并用最低成本完成修改与验证闭环？**

要把这件事做扎实，光靠写“请尽量少读文件”这类提示词约束收效甚微。它本质上是一个跨两端的系统工程问题——一端是**仓库侧的可导航性（Codebase Affordance）**，另一端是 **Agent Harness 的检索、编辑与验证原语设计**。

---

## 1. 成本模型：为什么定位阶段多读的 Token 会被放大数倍

一次标准的 Coding Agent 任务由四个阶段串成循环：**定位（Locate）→ 采样读取（Read）→ 局部编辑（Patch）→ 验证反馈（Verify）**。多数团队直觉上以为“多读一个 800 行文件顶多浪费一次输入费用”，但在多轮工具循环里，定位阶段的冗余读取会产生两层叠加税。

![AI 代码定位的两条路径：盲扫膨胀与渐进收敛对比](./assets/coding-agent-localization/blind-walk-vs-progressive-narrowing.svg)

### 1.1 多轮前缀复利税与注意力稀释

设一次任务共执行 $K$ 轮工具循环，第 $t$ 轮某次过度读取向对话历史写入了 $\Delta$ 个无关 Token。在标准的 append-only 轨迹中，这 $\Delta$ 个 Token 会留在剩余全部轮次的输入前缀里，累计参与计算的 Prefill Token 数为：

$$\text{Overhead}(\Delta, t) = (K - t + 1)\cdot \Delta$$

就算服务端开启了 Prompt Caching，让后续 $K - t$ 轮的计费单价降到原价的 10%～25%，仍然有两项省不掉的硬代价：

- **首次写入与延迟代价**：第 $t$ 轮的 Cache Write 依然按全价甚至溢价计费，且单次工具返回越大，该轮首字延迟（TTFT）越高。
- **注意力信噪比下降**：_Lost in the Middle_（TACL 2024）和 JetBrains Research 的 _The Complexity Trap_ 已经证明，环境观测输出占据了 SWE 类 Agent 上下文的大头（统计均值超过 80%）。无关样式、旧主题组件和历史 diff 塞进窗口后，既不会帮助修改，还会引入同名变量和废弃路径干扰推理。

### 1.2 推测性并行读 vs 顺序渐进收敛

为什么 Agent 在没有强约束时总爱“顺手多读几个完整文件”？因为模型在优化**轮次（Latency）**而非**上下文预算（Token & Signal）**。

在单轮里并行发起 4 次整文件 `read_file`（Speculative Parallel Read），确实可能比“先 grep → 再切片读”少 1～2 次模型往返；但在小范围定点修改里，这笔账极不划算：

| 策略               | 往返轮次      | 进入上下文的无效代码量 | 适用场景                                                       |
| :----------------- | :------------ | :--------------------- | :------------------------------------------------------------- |
| **推测性并行整读** | 少 1～2 轮    | 往往放大 5～10 倍      | 根因未知的跨模块故障排查，需要同时对照多条调用链               |
| **顺序渐进收敛**   | 多 1 轮轻检索 | 接近理论下界（几十行） | 需求边界清晰的定点修改、开关切换、文案/配置变更、局部 Bug 修复 |

换句话说，提高“快”的定义不能只看轮次数量——**先用毫秒级的静态索引缩小候选集，再按行号切片读取证据**，往往同时降低总 Token 和总耗时（单轮 Prefill 更短、后续验证纠偏更少）。

---

## 2. 仓库侧改造：把代码库建成“AI 友好”的检索空间

提示词是一次性的，不同开发者、不同会话里写法各异；而**仓库结构、命名纪律和入口地图是持久的、确定性的**，改一次就能让后续每一次 Agent 会话受益。

回到开篇那个脱敏后的前端文档站案例，复盘它为什么会“盲扫”，根因几乎全部出在仓库侧的四个信号断层上。

### 2.1 `AGENTS.md` / `CLAUDE.md` 的核心价值与“过期陷阱”

项目根目录的指引文件（`AGENTS.md`、`CLAUDE.md` 等）会在会话启动时自动注入系统上下文，相当于 Agent 打开仓库前拿到的第一张地图。

但它有一个非常隐蔽的失效模式：**一张过期的地图，比没有地图更具破坏性**。如果项目半年前已经从旧版主题（例如 `components/home/`、`styles/legacy.css`）重构到了新版壳层（例如 `shell/`、`theme-v2/`），但 `AGENTS.md` 里依然写着旧组件名和旧插槽，Agent 的第一跳就会基于错误先验去翻旧目录，不仅白烧轮次，还可能改到早已不再渲染的死代码上。

一份高信噪比的仓库导航文档应该严格遵守**“稳定抽象进文档，易变细节留代码”**的分界：

- **应该写进 `AGENTS.md` 的内容（低频变化、高导航杠杆）**：
  1. **领域概念 → 规范入口文件的映射表**（不超过 15 行）：直接把业务词（顶栏、全局搜索、更新抽屉、路由配置）映射到唯一现役文件。
  2. **现役目录 vs 历史遗留/生成目录边界**：明确标出哪些目录不要扫、不要改（如 `dist/`、`cache/`、`legacy/`）。
  3. **分层校验命令**：明确指出“单文件快速校验跑什么命令”“全量构建跑什么命令”，避免 Agent 改完 2 行就去跑 60 秒全量构建。
- **不应该写进 `AGENTS.md` 的内容**：
  - 函数签名、行号、细碎业务逻辑复述。这些信息代码重构两次就会腐化，还会作为常驻 System Prompt 拖累每一轮对话的基础 Token 消耗。

一个可直接复用的最小导航块示例：

```markdown
## Theme Architecture Map (Active)

Only edit files under `src/shell/`, `src/theme-v2/`, and `src/data/` for UI changes.
Legacy directories (`src/legacy/`, `src/v1-widgets/`) are archived — do not inspect or modify unless asked.

| UI Surface / Concept                                         | Canonical Entry                                         |
| :----------------------------------------------------------- | :------------------------------------------------------ |
| Topbar / toolbar (search, recent updates icon, theme switch) | `src/theme-v2/Topbar.vue`                               |
| Layout root, global shortcuts & drawer wiring                | `src/shell/SiteLayout.vue`                              |
| Recent updates drawer & unread state                         | `src/theme-v2/UpdatesDrawer.vue`, `src/data/updates.ts` |
| Home landing & changelog section                             | `src/theme-v2/HomeView.vue`                             |
| Feature visibility toggles                                   | `src/theme-v2/features.ts`                              |

## Search & Fast Verify

- Prefer `git grep -n <term> -- src/theme-v2 src/shell` (respects `.gitignore`, skips `dist/` and `cache/`).
- Fast check for a single Vue SFC: `pnpm verify:sfc src/theme-v2/Topbar.vue` (< 2s); run full `pnpm build` only before release.
```

有了这十几行映射，前面提到的“放开 toolbar 最近更新图标”，Agent 第 1 步就能直接命中 `src/theme-v2/Topbar.vue`，无需任何目录遍历。

### 2.2 提升代码的“语义可检索性（Greppability）”

人类工程师靠长期记忆在“业务语言”和“代码符号”之间做翻译；Agent 在冷启动时，只能把用户描述拆成关键词去碰运气。

当用户说“toolbar 的最近更新图标”时，如果代码里组件叫 `Topbar.vue`、按钮类叫 `.sw-upd`、文案又藏在 i18n key `nav.chlg` 后面，词法搜索就会全部落空，迫使 Agent 退回成本最高的目录遍历。

提升 Greppability 的几条硬习惯（对人类新成员同样有效）：

- **对齐领域词典**：对外暴露的界面概念、组件文件名、CSS 前缀尽量使用同一套稳定词汇，不要同一页面里一处叫 `navbar`、一处叫 `toolbar`、一处叫 `masthead`。
- **禁止拼接静态标识符**：像 ``class={`btn-${kind}`}`` 或 ``t(`panel.${scope}.title`)`` 这类动态字符串拼接会直接击穿 `ripgrep` 和 IDE 引用搜索。改成显式映射表（`Record<Kind, string>`），虽然多写 5 行，却换来了全局可搜与类型安全。
- **保留可搜索的显式边界标记**：比如路由表、事件名、Error Code 使用集中枚举常量，让单次 grep 既能定位定义也能定位所有消费方。

### 2.3 死代码与幽灵目录的“失忆税”

人类维护者打开 `src/` 目录，眼睛会自动跳过两个月前弃用的 `theme-v1/`；但 **AI 每次新会话都是完全失忆的**。在没有任何先验标记的前提下，一个包含 40 个文件的废弃主题目录与现役目录在检索概率上是平权的，直接把噪声基数翻倍。

工程上的处理原则很简单：

- **确认不用的旧实现直接删掉**——Git 历史本来就是最好的归档，留着未引用目录只会持续收取“检索税”和“误改税”。
- 如果因为灰度或回滚必须短期保留，收拢到一个命名清晰的一级隔离目录（如 `src/_archived/`），并在 `AGENTS.md` 与 `.ignore`（`ripgrep` 专属忽略文件，不影响 Git 追踪）里将其默认排除。

### 2.4 高频易变点的声明式收口与边界

开篇案例里，同一批“隐藏最近更新入口”的需求被以 `v-if="false"` + 注释的方式分别硬编码在顶栏组件和首页组件两个模板里，旁边甚至还有第三个被注释掉的 404 组件。这类散落的状态有两个后果：定位时要跨多文件地毯式搜索，恢复时还容易漏改联动点。

把界面可见性开关、实验标志、菜单注册项抽到一个极薄的声明式配置模块：

```ts
// src/theme-v2/features.ts
export const UI_FEATURES = {
  /** Topbar clock icon for 7-day recent updates drawer */
  topbarRecentUpdatesIcon: true,
  /** Home masthead clickable "last updated" trigger */
  homeHeaderRecentUpdatesTrigger: false,
  /** Custom illustrated 404 scene */
  customNotFoundScene: false
} as const
```

**但必须警惕过度集中化的反面代价**：只应该收口**声明式开关、路由表、插件注册表**这类纯元数据；绝不要把组件内部的状态机和业务逻辑也抽进一个全局大文件，否则那个文件很快就会变成高耦合的“上帝文件”，每次修改都要把几千行无关逻辑拖进上下文。

---

## 3. Harness 与检索原语：怎么在工具层逼出“最小上下文”

即使仓库整理得很干净，如果 Agent Harness 提供给模型的工具集本身设计粗糙（例如只有原始 shell、或者 `read_file` 不支持行号切片、或者搜索默认不过滤构建产物），模型依然会频繁踩坑。

普林斯顿团队在 **SWE-agent**（NeurIPS 2024）中提出的 **ACI（Agent-Computer Interface）** 揭示了一个关键事实：在底层 LLM 完全不变的前提下，仅仅把原始 Linux 命令封装成面向模型特性的“分页窗口浏览 + 摘要式搜索 + 语法检查兜底编辑”接口，SWE-bench 解决率就能产生数量级跃升。随后 **Agentless**（Xia et al., 2024）进一步证明：把无约束的自由循环改成严格的**层级定位（文件级 → 类/函数级 → 精确编辑行）**，在许多缺陷修复任务上能用低得多的成本获得更高的定位精度。

![代码定位三层检索原语与向量 RAG 适用边界](./assets/coding-agent-localization/code-retrieval-funnel.svg)

### 3.1 为什么代码精准定位里 `ripgrep` 经常打赢向量 RAG？

在文档问答领域，[RAG 混合检索与 Rerank 重排实战](./RAG混合检索与Rerank重排实战.md) 讨论过 Dense Embedding + BM25 的优势。但到了**代码仓库定位**场景，很多团队照搬“全库切块 + Embedding 向量检索”，实战体验却经常不如 Claude Code 这类回归 `glob + ripgrep + sliced read` 的 Agentic Search 方案。背后有三个结构性原因：

1. **精确标识符失真**：代码里的定位线索往往是高度精确的词面——某个报错堆栈、一个 CSS 类名 `.ey-switch-updates`、一个配置 key 或一段中文 UI 文案。Embedding 模型天生倾向于把“语义相近但符号不同”的片段拉近，结果反而把长得像的历史旧组件排到了 Top-3。
2. **高频变更引发索引陈旧**：文档库可能按天更新，但开发中的代码库每分钟都在改。离线向量索引只要滞后几轮编辑，召回出来的就是已经删掉或行号漂移的过期切片。
3. **可解释性与零冷启动**：`git grep` / `ripgrep` 不需要构建任何索引，毫秒级返回精确的 `path:line:content`，且天然遵守 `.gitignore` 规则，自动避开 `node_modules/`、`dist/`、`cache/` 等巨型目录。

这并不是说向量检索在代码场景毫无价值。在**百万行级多团队 Monorepo** 里，当开发者只记得一个模糊业务概念（比如“结算单退款幂等锁写在哪”）、完全不知道命名词典时，Cursor 这类基于 **AST 语义切块 + Merkle Tree 增量同步** 的语义索引能提供不错的 Top-K 候选文件初筛——但它只应作为 **L1 层的候选提示**，真正的行级锁定仍必须交给精确的词法检索和语法解析。

### 3.2 三层检索原语的协同分工

一个成熟的 Coding Agent Harness，应当把代码检索组织成从粗到细的三层漏斗：

| 层级              | 代表工具 / 原语                                                                    | 解决的核心问题                                           | 典型成本                   | 失效边界                                                         |
| :---------------- | :--------------------------------------------------------------------------------- | :------------------------------------------------------- | :------------------------- | :--------------------------------------------------------------- |
| **L1 宏观导航层** | `AGENTS.md`、目录骨架、**Repo Map**（`tree-sitter` + Personalized PageRank）       | 在不读实现代码的前提下，快速锁定功能归属模块与核心文件   | 极低（几百～1K Token）     | 无法直接定位局部文案或匿名逻辑                                   |
| **L2 词法精确层** | `git grep`、`ripgrep (rg)`、文件名 `glob`                                          | 零索引延迟，精准命中 UI 文案、错误日志、CSS 类名、配置键 | 很低（几十行摘要）         | 搜索 `init`、`update`、`handle` 等高频通用词时噪声爆炸           |
| **L3 语义图谱层** | **LSP**（`definition` / `references` / `documentSymbol` / `diagnostic`）、AST 查询 | 解析同名函数重载、接口多态实现、跨文件重构的全量调用链   | 中等（依赖语言服务器预热） | 动态反射、字符串模板、跨语言边界（如前端调后端 API）无法静态覆盖 |

值得单独拆一下 **Aider 的 Repo Map 机制**：它用 `tree-sitter` 解析整个仓库的符号定义（类、函数、导出）与引用关系，构建一张文件依赖图；再以“当前对话提到的文件/符号”为种子节点跑 **Personalized PageRank（PPR）**，按权重把最相关的代码骨架（仅签名、不含函数体）塞进固定 Token 预算（例如 1,024 Token）。这相当于给失忆的 Agent 在每轮动态生成一份按相关性排序的“项目目录摘要”，极好地填补了纯静态 `AGENTS.md` 的粒度空白。

### 3.3 Harness 层的读取纪律：渐进式披露（Progressive Disclosure）

即便搜到了文件，如何把内容喂给模型同样决定成败。优秀的工具接口应当默认强制渐进式披露：

1. **搜索工具只吐定位句柄，不吐大段原文**：默认输出 `file:line:matched_line`，且对单次命中数量设硬上限（例如超过 50 条自动按文件聚合并提示收窄正则），防止一次宽泛 grep 直接把上下文打爆。
2. **读取工具默认支持切片与大纲**：先查符号大纲（`documentSymbol`）或围绕命中行上下读取 30～60 行（`StartLine..EndLine`），确认需要理解全局状态时再整文件读取。
3. **屏蔽“伪递归”与噪声目录**：在 Shell 环境（尤其是 Windows PowerShell 下直接跑无过滤的 `Get-ChildItem -Recurse` 或 `Select-String`）极易扫入构建缓存或在子目录上报错。Harness 层面提供专用 `find_files` / `grep_search` 工具并默认尊重 `.gitignore` + `.ignore`，能从根源上消除这类低级事故。

---

## 4. 修改与验证闭环：快定位之后怎么“改得准、验得快”

快速找到第 281 行只是上半场；真正拖垮开发体验的，常常是下半场的两类返工：**补丁格式错位导致重写整个文件**，以及**每改两行就跑一次耗时一分钟的全量构建**。

![分层验证闭环与防隧道视野的三档读取边界](./assets/coding-agent-localization/edit-verify-loop-matrix.svg)

### 4.1 编辑原语取舍：为什么局部锚点替换优于全文件重写与纯行号 Diff

Coding Agent 写回代码的常见格式主要有三种，各有明确边界：

- **全文件重写（Whole-file rewrite）**：对 500 行文件只改 2 行却要重新 Decode 500 行，输出 Token 费用和延迟最高（Decode 速度远慢于 Prefill），且长文件容易触发模型中途省略或误删未关注代码。仅适合新建文件或 < 80 行的极短模块。
- **标准 Unified Diff（依赖严格行号与 hunk 计数）**：LLM 对精确行号计数天生不敏感，一旦同一文件连续改两处，第二处的 `@@ -a,b +c,d @@` 极易算错导致 `patch` 应用失败，反而多耗一轮重试。
- **唯一上下文锚点替换（`SEARCH / REPLACE`）**：只需提供目标代码及前后 2～4 行唯一上下文作为锚点，不依赖绝对行号；匹配失败时工具原子化拒绝写入，避免半截脏状态。这是目前绝大多数主流 Coding Agent 精度与成本平衡最好的编辑原语。

### 4.2 分层验证（Tiered Verification）：把纠错闭环压到秒级

同样以一个拥有 500 篇 Markdown 文档的静态站点为例：完整的生产构建包含元数据扫描、归档与标签生成、VitePress 全站 SSR、后处理脚本和 SEO 审计，全套跑完动辄几十秒，还可能改脏未提交的生成文件。

如果只改动了一个 Vue 顶栏组件里的 `v-if`，把验证拆成三层梯队会高效得多：

- **L1 秒级轻校验（每次编辑后必跑）**：针对变更文件的最小编译器/解释器检查。例如单文件 Vue SFC 模板编译（`@vue/compiler-sfc` 内存解析，不写磁盘）、单模块 `tsc --noEmit`、目标单测文件（`vitest run path/to/foo.test.ts`）或 LSP `diagnostics`。失败立刻在秒级回退修正，不把错误带进慢链路。
- **L2 模块级校验（完成一组功能后跑）**：关联组件的交互测试、相关包的类型检查与 Lint。
- **L3 全量兜底校验（提交 PR / 发布前跑）**：完整 `build`、静态预算断言、端到端回归与 SEO/链接审计。

在 Harness 工程上，把 **L1 语法/类型诊断直接绑定到编辑工具的返回结果里**（正如 SWE-agent 在 `edit` 命令后内置 linter 校验，或在编辑器 Agent 中于编辑后自动拉取 LSP Diagnostics）是性价比极高的设计：模型在同一轮观测里就能看到“第 284 行缺少闭合标签”或“类型不匹配”，省掉一整轮主动跑构建命令的决策开销。

---

## 5. 边界与反模式：一味追求“少读快改”什么时候会翻车？

上面一直在讲如何砍掉冗余上下文，但如果走向另一个极端——不管什么任务都强迫 Agent “只准读 30 行、禁止看关联文件”，就会掉进 **隧道视野（Tunnel Vision）陷阱**：

- 看到一个按钮写了 `v-if="false"` 就直接放开，却没检查父组件是不是早就把事件监听 `@updates` 删掉了（点下去毫无反应）；
- 只看当前函数局部切片改了缓存 Key 格式，却没查全局还有三个清理函数在拼接旧格式 Key，制造出静默数据不一致；
- 局部改了组件属性名，单文件编译通过，但跨模块调用方在运行时才报错。

“快”不是盲目少读，而是**让读取深度严格匹配改动的影响半径**。实战中可以按改动性质划成三档决策边界（对应图 03 下半部分）：

| 改动类型                   | 典型例子                                                        | 最小安全读取范围                                                           | 最低验证层级                            |
| :------------------------- | :-------------------------------------------------------------- | :------------------------------------------------------------------------- | :-------------------------------------- |
| **Tier 1：声明式孤立改动** | 界面开关恢复、文案修正、样式 Token 调整、单条配置项变更         | 入口地图/grep 命中 → 局部 30～60 行切片 + 快速核对父级接线是否存在         | **L1**（单文件编译 / 语法与类型检查）   |
| **Tier 2：单模块行为改动** | 组件内部状态机、表单校验、单个工具函数的分支与边界处理          | 读取目标完整文件 + 直接调用方的入参/出参类型契约                           | **L1 + L2**（对应单测 + 类型检查）      |
| **Tier 3：跨模块契约改动** | 共享状态 Store、持久化 Schema、路由规范、生命周期钩子、公共基类 | **禁止盲目省读**；先用 LSP/grep 拉齐全部消费者与核心不变量，再逐处设计补丁 | **L2 + L3**（集成测试 + 全量构建/回归） |

判断的试金石只有一句：**这次改动有没有改变模块对外暴露的契约（签名、状态结构、副作用时序）？** 没变，就可以放心地把上下文压到局部切片；变了，定位阶段多花几千 Token 拉全引用链，远比上线后排查静默回归便宜得多。

---

## 6. 一份可立即落地的检查清单

如果要把这个体系直接搬进你正在维护的仓库，按投入产出比从高到低只需要做四件事：

1. **刷新一份 20 行以内的 `AGENTS.md` 入口地图**：只放现役模块映射、废弃目录清单和 L1/L3 校验命令，把过期的旧架构说明删干净。
2. **加一份 `.ignore` / 清理幽灵目录**：确保 `ripgrep` 和 Agent 默认跳过构建产物、缓存和已归档主题，不再让失忆的 Agent 误入旧目录。
3. **收口高频开关并补一条 L1 秒级校验脚本**：把零散的 `v-if="false"` 抽成声明式 `features.ts`，在 `package.json` 或 `Makefile` 里配一条 2 秒内跑完的局部类型/语法检查命令。
4. **给 Agent 设定渐进检索与分级读取纪律**：`地图/grep 命中行号 → 按 Tier 决定切片或整读 → 局部锚点编辑 → 按 Tier 触发 L1/L2/L3 验证`。

---

## 参考资料

- John Yang, Carlos E. Jimenez, Alexander Wettig, et al., _SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering_ (NeurIPS 2024): <https://arxiv.org/abs/2405.15793>
- Chunqiu Steven Xia, Yinlin Deng, Soren Dunn, Lingming Zhang, _Agentless: Demystifying LLM-based Software Engineering Agents_ (2024): <https://arxiv.org/abs/2407.01489>
- Aider Documentation, _Repository Map (tree-sitter + PageRank)_: <https://aider.chat/docs/more/repo-map.html>
- Anthropic Research, _Building Effective Agents_: <https://www.anthropic.com/research/building-effective-agents>
- Nelson F. Liu et al., _Lost in the Middle: How Language Models Use Long Contexts_ (TACL 2024): <https://arxiv.org/abs/2307.03172>
- 站内关联阅读：[Agent Context Engineering：KV Cache 前缀稳定、工具结果裁剪与上下文压缩实战](./AgentContextEngineering与上下文压缩实战.md) · [RAG 混合检索与 Rerank 重排实战](./RAG混合检索与Rerank重排实战.md)
