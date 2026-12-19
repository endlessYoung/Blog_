import type { InkflowSpec } from '../types'

export const JVM_DIAGRAMS: InkflowSpec[] = [
  {
    id: 'java-virtual-thread-mount',
    fig: 'Fig. 01',
    title: 'Java 虚拟线程 Mount / Yield / Unmount / Remount 全周期',
    meta: 'LR · CARRIER THREAD 解绑复用与 POLLER 就绪唤醒',
    width: 960,
    height: 418,
    ariaLabel: 'Java 虚拟线程调度周期：提交后 Mount 到 Carrier Thread，遇 I/O 阻塞注册 Poller 并 Continuation.yield 冻结栈帧到 StackChunk 后 Unmount，内核 epoll/kqueue 就绪后重新投递并 Remount 恢复执行',
    body: `
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="30" y="20">PHASE 1 · 执行与阻塞卸载（MOUNT → YIELD → UNMOUNT）</text>
        <rect x="20" y="30" width="920" height="228" rx="14"/>
      </g>
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="30" y="290">PHASE 2 · 内核事件唤醒与恢复（EPOLL / KQUEUE → REMOUNT）</text>
        <rect x="20" y="300" width="920" height="100" rx="14"/>
      </g>

      <path class="nk-edge" data-edge data-a="submit" data-b="mount1" pathLength="1" style="--i:1" d="M 300 84 H 340" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="mount1" data-b="block" pathLength="1" style="--i:2" d="M 616 84 H 656" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="block" data-b="poller" pathLength="1" style="--i:3" d="M 790 116 V 134 Q 790 142 782 142 H 178 Q 170 142 170 150 V 172" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="poller" data-b="yield" pathLength="1" style="--i:4" d="M 300 206 H 340" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="yield" data-b="unmount" pathLength="1" style="--i:5" d="M 616 206 H 656" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--dashed" data-edge data-a="unmount" data-b="epoll" style="--i:6" d="M 790 238 V 268 Q 790 276 782 276 H 178 Q 170 276 170 284 V 314" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="epoll" data-b="requeue" pathLength="1" style="--i:7" d="M 300 350 H 340" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="requeue" data-b="remount" pathLength="1" style="--i:8" d="M 616 350 H 656" marker-end="url(#ar-clay)"/>

      <g class="nk-node nk-node--solid" data-node="submit" style="--i:0">
        <rect x="40" y="52" width="260" height="64" rx="10"/>
        <text class="nk-tag" x="170" y="74" text-anchor="middle">01 · SUBMIT</text>
        <text class="nk-label" x="170" y="95" text-anchor="middle">虚拟线程提交到 ForkJoin 调度器</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="mount1" style="--i:1">
        <rect x="344" y="52" width="272" height="64" rx="10"/>
        <text class="nk-tag" x="480" y="74" text-anchor="middle">02 · MOUNT</text>
        <text class="nk-label" x="480" y="95" text-anchor="middle">绑定到空闲 Carrier Thread</text>
      </g>
      <g class="nk-node" data-node="block" style="--i:2">
        <rect x="660" y="52" width="260" height="64" rx="10"/>
        <text class="nk-tag" x="790" y="74" text-anchor="middle">03 · BLOCKING POINT</text>
        <text class="nk-label" x="790" y="95" text-anchor="middle">执行代码 · 遇 socket.read 阻塞</text>
      </g>

      <g class="nk-node nk-node--olive" data-node="poller" style="--i:3">
        <rect x="40" y="176" width="260" height="62" rx="10"/>
        <text class="nk-tag" x="170" y="197" text-anchor="middle">04 · NON-BLOCKING ADAPT</text>
        <text class="nk-label" x="170" y="217" text-anchor="middle">适配为非阻塞事件注册到 Poller</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="yield" style="--i:4">
        <rect x="344" y="176" width="272" height="62" rx="10"/>
        <text class="nk-tag" x="480" y="197" text-anchor="middle">05 · CONTINUATION.YIELD</text>
        <text class="nk-label" x="480" y="217" text-anchor="middle">冻结调用栈拷贝到堆 StackChunk</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="unmount" style="--i:5">
        <rect x="660" y="176" width="260" height="62" rx="10"/>
        <text class="nk-tag" x="790" y="197" text-anchor="middle">06 · UNMOUNT</text>
        <text class="nk-label" x="790" y="217" text-anchor="middle">Carrier Thread 立即释放复用</text>
      </g>

      <g class="nk-node nk-node--ghost" data-node="epoll" style="--i:6">
        <rect x="40" y="318" width="260" height="64" rx="10"/>
        <text class="nk-tag" x="170" y="340" text-anchor="middle">07 · IO READY</text>
        <text class="nk-label" x="170" y="361" text-anchor="middle">Poller 收到 epoll / kqueue 就绪</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="requeue" style="--i:7">
        <rect x="344" y="318" width="272" height="64" rx="10"/>
        <text class="nk-tag" x="480" y="340" text-anchor="middle">08 · RE-SCHEDULE</text>
        <text class="nk-label" x="480" y="361" text-anchor="middle">虚拟线程重新投递到调度队列</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="remount" style="--i:8">
        <rect x="660" y="318" width="260" height="64" rx="10"/>
        <text class="nk-tag" x="790" y="340" text-anchor="middle">09 · REMOUNT &amp; RESUME</text>
        <text class="nk-label" x="790" y="361" text-anchor="middle">挂载任意空闲载体恢复栈帧执行</text>
      </g>
    `,
  },

  {
    id: 'kotlin-job-lifecycle',
    fig: 'Fig. 01',
    title: 'Kotlin Coroutine Job 六态生命周期状态机',
    meta: 'STATE · NEW / ACTIVE / COMPLETING / CANCELLING',
    width: 960,
    height: 416,
    ariaLabel: 'Kotlin 协程 Job 状态机：起始进入 New 或 Active，正常路径经 Completing 到 Completed，取消或未捕获异常经 Cancelling 到 Cancelled',
    body: `
      <path class="nk-edge" data-edge data-a="start" data-b="new" pathLength="1" style="--i:1" d="M 118 176 H 134 Q 142 176 142 168 V 74 Q 142 66 150 66 H 236" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="start" data-b="active" pathLength="1" style="--i:1" d="M 118 176 H 236" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="new" data-b="active" pathLength="1" style="--i:2" d="M 314 92 V 144" marker-end="url(#ar-ink)"/>

      <path class="nk-edge" data-edge data-a="active" data-b="completing" pathLength="1" style="--i:3" d="M 388 176 H 516" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="completing" data-b="completed" pathLength="1" style="--i:4" d="M 672 176 H 778" marker-end="url(#ar-clay)"/>

      <path class="nk-edge nk-edge--dashed" data-edge data-a="active" data-b="cancelling" style="--i:4" d="M 314 204 V 332 Q 314 340 322 340 H 516" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--dashed" data-edge data-a="completing" data-b="cancelling" style="--i:4" d="M 596 204 V 308" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="cancelling" data-b="cancelled" pathLength="1" style="--i:5" d="M 672 340 H 778" marker-end="url(#ar-ink)"/>

      <g class="nk-capgroup" data-cap-a="start" data-cap-b="new">
        <rect class="nk-chip" x="72" y="34" width="152" height="18" rx="4"/>
        <text class="nk-cap" x="148" y="46.5" text-anchor="middle">CoroutineStart.LAZY</text>
      </g>
      <g class="nk-capgroup" data-cap-a="start" data-cap-b="active">
        <rect class="nk-chip" x="134" y="186" width="90" height="18" rx="4"/>
        <text class="nk-cap" x="179" y="198.5" text-anchor="middle">默认立即启动</text>
      </g>
      <g class="nk-capgroup" data-cap-a="new" data-cap-b="active">
        <rect class="nk-chip" x="326" y="108" width="128" height="20" rx="4"/>
        <text class="nk-cap" x="390" y="121.5" text-anchor="middle">start() / join()</text>
      </g>
      <g class="nk-capgroup" data-cap-a="active" data-cap-b="completing">
        <rect class="nk-chip" x="394" y="136" width="116" height="30" rx="4"/>
        <text class="nk-cap" x="452" y="149" text-anchor="middle">协程体执行完毕</text>
        <text class="nk-cap" x="452" y="162" text-anchor="middle">等待子 Job</text>
      </g>
      <g class="nk-capgroup" data-cap-a="completing" data-cap-b="completed">
        <rect class="nk-chip" x="674" y="146" width="102" height="18" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="725" y="158.5" text-anchor="middle">全部子 Job 完成</text>
      </g>
      <g class="nk-capgroup" data-cap-a="active" data-cap-b="cancelling">
        <rect class="nk-chip" x="324" y="330" width="186" height="20" rx="4"/>
        <text class="nk-cap" x="417" y="343.5" text-anchor="middle">cancel() 或子协程未捕获异常</text>
      </g>
      <g class="nk-capgroup" data-cap-a="completing" data-cap-b="cancelling">
        <rect class="nk-chip" x="608" y="247" width="120" height="18" rx="4"/>
        <text class="nk-cap" x="668" y="259.5" text-anchor="middle">子协程未捕获异常</text>
      </g>
      <g class="nk-capgroup" data-cap-a="cancelling" data-cap-b="cancelled">
        <rect class="nk-chip" x="674" y="308" width="102" height="28" rx="4"/>
        <text class="nk-cap" x="725" y="320" text-anchor="middle">全部子 Job 结束</text>
        <text class="nk-cap" x="725" y="332" text-anchor="middle">并完成清理</text>
      </g>

      <g class="nk-node nk-node--solid" data-node="start" style="--i:0">
        <rect x="24" y="158" width="94" height="36" rx="18"/>
        <text class="nk-pill" x="71" y="180" text-anchor="middle">START</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="new" style="--i:1">
        <rect x="240" y="40" width="148" height="52" rx="10"/>
        <text class="nk-tag" x="314" y="60" text-anchor="middle">LAZY STATE</text>
        <text class="nk-label" x="314" y="77" text-anchor="middle">New</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="active" style="--i:2">
        <rect x="240" y="148" width="148" height="56" rx="10"/>
        <text class="nk-tag" x="314" y="168" text-anchor="middle">RUNNING</text>
        <text class="nk-label" x="314" y="187" text-anchor="middle">Active</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="completing" style="--i:3">
        <rect x="520" y="148" width="152" height="56" rx="10"/>
        <text class="nk-tag" x="596" y="168" text-anchor="middle">WAITING CHILDREN</text>
        <text class="nk-label" x="596" y="187" text-anchor="middle">Completing</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="completed" style="--i:4">
        <rect x="782" y="158" width="152" height="36" rx="18"/>
        <text class="nk-pill" x="858" y="180" text-anchor="middle">COMPLETED</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="cancelling" style="--i:4">
        <rect x="520" y="312" width="152" height="56" rx="10"/>
        <text class="nk-tag" x="596" y="332" text-anchor="middle">CLEANUP</text>
        <text class="nk-label" x="596" y="351" text-anchor="middle">Cancelling</text>
      </g>
      <g class="nk-node" data-node="cancelled" style="--i:5">
        <rect x="782" y="322" width="152" height="36" rx="18"/>
        <text class="nk-pill nk-pill--outline" x="858" y="344" text-anchor="middle">CANCELLED</text>
      </g>
    `,
  },

  {
    id: 'kotlin-job-vs-supervisor',
    fig: 'Fig. 02',
    title: '普通 Job 异常双向联动 vs SupervisorJob 失败隔离',
    meta: 'TB · CHILDCANCELLED() TRUE/FALSE 传播边界',
    width: 960,
    height: 458,
    ariaLabel: '普通 Job 与 SupervisorJob 异常传播对比：普通 Job 中子协程抛出 IOException 会连带取消父协程与兄弟协程并上报，SupervisorJob 则不向上取消而由失败子协程独立处理',
    body: `
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="30" y="22">NORMAL · 普通 JOB / COROUTINESCOPE（双向连坐取消）</text>
        <rect x="20" y="32" width="444" height="408" rx="14"/>
      </g>
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="506" y="22">SUPERVISOR · SUPERVISORJOB / SUPERVISORSCOPE（失败隔离）</text>
        <rect x="496" y="32" width="444" height="408" rx="14"/>
      </g>

      <!-- Left edges -->
      <path class="nk-edge nk-edge--accent" data-edge data-a="c2" data-b="p1" pathLength="1" style="--i:1" d="M 346 218 V 188 Q 346 180 338 180 H 250 Q 242 180 242 172 V 118" marker-end="url(#ar-clay)"/>
      <path class="nk-edge" data-edge data-a="p1" data-b="c1" pathLength="1" style="--i:2" d="M 218 114 V 172 Q 218 180 210 180 H 146 Q 138 180 138 188 V 214" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="p1" data-b="h1" pathLength="1" style="--i:3" d="M 102 86 H 52 Q 44 86 44 94 V 382 Q 44 390 52 390 H 116" marker-end="url(#ar-ink)"/>

      <!-- Right edges -->
      <path class="nk-edge nk-edge--dashed" data-edge data-a="s2" data-b="p2" style="--i:1" d="M 822 218 V 172 Q 822 164 814 164 H 726 Q 718 164 718 156 V 118" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="s2" data-b="h2" pathLength="1" style="--i:2" d="M 822 278 V 354" marker-end="url(#ar-clay)"/>

      <!-- Left chips -->
      <g class="nk-capgroup" data-cap-a="c2" data-cap-b="p1">
        <rect class="nk-chip" x="174" y="137" width="278" height="20" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="313" y="150.5" text-anchor="middle">1. childCancelled(IOException) → true</text>
      </g>
      <g class="nk-capgroup" data-cap-a="p1" data-cap-b="c1">
        <rect class="nk-chip" x="70" y="162" width="148" height="20" rx="4"/>
        <text class="nk-cap" x="144" y="175.5" text-anchor="middle">2. 取消自身及兄弟 A</text>
      </g>
      <g class="nk-capgroup" data-cap-a="p1" data-cap-b="h1">
        <rect class="nk-chip" x="58" y="308" width="248" height="20" rx="4"/>
        <text class="nk-cap" x="182" y="321.5" text-anchor="middle">3. 等 A/B 收尾后上抛或交根处理器</text>
      </g>

      <!-- Right chips -->
      <g class="nk-capgroup" data-cap-a="s2" data-cap-b="p2">
        <rect class="nk-chip" x="636" y="147" width="290" height="20" rx="4"/>
        <text class="nk-cap" x="781" y="160.5" text-anchor="middle">1. childCancelled() → false（不向上取消）</text>
      </g>
      <g class="nk-capgroup" data-cap-a="s2" data-cap-b="h2">
        <rect class="nk-chip" x="698" y="308" width="228" height="18" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="812" y="320.5" text-anchor="middle">2. 作为独立异常根自行处理</text>
      </g>

      <!-- Left nodes -->
      <g class="nk-node nk-node--slate" data-node="p1" style="--i:0">
        <rect x="102" y="58" width="260" height="56" rx="10"/>
        <text class="nk-tag" x="232" y="78" text-anchor="middle">PARENT SCOPE</text>
        <text class="nk-label" x="232" y="97" text-anchor="middle">父 Job (Active)</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="c1" style="--i:1">
        <rect x="64" y="218" width="166" height="60" rx="10"/>
        <text class="nk-tag" x="147" y="238" text-anchor="middle">SIBLING · 被连带取消</text>
        <text class="nk-label" x="147" y="258" text-anchor="middle">子协程 A：正常执行</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="c2" style="--i:1">
        <rect x="242" y="218" width="208" height="60" rx="10"/>
        <text class="nk-tag" x="346" y="238" text-anchor="middle">FAILURE SOURCE</text>
        <text class="nk-label" x="346" y="259" text-anchor="middle">子协程 B：抛 IOException</text>
      </g>
      <g class="nk-node" data-node="h1" style="--i:3">
        <rect x="120" y="360" width="248" height="56" rx="10"/>
        <text class="nk-tag" x="244" y="380" text-anchor="middle">ROOT HANDLER</text>
        <text class="nk-label" x="244" y="399" text-anchor="middle">调用方 / 根 CEH</text>
      </g>

      <!-- Right nodes -->
      <g class="nk-node nk-node--slate" data-node="p2" style="--i:0">
        <rect x="588" y="58" width="260" height="56" rx="10"/>
        <text class="nk-tag" x="718" y="78" text-anchor="middle">SUPERVISOR PARENT</text>
        <text class="nk-label" x="718" y="97" text-anchor="middle">SupervisorJob (Active)</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="s1" style="--i:1">
        <rect x="518" y="218" width="184" height="60" rx="10"/>
        <text class="nk-tag" x="610" y="238" text-anchor="middle">UNAFFECTED</text>
        <text class="nk-label" x="610" y="258" text-anchor="middle">子协程 A：继续运行</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="s2" style="--i:1">
        <rect x="718" y="218" width="208" height="60" rx="10"/>
        <text class="nk-tag" x="822" y="238" text-anchor="middle">ISOLATED FAILURE</text>
        <text class="nk-label" x="822" y="259" text-anchor="middle">子协程 B：抛 IOException</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="h2" style="--i:2">
        <rect x="650" y="358" width="270" height="58" rx="10"/>
        <text class="nk-tag" x="785" y="378" text-anchor="middle">CHILD OWN HANDLER</text>
        <text class="nk-label" x="785" y="398" text-anchor="middle">子协程 CEH 或 Deferred.await()</text>
      </g>
    `,
  },
]
