// Reusable 24px icon action button / toggle primitive for Rail 1/2/3 actions with built-in tooltip.

import { attr, esc, flag } from "../render/html.ts"
import { NAVIGATION_CHEVRON } from "../render/icons.ts"
import type { ActionControl } from "../types.ts"
import { tip } from "./tooltip.ts"

export interface IconActionOptions {
  icon: string
  label: string
  tipText?: string
  toggle?: boolean
  pressed?: boolean
  disabled?: boolean
  boxClass?: string
  buttonClass?: string
  boxAttrs?: string
  buttonAttrs?: string
  tipClass?: string
  tipAttrs?: string
}

/** Renders a 24px icon button or toggle wrapped in a tooltip. */
export function iconActionMarkup(opts: IconActionOptions): string {
  const tag = opts.toggle ? "floatprompt-toggle" : "floatprompt-button"
  const boxCls = opts.boxClass ? ` class="${esc(opts.boxClass)}"` : ""
  const btnCls = opts.buttonClass ?? "floatprompt-resetbtn"
  const pressedAttr = opts.toggle ? flag("default-pressed", opts.pressed) : ""
  const trigger =
    `<${tag}${boxCls}${opts.boxAttrs ?? ""}${pressedAttr}>` +
    `<button type="button" class="${esc(btnCls)}"${attr("aria-label", opts.label)}${opts.buttonAttrs ?? ""}${flag("disabled", opts.disabled)}>${opts.icon}</button>` +
    `</${tag}>`
  if (opts.tipText === "") return trigger
  return tip(trigger, opts.tipText ?? opts.label, { className: opts.tipClass, attrs: opts.tipAttrs })
}

/** A full-width action or a destination row. Both dispatch the same UI SDK action event. */
export function actionButtonMarkup(control: ActionControl, depth: number, preview = ""): string {
  const { id, label, layout, pending } = control
  const navigation = layout === "navigation"
  const compact = navigation && control.compact ? attr("data-layout", "compact") : ""
  const spinner = pending ? '<span class="floatprompt-spinner" aria-hidden="true"></span>' : ""
  const content = navigation
    ? `${preview}<span class="floatprompt-optiontext"><span>${esc(label)}</span></span><span class="floatprompt-iconbox">${NAVIGATION_CHEVRON}</span>`
    : esc(label)
  return (
    `<floatprompt-button class="floatprompt-buttonbox"${attr("data-depth", depth)} style="--fp-live-depth:${depth}" data-tone="open"${attr("data-action", id ?? label ?? "")}${navigation ? attr("data-layout", layout) : ""}>` +
    `<button type="button" class="floatprompt-button"${compact}${flag("data-pending", pending)}>${spinner}${content}</button></floatprompt-button>`
  )
}
