// Reusable segmented control primitive + hidden-mount / popover-open indicator sync.

import { attr, esc, flag } from "../render/html.ts"
import { tip } from "./tooltip.ts"

export interface SegmentedItemOptions {
  value: string
  contentHtml: string
  tipText?: string
  ariaLabel?: string
  className?: string
  attrs?: string
}

export interface SegmentedOptions {
  label: string
  value: string
  itemsHtml: string
  id?: string
  className?: string
  attrs?: string
  disabled?: boolean
}

/** Renders one item inside a <floatprompt-segmented-control>, optionally wrapped in a tooltip. */
export function segmentedItemMarkup(opts: SegmentedItemOptions): string {
  const cls = opts.className ? ` class="${esc(opts.className)}"` : ""
  const aria = opts.ariaLabel ? attr("aria-label", opts.ariaLabel) : ""
  const item =
    `<floatprompt-segmented-control-item${cls}${attr("value", opts.value)}${aria}${opts.attrs ?? ""}>` +
    `${opts.contentHtml}` +
    `</floatprompt-segmented-control-item>`
  return opts.tipText ? tip(item, opts.tipText) : item
}

/** Renders a <floatprompt-segmented-control> with its animated indicator. */
export function segmentedMarkup(opts: SegmentedOptions): string {
  const cls = opts.className ? ` class="${esc(opts.className)}"` : ""
  const idAttr = opts.id !== undefined ? attr("data-id", opts.id) : ""
  return (
    `<floatprompt-segmented-control${cls}${idAttr}${attr("aria-label", opts.label)}${attr("default-value", opts.value)}${flag("disabled", opts.disabled)}${opts.attrs ?? ""}>` +
    `<floatprompt-segmented-control-indicator></floatprompt-segmented-control-indicator>` +
    `${opts.itemsHtml}` +
    `</floatprompt-segmented-control>`
  )
}

/** Measures and applies the active tab's position/width to a segmented control indicator (fixes hidden-mount popovers). */
export function syncSegmentedIndicator(el: HTMLElement | null | undefined): void {
  if (!el) return
  const ind = el.querySelector<HTMLElement>('[data-slot="segmented-control-indicator"]')
  const checked =
    el.querySelector<HTMLElement>('[data-slot="segmented-control-item"][data-checked]') ??
    el.querySelector<HTMLElement>('[data-slot="segmented-control-item"]')
  if (!ind || !checked || checked.offsetWidth <= 0) return
  ind.style.setProperty("--segmented-control-indicator-left", `${checked.offsetLeft}px`)
  ind.style.setProperty("--segmented-control-indicator-width", `${checked.offsetWidth}px`)
}
