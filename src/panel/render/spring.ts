// Interactive Spring & Cubic-Bezier Curve Control wiring.
// Supports Time mode (visualDuration, bounce), Physics mode (stiffness, damping, mass), and Cubic mode
// (duration, [x1, y1, x2, y2]) with live SVG curve graph, draggable bezier handles, direct graph scrubbing,
// parameter scrub sliders, double-click reset, and live motion preview dot.

import { bindDrag } from "@ui-sdk/core"
import {
  DEFAULT_CUBIC_EASING,
  cloneSpring,
  isSpringValue,
  sampleSpringCurve,
  springGraphMetrics,
  springMode,
  springReadout,
  springToPhysics,
  springToTime,
} from "../spring.ts"
import type { CubicEasingValue, SpringMode, SpringValue } from "../types.ts"
import { bindCoordinateInput, bindDisclosureChevron, bindScrubSlider, inlineSliderRowMarkup } from "../primitives/index.ts"
import { PREVIEW_REASONS } from "./registry.ts"

type Listen = (el: EventTarget, type: string, fn: (e: Event) => void, capture?: boolean) => void

export interface SpringApi {
  setValue: (value: SpringValue, emit?: boolean) => boolean
  getValue: () => SpringValue
}

type SpringBoxEl = HTMLElement & { __fpSpringApi?: SpringApi }

const GRAPH_W = 108
const GRAPH_H = 100

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))
const snap = (n: number, lo: number, hi: number, step: number): number => {
  const c = clamp(n, lo, hi)
  const s = lo + Math.round((c - lo) / step) * step
  return Number(clamp(s, lo, hi).toFixed(4))
}

/** Applies a SpringValue to a rendered spring box element, updating DOM state and committing if mounted. */
export function applySpringValue(el: HTMLElement, value: SpringValue, emit = true): boolean {
  const api = (el as SpringBoxEl).__fpSpringApi
  if (!api) return false
  return api.setValue(value, emit)
}

interface ParamDef {
  key: string
  label: string
  min: number
  max: number
  step: number
  unit: string
  read: (v: SpringValue) => number
  write: (v: SpringValue, n: number) => SpringValue
}

const TIME_PARAMS: ParamDef[] = [
  {
    key: "visualDuration",
    label: "Duration",
    min: 0.05,
    max: 2,
    step: 0.05,
    unit: "s",
    read: (v) => (v.type === "spring" && "visualDuration" in v ? v.visualDuration : 0.3),
    write: (v, n) => ({ type: "spring", visualDuration: n, bounce: v.type === "spring" && "bounce" in v ? v.bounce : 0.2 }),
  },
  {
    key: "bounce",
    label: "Bounce",
    min: 0,
    max: 0.95,
    step: 0.05,
    unit: "",
    read: (v) => (v.type === "spring" && "bounce" in v ? v.bounce : 0.2),
    write: (v, n) => ({ type: "spring", visualDuration: v.type === "spring" && "visualDuration" in v ? v.visualDuration : 0.3, bounce: n }),
  },
]

const PHYSICS_PARAMS: ParamDef[] = [
  {
    key: "stiffness",
    label: "Stiffness",
    min: 50,
    max: 1000,
    step: 10,
    unit: "",
    read: (v) => (v.type === "spring" && "stiffness" in v ? v.stiffness : 300),
    write: (v, n) => {
      const p = springToPhysics(v)
      return { type: "spring", stiffness: n, damping: p.damping, mass: p.mass }
    },
  },
  {
    key: "damping",
    label: "Damping",
    min: 1,
    max: 100,
    step: 1,
    unit: "",
    read: (v) => (v.type === "spring" && "damping" in v ? v.damping : 25),
    write: (v, n) => {
      const p = springToPhysics(v)
      return { type: "spring", stiffness: p.stiffness, damping: n, mass: p.mass }
    },
  },
  {
    key: "mass",
    label: "Mass",
    min: 0.1,
    max: 5,
    step: 0.1,
    unit: "",
    read: (v) => (v.type === "spring" && "mass" in v ? v.mass : 1),
    write: (v, n) => {
      const p = springToPhysics(v)
      return { type: "spring", stiffness: p.stiffness, damping: p.damping, mass: n }
    },
  },
]

