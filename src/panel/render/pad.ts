// Interactive 2D Slider Pad wiring.

import { bindDrag } from "@ui-sdk/core"
import { bindCoordinateInput } from "../primitives/index.ts"
import { nextKeyboardValue } from "../increments.ts"
import { axisPercent, isPadValue, snapAxis } from "../pad.ts"
import type { PadValue } from "../types.ts"

type Listen = (el: EventTarget, type: string, fn: (e: Event) => void, capture?: boolean) => void

export interface PadApi {
  setValue: (value: PadValue, emit?: boolean) => boolean
  getValue: () => PadValue
}

type PadBoxEl = HTMLElement & { __fpPadApi?: PadApi }

/** Applies a `{ x, y }` value to a rendered pad box element, updating DOM state and committing if mounted. */
export function applyPadValue(el: HTMLElement, value: PadValue, emit = true): boolean {
  const api = (el as PadBoxEl).__fpPadApi
  if (!api) return false
  return api.setValue(value, emit)
}

/** Wires pointer drag, Shift axis-lock, double-click reset, arrow keys, and X/Y numeric inputs on a pad control. */
export function bindPad(
  box: HTMLElement,
  listen: Listen,
  opts: {
    code: () => PadValue
    preview: (value: PadValue) => void
    commit: (value: PadValue) => void
    onDestroy?: (fn: () => void) => void
  },
): void {
  const pad = box.querySelector<HTMLElement>(".floatprompt-pad")
  const xInput = box.querySelector<HTMLInputElement>('.floatprompt-padpill[data-axis="x"] .floatprompt-padnum')
  const yInput = box.querySelector<HTMLInputElement>('.floatprompt-padpill[data-axis="y"] .floatprompt-padnum')
  if (!pad) return

  const num = (attr: string, fallback: number) => {
    const v = Number(pad.dataset[attr])
    return Number.isFinite(v) ? v : fallback
  }
  const xmin = num("xmin", 0)
  const xmax = num("xmax", 100)
  const xstep = num("xstep", 1)
  const ymin = num("ymin", 0)
  const ymax = num("ymax", 100)
  const ystep = num("ystep", 1)
  const xunit = pad.dataset.xunit ?? ""
  const yunit = pad.dataset.yunit ?? ""
  const xlabel = pad.dataset.xlabel ?? "X"
  const ylabel = pad.dataset.ylabel ?? "Y"
  const invertY = pad.dataset.invertY === "1"

  let current: PadValue = {
    x: snapAxis(Number(xInput?.value ?? xmin), xmin, xmax, xstep),
    y: snapAxis(Number(yInput?.value ?? ymin), ymin, ymax, ystep),
  }

  const paint = (v: PadValue) => {
    current = v
    const px = axisPercent(v.x, xmin, xmax, false)
    const py = axisPercent(v.y, ymin, ymax, invertY)
    pad.style.setProperty("--fp-live-pad-x", `${px}%`)
    pad.style.setProperty("--fp-live-pad-y", `${py}%`)
    pad.setAttribute("aria-valuetext", `${xlabel} ${v.x}${xunit}, ${ylabel} ${v.y}${yunit}`)
    if (xInput && document.activeElement !== xInput) xInput.value = String(v.x)
    if (yInput && document.activeElement !== yInput) yInput.value = String(v.y)
  }

  paint(current)

  ;(box as PadBoxEl).__fpPadApi = {
    getValue: () => ({ ...current }),
    setValue: (v, emit = true) => {
      if (!isPadValue(v)) return false
      const next: PadValue = {
        x: snapAxis(v.x, xmin, xmax, xstep),
        y: snapAxis(v.y, ymin, ymax, ystep),
      }
      paint(next)
      if (emit) opts.commit(next)
      return true
    },
  }

  const valueAt = (clientX: number, clientY: number, rect: DOMRect): PadValue => {
    const tx = rect.width > 0 ? Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) : 0.5
    const tyRaw = rect.height > 0 ? Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)) : 0.5
    const ty = invertY ? 1 - tyRaw : tyRaw
    return {
      x: snapAxis(xmin + tx * (xmax - xmin), xmin, xmax, xstep),
      y: snapAxis(ymin + ty * (ymax - ymin), ymin, ymax, ystep),
    }
  }

  let stopDrag: (() => void) | undefined
  opts.onDestroy?.(() => {
    stopDrag?.()
    stopDrag = undefined
  })

  listen(pad, "pointerdown", (e) => {
    const p = e as PointerEvent
    if (p.button !== 0) return
    p.preventDefault()
    const rect = pad.getBoundingClientRect()
    const before = { ...current }
    const startX = p.clientX
    const startY = p.clientY
    const initial = valueAt(p.clientX, p.clientY, rect)
    paint(initial)
    opts.preview(initial)
    pad.setAttribute("data-dragging", "")
    stopDrag?.()
    stopDrag = bindDrag(pad, p, {
      threshold: 0,
      cancelOnEscape: true,
      onMove: ({ x, y, event }) => {
        const shift = (event as PointerEvent | undefined)?.shiftKey === true
        let cx = x
        let cy = y
        if (shift) {
          if (Math.abs(x - startX) >= Math.abs(y - startY)) cy = startY
          else cx = startX
        }
        const next = valueAt(cx, cy, rect)
        if (next.x === current.x && next.y === current.y) return
        paint(next)
        opts.preview(next)
      },
      onEnd: (_endEvent, canceled) => {
        stopDrag = undefined
        pad.removeAttribute("data-dragging")
        if (canceled) {
          paint(before)
          opts.preview(before)
          return
        }
        if (current.x !== before.x || current.y !== before.y) {
          opts.preview(before)
          opts.commit({ ...current })
        }
      },
    })
  })

  listen(pad, "dblclick", (e) => {
    e.preventDefault()
    const def = opts.code()
    const next: PadValue = {
      x: snapAxis(def.x, xmin, xmax, xstep),
      y: snapAxis(def.y, ymin, ymax, ystep),
    }
    paint(next)
    opts.commit(next)
  })

  listen(pad, "keydown", (e) => {
    const k = e as KeyboardEvent
    if (k.metaKey || k.ctrlKey) return
    let next: PadValue | undefined
    if (k.key === "ArrowLeft" || k.key === "ArrowRight") {
      const x = nextKeyboardValue(current.x, k.key === "ArrowRight" ? 1 : -1, {
        step: xstep,
        min: xmin,
        max: xmax,
        shift: k.shiftKey,
        alt: k.altKey,
      })
      next = { x: snapAxis(x, xmin, xmax, xstep), y: current.y }
    } else if (k.key === "ArrowUp" || k.key === "ArrowDown") {
      const dir = (k.key === "ArrowUp" ? 1 : -1) * (invertY ? 1 : -1) as 1 | -1
      const y = nextKeyboardValue(current.y, dir, {
        step: ystep,
        min: ymin,
        max: ymax,
        shift: k.shiftKey,
        alt: k.altKey,
      })
      next = { x: current.x, y: snapAxis(y, ymin, ymax, ystep) }
    } else if (k.key === "Home" || k.key === "0") {
      const def = opts.code()
      next = { x: snapAxis(def.x, xmin, xmax, xstep), y: snapAxis(def.y, ymin, ymax, ystep) }
    }
    if (!next) return
    k.preventDefault()
    k.stopPropagation()
    paint(next)
    opts.commit(next)
  })

  const bindAxisInput = (input: HTMLInputElement | null, axis: "x" | "y", min: number, max: number, step: number) => {
    if (!input) return
    bindCoordinateInput(input, listen, {
      min, max, step, onDestroy: opts.onDestroy,
      read: () => current[axis],
      preview: (n) => {
        paint({ ...current, [axis]: n })
        opts.preview(current)
      },
      commit: (n) => {
        paint({ ...current, [axis]: n })
        opts.commit(current)
      },
    })
  }
  bindAxisInput(xInput, "x", xmin, xmax, xstep)
  bindAxisInput(yInput, "y", ymin, ymax, ystep)
}
