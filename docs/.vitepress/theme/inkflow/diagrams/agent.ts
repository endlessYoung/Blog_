import type { InkflowSpec } from '../types'

export const AGENT_DIAGRAMS: InkflowSpec[] = [
  {
    id: 'coding-agent-paths',
    fig: 'Fig. 01',
    title: '代码定位的两条路径',
    meta: 'LR · 盲扫膨胀 VS 渐进收敛',
    width: 960,
    height: 392,
    ariaLabel: 'AI 代码定位的两条路径：盲扫膨胀与渐进收敛对比',
    body: `
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="184" y="20">PATH A · 盲扫与推测性并行（高复利税）</text>
        <rect x="176" y="30" width="760" height="148" rx="14"/>
      </g>
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="184" y="216">PATH B · 渐进式收敛定位（PROGRESSIVE DISCLOSURE）</text>
        <rect x="176" y="226" width="760" height="148" rx="14"/>
      </g>

      <path class="nk-edge" data-edge data-a="task" data-b="a1" pathLength="1" style="--i:1" d="M 124 186 H 140 Q 148 186 148 178 V 96 Q 148 88 156 88 H 190" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="task" data-b="b1" pathLength="1" style="--i:1" d="M 124 186 H 140 Q 148 186 148 194 V 276 Q 148 284 156 284 H 190" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="a1" data-b="a2" pathLength="1" style="--i:2" d="M 350 88 H 380" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="a2" data-b="a3" pathLength="1" style="--i:3" d="M 540 88 H 570" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="a3" data-b="a4" pathLength="1" style="--i:4" d="M 730 88 H 760" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="b1" data-b="b2" pathLength="1" style="--i:2" d="M 350 284 H 380" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="b2" data-b="b3" pathLength="1" style="--i:3" d="M 540 284 H 570" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="b3" data-b="b4" pathLength="1" style="--i:4" d="M 730 284 H 760" marker-end="url(#ar-clay)"/>

      <path class="nk-note-wire" d="M 462 114 V 132 Q 462 140 470 140 H 834 Q 842 140 842 132 V 114"/>
      <rect class="nk-chip" x="496" y="131" width="316" height="18" rx="4"/>
      <text class="nk-note" x="654" y="143.5" text-anchor="middle">多轮复利税：早期读入的噪声每轮重复 Prefill</text>
      <text class="nk-note" x="556" y="348" text-anchor="middle">先缩空间再读切片：只让高信噪比证据进入上下文窗口</text>

      <g class="nk-node nk-node--solid" data-node="task" style="--i:0">
        <rect x="12" y="168" width="112" height="36" rx="18"/>
        <text class="nk-pill" x="68" y="190" text-anchor="middle">USER TASK</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="a1" style="--i:1">
        <rect x="194" y="62" width="156" height="52" rx="10"/>
        <text class="nk-tag" x="272" y="82" text-anchor="middle">BLIND WALK</text>
        <text class="nk-label" x="272" y="99" text-anchor="middle">递归扫描全目录</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="a2" style="--i:2">
        <rect x="384" y="62" width="156" height="52" rx="10"/>
        <text class="nk-tag" x="462" y="82" text-anchor="middle">BULK READ</text>
        <text class="nk-label" x="462" y="99" text-anchor="middle">并行读多个整文件</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="a3" style="--i:3">
        <rect x="574" y="62" width="156" height="52" rx="10"/>
        <text class="nk-tag" x="652" y="82" text-anchor="middle">CONTEXT ROT</text>
        <text class="nk-label" x="652" y="99" text-anchor="middle">无关代码残留历史</text>
      </g>
      <g class="nk-node" data-node="a4" style="--i:4">
        <rect x="764" y="62" width="156" height="52" rx="10"/>
        <text class="nk-tag" x="842" y="82" text-anchor="middle">COST · 15K+ TOK</text>
        <text class="nk-label" x="842" y="99" text-anchor="middle">改两行高额消耗</text>
      </g>

      <g class="nk-node nk-node--slate" data-node="b1" style="--i:1">
        <rect x="194" y="258" width="156" height="52" rx="10"/>
        <text class="nk-tag" x="272" y="278" text-anchor="middle">MAP</text>
        <text class="nk-label" x="272" y="295" text-anchor="middle">查模块入口地图</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="b2" style="--i:2">
        <rect x="384" y="258" width="156" height="52" rx="10"/>
        <text class="nk-tag" x="462" y="278" text-anchor="middle">LEXICAL</text>
        <text class="nk-label" x="462" y="295" text-anchor="middle">rg 精准命中行号</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="b3" style="--i:3">
        <rect x="574" y="258" width="156" height="52" rx="10"/>
        <text class="nk-tag" x="652" y="278" text-anchor="middle">SLICE READ</text>
        <text class="nk-label" x="652" y="295" text-anchor="middle">按行切片读 40 行</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="b4" style="--i:4">
        <rect x="764" y="258" width="156" height="52" rx="10"/>
        <text class="nk-tag" x="842" y="278" text-anchor="middle">COST · ~1.5K TOK</text>
        <text class="nk-label" x="842" y="295" text-anchor="middle">局部替换与轻校验</text>
      </g>
    `,
  },

  {
    id: 'coding-agent-funnel',
    fig: 'Fig. 02',
    title: '代码定位三层检索原语',
    meta: 'TB · 结构地图 / 词法 / 语义图谱 & RAG 边界',
    width: 920,
    height: 462,
    ariaLabel: '代码定位三层检索原语与向量 RAG 边界',
    body: `
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="36" y="84">EXACT LOCALIZATION FUNNEL（主定位链路）</text>
        <rect x="28" y="94" width="460" height="292" rx="14"/>
      </g>
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="608" y="84">EMBEDDING RAG · 辅助初筛边界</text>
        <rect x="600" y="94" width="284" height="292" rx="14"/>
      </g>

      <path class="nk-edge" data-edge data-a="query" data-b="l1" pathLength="1" style="--i:1" d="M 258 56 V 108" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="l1" data-b="l2" pathLength="1" style="--i:2" d="M 258 168 V 208" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="l2" data-b="l3" pathLength="1" style="--i:3" d="M 258 268 V 308" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="l3" data-b="slice" pathLength="1" style="--i:4" d="M 258 368 V 410" marker-end="url(#ar-clay)"/>
      <path class="nk-edge nk-edge--dashed" data-edge data-a="rag1" data-b="l1" style="--i:3" d="M 618 140 H 466" marker-end="url(#ar-ink)"/>

      <g class="nk-capgroup" data-cap-a="l1" data-cap-b="l2">
        <rect class="nk-chip" x="270" y="179" width="112" height="17" rx="4"/>
        <text class="nk-cap" x="326" y="191" text-anchor="middle">锁定模块后搜字面</text>
      </g>
      <g class="nk-capgroup" data-cap-a="l2" data-cap-b="l3">
        <rect class="nk-chip" x="270" y="279" width="112" height="17" rx="4"/>
        <text class="nk-cap" x="326" y="291" text-anchor="middle">高频词改查引用链</text>
      </g>
      <g class="nk-capgroup" data-cap-a="l3" data-cap-b="slice">
        <rect class="nk-chip" x="270" y="382" width="96" height="17" rx="4"/>
        <text class="nk-cap" x="318" y="394" text-anchor="middle">命中精确行号</text>
      </g>
      <g class="nk-capgroup" data-cap-a="rag1" data-cap-b="l1">
        <rect class="nk-chip" x="504" y="131" width="80" height="17" rx="4"/>
        <text class="nk-cap" x="544" y="143" text-anchor="middle">仅做候选提示</text>
      </g>

      <g class="nk-node nk-node--solid" data-node="query" style="--i:0">
        <rect x="178" y="20" width="160" height="36" rx="18"/>
        <text class="nk-pill" x="258" y="42" text-anchor="middle">LOCATE TARGET</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="l1" style="--i:1">
        <rect x="54" y="112" width="408" height="56" rx="10"/>
        <text class="nk-tag" x="258" y="132" text-anchor="middle">L1 · STRUCTURAL MAP（宏观导航）</text>
        <text class="nk-label" x="258" y="151" text-anchor="middle">AGENTS.md 入口地图 + Tree-sitter Repo Map</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="l2" style="--i:2">
        <rect x="54" y="212" width="408" height="56" rx="10"/>
        <text class="nk-tag" x="258" y="232" text-anchor="middle">L2 · LEXICAL SEARCH（词法精确）</text>
        <text class="nk-label" x="258" y="251" text-anchor="middle">git grep / ripgrep · 零索引跳过忽略目录</text>
      </g>
      <g class="nk-node" data-node="l3" style="--i:3">
        <rect x="54" y="312" width="408" height="56" rx="10"/>
        <text class="nk-tag" x="258" y="332" text-anchor="middle">L3 · SEMANTIC GRAPH（语义图谱）</text>
        <text class="nk-label" x="258" y="351" text-anchor="middle">LSP Definition / References + AST 解析</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="slice" style="--i:4">
        <rect x="138" y="414" width="240" height="36" rx="18"/>
        <text class="nk-pill" x="258" y="436" text-anchor="middle">SLICE READ · 局部切片读取</text>
      </g>

      <g class="nk-node nk-node--ghost" data-node="rag1" style="--i:2">
        <rect x="618" y="112" width="248" height="56" rx="10"/>
        <text class="nk-tag" x="742" y="132" text-anchor="middle">LIMIT 01 · 语义模糊</text>
        <text class="nk-label" x="742" y="151" text-anchor="middle">易混入相似的历史废弃代码</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="rag2" style="--i:3">
        <rect x="618" y="212" width="248" height="56" rx="10"/>
        <text class="nk-tag" x="742" y="232" text-anchor="middle">LIMIT 02 · 索引陈旧</text>
        <text class="nk-label" x="742" y="251" text-anchor="middle">代码高频改动导致向量滞后</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="rag3" style="--i:4">
        <rect x="618" y="312" width="248" height="56" rx="10"/>
        <text class="nk-tag" x="742" y="332" text-anchor="middle">ROLE · 正确角色</text>
        <text class="nk-label" x="742" y="351" text-anchor="middle">仅作超大型仓库的模糊初筛</text>
      </g>
    `,
  },

  {
    id: 'coding-agent-verify',
    fig: 'Fig. 03',
    title: '分层验证闭环与读取深度边界',
    meta: 'LR · 回边快验 & 防隧道视野决策矩阵',
    width: 960,
    height: 430,
    ariaLabel: '分层验证闭环与防隧道视野的三档读取边界',
    body: `
      <text class="nk-cluster-label" x="24" y="20">A · 分层验证闭环（TIERED VERIFICATION LOOP）</text>

      <path class="nk-edge" data-edge data-a="patch" data-b="v1" pathLength="1" style="--i:1" d="M 180 76 H 216" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="v1" data-b="gate" pathLength="1" style="--i:2" d="M 390 76 H 422" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="gate" data-b="v2" pathLength="1" style="--i:3" d="M 524 76 H 584" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="v2" data-b="v3" pathLength="1" style="--i:4" d="M 748 76 H 784" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="gate" data-b="patch" pathLength="1" style="--i:3" d="M 476 114 C 476 164, 420 170, 289 170 C 158 170, 102 164, 102 106" marker-end="url(#ar-clay)"/>

      <g class="nk-capgroup" data-cap-a="gate" data-cap-b="v2">
        <rect class="nk-chip" x="530" y="66" width="48" height="19" rx="4"/>
        <text class="nk-cap" x="554" y="79.5" text-anchor="middle">PASS</text>
      </g>
      <g class="nk-capgroup" data-cap-a="gate" data-cap-b="patch">
        <rect class="nk-chip" x="186" y="161" width="206" height="18" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="289" y="173.5" text-anchor="middle">FAIL · 秒级回退修正，不跑全构建</text>
      </g>

      <g class="nk-node nk-node--solid" data-node="patch" style="--i:0">
        <rect x="24" y="50" width="156" height="52" rx="10"/>
        <text class="nk-tag" x="102" y="70" text-anchor="middle">PATCH</text>
        <text class="nk-label" x="102" y="87" text-anchor="middle">局部锚点替换</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="v1" style="--i:1">
        <rect x="220" y="50" width="170" height="52" rx="10"/>
        <text class="nk-tag" x="305" y="70" text-anchor="middle">L1 · FAST CHECK</text>
        <text class="nk-label" x="305" y="87" text-anchor="middle">单文件编译 / 单测</text>
      </g>
      <g class="nk-node" data-node="gate" style="--i:2">
        <polygon points="476,38 524,76 476,114 428,76"/>
        <text class="nk-label" x="476" y="80.5" text-anchor="middle">通过?</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="v2" style="--i:3">
        <rect x="588" y="50" width="160" height="52" rx="10"/>
        <text class="nk-tag" x="668" y="70" text-anchor="middle">L2 · MODULE</text>
        <text class="nk-label" x="668" y="87" text-anchor="middle">类型与关联测试</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="v3" style="--i:4">
        <rect x="788" y="50" width="148" height="52" rx="10"/>
        <text class="nk-tag" x="862" y="70" text-anchor="middle">L3 · PRE-MERGE</text>
        <text class="nk-label" x="862" y="87" text-anchor="middle">全量构建与审计</text>
      </g>

      <line class="nk-rule" x1="24" y1="206" x2="936" y2="206"/>
      <text class="nk-cluster-label" x="24" y="234">B · 防止“隧道视野”的三档读取边界（READ DEPTH DECISION MATRIX）</text>

      <g class="nk-node nk-node--olive" data-node="tier1" style="--i:5">
        <rect x="24" y="252" width="284" height="156" rx="10"/>
        <text class="nk-tag" x="166" y="276" text-anchor="middle">TIER 1 · 声明式孤立改动</text>
        <text class="nk-label" x="166" y="298" text-anchor="middle">开关 · 文案 · 样式 Token</text>
        <line class="nk-rule" x1="48" y1="314" x2="284" y2="314"/>
        <text class="nk-sub" x="166" y="340" text-anchor="middle">读取：grep + 40 行局部切片</text>
        <text class="nk-sub" x="166" y="366" text-anchor="middle">校验：L1 单文件编译 / 语法检查</text>
        <text class="nk-tag" x="166" y="390" text-anchor="middle">RISK · LOW</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="tier2" style="--i:6">
        <rect x="338" y="252" width="284" height="156" rx="10"/>
        <text class="nk-tag" x="480" y="276" text-anchor="middle">TIER 2 · 单模块行为改动</text>
        <text class="nk-label" x="480" y="298" text-anchor="middle">组件状态机 · 表单校验逻辑</text>
        <line class="nk-rule" x1="362" y1="314" x2="598" y2="314"/>
        <text class="nk-sub" x="480" y="340" text-anchor="middle">读取：完整文件 + 直接调用契约</text>
        <text class="nk-sub" x="480" y="366" text-anchor="middle">校验：L1 + L2 模块单测与类型</text>
        <text class="nk-tag" x="480" y="390" text-anchor="middle">RISK · MEDIUM</text>
      </g>
      <g class="nk-node" data-node="tier3" style="--i:7">
        <rect x="652" y="252" width="284" height="156" rx="10"/>
        <text class="nk-tag" x="794" y="276" text-anchor="middle">TIER 3 · 跨模块契约改动</text>
        <text class="nk-label" x="794" y="298" text-anchor="middle">共享状态 · Schema · 生命周期</text>
        <line class="nk-rule" x1="676" y1="314" x2="912" y2="314"/>
        <text class="nk-sub" x="794" y="340" text-anchor="middle">读取：LSP 拉全引用与核心不变量</text>
        <text class="nk-sub" x="794" y="366" text-anchor="middle">校验：L2 + L3 集成测试与全构建</text>
        <text class="nk-tag" x="794" y="390" text-anchor="middle">RISK · HIGH · 禁止盲目省读</text>
      </g>
    `,
  },

  {
    id: 'agent-context-layers',
    fig: 'Fig. 01',
    title: 'Prompt 前缀三层稳定性架构',
    meta: 'LR · 静态前缀 / APPEND-ONLY / 动态后缀',
    width: 960,
    height: 248,
    ariaLabel: 'Prompt 三层稳定性架构：静态前缀层、会话稳定层与动态后缀层',
    body: `
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="34" y="24">KV CACHE PREFIX HIT ZONE（前缀字节严格稳定）</text>
        <rect x="24" y="34" width="606" height="136" rx="14"/>
      </g>

      <path class="nk-edge" data-edge data-a="static" data-b="stable" pathLength="1" style="--i:1" d="M 308 102 H 342" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="stable" data-b="dynamic" pathLength="1" style="--i:2" d="M 610 102 H 668" marker-end="url(#ar-clay)"/>

      <path class="nk-note-wire" d="M 176 144 V 196 Q 176 204 184 204 H 470 Q 478 204 478 196 V 144"/>
      <rect class="nk-chip" x="196" y="195" width="262" height="18" rx="4"/>
      <text class="nk-note" x="327" y="207.5" text-anchor="middle">顺序不变 + 单调追加 → 跨轮命中前缀缓存</text>
      <text class="nk-note" x="804" y="207.5" text-anchor="middle">高频变化信息统一下沉到尾部</text>

      <g class="nk-node nk-node--slate" data-node="static" style="--i:0">
        <rect x="44" y="60" width="264" height="84" rx="10"/>
        <text class="nk-tag" x="176" y="83" text-anchor="middle">1 · 静态前缀层</text>
        <text class="nk-label" x="176" y="105" text-anchor="middle">固定 Tool Schema + System 规则</text>
        <text class="nk-sub" x="176" y="126" text-anchor="middle">项目规范 · 跨会话全局复用</text>
      </g>

      <g class="nk-node nk-node--olive" data-node="stable" style="--i:1">
        <rect x="346" y="60" width="264" height="84" rx="10"/>
        <text class="nk-tag" x="478" y="83" text-anchor="middle">2 · 会话稳定层 (APPEND-ONLY)</text>
        <text class="nk-label" x="478" y="105" text-anchor="middle">已固化历史消息 + 缓存断点</text>
        <text class="nk-sub" x="478" y="126" text-anchor="middle">严禁在历史中部插入变动字段</text>
      </g>

      <g class="nk-node nk-node--accent" data-node="dynamic" style="--i:2">
        <rect x="672" y="60" width="264" height="84" rx="10"/>
        <text class="nk-tag" x="804" y="83" text-anchor="middle">3 · 动态后缀层</text>
        <text class="nk-label" x="804" y="105" text-anchor="middle">实时时间 + 本轮检索片段</text>
        <text class="nk-sub" x="804" y="126" text-anchor="middle">最新用户输入 · 仅重算增量尾部</text>
      </g>
    `,
  },

  {
    id: 'agent-subagent-isolation',
    fig: 'Fig. 02',
    title: 'Subagent 沙箱上下文隔离回流',
    meta: 'TB · 过程噪音隔离 & 结构化结论回传',
    width: 920,
    height: 368,
    ariaLabel: '主 Agent 与 Subagent 沙箱隔离机制：下发边界、沙箱内试错与结构化结果回传',
    body: `
      <path class="nk-edge" data-edge data-a="main" data-b="sub" pathLength="1" style="--i:1" d="M 310 92 V 206" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="sub" data-b="main" pathLength="1" style="--i:3" d="M 610 210 V 96" marker-end="url(#ar-clay)"/>
      <path class="nk-edge nk-edge--dashed" data-edge data-a="sub" data-b="sub" style="--i:2" d="M 556 278 C 556 338, 364 338, 364 282" marker-end="url(#ar-ink)"/>

      <g class="nk-capgroup" data-cap-a="main" data-cap-b="sub">
        <rect class="nk-chip" x="180" y="140" width="260" height="20" rx="4"/>
        <text class="nk-cap" x="310" y="153.5" text-anchor="middle">下发明确调研边界与输出 Schema</text>
      </g>
      <g class="nk-capgroup" data-cap-a="sub" data-cap-b="main">
        <rect class="nk-chip" x="466" y="140" width="288" height="20" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="610" y="153.5" text-anchor="middle">仅返回：结论 + 关键文件行号 + 证据片段</text>
      </g>
      <g class="nk-capgroup" data-cap-a="sub" data-cap-b="sub">
        <rect class="nk-chip" x="284" y="324" width="352" height="20" rx="4"/>
        <text class="nk-cap" x="460" y="337.5" text-anchor="middle">多轮 grep / 读文件 / 试错（过程噪音隔离在内）</text>
      </g>

      <g class="nk-node nk-node--solid" data-node="main" style="--i:0">
        <rect x="210" y="24" width="500" height="68" rx="10"/>
        <text class="nk-tag" x="460" y="48" text-anchor="middle">MAIN AGENT · 决策层</text>
        <text class="nk-label" x="460" y="70" text-anchor="middle">主 Agent（高信噪比决策上下文）</text>
      </g>

      <g class="nk-node nk-node--slate" data-node="sub" style="--i:1">
        <rect x="210" y="210" width="500" height="68" rx="10"/>
        <text class="nk-tag" x="460" y="234" text-anchor="middle">SUBAGENT · 隔离沙箱</text>
        <text class="nk-label" x="460" y="256" text-anchor="middle">Subagent（独立沙箱上下文）</text>
      </g>
    `,
  },

  {
    id: 'agent-chunking-recursive',
    fig: 'Fig. 01',
    title: '递归字符分块逐级降级流程',
    meta: 'TB · 段落 / 换行 / 句号 / 硬切级联',
    width: 920,
    height: 528,
    ariaLabel: '递归字符分块流程：按双换行、单换行、句号逐级切分直至满足 chunk_size',
    body: `
      <path class="nk-edge" data-edge data-a="in" data-b="d1" pathLength="1" style="--i:1" d="M 276 56 V 90" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="d1" data-b="d2" pathLength="1" style="--i:2" d="M 276 178 V 206" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="d2" data-b="d3" pathLength="1" style="--i:3" d="M 276 294 V 322" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="d3" data-b="fallback" pathLength="1" style="--i:4" d="M 276 410 V 448" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="fallback" data-b="hard" pathLength="1" style="--i:5" d="M 370 476 H 416" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="hard" data-b="out" pathLength="1" style="--i:6" d="M 616 476 H 666" marker-end="url(#ar-clay)"/>

      <path class="nk-edge" data-edge data-a="d1" data-b="out" pathLength="1" style="--i:2" d="M 352 136 H 760 Q 768 136 768 144 V 454" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="d2" data-b="out" pathLength="1" style="--i:3" d="M 352 252 H 760 Q 768 252 768 260 V 454" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="d3" data-b="out" pathLength="1" style="--i:4" d="M 352 368 H 760 Q 768 368 768 376 V 454" marker-end="url(#ar-ink)"/>

      <g class="nk-capgroup" data-cap-a="d1" data-cap-b="d2">
        <rect class="nk-chip" x="108" y="183" width="152" height="18" rx="4"/>
        <text class="nk-cap" x="184" y="195.5" text-anchor="middle">片段 &gt; chunk_size</text>
      </g>
      <g class="nk-capgroup" data-cap-a="d2" data-cap-b="d3">
        <rect class="nk-chip" x="108" y="299" width="152" height="18" rx="4"/>
        <text class="nk-cap" x="184" y="311.5" text-anchor="middle">片段 &gt; chunk_size</text>
      </g>
      <g class="nk-capgroup" data-cap-a="d3" data-cap-b="fallback">
        <rect class="nk-chip" x="108" y="417" width="152" height="18" rx="4"/>
        <text class="nk-cap" x="184" y="429.5" text-anchor="middle">片段 &gt; chunk_size</text>
      </g>

      <g class="nk-capgroup" data-cap-a="d1" data-cap-b="out">
        <rect class="nk-chip" x="476" y="127" width="152" height="18" rx="4"/>
        <text class="nk-cap nk-cap--olive" x="552" y="139.5" text-anchor="middle">片段 ≤ chunk_size</text>
      </g>
      <g class="nk-capgroup" data-cap-a="d2" data-cap-b="out">
        <rect class="nk-chip" x="476" y="243" width="152" height="18" rx="4"/>
        <text class="nk-cap nk-cap--olive" x="552" y="255.5" text-anchor="middle">片段 ≤ chunk_size</text>
      </g>
      <g class="nk-capgroup" data-cap-a="d3" data-cap-b="out">
        <rect class="nk-chip" x="476" y="359" width="152" height="18" rx="4"/>
        <text class="nk-cap nk-cap--olive" x="552" y="371.5" text-anchor="middle">片段 ≤ chunk_size</text>
      </g>

      <g class="nk-node nk-node--solid" data-node="in" style="--i:0">
        <rect x="196" y="20" width="160" height="36" rx="18"/>
        <text class="nk-pill" x="276" y="42" text-anchor="middle">输入文本</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="d1" style="--i:1">
        <polygon points="276,94 352,136 276,178 200,136"/>
        <text class="nk-label" x="276" y="140.5" text-anchor="middle">用 \\n\\n 切分</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="d2" style="--i:2">
        <polygon points="276,210 352,252 276,294 200,252"/>
        <text class="nk-label" x="276" y="256.5" text-anchor="middle">用 \\n 切分</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="d3" style="--i:3">
        <polygon points="276,326 352,368 276,410 200,368"/>
        <text class="nk-label" x="276" y="372.5" text-anchor="middle">用 。切分</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="fallback" style="--i:4">
        <rect x="182" y="452" width="188" height="48" rx="10"/>
        <text class="nk-label" x="276" y="480.5" text-anchor="middle">... 逐级下降 ...</text>
      </g>
      <g class="nk-node" data-node="hard" style="--i:5">
        <rect x="420" y="452" width="196" height="48" rx="10"/>
        <text class="nk-label" x="518" y="480.5" text-anchor="middle">最终按字符数硬切</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="out" style="--i:6">
        <rect x="670" y="458" width="196" height="36" rx="18"/>
        <text class="nk-pill" x="768" y="480" text-anchor="middle">保留为 CHUNK</text>
      </g>
    `,
  },

  {
    id: 'agent-chunking-semantic',
    fig: 'Fig. 02',
    title: '语义分块：相邻句向量相似度突变检测',
    meta: 'LR · EMBEDDING SIMILARITY & SPLIT BOUNDARY',
    width: 920,
    height: 396,
    ariaLabel: '语义分块原理：四个句子映射为向量，句2与句3之间相似度骤降至0.35触发语义切分',
    body: `
      <line class="nk-edge nk-edge--accent nk-edge--dashed" x1="24" y1="198" x2="896" y2="198"/>

      <path class="nk-edge" data-edge data-a="s1" data-b="e1" pathLength="1" style="--i:1" d="M 384 56 H 516" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="s2" data-b="e2" pathLength="1" style="--i:2" d="M 384 150 H 516" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="s3" data-b="e3" pathLength="1" style="--i:3" d="M 384 246 H 516" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="s4" data-b="e4" pathLength="1" style="--i:4" d="M 384 340 H 516" marker-end="url(#ar-ink)"/>

      <path class="nk-edge" data-edge data-a="e1" data-b="e2" pathLength="1" style="--i:2" d="M 596 82 V 124"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="e2" data-b="e3" pathLength="1" style="--i:3" d="M 596 176 V 220"/>
      <path class="nk-edge" data-edge data-a="e3" data-b="e4" pathLength="1" style="--i:4" d="M 596 272 V 314"/>

      <g class="nk-capgroup" data-cap-a="e1" data-cap-b="e2">
        <rect class="nk-chip" x="614" y="94" width="128" height="18" rx="4"/>
        <text class="nk-cap nk-cap--olive" x="678" y="106.5" text-anchor="middle">相似度 0.92 · 合并</text>
      </g>
      <g class="nk-capgroup" data-cap-a="e2" data-cap-b="e3">
        <rect class="nk-chip" x="614" y="189" width="212" height="18" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="720" y="201.5" text-anchor="middle">相似度 0.35 骤降 · 语义切分点</text>
      </g>
      <g class="nk-capgroup" data-cap-a="e3" data-cap-b="e4">
        <rect class="nk-chip" x="614" y="284" width="128" height="18" rx="4"/>
        <text class="nk-cap" x="678" y="296.5" text-anchor="middle">相似度 0.88 · 合并</text>
      </g>

      <g class="nk-node nk-node--olive" data-node="s1" style="--i:0">
        <rect x="44" y="30" width="340" height="52" rx="10"/>
        <text class="nk-tag" x="214" y="50" text-anchor="middle">SENTENCE 01 · CHUNK A</text>
        <text class="nk-label" x="214" y="67" text-anchor="middle">句1：Camera2 架构介绍...</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="s2" style="--i:1">
        <rect x="44" y="124" width="340" height="52" rx="10"/>
        <text class="nk-tag" x="214" y="144" text-anchor="middle">SENTENCE 02 · CHUNK A</text>
        <text class="nk-label" x="214" y="161" text-anchor="middle">句2：CameraDevice 负责...</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="s3" style="--i:2">
        <rect x="44" y="220" width="340" height="52" rx="10"/>
        <text class="nk-tag" x="214" y="240" text-anchor="middle">SENTENCE 03 · CHUNK B</text>
        <text class="nk-label" x="214" y="257" text-anchor="middle">句3：OpenGL ES 是图形库...</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="s4" style="--i:3">
        <rect x="44" y="314" width="340" height="52" rx="10"/>
        <text class="nk-tag" x="214" y="334" text-anchor="middle">SENTENCE 04 · CHUNK B</text>
        <text class="nk-label" x="214" y="351" text-anchor="middle">句4：Shader 编程涉及...</text>
      </g>

      <g class="nk-node nk-node--olive" data-node="e1" style="--i:1">
        <rect x="520" y="30" width="152" height="52" rx="10"/>
        <text class="nk-tag" x="596" y="50" text-anchor="middle">EMBEDDING</text>
        <text class="nk-label" x="596" y="67" text-anchor="middle">向量 1</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="e2" style="--i:2">
        <rect x="520" y="124" width="152" height="52" rx="10"/>
        <text class="nk-tag" x="596" y="144" text-anchor="middle">EMBEDDING</text>
        <text class="nk-label" x="596" y="161" text-anchor="middle">向量 2</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="e3" style="--i:3">
        <rect x="520" y="220" width="152" height="52" rx="10"/>
        <text class="nk-tag" x="596" y="240" text-anchor="middle">EMBEDDING</text>
        <text class="nk-label" x="596" y="257" text-anchor="middle">向量 3</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="e4" style="--i:4">
        <rect x="520" y="314" width="152" height="52" rx="10"/>
        <text class="nk-tag" x="596" y="334" text-anchor="middle">EMBEDDING</text>
        <text class="nk-label" x="596" y="351" text-anchor="middle">向量 4</text>
      </g>
    `,
  },

  {
    id: 'agent-rag-pipeline',
    fig: 'Fig. 01',
    title: 'RAG 检索增强生成基础流水线',
    meta: 'LR · RETRIEVE → FUSE & RERANK → GENERATE',
    width: 920,
    height: 256,
    ariaLabel: 'RAG 基础链路：用户提问、检索知识库、召回候选文档、融合与重排、筛选相关上下文、LLM 根据资料生成答案',
    body: `
      <path class="nk-edge" data-edge data-a="q" data-b="search" pathLength="1" style="--i:1" d="M 224 58 H 326" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="search" data-b="recall" pathLength="1" style="--i:2" d="M 556 58 H 646" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="recall" data-b="rerank" pathLength="1" style="--i:3" d="M 760 86 V 118 Q 760 126 752 126 H 164 Q 156 126 156 134 V 164" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="rerank" data-b="filter" pathLength="1" style="--i:4" d="M 268 196 H 326" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="filter" data-b="gen" pathLength="1" style="--i:5" d="M 556 196 H 614" marker-end="url(#ar-clay)"/>

      <g class="nk-node nk-node--solid" data-node="q" style="--i:0">
        <rect x="48" y="40" width="176" height="36" rx="18"/>
        <text class="nk-pill" x="136" y="62" text-anchor="middle">用户提问</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="search" style="--i:1">
        <rect x="330" y="30" width="226" height="56" rx="10"/>
        <text class="nk-tag" x="443" y="50" text-anchor="middle">01 · RETRIEVE</text>
        <text class="nk-label" x="443" y="69" text-anchor="middle">检索知识库</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="recall" style="--i:2">
        <rect x="650" y="30" width="220" height="56" rx="10"/>
        <text class="nk-tag" x="760" y="50" text-anchor="middle">02 · RECALL</text>
        <text class="nk-label" x="760" y="69" text-anchor="middle">召回候选文档</text>
      </g>

      <g class="nk-node nk-node--olive" data-node="rerank" style="--i:3">
        <rect x="48" y="168" width="220" height="56" rx="10"/>
        <text class="nk-tag" x="158" y="188" text-anchor="middle">03 · FUSE &amp; RERANK</text>
        <text class="nk-label" x="158" y="207" text-anchor="middle">融合与重排</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="filter" style="--i:4">
        <rect x="330" y="168" width="226" height="56" rx="10"/>
        <text class="nk-tag" x="443" y="188" text-anchor="middle">04 · FILTER</text>
        <text class="nk-label" x="443" y="207" text-anchor="middle">筛选相关上下文</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="gen" style="--i:5">
        <rect x="618" y="168" width="252" height="56" rx="10"/>
        <text class="nk-tag" x="744" y="188" text-anchor="middle">05 · GENERATE</text>
        <text class="nk-label" x="744" y="207" text-anchor="middle">LLM 根据资料生成答案</text>
      </g>
    `,
  },

  {
    id: 'agent-rag-hybrid-rerank',
    fig: 'Fig. 02',
    title: '混合检索、RRF 融合与 Cross-Encoder 重排架构',
    meta: 'LR · BM25 + DENSE → RRF → RERANK',
    width: 960,
    height: 374,
    ariaLabel: 'RAG 混合检索与重排架构：Query 改写后并行执行 BM25 与 Dense 召回，经 RRF 融合去重取 Top-N 再由 Cross-Encoder 精排取 Top-K 生成答案',
    body: `
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="394" y="22">DUAL RECALL（双路并行）</text>
        <rect x="384" y="32" width="252" height="190" rx="14"/>
      </g>

      <path class="nk-edge" data-edge data-a="q" data-b="rw" pathLength="1" style="--i:1" d="M 148 126 H 182" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="rw" data-b="bm25" pathLength="1" style="--i:2" d="M 350 126 H 366 Q 374 126 374 118 V 90 Q 374 82 382 82 H 398" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="rw" data-b="dense" pathLength="1" style="--i:2" d="M 350 126 H 366 Q 374 126 374 134 V 164 Q 374 172 382 172 H 398" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="bm25" data-b="rrf" pathLength="1" style="--i:3" d="M 618 82 H 652 Q 660 82 660 90 V 118 Q 660 126 668 126 H 684" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="dense" data-b="rrf" pathLength="1" style="--i:3" d="M 618 172 H 652 Q 660 172 660 164 V 134 Q 660 126 668 126 H 684" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="rrf" data-b="ce" pathLength="1" style="--i:4" d="M 804 154 V 242 Q 804 250 796 250 H 302 Q 294 250 294 258 V 286" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="ce" data-b="llm" pathLength="1" style="--i:5" d="M 424 318 H 656" marker-end="url(#ar-clay)"/>

      <g class="nk-capgroup" data-cap-a="rrf" data-cap-b="ce">
        <rect class="nk-chip" x="444" y="241" width="212" height="18" rx="4"/>
        <text class="nk-cap" x="550" y="253.5" text-anchor="middle">去重取 Top-N（如 40~60）</text>
      </g>
      <g class="nk-capgroup" data-cap-a="ce" data-cap-b="llm">
        <rect class="nk-chip" x="446" y="294" width="188" height="18" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="540" y="306.5" text-anchor="middle">阈值过滤取 Top-K（如 5~8）</text>
      </g>

      <g class="nk-node nk-node--solid" data-node="q" style="--i:0">
        <rect x="24" y="108" width="124" height="36" rx="18"/>
        <text class="nk-pill" x="86" y="130" text-anchor="middle">原始 QUERY</text>
      </g>
      <g class="nk-node" data-node="rw" style="--i:1">
        <rect x="186" y="98" width="164" height="56" rx="10"/>
        <text class="nk-tag" x="268" y="118" text-anchor="middle">REWRITE</text>
        <text class="nk-label" x="268" y="137" text-anchor="middle">Query 改写 / 拆解</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="bm25" style="--i:2">
        <rect x="402" y="54" width="216" height="56" rx="10"/>
        <text class="nk-tag" x="510" y="74" text-anchor="middle">LEXICAL · 倒排</text>
        <text class="nk-label" x="510" y="93" text-anchor="middle">BM25 倒排检索 Top-M</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="dense" style="--i:2">
        <rect x="402" y="144" width="216" height="56" rx="10"/>
        <text class="nk-tag" x="510" y="164" text-anchor="middle">SEMANTIC · 向量</text>
        <text class="nk-label" x="510" y="183" text-anchor="middle">Dense 向量检索 Top-M</text>
      </g>
      <g class="nk-node" data-node="rrf" style="--i:3">
        <rect x="688" y="98" width="232" height="56" rx="10"/>
        <text class="nk-tag" x="804" y="118" text-anchor="middle">RANK FUSION</text>
        <text class="nk-label" x="804" y="137" text-anchor="middle">RRF 倒数排名融合</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="ce" style="--i:4">
        <rect x="164" y="290" width="260" height="56" rx="10"/>
        <text class="nk-tag" x="294" y="310" text-anchor="middle">CROSS-ENCODER RERANK</text>
        <text class="nk-label" x="294" y="329" text-anchor="middle">Cross-Encoder Rerank 重排</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="llm" style="--i:5">
        <rect x="660" y="290" width="260" height="56" rx="10"/>
        <text class="nk-tag" x="790" y="310" text-anchor="middle">GENERATION</text>
        <text class="nk-label" x="790" y="329" text-anchor="middle">上下文组装与生成</text>
      </g>
    `,
  },
]
