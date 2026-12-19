// Double-click a slider's readout to type an exact value; a drag on the readout still scrubs the slider so full sliders
// stay draggable from their right end. Enter on a focused slider also starts typing. Typed values preview live on the
// page on each keystroke; Enter, Tab, or blur commits via UI SDK's setValue, and Escape restores the prior value.

import { bindDrag, dragThreshold } from "@ui-sdk/core"
import { nextKeyboardValue } from "../increments.ts"
import { makeRoom } from "./room.ts"

type Listen = (el: EventTarget, type: string, fn: (e: Event) => void, capture?: boolean) => void

interface SliderLike extends HTMLElement {
  api?: { getValue: () => number | number[]; setValue: (v: number, o?: { event?: Event; reason?: "drag" }) => boolean; focus: () => void }
}

const NON_TEXT_INPUTS = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"])

/** A focused text-like input inside any FloatPrompt surface. */
function activeTextField(slider: HTMLElement): HTMLElement | null {
  const root = slider.getRootNode() as Document | ShadowRoot
  const active = root.activeElement
  if (!(active instanceof HTMLElement) || !active.closest("[data-floatprompt]")) return null
  if (active instanceof HTMLTextAreaElement) return active
  if (active instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(active.type)) return active
  return null
}

/** Where the caret goes for a click at x: the boundary between characters nearest the pointer. The field is
 * right-aligned and as wide as its text, so each boundary is measured from its right edge with its own font. */
function caretAt(input: HTMLInputElement, x: number): number {
  const box = input.getBoundingClientRect()
  const doc = input.ownerDocument
  const ctx = doc.createElement("canvas").getContext("2d")
  if (!ctx) return input.value.length
  const cs = (doc.defaultView ?? window).getComputedStyle(input)
  const rawScale = parseFloat(cs.getPropertyValue("--fp-scale"))
  const scale = Number.isFinite(rawScale) && rawScale > 0.2 ? rawScale : 1
  ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
  const text = input.value
  const textWidth = ctx.measureText(text).width
  const localX = (x - box.right) / scale + textWidth
  let best = 0
  let gap = Infinity
  for (let i = 0; i <= text.length; i++) {
    const d = Math.abs(ctx.measureText(text.slice(0, i)).width - localX)
    if (d < gap) {
      gap = d
      best = i
    }
  }
  return best
}

/** The four corners share a radius. Smoothing is a separate property even though it lives in the same drawer. */
export function linkedSideSliders(sides: HTMLElement): SliderLike[] {
  return [...sides.querySelectorAll<SliderLike>('floatprompt-slider[data-id]:not([data-id="corner-shape"])')]
}

/** Type-in and readout drags use the same commit as a track drag, even when the numeric value did not move. */
export const commitCorners = new WeakMap<HTMLElement, (value: number) => void>()

const boundTyping = new WeakSet<HTMLElement>()

