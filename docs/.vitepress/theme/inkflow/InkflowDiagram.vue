<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData } from 'vitepress'
import { getInkflowDiagram } from './registry'
import { copyInkflowPng, downloadInkflowPng } from './exportImage'
import type { InkflowTheme } from './types'

const props = defineProps<{
  id: string
}>()

const { isDark } = useData()

const spec = computed(() => getInkflowDiagram(props.id))
const manualTheme = ref<InkflowTheme | null>(null)
const activeTheme = computed<InkflowTheme>(() => manualTheme.value ?? (isDark.value ? 'night' : 'paper'))

watch(isDark, () => {
  manualTheme.value = null
})

// 每个图表实例使用独立 marker ID，防止同页多图分别切换 Paper / Night 时箭头颜色冲突
const uid = computed(() => `ik-${props.id.replace(/[^a-zA-Z0-9_-]/g, '')}`)
const arInkId = computed(() => `ar-ink-${uid.value}`)
const arClayId = computed(() => `ar-clay-${uid.value}`)

const scopedBody = computed(() => {
  if (!spec.value) return ''
  return spec.value.body
    .replace(/url\(#ar-ink\)/g, `url(#${arInkId.value})`)
    .replace(/url\(#ar-clay\)/g, `url(#${arClayId.value})`)
})

const plateRef = ref<HTMLElement | null>(null)
const svgRef = ref<SVGSVGElement | null>(null)
const armed = ref(false)
const revealed = ref(false)
const exporting = ref(false)
const toast = ref('')
let toastTimer = 0

// 右键菜单状态
const menuOpen = ref(false)
const menuX = ref(0)
const menuY = ref(0)
const menuRef = ref<HTMLElement | null>(null)

// 全屏放大灯箱状态（支持滚轮缩放 + 拖拽平移 + 页面滚锁）
const MODAL_MIN_ZOOM = 0.6
const MODAL_MAX_ZOOM = 3
const modalOpen = ref(false)
const modalZoom = ref(1)
const modalPanX = ref(0)
const modalPanY = ref(0)
const modalDragging = ref(false)
const modalDragStart = { x: 0, y: 0, px: 0, py: 0 }
let modalDragMoved = false
const modalCanvasRef = ref<HTMLElement | null>(null)
const modalSvgRef = ref<SVGSVGElement | null>(null)
const modalArInkId = computed(() => `ar-ink-${uid.value}-m`)
const modalArClayId = computed(() => `ar-clay-${uid.value}-m`)
const modalScopedBody = computed(() => {
  if (!spec.value) return ''
  return spec.value.body
    .replace(/url\(#ar-ink\)/g, `url(#${modalArInkId.value})`)
    .replace(/url\(#ar-clay\)/g, `url(#${modalArClayId.value})`)
})

let prevHtmlOverflow = ''
let prevHtmlOverscroll = ''
let prevBodyOverflow = ''
let prevBodyPaddingRight = ''
let prevFocusedEl: HTMLElement | null = null
const dialogRef = ref<HTMLElement | null>(null)

function lockPageScroll(locked: boolean): void {
  if (typeof document === 'undefined') return
  const html = document.documentElement
  const body = document.body
  if (locked) {
    const scrollbarW = window.innerWidth - html.clientWidth
    prevHtmlOverflow = html.style.overflow
    prevHtmlOverscroll = html.style.overscrollBehavior
    prevBodyOverflow = body.style.overflow
    prevBodyPaddingRight = body.style.paddingRight
    html.style.overflow = 'hidden'
    html.style.overscrollBehavior = 'none'
    body.style.overflow = 'hidden'
    if (scrollbarW > 0) body.style.paddingRight = `${scrollbarW}px`
  } else {
    html.style.overflow = prevHtmlOverflow
    html.style.overscrollBehavior = prevHtmlOverscroll
    body.style.overflow = prevBodyOverflow
    body.style.paddingRight = prevBodyPaddingRight
  }
}

function resetModalView(): void {
  modalZoom.value = 1
  modalPanX.value = 0
  modalPanY.value = 0
}

function clampModalPan(): void {
  const box = modalCanvasRef.value
  if (!box) return
  const maxX = Math.max(120, box.clientWidth * modalZoom.value * 0.55)
  const maxY = Math.max(100, box.clientHeight * modalZoom.value * 0.55)
  modalPanX.value = Math.min(maxX, Math.max(-maxX, modalPanX.value))
  modalPanY.value = Math.min(maxY, Math.max(-maxY, modalPanY.value))
}

function setModalZoom(next: number, clientX?: number, clientY?: number): void {
  const clamped = Math.min(MODAL_MAX_ZOOM, Math.max(MODAL_MIN_ZOOM, Math.round(next * 100) / 100))
  const box = modalCanvasRef.value
  if (box && clientX !== undefined && clientY !== undefined) {
    const rect = box.getBoundingClientRect()
    const cx = clientX - (rect.left + rect.width / 2)
    const cy = clientY - (rect.top + rect.height / 2)
    const ratio = clamped / modalZoom.value
    modalPanX.value = cx - (cx - modalPanX.value) * ratio
    modalPanY.value = cy - (cy - modalPanY.value) * ratio
  }
  modalZoom.value = clamped
  clampModalPan()
}

function openModal(): void {
  menuOpen.value = false
  prevFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null
  resetModalView()
  modalOpen.value = true
  lockPageScroll(true)
  nextTick(() => {
    dialogRef.value?.focus({ preventScroll: true })
  })
}

function closeModal(): void {
  if (!modalOpen.value) return
  modalOpen.value = false
  menuOpen.value = false
  modalDragging.value = false
  modalLockedNodeId = null
  clearModalHighlight()
  resetModalView()
  lockPageScroll(false)
  prevFocusedEl?.focus({ preventScroll: true })
  prevFocusedEl = null
}

function onBackdropInteract(): void {
  if (menuOpen.value) menuOpen.value = false
}

function onDialogPointerDown(): void {
  if (menuOpen.value) menuOpen.value = false
}

function handleMenuResetView(): void {
  menuOpen.value = false
  resetModalView()
}

function stepModalZoom(delta: number): void {
  setModalZoom(modalZoom.value + delta)
}

function onModalWheel(event: WheelEvent): void {
  event.preventDefault()
  event.stopPropagation()
  const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
  setModalZoom(modalZoom.value * factor, event.clientX, event.clientY)
}

function onModalPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  if (menuOpen.value) {
    menuOpen.value = false
    modalDragMoved = true
    return
  }
  modalDragging.value = true
  modalDragMoved = false
  modalDragStart.x = event.clientX
  modalDragStart.y = event.clientY
  modalDragStart.px = modalPanX.value
  modalDragStart.py = modalPanY.value
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function onModalPointerMove(event: PointerEvent): void {
  if (!modalDragging.value) return
  const dx = event.clientX - modalDragStart.x
  const dy = event.clientY - modalDragStart.y
  if (Math.abs(dx) + Math.abs(dy) > 4) modalDragMoved = true
  modalPanX.value = modalDragStart.px + dx
  modalPanY.value = modalDragStart.py + dy
  clampModalPan()
}

function onModalPointerUp(): void {
  modalDragging.value = false
}

let modalLockedNodeId: string | null = null
let modalHoverId: string | null = null
const modalLitEls = new Set<Element>()
const modalSavedMarkers = new Map<Element, string | null>()

function clearModalHighlight(): void {
  modalHoverId = null
  const chart = modalSvgRef.value
  if (!chart) return
  chart.classList.remove('is-focus')
  modalLitEls.forEach((el) => el.classList.remove('nk-lit'))
  modalLitEls.clear()
  modalSavedMarkers.forEach((orig, el) => {
    if (orig === null) el.removeAttribute('marker-end')
    else el.setAttribute('marker-end', orig)
  })
  modalSavedMarkers.clear()
}

function highlightModalNode(id: string): void {
  const chart = modalSvgRef.value
  if (!chart) return
  clearModalHighlight()
  chart.classList.add('is-focus')
  const litNode = (nodeId: string) => {
    const el = chart.querySelector(`[data-node="${nodeId}"]`)
    if (el) {
      el.classList.add('nk-lit')
      modalLitEls.add(el)
    }
  }
  litNode(id)
  chart.querySelectorAll<SVGElement>('[data-edge]').forEach((edge) => {
    const a = edge.dataset.a
    const b = edge.dataset.b
    if (a === id || b === id) {
      edge.classList.add('nk-lit')
      modalLitEls.add(edge)
      if (edge.hasAttribute('marker-end')) {
        modalSavedMarkers.set(edge, edge.getAttribute('marker-end'))
        edge.setAttribute('marker-end', `url(#${modalArClayId.value})`)
      }
      if (a && b) litNode(a === id ? b : a)
    }
  })
  chart.querySelectorAll<SVGElement>('.nk-capgroup').forEach((cap) => {
    if (cap.dataset.capA === id || cap.dataset.capB === id) {
      cap.classList.add('nk-lit')
      modalLitEls.add(cap)
    }
  })
}

function onModalCanvasClick(event: MouseEvent): void {
  if (modalDragMoved) {
    modalDragMoved = false
    return
  }
  if (menuOpen.value) {
    menuOpen.value = false
    return
  }
  const id = findNodeId(event.target)
  if (!id) {
    modalLockedNodeId = null
    clearModalHighlight()
    return
  }
  if (modalLockedNodeId === id) {
    modalLockedNodeId = null
    clearModalHighlight()
  } else {
    modalLockedNodeId = id
    highlightModalNode(id)
  }
}

function showToast(msg: string): void {
  toast.value = msg
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toast.value = ''
  }, 2200)
}

function setTheme(theme: InkflowTheme): void {
  manualTheme.value = theme
}

function toggleTheme(): void {
  setTheme(activeTheme.value === 'paper' ? 'night' : 'paper')
  menuOpen.value = false
}

// ============================================================
// inkflow 悬停 / 点击邻接高亮（原版 §10 交互 + 触摸点击支持）
// ============================================================
let lockedNodeId: string | null = null
let activeHoverId: string | null = null
const litEls = new Set<Element>()
const savedMarkers = new Map<Element, string | null>()

function clearHighlight(): void {
  activeHoverId = null
  const chart = svgRef.value
  if (!chart) return
  chart.classList.remove('is-focus')
  litEls.forEach((el) => el.classList.remove('nk-lit'))
  litEls.clear()
  savedMarkers.forEach((orig, el) => {
    if (orig === null) el.removeAttribute('marker-end')
    else el.setAttribute('marker-end', orig)
  })
  savedMarkers.clear()
}

function highlightNode(id: string): void {
  const chart = svgRef.value
  if (!chart) return
  clearHighlight()
  chart.classList.add('is-focus')

  const litNode = (nodeId: string) => {
    const el = chart.querySelector(`[data-node="${nodeId}"]`)
    if (el) {
      el.classList.add('nk-lit')
      litEls.add(el)
    }
  }

  litNode(id)

  chart.querySelectorAll<SVGElement>('[data-edge]').forEach((edge) => {
    const a = edge.dataset.a
    const b = edge.dataset.b
    if (a === id || b === id) {
      edge.classList.add('nk-lit')
      litEls.add(edge)
      if (edge.hasAttribute('marker-end')) {
        savedMarkers.set(edge, edge.getAttribute('marker-end'))
        edge.setAttribute('marker-end', `url(#${arClayId.value})`)
      }
      if (a && b) litNode(a === id ? b : a)
    }
  })

  chart.querySelectorAll<SVGElement>('.nk-capgroup').forEach((cap) => {
    if (cap.dataset.capA === id || cap.dataset.capB === id) {
      cap.classList.add('nk-lit')
      litEls.add(cap)
    }
  })
}

function findNodeId(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null
  const node = target.closest<SVGElement>('[data-node]')
  return node?.dataset.node || null
}

function onPointerOver(event: PointerEvent): void {
  if (event.pointerType === 'touch' || lockedNodeId) return
  const id = findNodeId(event.target)
  if (!id) {
    if (activeHoverId) clearHighlight()
    return
  }
  if (activeHoverId === id) return
  highlightNode(id)
  activeHoverId = id
}

function onPointerLeave(): void {
  if (lockedNodeId) return
  clearHighlight()
}

function onPlateClick(event: MouseEvent): void {
  if (menuOpen.value) {
    menuOpen.value = false
    return
  }
  const id = findNodeId(event.target)
  if (!id) {
    lockedNodeId = null
    clearHighlight()
    return
  }
  if (lockedNodeId === id) {
    lockedNodeId = null
    clearHighlight()
  } else {
    lockedNodeId = id
    highlightNode(id)
  }
}

// ============================================================
// 右键菜单 & 带水印 PNG 导出
// ============================================================
function onContextMenu(event: MouseEvent): void {
  if (!spec.value) return
  event.preventDefault()
  const menuW = 228
  const menuH = 136
  menuX.value = Math.min(event.clientX, Math.max(8, window.innerWidth - menuW - 8))
  menuY.value = Math.min(event.clientY, Math.max(8, window.innerHeight - menuH - 8))
  menuOpen.value = true
}

async function handleExportPng(): Promise<void> {
  if (!spec.value || exporting.value) return
  exporting.value = true
  menuOpen.value = false
  try {
    await downloadInkflowPng(spec.value, activeTheme.value)
    showToast('已导出带水印 PNG')
  } catch (err) {
    console.error('[inkflow] export PNG failed:', err)
    showToast('导出失败，请重试')
  } finally {
    exporting.value = false
  }
}

async function handleCopyPng(): Promise<void> {
  if (!spec.value || exporting.value) return
  exporting.value = true
  menuOpen.value = false
  try {
    const ok = await copyInkflowPng(spec.value, activeTheme.value)
    if (ok) {
      showToast('已复制带水印图片')
    } else {
      await downloadInkflowPng(spec.value, activeTheme.value)
      showToast('浏览器不支持复制，已转为下载')
    }
  } catch (err) {
    console.error('[inkflow] copy PNG failed:', err)
    showToast('复制失败，可改用导出 PNG')
  } finally {
    exporting.value = false
  }
}

function closeMenuOnOutside(event: PointerEvent): void {
  if (!menuOpen.value) return
  if (menuRef.value && event.target instanceof Node && menuRef.value.contains(event.target)) return
  menuOpen.value = false
}

function onModalPointerOver(event: PointerEvent): void {
  if (event.pointerType === 'touch' || modalDragging.value || modalLockedNodeId) return
  const id = findNodeId(event.target)
  if (!id) {
    if (modalHoverId) clearModalHighlight()
    return
  }
  if (modalHoverId === id) return
  highlightModalNode(id)
  modalHoverId = id
}

function onModalPointerLeave(): void {
  if (modalLockedNodeId) return
  clearModalHighlight()
}

function closeMenuOnKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    if (menuOpen.value) {
      event.preventDefault()
      event.stopPropagation()
      menuOpen.value = false
      return
    }
    if (modalOpen.value) {
      event.preventDefault()
      event.stopPropagation()
      closeModal()
      return
    }
    if (lockedNodeId) {
      lockedNodeId = null
      clearHighlight()
    }
    return
  }
  if (!modalOpen.value) return
  if (event.key === '+' || event.key === '=') {
    event.preventDefault()
    event.stopPropagation()
    stepModalZoom(0.2)
    return
  }
  if (event.key === '-' || event.key === '_') {
    event.preventDefault()
    event.stopPropagation()
    stepModalZoom(-0.2)
    return
  }
  if (event.key === '0') {
    event.preventDefault()
    event.stopPropagation()
    resetModalView()
    return
  }
  // 放大模态框开启时拦截所有页面滚动键与站点全局快捷键，防止底层页面响应
  const lower = event.key.toLowerCase()
  const isScrollKey = [' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)
  const isSiteShortcut = event.key === '/' || ((event.metaKey || event.ctrlKey) && lower === 'k') || (event.shiftKey && lower === 'u')
  if (isScrollKey || isSiteShortcut) {
    event.preventDefault()
    event.stopPropagation()
  }
}

function closeMenuOnScroll(): void {
  if (menuOpen.value) menuOpen.value = false
}

let observer: IntersectionObserver | null = null

onMounted(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || typeof IntersectionObserver === 'undefined') {
    revealed.value = true
  } else {
    armed.value = true
    nextTick(() => {
      const el = plateRef.value
      if (!el) {
        revealed.value = true
        return
      }
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            armed.value = false
            revealed.value = true
            observer?.disconnect()
            observer = null
          }
        },
        { threshold: 0.12 },
      )
      observer.observe(el)
    })
  }

  document.addEventListener('pointerdown', closeMenuOnOutside)
  window.addEventListener('keydown', closeMenuOnKey, true)
  window.addEventListener('scroll', closeMenuOnScroll, { passive: true })
  window.addEventListener('blur', closeMenuOnScroll)
})

