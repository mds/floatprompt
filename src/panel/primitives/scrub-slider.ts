// Reusable scrub slider primitive combining <floatprompt-slider> markup with bindTyping double-click type-in.

import { attr, esc, flag } from "../render/html.ts"
import { tabIcon } from "../render/icons.ts"
import { bindTyping } from "../render/typing.ts"
import { controlRowMarkup } from "./control-row.ts"

type Listen = (el: EventTarget, type: string, fn: (e: Event) => void, capture?: boolean) => void

export interface SliderMarkupOptions {
  value: number
  min: number
  max: number
  step: number
  id?: string
  className?: string
  ariaLabel?: string
  attrs?: string
  disabled?: boolean
  centerZero?: boolean
  startIcon?: string
  endIcon?: string
  showValue?: boolean
  chipHtml?: string
  valueHtml?: string
}

export interface InlineSliderRowOptions {
  label: string
  param: string
  value: number
  min: number
  max: number
  step: number
  depth: number
  className?: string
}

function sliderIcon(name?: string): string {
  const icon = name && tabIcon(name)
  return icon ? `<span class="floatprompt-slider-icon" aria-hidden="true">${icon}</span>` : ""
}

/** Renders a FloatPrompt UI SDK scrub slider. */
export function sliderMarkup(opts: SliderMarkupOptions): string {
  const cls = opts.className ? ` class="${esc(opts.className)}"` : ""
  const idAttr = opts.id !== undefined ? attr("data-id", opts.id) : ""
  const ariaAttr = opts.ariaLabel ? attr("aria-label", opts.ariaLabel) : ""
  const zeroAttr = opts.centerZero ? attr("data-floatprompt-zero", ((0 - opts.min) / (opts.max - opts.min)) * 100) : ""
  // Keep the SDK value mounted so keyboard and double-click editing share the normal input lifecycle.
  const start = opts.chipHtml || sliderIcon(opts.startIcon)
  const end = sliderIcon(opts.endIcon)
  const valInner = opts.valueHtml ?? "<floatprompt-slider-value></floatprompt-slider-value>"
  return (
    `<floatprompt-slider${cls}${idAttr}${ariaAttr}${attr("default-value", opts.value)}${attr("min", opts.min)}${attr("max", opts.max)}${attr("step", opts.step)}${flag("disabled", opts.disabled)}${zeroAttr}${flag("data-hide-value", opts.showValue === false)}${opts.attrs ?? ""}>` +
    `<floatprompt-slider-control><floatprompt-slider-track><floatprompt-slider-indicator></floatprompt-slider-indicator><floatprompt-slider-thumb></floatprompt-slider-thumb></floatprompt-slider-track></floatprompt-slider-control>` +
    start +
    `<span class="floatprompt-value">${valInner}${end}</span>` +
    `</floatprompt-slider>`
  )
}

/** Renders an inline labeled scrub slider row on the 2-column spine (used by shadows, border, and spring params). */
export function inlineSliderRowMarkup(opts: InlineSliderRowOptions): string {
  return controlRowMarkup({
    tag: "floatprompt-field",
    depth: opts.depth,
    className: opts.className,
    attrs: attr("data-param", opts.param),
    labelHtml: `<floatprompt-field-label class="floatprompt-label">${esc(opts.label)}</floatprompt-field-label>`,
    controlHtml: sliderMarkup({
      value: opts.value,
      min: opts.min,
      max: opts.max,
      step: opts.step,
    }),
  })
}

/** Dim the grip over either endpoint, including icon-only scales. */
export function syncSliderThumbUnder(slider: HTMLElement, thumb: HTMLElement, value: HTMLElement): void {
  const grip = thumb.getBoundingClientRect()
  if (!grip.width) return
  const start = slider.querySelector(":scope > .floatprompt-slider-icon")?.getBoundingClientRect()
  const overStart = start && grip.right + 2 > start.left && grip.left - 2 < start.right
  slider.toggleAttribute("data-floatprompt-under", overStart || grip.right + 2 > value.getBoundingClientRect().left)
}

/** Tracks the grip while the slider moves. */
export function bindSliderThumbUnder(slider: HTMLElement, listen: Listen, onDestroy?: (fn: () => void) => void): void {
  const thumb = slider.querySelector<HTMLElement>("floatprompt-slider-thumb")
  const number = slider.querySelector<HTMLElement>(".floatprompt-value")
  if (!thumb || !number) return
  const win = slider.ownerDocument.defaultView
  let frame = 0
  let dead = false
  const syncUnder = () => {
    if (dead || frame) return
    const run = () => {
      frame = 0
      if (dead || !slider.isConnected) return
      syncSliderThumbUnder(slider, thumb, number)
    }
    frame = win ? win.requestAnimationFrame(run) : requestAnimationFrame(run)
  }
  onDestroy?.(() => {
    dead = true
    if (frame) {
      ;(win?.cancelAnimationFrame ?? cancelAnimationFrame)(frame)
      frame = 0
    }
  })
  syncUnder()
  for (const type of ["valuechange", "pointerenter", "focusin"]) listen(slider, type, syncUnder)
}

/** Wires double-click type-in, number-drag, and thumb-over-digits dimming on any <floatprompt-slider>. */
export function bindScrubSlider(slider: HTMLElement, listen: Listen, onDestroy: (fn: () => void) => void): void {
  bindSliderThumbUnder(slider, listen, onDestroy)
  bindTyping(slider, listen, onDestroy)
}