export function bindTyping(slider: SliderLike, listen: Listen, onDestroy: (fn: () => void) => void): void {
  if (boundTyping.has(slider)) return
  boundTyping.add(slider)
  onDestroy(() => boundTyping.delete(slider))
  // A drag still going when the panel goes ends with it (UI SDK: bindDrag's end, "call it when the component is
  // destroyed").
  let stopDrag: (() => void) | undefined
  let closeTyping: (() => void) | undefined
  onDestroy(() => {
    stopDrag?.()
    closeTyping?.()
  })
  const box = slider.querySelector<HTMLElement>(".floatprompt-value")
  const shown = slider.querySelector<HTMLElement>("floatprompt-slider-value")
  if (!box || !shown) return
  const step = Number(slider.getAttribute("step") || 1)
  const name = slider.closest(".floatprompt-row")?.querySelector(".floatprompt-labeltext")?.textContent ?? slider.dataset.id ?? ""
  // An all-around slider (or an X/Y axis slider) moves its linked sides while previewing and commits them together.
  const sides = (): SliderLike[] => {
    const set = slider.closest<HTMLElement>(".floatprompt-sideset")
    if (!set) return []
    const axis = slider.dataset.axis
    const base = slider.dataset.base ?? ""
    if (axis === "x" && base) {
      return ["left", "right"]
        .map((s) => set.querySelector<SliderLike>(`:scope > .floatprompt-sides floatprompt-slider[data-id="${CSS.escape(`${base}-${s}`)}"]`))
        .filter((el): el is SliderLike => el !== null)
    }
    if (axis === "y" && base) {
      return ["top", "bottom"]
        .map((s) => set.querySelector<SliderLike>(`:scope > .floatprompt-sides floatprompt-slider[data-id="${CSS.escape(`${base}-${s}`)}"]`))
        .filter((el): el is SliderLike => el !== null)
    }
    if (set.hasAttribute("data-token-all") && !set.hasAttribute("data-corner-sides")) return []
    if (!set.querySelector(":scope > .floatprompt-sides-all")?.contains(slider)) return []
    const drawer = set.querySelector<HTMLElement>(":scope > .floatprompt-sides")
    return drawer ? linkedSideSliders(drawer) : []
  }
  const hold = () => {
    const held = sides().map((side) => [side, Number(side.api?.getValue())] as const)
    return () => {
      for (const [side, value] of held) if (Number.isFinite(value)) side.api?.setValue(value, { reason: "drag" })
    }
  }
  const setSides = (value: number, event?: Event) => {
    const corners = commitCorners.get(slider)
    if (corners) return corners(value)
    for (const side of sides()) {
      makeRoom(side, value)
      side.api?.setValue(value, event ? { event } : undefined)
    }
  }

  const type = (from: "mouse" | "keyboard", x?: number) => {
    if (slider.hasAttribute("data-typing")) return
    const mixed = slider.hasAttribute("data-mixed")
    const before = Number(slider.api?.getValue() ?? slider.getAttribute("default-value"))
    const putSidesBack = hold()
    const field = document.createElement("floatprompt-input")
    const input = document.createElement("input")
    input.className = "floatprompt-typein"
    if (mixed) input.placeholder = "Mixed"
    else input.value = String(before)
    input.inputMode = "decimal"
    input.setAttribute("aria-label", `${name}, type a value`)
    const css = slider.ownerDocument.defaultView?.CSS ?? (typeof CSS !== "undefined" ? CSS : undefined)
    const supportsFieldSizing = Boolean(css?.supports?.("field-sizing", "content"))
    const syncWidth = () => {
      if (!supportsFieldSizing) input.style.width = `${Math.max(1, (input.value || input.placeholder).length)}ch`
    }
    syncWidth()
    field.append(input)
    slider.setAttribute("data-typing", "")
    shown.hidden = true
    shown.before(field)
    input.addEventListener("focusin", (e) => e.stopPropagation())
    input.focus()
    // The caret goes where the click was, never a select-all; from the keyboard, at the end.
    const at = from === "mouse" && x !== undefined ? caretAt(input, x) : input.value.length
    input.setSelectionRange(at, at)
    let closed = false
    const read = () => parseFloat(input.value.replace(/[^\d.+-]/g, ""))
    // Each keystroke a preview (a "drag" step: panel.ts PREVIEW_REASONS), never a commit or an undo step of its own.
    const preview = () => {
      syncWidth()
      const typed = read()
      if (Number.isFinite(typed)) makeRoom(slider, typed)
      slider.api?.setValue(Number.isFinite(typed) ? typed : before, { reason: "drag" })
    }
    const close = (set: boolean, event?: Event, teardown = false) => {
      if (closed) return
      closed = true
      if (closeTyping === closeForDestroy) closeTyping = undefined
      const typed = read()
      field.remove()
      shown.hidden = false
      slider.removeAttribute("data-typing")
      if (teardown) return
      // Back to the value from before as a preview step, then the typed one commits once, as a drag's end does (below).
      slider.api?.setValue(before, { reason: "drag" })
      const commit = set && Number.isFinite(typed) && (mixed || typed !== before)
      if (!commit || mixed) putSidesBack()
      if (commit) {
        makeRoom(slider, typed)
        slider.api?.setValue(typed, event ? { event } : undefined)
        setSides(Number(slider.api?.getValue()), event)
      }
      // Return commits and deselects the field; only keyboard-opened Escape returns focus to the slider thumb.
      if (from === "keyboard" && event instanceof KeyboardEvent && event.key === "Escape") slider.api?.focus()
    }
    const closeForDestroy = () => close(false, undefined, true)
    closeTyping = closeForDestroy
    input.addEventListener("keydown", (k) => {
      // The field's keys are the field's: Enter mustn't open it again, arrows mustn't move the slider.
      k.stopPropagation()
      if (k.key === "Enter") {
        k.preventDefault()
        close(true, k)
      } else if (k.key === "Escape") {
        k.preventDefault()
        close(false, k)
      } else if (k.key === "Tab") {
        close(true, k)
      } else if (k.key === "ArrowUp" || k.key === "ArrowDown") {
        k.preventDefault()
        const lo = Number(slider.getAttribute("min"))
        const hi = Number(slider.getAttribute("max"))
        const n = nextKeyboardValue(parseFloat(input.value) || 0, k.key === "ArrowUp" ? 1 : -1, {
          step,
          min: slider.hasAttribute("min") && Number.isFinite(lo) ? lo : undefined,
          max: slider.hasAttribute("max") && Number.isFinite(hi) ? hi : undefined,
          shift: k.shiftKey,
          alt: k.altKey,
        })
        input.value = String(n)
        input.setSelectionRange(input.value.length, input.value.length)
        preview()
      }
    })
    input.addEventListener("input", preview)
    input.addEventListener("blur", (b) => close(true, b))
    // Presses in the field are the field's, so the slider doesn't start a drag under the caret.
    input.addEventListener("pointerdown", (p) => p.stopPropagation())
  }

  const onNumber = (x: number, y: number) => {
    const r = box.getBoundingClientRect()
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }
  // A press on the number never jumps the slider to it: past the drag threshold it drags from the value it had, a
  // pixel of pointer a pixel of track. While typing is active on this slider, drags anywhere on it must not slide the
  // track. When another text input in the panel is focused, a single click opens typing directly; otherwise a single
  // click focuses the slider for arrow-key stepping and double-click opens inline text editing.
  listen(
    slider,
    "pointerdown",
    (e) => {
      const p = e as PointerEvent
      if (slider.hasAttribute("data-typing")) {
        if (!(p.target instanceof Element && p.target.closest(".floatprompt-typein"))) {
          p.preventDefault()
          p.stopImmediatePropagation()
        }
        return
      }
      if (p.button !== 0 || !onNumber(p.clientX, p.clientY)) return
      const active = activeTextField(slider)
      p.preventDefault()
      p.stopImmediatePropagation()
      const api = slider.api
      if (!api) return
      const start = Number(api.getValue())
      const putSidesBack = hold()
      const min = Number(slider.getAttribute("min") ?? 0)
      const max = Number(slider.getAttribute("max") ?? 100)
      const track = slider.querySelector("floatprompt-slider-control")?.getBoundingClientRect().width || slider.getBoundingClientRect().width || 1
      const x0 = p.clientX
      let moved = false
      stopDrag = bindDrag(box, p, {
        threshold: dragThreshold,
        cancelOnEscape: true,
        onStart: () => {
          active?.blur()
          moved = true
          slider.setAttribute("data-dragging", "")
        },
        onMove: ({ x }) => {
          if (moved) api.setValue(start + ((x - x0) / track) * (max - min), { reason: "drag" })
        },
        onEnd: (_e, canceled) => {
          stopDrag = undefined
          if (!moved) {
            if (active && !canceled) {
              active.blur()
              if (slider.isConnected) type("mouse", p.clientX)
            } else if (!canceled && slider.isConnected) {
              api.focus()
            }
            return
          }
          slider.removeAttribute("data-dragging")
          const end = Number(api.getValue())
          // The end is one change, committed as any slider's. UI SDK's setValue with reason "drag" only previews, and a
          // plain setValue commits, but a setValue to the value already there does nothing: so the slider goes back to
          // the start as a step of the drag, then to the end, which commits once.
          api.setValue(start, { reason: "drag" })
          if (canceled || end === start || commitCorners.has(slider)) putSidesBack()
          if (!canceled && end !== start) {
            api.setValue(end)
            setSides(end)
          }
        },
      })
    },
    true,
  )
  listen(slider, "dblclick", (e) => {
    const p = e as MouseEvent
    if (slider.hasAttribute("data-typing") || !onNumber(p.clientX, p.clientY)) return
    p.preventDefault()
    type("mouse", p.clientX)
  })
  listen(slider, "keydown", (e) => {
    const k = e as KeyboardEvent
    if (k.key === "Enter" && !slider.hasAttribute("data-typing")) {
      k.preventDefault()
      type("keyboard")
    }
  })
}