onBeforeUnmount(() => {
  if (modalOpen.value) lockPageScroll(false)
  observer?.disconnect()
  window.clearTimeout(toastTimer)
  document.removeEventListener('pointerdown', closeMenuOnOutside)
  window.removeEventListener('keydown', closeMenuOnKey, true)
  window.removeEventListener('scroll', closeMenuOnScroll)
  window.removeEventListener('blur', closeMenuOnScroll)
})
</script>

<template>
  <figure v-if="spec" class="ik-stage" :data-ik-theme="activeTheme">
    <figcaption class="ik-head">
      <div class="ik-caption">
        <span class="ik-fig-num">{{ spec.fig }}</span>
        <span class="ik-fig-title">{{ spec.title }}</span>
      </div>
      <div class="ik-controls">
        <span class="ik-meta">{{ spec.meta }}</span>
        <div class="ik-toggle" role="group" aria-label="图表主题">
          <button type="button" :aria-pressed="activeTheme === 'paper'" @click="setTheme('paper')">
            Paper
          </button>
          <button type="button" :aria-pressed="activeTheme === 'night'" @click="setTheme('night')">
            Night
          </button>
        </div>
        <button
          type="button"
          class="ik-export-btn"
          title="全屏放大查看清晰大图"
          @click="openModal"
        >
          放大
        </button>
        <button
          type="button"
          class="ik-export-btn"
          :disabled="exporting"
          title="导出带水印 PNG 图片（也可在图面右键操作）"
          @click="handleExportPng"
        >
          {{ exporting ? '导出中…' : 'PNG' }}
        </button>
      </div>
    </figcaption>

    <div
      ref="plateRef"
      class="ik-plate"
      :class="{ 'is-armed': armed, 'is-revealed': revealed }"
      @pointerover="onPointerOver"
      @pointerleave="onPointerLeave"
      @click="onPlateClick"
      @contextmenu="onContextMenu"
    >
      <svg
        ref="svgRef"
        class="chart"
        :viewBox="`0 0 ${spec.width} ${spec.height}`"
        role="img"
        :aria-label="spec.ariaLabel"
      >
        <title>{{ spec.ariaLabel }}</title>
        <defs>
          <marker
            :id="arInkId"
            viewBox="0 0 8 8"
            refX="6.2"
            refY="4"
            markerWidth="8"
            markerHeight="8"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path
              d="M1.2 1 L6.4 4 L1.2 7"
              fill="none"
              stroke="var(--ik-line-strong)"
              stroke-width="1.3"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </marker>
          <marker
            :id="arClayId"
            viewBox="0 0 8 8"
            refX="6.2"
            refY="4"
            markerWidth="8"
            markerHeight="8"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path
              d="M1.2 1 L6.4 4 L1.2 7"
              fill="none"
              stroke="var(--ik-clay)"
              stroke-width="1.3"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </marker>
        </defs>
        <g v-html="scopedBody" />
      </svg>

      <Transition name="ik-toast">
        <div v-if="toast" class="ik-toast" role="status">{{ toast }}</div>
      </Transition>
    </div>

    <div class="ik-foot">
      <span>INKFLOW · 悬停或点击节点高亮邻接路径</span>
      <span>右键图面可导出带水印图片</span>
    </div>

    <Teleport to="body">
      <div
        v-if="menuOpen"
        ref="menuRef"
        class="ik-ctx-menu"
        :data-ik-theme="activeTheme"
        role="menu"
        :style="{ left: `${menuX}px`, top: `${menuY}px` }"
        @wheel.prevent.stop
        @contextmenu.prevent.stop
      >
        <button v-if="!modalOpen" type="button" class="ik-ctx-item" role="menuitem" @click="openModal">
          <span>全屏放大查看</span>
          <span class="ik-ctx-tag">ZOOM</span>
        </button>
        <button v-else type="button" class="ik-ctx-item" role="menuitem" @click="handleMenuResetView">
          <span>复位缩放与位置</span>
          <span class="ik-ctx-tag">RESET</span>
        </button>
        <div class="ik-ctx-sep" role="separator" />
        <button type="button" class="ik-ctx-item" role="menuitem" :disabled="exporting" @click="handleExportPng">
          <span>转为图片并下载</span>
          <span class="ik-ctx-tag">PNG · 水印</span>
        </button>
        <button type="button" class="ik-ctx-item" role="menuitem" :disabled="exporting" @click="handleCopyPng">
          <span>复制图片到剪贴板</span>
          <span class="ik-ctx-tag">COPY</span>
        </button>
        <div class="ik-ctx-sep" role="separator" />
        <button type="button" class="ik-ctx-item" role="menuitem" @click="toggleTheme">
          <span>切换为 {{ activeTheme === 'paper' ? 'Night 暖墨' : 'Paper 暖纸' }}</span>
          <span class="ik-ctx-tag">THEME</span>
        </button>
      </div>

      <Transition name="ik-modal">
        <div
          v-if="modalOpen"
          class="ik-modal"
          :data-ik-theme="activeTheme"
          role="dialog"
          aria-modal="true"
          :aria-label="spec.title"
          @wheel.prevent.stop
          @touchmove.prevent.stop
          @pointerdown.self.stop="onBackdropInteract"
          @mousedown.self.prevent.stop
          @click.self.prevent.stop
          @contextmenu.prevent.stop
        >
          <div ref="dialogRef" class="ik-dialog" tabindex="-1" @pointerdown.stop="onDialogPointerDown" @click.stop>
            <div class="ik-dialog-head">
              <div class="ik-dialog-title">
                <span class="ik-fig-num">{{ spec.fig }}</span>
                <span>{{ spec.title }}</span>
                <span class="ik-dialog-hint">· 滚轮缩放 · 拖拽平移 · 右键导出</span>
              </div>
              <div class="ik-dialog-actions">
                <div class="ik-dialog-zoom" role="group" aria-label="缩放控制">
                  <button type="button" class="ik-dialog-zbtn" aria-label="缩小" @click="stepModalZoom(-0.2)">−</button>
                  <button type="button" class="ik-dialog-zbtn" title="点击重置缩放与位置 (快捷键 0)" @click="resetModalView">
                    {{ Math.round(modalZoom * 100) }}%
                  </button>
                  <button type="button" class="ik-dialog-zbtn" aria-label="放大" @click="stepModalZoom(0.2)">+</button>
                </div>
                <button type="button" class="ik-dialog-btn" @click="toggleTheme">
                  {{ activeTheme === 'paper' ? 'Night' : 'Paper' }}
                </button>
                <button type="button" class="ik-dialog-btn" :disabled="exporting" @click="handleExportPng">
                  {{ exporting ? '导出中…' : '导出 PNG' }}
                </button>
                <button type="button" class="ik-dialog-close" aria-label="关闭放大视图 (ESC)" title="关闭 (ESC)" @click="closeModal">
                  ✕
                </button>
              </div>
            </div>

            <div
              ref="modalCanvasRef"
              class="ik-dialog-canvas"
              :class="{ 'is-dragging': modalDragging }"
              @wheel="onModalWheel"
              @pointerdown="onModalPointerDown"
              @pointermove="onModalPointerMove"
              @pointerup="onModalPointerUp"
              @pointercancel="onModalPointerUp"
              @pointerover="onModalPointerOver"
              @pointerleave="onModalPointerLeave"
              @click="onModalCanvasClick"
              @dblclick="resetModalView"
              @contextmenu.stop="onContextMenu"
            >
              <div
                class="ik-dialog-viewport"
                :style="{ transform: `translate(${modalPanX}px, ${modalPanY}px) scale(${modalZoom})` }"
              >
                <svg
                  ref="modalSvgRef"
                  class="chart"
                  :viewBox="`0 0 ${spec.width} ${spec.height}`"
                  preserveAspectRatio="xMidYMid meet"
                  role="img"
                  :aria-label="spec.ariaLabel"
                >
                  <defs>
                    <marker
                      :id="modalArInkId"
                      viewBox="0 0 8 8"
                      refX="6.2"
                      refY="4"
                      markerWidth="8"
                      markerHeight="8"
                      markerUnits="userSpaceOnUse"
                      orient="auto"
                    >
                      <path
                        d="M1.2 1 L6.4 4 L1.2 7"
                        fill="none"
                        stroke="var(--ik-line-strong)"
                        stroke-width="1.3"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </marker>
                    <marker
                      :id="modalArClayId"
                      viewBox="0 0 8 8"
                      refX="6.2"
                      refY="4"
                      markerWidth="8"
                      markerHeight="8"
                      markerUnits="userSpaceOnUse"
                      orient="auto"
                    >
                      <path
                        d="M1.2 1 L6.4 4 L1.2 7"
                        fill="none"
                        stroke="var(--ik-clay)"
                        stroke-width="1.3"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </marker>
                  </defs>
                  <g v-html="modalScopedBody" />
                </svg>
              </div>

              <Transition name="ik-toast">
                <div v-if="toast" class="ik-toast" role="status">{{ toast }}</div>
              </Transition>
            </div>

            <div class="ik-dialog-foot">
              <span>{{ spec.meta }}</span>
              <span>双击复位 · ESC 或右上角 ✕ 关闭</span>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </figure>
</template>

<style src="./inkflow.css"></style>
