import type { InkflowSpec } from '../types'

export const ANDROID_DIAGRAMS: InkflowSpec[] = [
  {
    id: 'android-flow-pause-trap',
    fig: 'Fig. 01',
    title: 'launchWhenStarted 挂起陷阱与上游背压堆积',
    meta: 'LR · PAUSING DISPATCHER 后台泄漏链路',
    width: 960,
    height: 274,
    ariaLabel: 'launchWhenStarted 在 Activity 进入 ON_STOP 后仅暂停调度队列而不取消上游流，导致回调监听未注销与缓冲区持续堆积',
    body: `
      <path class="nk-edge" data-edge data-a="stop" data-b="lc" pathLength="1" style="--i:1" d="M 244 64 H 322" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="lc" data-b="pd" pathLength="1" style="--i:2" d="M 606 64 H 662" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="pd" data-b="queue" pathLength="1" style="--i:3" d="M 796 96 V 126 Q 796 134 788 134 H 164 Q 156 134 156 142 V 172" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="queue" data-b="up" pathLength="1" style="--i:4" d="M 288 208 H 322" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="up" data-b="leak" pathLength="1" style="--i:5" d="M 606 208 H 662" marker-end="url(#ar-clay)"/>

      <g class="nk-node nk-node--solid" data-node="stop" style="--i:0">
        <rect x="24" y="46" width="220" height="36" rx="18"/>
        <text class="nk-pill" x="134" y="68" text-anchor="middle">ACTIVITY · ON_STOP</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="lc" style="--i:1">
        <rect x="326" y="32" width="280" height="64" rx="10"/>
        <text class="nk-tag" x="466" y="54" text-anchor="middle">LIFECYCLE CONTROLLER</text>
        <text class="nk-label" x="466" y="75" text-anchor="middle">标记 DispatchQueue 为 paused</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="pd" style="--i:2">
        <rect x="666" y="32" width="270" height="64" rx="10"/>
        <text class="nk-tag" x="801" y="54" text-anchor="middle">PAUSING DISPATCHER</text>
        <text class="nk-label" x="801" y="75" text-anchor="middle">isDispatchNeeded 返回 true</text>
      </g>

      <g class="nk-node nk-node--ghost" data-node="queue" style="--i:3">
        <rect x="24" y="176" width="264" height="64" rx="10"/>
        <text class="nk-tag" x="156" y="198" text-anchor="middle">DOWNSTREAM SUSPENDED</text>
        <text class="nk-label" x="156" y="219" text-anchor="middle">collect 恢复回调压入队列等待</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="up" style="--i:4">
        <rect x="326" y="176" width="280" height="64" rx="10"/>
        <text class="nk-tag" x="466" y="198" text-anchor="middle">UPSTREAM STILL ACTIVE</text>
        <text class="nk-label" x="466" y="219" text-anchor="middle">callbackFlow / channelFlow 未取消</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="leak" style="--i:5">
        <rect x="666" y="176" width="270" height="64" rx="10"/>
        <text class="nk-tag" x="801" y="198" text-anchor="middle">RESOURCE &amp; BUFFER RISK</text>
        <text class="nk-label" x="801" y="219" text-anchor="middle">监听未注销 · 缓冲区持续堆积</text>
      </g>
    `,
  },

  {
    id: 'android-flow-while-subscribed',
    fig: 'Fig. 02',
    title: 'WhileSubscribed(5000) 旋转防抖与后台资源释放时序',
    meta: 'SEQUENCE · 屏幕旋转保活 VS 退后台 5S 回收',
    width: 960,
    height: 554,
    ariaLabel: 'WhileSubscribed(5000) 时序交互：旋转重建在 5000ms 内重连保持上游不断开，退到后台超过 5000ms 自动取消上游流释放资源',
    body: `
      <line class="nk-note-wire" x1="164" y1="74" x2="164" y2="532"/>
      <line class="nk-note-wire" x1="480" y1="74" x2="480" y2="532"/>
      <line class="nk-note-wire" x1="796" y1="74" x2="796" y2="532"/>

      <g class="nk-cluster">
        <text class="nk-cluster-label" x="38" y="194">SCENARIO A · 屏幕旋转 / 配置变更（耗时约 200ms）</text>
        <rect x="28" y="204" width="904" height="162" rx="14"/>
      </g>
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="38" y="394">SCENARIO B · 用户按 HOME 退到后台（&gt; 5000ms）</text>
        <rect x="28" y="404" width="904" height="132" rx="14"/>
      </g>

      <path class="nk-edge" data-edge data-a="ui" data-b="ws" pathLength="1" style="--i:1" d="M 164 114 H 474" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="ws" data-b="up" pathLength="1" style="--i:2" d="M 480 152 H 790" marker-end="url(#ar-ink)"/>

      <path class="nk-edge" data-edge data-a="ui" data-b="ws" pathLength="1" style="--i:3" d="M 164 236 H 474" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--dashed" data-edge data-a="ws" data-b="ws" style="--i:4" d="M 480 258 H 532 Q 540 258 540 266 V 274 Q 540 282 532 282 H 486" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="ui" data-b="ws" pathLength="1" style="--i:5" d="M 164 312 H 474" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--dashed" data-edge data-a="ws" data-b="ws" style="--i:6" d="M 480 330 H 532 Q 540 330 540 338 V 346 Q 540 354 532 354 H 486" marker-end="url(#ar-ink)"/>

      <path class="nk-edge" data-edge data-a="ui" data-b="ws" pathLength="1" style="--i:7" d="M 164 436 H 474" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--dashed" data-edge data-a="ws" data-b="ws" style="--i:8" d="M 480 458 H 532 Q 540 458 540 466 V 474 Q 540 482 532 482 H 486" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="ws" data-b="up" pathLength="1" style="--i:9" d="M 480 512 H 790" marker-end="url(#ar-clay)"/>

      <g class="nk-capgroup" data-cap-a="ui" data-cap-b="ws">
        <rect class="nk-chip" x="206" y="92" width="232" height="18" rx="4"/>
        <text class="nk-cap" x="322" y="104.5" text-anchor="middle">ON_START 开始 collect (0 → 1)</text>
      </g>
      <g class="nk-capgroup" data-cap-a="ws" data-cap-b="up">
        <rect class="nk-chip" x="556" y="130" width="164" height="18" rx="4"/>
        <text class="nk-cap nk-cap--olive" x="638" y="142.5" text-anchor="middle">启动上游收集协程</text>
      </g>

      <g class="nk-capgroup" data-cap-a="ui" data-cap-b="ws">
        <rect class="nk-chip" x="208" y="214" width="228" height="18" rx="4"/>
        <text class="nk-cap" x="322" y="226.5" text-anchor="middle">ON_STOP 取消 collect (1 → 0)</text>
      </g>
      <g class="nk-capgroup" data-cap-a="ws" data-cap-b="ws">
        <rect class="nk-chip" x="548" y="261" width="256" height="18" rx="4"/>
        <text class="nk-cap" x="676" y="273.5" text-anchor="middle">启动 5000ms 延迟计时器，暂不取消上游</text>
      </g>
      <g class="nk-capgroup" data-cap-a="ui" data-cap-b="ws">
        <rect class="nk-chip" x="190" y="290" width="264" height="18" rx="4"/>
        <text class="nk-cap nk-cap--olive" x="322" y="302.5" text-anchor="middle">新实例 ON_START 重新 collect (0 → 1)</text>
      </g>
      <g class="nk-capgroup" data-cap-a="ws" data-cap-b="ws">
        <rect class="nk-chip" x="548" y="333" width="260" height="18" rx="4"/>
        <text class="nk-cap nk-cap--olive" x="678" y="345.5" text-anchor="middle">取消 5000ms 计时器，保持上游不断开</text>
      </g>

      <g class="nk-capgroup" data-cap-a="ui" data-cap-b="ws">
        <rect class="nk-chip" x="208" y="414" width="228" height="18" rx="4"/>
        <text class="nk-cap" x="322" y="426.5" text-anchor="middle">ON_STOP 取消 collect (1 → 0)</text>
      </g>
      <g class="nk-capgroup" data-cap-a="ws" data-cap-b="ws">
        <rect class="nk-chip" x="548" y="461" width="204" height="18" rx="4"/>
        <text class="nk-cap" x="650" y="473.5" text-anchor="middle">5000ms 到期，count 仍为 0</text>
      </g>
      <g class="nk-capgroup" data-cap-a="ws" data-cap-b="up">
        <rect class="nk-chip" x="536" y="490" width="204" height="18" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="638" y="502.5" text-anchor="middle">取消上游流，释放监听与资源</text>
      </g>

      <g class="nk-node nk-node--solid" data-node="ui" style="--i:0">
        <rect x="64" y="18" width="200" height="56" rx="10"/>
        <text class="nk-tag" x="164" y="38" text-anchor="middle">UI COLLECTOR</text>
        <text class="nk-label" x="164" y="57" text-anchor="middle">Activity / Fragment</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="ws" style="--i:1">
        <rect x="372" y="18" width="216" height="56" rx="10"/>
        <text class="nk-tag" x="480" y="38" text-anchor="middle">SHARING STARTED</text>
        <text class="nk-label" x="480" y="57" text-anchor="middle">WhileSubscribed(5000)</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="up" style="--i:2">
        <rect x="688" y="18" width="216" height="56" rx="10"/>
        <text class="nk-tag" x="796" y="38" text-anchor="middle">UPSTREAM COLD FLOW</text>
        <text class="nk-label" x="796" y="57" text-anchor="middle">上游冷流（Room / Repo）</text>
      </g>
    `,
  },

  {
    id: 'compose-snapshot-pipeline',
    fig: 'Fig. 01',
    title: 'Compose Snapshot 状态写入到 VSYNC 局部重组链路',
    meta: 'LR · WRITE OBSERVER → APPLY OBSERVER → RECOMPOSER',
    width: 960,
    height: 274,
    ariaLabel: 'Compose Snapshot 机制：修改 MutableState 写入新 StateRecord 并触发 writeObserver，提交通知到 GlobalSnapshot 的 applyObserver，Recomposer 标脏对应 RecomposeScope 并在下一 VSYNC 局部重组',
    body: `
      <path class="nk-edge" data-edge data-a="write" data-b="rec" pathLength="1" style="--i:1" d="M 264 64 H 316" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="rec" data-b="notify" pathLength="1" style="--i:2" d="M 608 64 H 656" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="notify" data-b="global" pathLength="1" style="--i:3" d="M 798 96 V 126 Q 798 134 790 134 H 168 Q 160 134 160 142 V 172" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="global" data-b="invalid" pathLength="1" style="--i:4" d="M 294 208 H 324" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="invalid" data-b="vsync" pathLength="1" style="--i:5" d="M 622 208 H 656" marker-end="url(#ar-clay)"/>

      <g class="nk-node nk-node--solid" data-node="write" style="--i:0">
        <rect x="24" y="46" width="240" height="36" rx="18"/>
        <text class="nk-pill" x="144" y="68" text-anchor="middle">修改 MUTABLESTATE.VALUE</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="rec" style="--i:1">
        <rect x="320" y="32" width="288" height="64" rx="10"/>
        <text class="nk-tag" x="464" y="54" text-anchor="middle">CURRENT SNAPSHOT</text>
        <text class="nk-label" x="464" y="75" text-anchor="middle">写入新 StateRecord · writeObserver</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="notify" style="--i:2">
        <rect x="660" y="32" width="276" height="64" rx="10"/>
        <text class="nk-tag" x="798" y="54" text-anchor="middle">APPLY NOTIFICATION</text>
        <text class="nk-label" x="798" y="75" text-anchor="middle">sendApplyNotifications / apply()</text>
      </g>

      <g class="nk-node nk-node--olive" data-node="global" style="--i:3">
        <rect x="24" y="176" width="270" height="64" rx="10"/>
        <text class="nk-tag" x="159" y="198" text-anchor="middle">GLOBAL SNAPSHOT</text>
        <text class="nk-label" x="159" y="219" text-anchor="middle">触发已注册的 applyObserver</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="invalid" style="--i:4">
        <rect x="328" y="176" width="294" height="64" rx="10"/>
        <text class="nk-tag" x="475" y="198" text-anchor="middle">RECOMPOSER INVALIDATION</text>
        <text class="nk-label" x="475" y="219" text-anchor="middle">标记对应 RecomposeScope 为 invalid</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="vsync" style="--i:5">
        <rect x="660" y="176" width="276" height="64" rx="10"/>
        <text class="nk-tag" x="798" y="198" text-anchor="middle">NEXT VSYNC FRAME</text>
        <text class="nk-label" x="798" y="219" text-anchor="middle">到来时执行精确局部重组</text>
      </g>
    `,
  },

  {
    id: 'compose-recompose-scope-sink',
    fig: 'Fig. 02',
    title: '内联容器重组扩大陷阱 vs 作用域下沉优化',
    meta: 'TB · INLINE COLUMN 对比独立 RECOMPOSESCOPE',
    width: 960,
    height: 454,
    ariaLabel: 'Compose 重组作用域对比：左侧在 inline Column 中直接读 State 导致整页重组，右侧封装非 inline 组件下沉读取点实现精准局部重组',
    body: `
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="30" y="22">WRONG · 内联容器陷阱：直接读取 STATE（牵连整页重组）</text>
        <rect x="20" y="32" width="444" height="404" rx="14"/>
      </g>
      <g class="nk-cluster">
        <text class="nk-cluster-label" x="506" y="22">RIGHT · 作用域下沉：封装独立非 INLINE 组件</text>
        <rect x="496" y="32" width="444" height="404" rx="14"/>
      </g>

      <!-- Left edges -->
      <path class="nk-edge" data-edge data-a="s1" data-b="c1" pathLength="1" style="--i:1" d="M 242 108 V 140" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="c1" data-b="h1" pathLength="1" style="--i:2" d="M 242 196 V 220 Q 242 228 234 228 H 104 Q 96 228 96 236 V 262" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="c1" data-b="t1" pathLength="1" style="--i:2" d="M 242 196 V 262" marker-end="url(#ar-clay)"/>
      <path class="nk-edge" data-edge data-a="c1" data-b="b1" pathLength="1" style="--i:2" d="M 242 196 V 220 Q 242 228 250 228 H 380 Q 388 228 388 236 V 262" marker-end="url(#ar-ink)"/>

      <!-- Right edges -->
      <path class="nk-edge" data-edge data-a="s2" data-b="c2" pathLength="1" style="--i:1" d="M 718 108 V 140" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="c2" data-b="h2" pathLength="1" style="--i:2" d="M 718 196 V 220 Q 718 228 710 228 H 580 Q 572 228 572 236 V 262" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="c2" data-b="p2" pathLength="1" style="--i:2" d="M 718 196 V 262" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="c2" data-b="b2" pathLength="1" style="--i:2" d="M 718 196 V 220 Q 718 228 726 228 H 856 Q 864 228 864 236 V 262" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="p2" data-b="t2" pathLength="1" style="--i:3" d="M 718 326 V 360" marker-end="url(#ar-clay)"/>

      <!-- Left nodes -->
      <g class="nk-node nk-node--slate" data-node="s1" style="--i:0">
        <rect x="92" y="52" width="300" height="56" rx="10"/>
        <text class="nk-tag" x="242" y="72" text-anchor="middle">RECOMPOSESCOPE · 标脏扩大至此</text>
        <text class="nk-label" x="242" y="91" text-anchor="middle">ProfileScreen</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="c1" style="--i:1">
        <rect x="112" y="144" width="260" height="52" rx="10"/>
        <text class="nk-tag" x="242" y="164" text-anchor="middle">无独立 SCOPE</text>
        <text class="nk-label" x="242" y="181" text-anchor="middle">inline Column</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="h1" style="--i:2">
        <rect x="34" y="266" width="124" height="56" rx="10"/>
        <text class="nk-tag" x="96" y="286" text-anchor="middle">被迫重执行</text>
        <text class="nk-label" x="96" y="305" text-anchor="middle">AvatarHeader</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="t1" style="--i:2">
        <rect x="172" y="266" width="140" height="56" rx="10"/>
        <text class="nk-tag" x="242" y="286" text-anchor="middle">直接读 STATE</text>
        <text class="nk-label" x="242" y="305" text-anchor="middle">Text(progress)</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="b1" style="--i:2">
        <rect x="326" y="266" width="124" height="56" rx="10"/>
        <text class="nk-tag" x="388" y="286" text-anchor="middle">被迫重执行</text>
        <text class="nk-label" x="388" y="305" text-anchor="middle">ArticleList</text>
      </g>
      <text class="nk-note" x="242" y="392" text-anchor="middle">inline 函数不产生独立作用域，读状态直接订阅到外层</text>

      <!-- Right nodes -->
      <g class="nk-node nk-node--slate" data-node="s2" style="--i:0">
        <rect x="568" y="52" width="300" height="56" rx="10"/>
        <text class="nk-tag" x="718" y="72" text-anchor="middle">RECOMPOSESCOPE · 保持跳过</text>
        <text class="nk-label" x="718" y="91" text-anchor="middle">ProfileScreen</text>
      </g>
      <g class="nk-node" data-node="c2" style="--i:1">
        <rect x="588" y="144" width="260" height="52" rx="10"/>
        <text class="nk-tag" x="718" y="164" text-anchor="middle">仅传 LAMBDA</text>
        <text class="nk-label" x="718" y="181" text-anchor="middle">inline Column</text>
      </g>
      <g class="nk-node" data-node="h2" style="--i:2">
        <rect x="510" y="266" width="124" height="56" rx="10"/>
        <text class="nk-tag" x="572" y="286" text-anchor="middle">SKIPPED</text>
        <text class="nk-label" x="572" y="305" text-anchor="middle">AvatarHeader</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="p2" style="--i:2">
        <rect x="646" y="266" width="144" height="60" rx="10"/>
        <text class="nk-tag" x="718" y="286" text-anchor="middle">独立 SCOPE</text>
        <text class="nk-label" x="718" y="306" text-anchor="middle">ProgressBadge</text>
      </g>
      <g class="nk-node" data-node="b2" style="--i:2">
        <rect x="802" y="266" width="124" height="56" rx="10"/>
        <text class="nk-tag" x="864" y="286" text-anchor="middle">SKIPPED</text>
        <text class="nk-label" x="864" y="305" text-anchor="middle">ArticleList</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="t2" style="--i:3">
        <rect x="598" y="364" width="240" height="54" rx="10"/>
        <text class="nk-tag" x="718" y="384" text-anchor="middle">仅在此处读取 STATE</text>
        <text class="nk-label" x="718" y="403" text-anchor="middle">Text(...) 局部最小重组</text>
      </g>
    `,
  },

  {
    id: 'android-predictive-back',
    fig: 'Fig. 01',
    title: 'OnBackPressedDispatcher 动态注册与预测性返回路由',
    meta: 'TB · HASENABLEDCALLBACKS() → 系统接管 VS 应用拦截',
    width: 960,
    height: 472,
    ariaLabel: 'Predictive Back 路由机制：回调变更触发 hasEnabledCallbacks 计算，按 true/false 动态向 Window OnBackInvokedDispatcher 注册或注销并决定侧滑归属',
    body: `
      <path class="nk-edge" data-edge data-a="change" data-b="calc" pathLength="1" style="--i:1" d="M 480 56 V 88" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="calc" data-b="has" pathLength="1" style="--i:2" d="M 480 148 V 178" marker-end="url(#ar-ink)"/>

      <path class="nk-edge nk-edge--accent" data-edge data-a="has" data-b="reg" pathLength="1" style="--i:3" d="M 382 224 H 242 Q 234 224 234 232 V 290" marker-end="url(#ar-clay)"/>
      <path class="nk-edge" data-edge data-a="has" data-b="unreg" pathLength="1" style="--i:3" d="M 578 224 H 718 Q 726 224 726 232 V 290" marker-end="url(#ar-ink)"/>

      <path class="nk-edge nk-edge--accent" data-edge data-a="reg" data-b="app" pathLength="1" style="--i:4" d="M 234 358 V 392" marker-end="url(#ar-clay)"/>
      <path class="nk-edge" data-edge data-a="unreg" data-b="sys" pathLength="1" style="--i:4" d="M 726 358 V 392" marker-end="url(#ar-ink)"/>

      <g class="nk-capgroup" data-cap-a="has" data-cap-b="reg">
        <rect class="nk-chip" x="128" y="215" width="212" height="18" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="234" y="227.5" text-anchor="middle">true（尚未向系统注册）</text>
      </g>
      <g class="nk-capgroup" data-cap-a="has" data-cap-b="unreg">
        <rect class="nk-chip" x="620" y="215" width="212" height="18" rx="4"/>
        <text class="nk-cap" x="726" y="227.5" text-anchor="middle">false（此前已向系统注册）</text>
      </g>

      <g class="nk-node nk-node--solid" data-node="change" style="--i:0">
        <rect x="300" y="20" width="360" height="36" rx="18"/>
        <text class="nk-pill" x="480" y="42" text-anchor="middle">新增 / 移除回调 或 切换 ISENABLED</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="calc" style="--i:1">
        <rect x="256" y="92" width="448" height="56" rx="10"/>
        <text class="nk-tag" x="480" y="112" text-anchor="middle">DISPATCHER STATE SYNC</text>
        <text class="nk-label" x="480" y="132" text-anchor="middle">OnBackPressedDispatcher 计算 hasEnabledCallbacks()</text>
      </g>
      <g class="nk-node" data-node="has" style="--i:2">
        <polygon points="480,182 578,224 480,266 382,224"/>
        <text class="nk-label" x="480" y="228.5" text-anchor="middle">存在 enabled 回调?</text>
      </g>

      <g class="nk-node nk-node--olive" data-node="reg" style="--i:3">
        <rect x="44" y="294" width="380" height="64" rx="10"/>
        <text class="nk-tag" x="234" y="316" text-anchor="middle">REGISTER · PRIORITY_DEFAULT</text>
        <text class="nk-label" x="234" y="337" text-anchor="middle">向 Window OnBackInvokedDispatcher 注册回调</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="app" style="--i:4">
        <rect x="44" y="396" width="380" height="58" rx="10"/>
        <text class="nk-tag" x="234" y="416" text-anchor="middle">APP HANDLED</text>
        <text class="nk-label" x="234" y="436" text-anchor="middle">侧滑走应用内 OnBackPressedCallback 进度拦截</text>
      </g>

      <g class="nk-node nk-node--ghost" data-node="unreg" style="--i:3">
        <rect x="536" y="294" width="380" height="64" rx="10"/>
        <text class="nk-tag" x="726" y="316" text-anchor="middle">UNREGISTER</text>
        <text class="nk-label" x="726" y="337" text-anchor="middle">从 Window OnBackInvokedDispatcher 注销回调</text>
      </g>
      <g class="nk-node nk-node--ghost" data-node="sys" style="--i:4">
        <rect x="536" y="396" width="380" height="58" rx="10"/>
        <text class="nk-tag" x="726" y="416" text-anchor="middle">SYSTEM PREVIEW</text>
        <text class="nk-label" x="726" y="436" text-anchor="middle">系统直接播放回桌面 / 跨 Activity 预览动画</text>
      </g>
    `,
  },

  {
    id: 'android-r8-pipeline',
    fig: 'Fig. 01',
    title: 'R8 全模式编译优化四阶段流水线',
    meta: 'LR · SHRINK → OPTIMIZE → OBFUSCATE → D8 DEX',
    width: 960,
    height: 274,
    ariaLabel: 'R8 编译流水线：输入 class 与规则文件，依次经过 Tree Shaking 可达性裁剪、全程序优化、标识符混淆与 D8 脱糖，输出 classes.dex 与诊断报告',
    body: `
      <path class="nk-edge" data-edge data-a="in" data-b="shake" pathLength="1" style="--i:1" d="M 332 64 H 366" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="shake" data-b="opt" pathLength="1" style="--i:2" d="M 606 64 H 646" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="opt" data-b="obf" pathLength="1" style="--i:3" d="M 792 96 V 126 Q 792 134 784 134 H 184 Q 176 134 176 142 V 172" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="obf" data-b="d8" pathLength="1" style="--i:4" d="M 332 208 H 366" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="d8" data-b="out" pathLength="1" style="--i:5" d="M 606 208 H 646" marker-end="url(#ar-clay)"/>

      <g class="nk-node nk-node--solid" data-node="in" style="--i:0">
        <rect x="18" y="32" width="314" height="64" rx="10"/>
        <text class="nk-tag" x="175" y="54" text-anchor="middle">INPUT ARTIFACTS</text>
        <text class="nk-label" x="175" y="75" text-anchor="middle">.class + aapt_rules + consumerRules</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="shake" style="--i:1">
        <rect x="370" y="32" width="236" height="64" rx="10"/>
        <text class="nk-tag" x="488" y="54" text-anchor="middle">STAGE 01 · SHRINK</text>
        <text class="nk-label" x="488" y="75" text-anchor="middle">Tree Shaking 可达性裁剪</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="opt" style="--i:2">
        <rect x="650" y="32" width="286" height="64" rx="10"/>
        <text class="nk-tag" x="793" y="54" text-anchor="middle">STAGE 02 · OPTIMIZE</text>
        <text class="nk-label" x="793" y="75" text-anchor="middle">全程序优化：内联 / 类合并 / 去虚拟化</text>
      </g>

      <g class="nk-node nk-node--olive" data-node="obf" style="--i:3">
        <rect x="18" y="176" width="314" height="64" rx="10"/>
        <text class="nk-tag" x="175" y="198" text-anchor="middle">STAGE 03 · OBFUSCATE</text>
        <text class="nk-label" x="175" y="219" text-anchor="middle">标识符混淆 + 生成 mapping.txt</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="d8" style="--i:4">
        <rect x="370" y="176" width="236" height="64" rx="10"/>
        <text class="nk-tag" x="488" y="198" text-anchor="middle">STAGE 04 · DEX</text>
        <text class="nk-label" x="488" y="219" text-anchor="middle">D8 脱糖与字节码生成</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="out" style="--i:5">
        <rect x="650" y="176" width="286" height="64" rx="10"/>
        <text class="nk-tag" x="793" y="198" text-anchor="middle">OUTPUT</text>
        <text class="nk-label" x="793" y="219" text-anchor="middle">classes.dex + 诊断报告</text>
      </g>
    `,
  },

  {
    id: 'android-window-insets-dispatch',
    fig: 'Fig. 01',
    title: 'WindowInsets 视图树分发与 API 30 语义分界',
    meta: 'TB · CONSUMED 截断（API ≤ 29）VS 独立副本（API ≥ 30）',
    width: 960,
    height: 556,
    ariaLabel: 'WindowInsets 分发链路：ViewRootImpl 经 DecorView 到 Root ViewGroup，TopToolbar 返回 CONSUMED 时 API 29 及以下截断兄弟分发，API 30 及以上各子视图独立收到原始副本',
    body: `
      <path class="nk-edge" data-edge data-a="vri" data-b="decor" pathLength="1" style="--i:1" d="M 480 56 V 84" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="decor" data-b="root" pathLength="1" style="--i:2" d="M 480 136 V 164" marker-end="url(#ar-ink)"/>

      <path class="nk-edge" data-edge data-a="root" data-b="top" pathLength="1" style="--i:3" d="M 480 220 V 236 Q 480 244 472 244 H 282 Q 274 244 274 252 V 270" marker-end="url(#ar-ink)"/>
      <path class="nk-edge" data-edge data-a="root" data-b="bot" pathLength="1" style="--i:3" d="M 480 220 V 236 Q 480 244 488 244 H 678 Q 686 244 686 252 V 270" marker-end="url(#ar-ink)"/>

      <path class="nk-edge" data-edge data-a="top" data-b="api" pathLength="1" style="--i:4" d="M 274 330 V 350 Q 274 358 282 358 H 472 Q 480 358 480 366 V 376" marker-end="url(#ar-ink)"/>

      <path class="nk-edge" data-edge data-a="api" data-b="drop" pathLength="1" style="--i:5" d="M 392 422 H 236 Q 228 422 228 430 V 474" marker-end="url(#ar-ink)"/>
      <path class="nk-edge nk-edge--accent" data-edge data-a="api" data-b="ok" pathLength="1" style="--i:5" d="M 568 422 H 724 Q 732 422 732 430 V 474" marker-end="url(#ar-clay)"/>

      <g class="nk-capgroup" data-cap-a="top" data-cap-b="api">
        <rect class="nk-chip" x="314" y="349" width="128" height="18" rx="4"/>
        <text class="nk-cap" x="378" y="361.5" text-anchor="middle">返回 CONSUMED</text>
      </g>
      <g class="nk-capgroup" data-cap-a="api" data-cap-b="drop">
        <rect class="nk-chip" x="108" y="413" width="224" height="18" rx="4"/>
        <text class="nk-cap" x="220" y="425.5" text-anchor="middle">API ≤ 29：停止向后续兄弟分发</text>
      </g>
      <g class="nk-capgroup" data-cap-a="api" data-cap-b="ok">
        <rect class="nk-chip" x="628" y="413" width="224" height="18" rx="4"/>
        <text class="nk-cap nk-cap--clay" x="740" y="425.5" text-anchor="middle">API ≥ 30：各子视图独立接收副本</text>
      </g>

      <g class="nk-node nk-node--solid" data-node="vri" style="--i:0">
        <rect x="330" y="20" width="300" height="36" rx="18"/>
        <text class="nk-pill" x="480" y="42" text-anchor="middle">VIEWROOTIMPL.DISPATCHAPPLYINSETS</text>
      </g>
      <g class="nk-node" data-node="decor" style="--i:1">
        <rect x="310" y="88" width="340" height="48" rx="10"/>
        <text class="nk-label" x="480" y="116.5" text-anchor="middle">DecorView.dispatchApplyWindowInsets</text>
      </g>
      <g class="nk-node nk-node--slate" data-node="root" style="--i:2">
        <rect x="356" y="168" width="248" height="52" rx="10"/>
        <text class="nk-tag" x="480" y="188" text-anchor="middle">CONTAINER</text>
        <text class="nk-label" x="480" y="205" text-anchor="middle">Root ViewGroup</text>
      </g>

      <g class="nk-node nk-node--olive" data-node="top" style="--i:3">
        <rect x="134" y="274" width="280" height="56" rx="10"/>
        <text class="nk-tag" x="274" y="294" text-anchor="middle">CHILD VIEW A</text>
        <text class="nk-label" x="274" y="313" text-anchor="middle">子视图 A：TopToolbar</text>
      </g>
      <g class="nk-node nk-node--olive" data-node="bot" style="--i:3">
        <rect x="536" y="274" width="300" height="56" rx="10"/>
        <text class="nk-tag" x="686" y="294" text-anchor="middle">CHILD VIEW B</text>
        <text class="nk-label" x="686" y="313" text-anchor="middle">BottomBar / FragmentContainer</text>
      </g>

      <g class="nk-node" data-node="api" style="--i:4">
        <polygon points="480,380 568,422 480,464 392,422"/>
        <text class="nk-label" x="480" y="426.5" text-anchor="middle">系统版本分界</text>
      </g>

      <g class="nk-node nk-node--ghost" data-node="drop" style="--i:5">
        <rect x="64" y="478" width="328" height="58" rx="10"/>
        <text class="nk-tag" x="228" y="498" text-anchor="middle">LEGACY TRUNCATION</text>
        <text class="nk-label" x="228" y="518" text-anchor="middle">子视图 B 收不到 WindowInsets</text>
      </g>
      <g class="nk-node nk-node--accent" data-node="ok" style="--i:5">
        <rect x="568" y="478" width="328" height="58" rx="10"/>
        <text class="nk-tag" x="732" y="498" text-anchor="middle">INDEPENDENT COPY</text>
        <text class="nk-label" x="732" y="518" text-anchor="middle">子视图 B 正常收到原始 WindowInsets</text>
      </g>
    `,
  },
]
