// Shared labeled X/Y fields for pads, curve handles and shadow offsets.
import { bindDrag, dragThreshold } from "@ui-sdk/core"
import { nextKeyboardValue } from "../increments.ts"
import { snapAxis } from "../pad.ts"
import { attr, esc } from "../render/html.ts"
import type { Listen } from "../render/registry.ts"

interface Coordinate {
  label: string
  value: number
  unit?: string
}

export function coordinatePairMarkup(name: string, x: Coordinate, y: Coordinate, pairClass = "", inputClass = ""): string {
  const field = (axis: "x" | "y", { label, value, unit }: Coordinate) =>
    `<label class="floatprompt-padcell"><span class="floatprompt-padaxis">${esc(label)}</span>` +
    `<span class="floatprompt-padpill" data-axis="${axis}"><span class="floatprompt-padval">` +
    `<floatprompt-input class="floatprompt-padnumbox"><input class="${esc(("floatprompt-padnum " + inputClass).trim())}" type="text" inputmode="decimal"${attr("value", value)}${attr("aria-label", `${name}, ${label}`)} /></floatprompt-input>` +
    (unit && unit !== "px" ? `<span class="floatprompt-unit">${esc(unit)}</span>` : "") +
    `</span></span></label>`
  return `<div class="${esc(("floatprompt-padreadouts " + pairClass).trim())}">${field("x", x)}${field("y", y)}</div>`
}

interface CoordinateOptions {
  min: number
  max: number
  step: number
  dragStep?: number
  read: () => number
  preview: (value: number) => void
  commit: (value: number) => void
  onDestroy?: ((fn: () => void) => void) | undefined
}

/** Click to type, drag to scrub. Previews share a single undo step and Escape restores the starting value. */
export function bindCoordinateInput(input: HTMLInputElement, listen: Listen, opts: CoordinateOptions): void {
  const { min, max, step, dragStep = step } = opts
  const snap = (n: number) => snapAxis(n, min, max, step)
  const parse = () => input.value.trim() ? Number(input.value) : NaN
  let before: number | undefined
  const preview = (value: number) => {
    before ??= opts.read()
    if (value !== opts.read()) opts.preview(value)
  }
  const finish = (value: number) => {
    const start = before ?? opts.read()
    before = undefined
    const next = Number.isFinite(value) ? snap(value) : start
    input.value = String(next)
    // Restore the store before committing so undo starts at the original value.
    if (opts.read() !== start) opts.preview(start)
    if (next !== start) opts.commit(next)
  }
  listen(input, "input", () => {
    const value = parse()
    if (Number.isFinite(value)) preview(snap(value))
  })
  listen(input, "change", () => finish(parse()))
  listen(input, "blur", () => {
    if (before !== undefined) finish(parse())
    else input.value = String(opts.read())
  })
  listen(input, "keydown", (e) => {
    const k = e as KeyboardEvent
    if (k.key === "Escape" || k.key === "Enter") {
      k.preventDefault()
      k.stopPropagation()
      finish(k.key === "Escape" ? NaN : parse())
      input.blur()
    } else if (k.key === "ArrowUp" || k.key === "ArrowDown") {
      k.preventDefault()
      k.stopPropagation()
      const value = snap(nextKeyboardValue(opts.read(), k.key === "ArrowUp" ? 1 : -1, {
        step: dragStep, min, max, shift: k.shiftKey, alt: k.altKey,
      }))
      input.value = String(value)
      preview(value)
    }
  })

  const cell = input.closest<HTMLElement>(".floatprompt-padcell")!
  let stop: (() => void) | undefined
  opts.onDestroy?.(() => stop?.())
  listen(cell, "pointerdown", (e) => {
    const p = e as PointerEvent
    if (p.button !== 0 || (p.target === input && document.activeElement === input)) return
    p.preventDefault()
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    const start = opts.read()
    stop?.()
    stop = bindDrag(cell, p, {
      threshold: dragThreshold,
      cancelOnEscape: true,
      onMove: ({ x, event }) => {
        const delta = Math.round(x - p.clientX) * dragStep * (event.shiftKey ? 10 : 1)
        const value = snap(start + delta)
        input.value = String(value)
        preview(value)
      },
      onEnd: (_, canceled) => {
        stop = undefined
        if (before !== undefined) finish(canceled ? NaN : opts.read())
        else if (!canceled) {
          input.focus({ preventScroll: true })
          input.select()
        }
      },
    })
  })
}