const CUBIC_PARAMS: ParamDef[] = [
  {
    key: "duration",
    label: "Duration",
    min: 0.05,
    max: 2,
    step: 0.05,
    unit: "s",
    read: (v) => (v.type === "cubic" ? v.duration : 0.3),
    write: (v, n) => ({
      type: "cubic",
      duration: n,
      curve: v.type === "cubic" ? ([...v.curve] as [number, number, number, number]) : [...DEFAULT_CUBIC_EASING.curve],
    }),
  },
]

const paramsFor = (mode: SpringMode): ParamDef[] =>
  mode === "time" ? TIME_PARAMS : mode === "physics" ? PHYSICS_PARAMS : CUBIC_PARAMS

/** Wires expand/collapse, mode switching, live SVG curve dragging, cubic handles, and parameter scrub bars. */
export function bindSpring(
  box: HTMLElement,
  listen: Listen,
  opts: {
    code: () => SpringValue
    preview: (value: SpringValue) => void
    commit: (value: SpringValue) => void
    onDestroy?: (fn: () => void) => void
  },
): void {
  const trigger = box.querySelector<HTMLButtonElement>(".floatprompt-springtrig")
  const body = box.querySelector<HTMLElement>(".floatprompt-springbody")
  const summaryEl = box.querySelector<HTMLElement>(".floatprompt-springval")
  const svg = box.querySelector<SVGSVGElement>(".floatprompt-springsvg")
  const curvePath = box.querySelector<SVGPathElement>(".floatprompt-springpath")
  const handlesGroup = box.querySelector<SVGGElement>(".floatprompt-springhandles")
  const tan1 = box.querySelector<SVGLineElement>('.floatprompt-springtan[data-handle="1"]')
  const tan2 = box.querySelector<SVGLineElement>('.floatprompt-springtan[data-handle="2"]')
  const h1 = box.querySelector<SVGCircleElement>('.floatprompt-springhandle[data-handle="1"]')
  const h2 = box.querySelector<SVGCircleElement>('.floatprompt-springhandle[data-handle="2"]')
  const dot = box.querySelector<SVGCircleElement>(".floatprompt-springdot")
  const paramsHost = box.querySelector<HTMLElement>(".floatprompt-springparams")
  const cubicHost = box.querySelector<HTMLElement>(".floatprompt-springcubic")
  const modesEl = box.querySelector<HTMLElementTagNameMap["floatprompt-segmented-control"]>(".floatprompt-springmodes")
  if (!trigger || !body || !svg || !curvePath) return

  const depth = box.getAttribute("data-depth") ?? "0"
  let current: SpringValue = cloneSpring(opts.code())
  let lastCubic: CubicEasingValue =
    current.type === "cubic" ? (cloneSpring(current) as CubicEasingValue) : (cloneSpring(DEFAULT_CUBIC_EASING) as CubicEasingValue)
  let animRaf = 0
  let stopDrag: (() => void) | undefined
  let syncingModes = false
  let syncingParams = false
  let paramCleanups: Array<() => void> = []

  const stopAnim = () => {
    if (animRaf) {
      cancelAnimationFrame(animRaf)
      animRaf = 0
    }
  }

  opts.onDestroy?.(() => {
    stopAnim()
    stopDrag?.()
    stopDrag = undefined
    for (const fn of paramCleanups) fn()
    paramCleanups = []
  })

  const playPreviewDot = () => {
    if (!dot || body.hidden || !box.isConnected) return
    stopAnim()
    const metrics = springGraphMetrics(current, GRAPH_W, GRAPH_H)
    const { sample } = metrics
    const durMs = Math.max(150, sample.duration * 1000)
    const start = performance.now()
    const xPos = GRAPH_W - 4
    dot.setAttribute("cx", String(xPos))
    dot.setAttribute("data-live", "")
    const tick = (now: number) => {
      if (!box.isConnected) {
        stopAnim()
        return
      }
      const t = Math.min(1, (now - start) / durMs)
      const idx = Math.min(sample.points.length - 1, Math.round(t * (sample.points.length - 1)))
      const y = sample.points[idx]?.y ?? 1
      dot.setAttribute("cy", String(metrics.toY(y)))
      if (t < 1) {
        animRaf = requestAnimationFrame(tick)
      } else {
        animRaf = 0
        dot.removeAttribute("data-live")
      }
    }
    animRaf = requestAnimationFrame(tick)
  }

  const paintParams = () => {
    if (!paramsHost) return
    const mode = springMode(current)
    const defs = paramsFor(mode)
    const rows = [...paramsHost.querySelectorAll<HTMLElement>(".floatprompt-springbar")]
    const sameShape = rows.length === defs.length && rows.every((r, i) => r.dataset.param === defs[i]!.key)
    if (!sameShape) {
      paramsHost.innerHTML = defs
        .map((d) =>
          inlineSliderRowMarkup({
            label: d.label,
            param: d.key,
            value: d.read(current),
            min: d.min,
            max: d.max,
            step: d.step,
            depth: Number(depth),
            className: "floatprompt-springbar",
          }),
        )
        .join("")
      wireParamBars()
    }
    syncingParams = true
    try {
      for (const d of defs) {
        const sliderEl = paramsHost.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>(
          `.floatprompt-springbar[data-param="${d.key}"] floatprompt-slider`,
        )
        if (!sliderEl) continue
        const val = Number(d.read(current).toFixed(2))
        if (sliderEl.api?.getValue?.() !== val) sliderEl.api?.setValue?.(val)
      }
    } finally {
      syncingParams = false
    }
    if (cubicHost) {
      const isCubic = current.type === "cubic"
      cubicHost.hidden = !isCubic
      if (current.type === "cubic") {
        const curve = current.curve
        const inputs = [...cubicHost.querySelectorAll<HTMLInputElement>(".floatprompt-springcoord")]
        inputs.forEach((inp, i) => {
          if (document.activeElement !== inp) inp.value = String(Number(curve[i]!.toFixed(3)))
        })
      }
    }
  }

  const paint = (v: SpringValue) => {
    current = cloneSpring(v)
    if (current.type === "cubic") lastCubic = cloneSpring(current) as CubicEasingValue
    const mode = springMode(current)
    if (summaryEl) summaryEl.textContent = springReadout(current)
    const metrics = springGraphMetrics(current, GRAPH_W, GRAPH_H)
    curvePath.setAttribute("d", metrics.d)
    if (handlesGroup) {
      const isCubic = current.type === "cubic"
      handlesGroup.style.display = isCubic ? "" : "none"
      if (current.type === "cubic" && tan1 && tan2 && h1 && h2) {
        const [x1, y1, x2, y2] = current.curve
        const p0x = metrics.toX(0)
        const p0y = metrics.toY(0)
        const p3x = metrics.toX(1)
        const p3y = metrics.toY(1)
        const c1x = metrics.toX(x1)
        const c1y = metrics.toY(y1)
        const c2x = metrics.toX(x2)
        const c2y = metrics.toY(y2)
        tan1.setAttribute("x1", String(p0x))
        tan1.setAttribute("y1", String(p0y))
        tan1.setAttribute("x2", String(c1x))
        tan1.setAttribute("y2", String(c1y))
        tan2.setAttribute("x1", String(p3x))
        tan2.setAttribute("y1", String(p3y))
        tan2.setAttribute("x2", String(c2x))
        tan2.setAttribute("y2", String(c2y))
        h1.setAttribute("cx", String(c1x))
        h1.setAttribute("cy", String(c1y))
        h2.setAttribute("cx", String(c2x))
        h2.setAttribute("cy", String(c2y))
      }
    }
    if (modesEl && modesEl.api?.getValue?.() !== mode) {
      syncingModes = true
      try {
        modesEl.api?.setValue?.(mode)
      } finally {
        syncingModes = false
      }
    }
    paintParams()
  }

  const wireParamBars = () => {
    for (const fn of paramCleanups) fn()
    paramCleanups = []
    if (!paramsHost) return
    const paramListen: Listen = (el, type, fn, cap = false) => {
      el.addEventListener(type, fn, cap)
      paramCleanups.push(() => el.removeEventListener(type, fn, cap))
    }
    const mode = springMode(current)
    const defs = paramsFor(mode)
    for (const d of defs) {
      const sliderEl = paramsHost.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>(
        `.floatprompt-springbar[data-param="${d.key}"] floatprompt-slider`,
      )
      if (!sliderEl) continue
      bindScrubSlider(sliderEl, paramListen, (fn) => paramCleanups.push(fn))
      paramListen(sliderEl, "valuechange", (e) => {
        if (syncingParams) return
        const dEvt = (e as CustomEvent<{ value?: unknown; reason?: string }>).detail
        const raw = Number(dEvt?.value)
        if (!Number.isFinite(raw)) return
        const next = d.write(current, snap(raw, d.min, d.max, d.step))
        paint(next)
        if (PREVIEW_REASONS.has(dEvt?.reason ?? "")) {
          opts.preview(next)
        } else {
          opts.commit(next)
          playPreviewDot()
        }
      })
      paramListen(sliderEl, "valuecommit", (e) => {
        if (syncingParams) return
        const raw = Number((e as CustomEvent<{ value?: unknown }>).detail?.value)
        if (!Number.isFinite(raw)) return
        const next = d.write(current, snap(raw, d.min, d.max, d.step))
        paint(next)
        opts.commit(next)
        playPreviewDot()
      })
    }
  }

  paint(current)

  ;(box as SpringBoxEl).__fpSpringApi = {
    getValue: () => cloneSpring(current),
    setValue: (v, emit = true) => {
      if (!isSpringValue(v)) return false
      paint(v)
      if (emit) opts.commit(cloneSpring(v))
      return true
    },
  }

  // React to UI SDK collapsible open/close for chevron state and live preview dot animation.
  bindDisclosureChevron(box, listen, {
    chevronSelector: ".floatprompt-springchev",
    onToggle: (opening) => {
      if (opening) playPreviewDot()
      else stopAnim()
    },
  })

  // Switch between Time, Physics, and Cubic modes via UI SDK segmented control.
  if (modesEl) {
    listen(modesEl, "valuechange", (e) => {
      if (syncingModes) return
      const targetMode = String((e as CustomEvent<{ value?: unknown }>).detail?.value ?? "") as SpringMode
      if ((targetMode !== "time" && targetMode !== "physics" && targetMode !== "cubic") || targetMode === springMode(current)) return
      let next: SpringValue
      if (targetMode === "time") next = springToTime(current)
      else if (targetMode === "physics") next = springToPhysics(current)
      else next = cloneSpring(lastCubic)
      paint(next)
      opts.commit(next)
      playPreviewDot()
    })
  }

  // Drag cubic bezier handles P1 / P2 directly on the SVG graph.
  const wireHandle = (handle: SVGCircleElement | null, which: 1 | 2) => {
    if (!handle) return
    listen(handle, "pointerdown", (e) => {
      const p = e as PointerEvent
      if (p.button !== 0 || current.type !== "cubic") return
      p.preventDefault()
      p.stopPropagation()
      const rect = svg.getBoundingClientRect()
      const before = cloneSpring(current) as CubicEasingValue
      const startMetrics = springGraphMetrics(before, GRAPH_W, GRAPH_H)
      const updateFrom = (clientX: number, clientY: number) => {
        const sx = rect.width > 0 ? ((clientX - rect.left) / rect.width) * GRAPH_W : 0
        const sy = rect.height > 0 ? ((clientY - rect.top) / rect.height) * GRAPH_H : 0
        const nx = Number(startMetrics.fromX(sx).toFixed(2))
        const ny = Number(startMetrics.fromY(sy).toFixed(2))
        const curve = [...(current.type === "cubic" ? current.curve : before.curve)] as [number, number, number, number]
        if (which === 1) {
          curve[0] = clamp(nx, 0, 1)
          curve[1] = clamp(ny, -0.5, 1.8)
        } else {
          curve[2] = clamp(nx, 0, 1)
          curve[3] = clamp(ny, -0.5, 1.8)
        }
        return { type: "cubic", duration: before.duration, curve } as CubicEasingValue
      }
      stopDrag?.()
      stopDrag = bindDrag(handle as unknown as HTMLElement, p, {
        threshold: 0,
        cancelOnEscape: true,
        onMove: ({ x, y }) => {
          const next = updateFrom(x, y)
          paint(next)
          opts.preview(next)
        },
        onEnd: (_endEvent, canceled) => {
          stopDrag = undefined
          if (canceled) {
            paint(before)
            opts.preview(before)
            return
          }
          opts.preview(before)
          opts.commit(cloneSpring(current))
          playPreviewDot()
        },
      })
    })
  }
  wireHandle(h1, 1)
  wireHandle(h2, 2)

  // Direct pointer scrub on the graph in Time/Physics mode (horizontal = duration/stiffness, vertical = bounce/damping).
  listen(svg, "pointerdown", (e) => {
    const p = e as PointerEvent
    if (p.button !== 0 || current.type === "cubic") return
    p.preventDefault()
    const rect = svg.getBoundingClientRect()
    const before = cloneSpring(current)
    const mode = springMode(current)
    const updateAt = (clientX: number, clientY: number): SpringValue => {
      const tx = rect.width > 0 ? clamp((clientX - rect.left) / rect.width, 0, 1) : 0.5
      const ty = rect.height > 0 ? clamp(1 - (clientY - rect.top) / rect.height, 0, 1) : 0.5
      if (mode === "time") {
        return {
          type: "spring",
          visualDuration: snap(0.05 + tx * 1.95, 0.05, 2, 0.05),
          bounce: snap(ty * 0.95, 0, 0.95, 0.05),
        }
      }
      const phys = springToPhysics(before)
      return {
        type: "spring",
        stiffness: snap(50 + tx * 950, 50, 1000, 10),
        damping: snap(1 + (1 - ty) * 99, 1, 100, 1),
        mass: phys.mass,
      }
    }
    const initial = updateAt(p.clientX, p.clientY)
    paint(initial)
    opts.preview(initial)
    stopDrag?.()
    stopDrag = bindDrag(svg as unknown as HTMLElement, p, {
      threshold: 0,
      cancelOnEscape: true,
      onMove: ({ x, y }) => {
        const next = updateAt(x, y)
        paint(next)
        opts.preview(next)
      },
      onEnd: (_endEvent, canceled) => {
        stopDrag = undefined
        if (canceled) {
          paint(before)
          opts.preview(before)
          return
        }
        opts.preview(before)
        opts.commit(cloneSpring(current))
        playPreviewDot()
      },
    })
  })

  // Double-click graph to reset back to code default.
  listen(svg, "dblclick", (e) => {
    e.preventDefault()
    const def = cloneSpring(opts.code())
    paint(def)
    opts.commit(def)
    playPreviewDot()
  })

  // Wire editable 4-number cubic bezier coordinates.
  if (cubicHost) {
    const inputs = [...cubicHost.querySelectorAll<HTMLInputElement>(".floatprompt-springcoord")]
    inputs.forEach((inp, idx) => {
      const update = (n: number, commit: boolean) => {
        if (current.type !== "cubic") return
        const next: CubicEasingValue = { ...current, curve: [...current.curve] }
        next.curve[idx] = n
        paint(next)
        if (commit) {
          opts.commit(next)
          playPreviewDot()
        } else opts.preview(next)
      }
      const isX = idx % 2 === 0
      listen(inp, "focusin", (e) => e.stopPropagation())
      bindCoordinateInput(inp, listen, {
        min: isX ? 0 : -0.5, max: isX ? 1 : 1.8, step: 0.001, dragStep: 0.01,
        onDestroy: opts.onDestroy,
        read: () => lastCubic.curve[idx]!,
        preview: (n) => update(n, false),
        commit: (n) => update(n, true),
      })
    })
  }
}
