// Reusable option row and option list primitives for choice lists, Design Tokens, and Color Picker Tokens tab.

import { attr, esc, flag } from "../render/html.ts"

export interface OptionRowOptions {
  value: string
  label: string
  desc?: string
  leadHtml?: string
  endHtml?: string
  disabled?: boolean
  thumb?: boolean
  className?: string
  attrs?: string
}

export interface OptionListOptions {
  label: string
  itemsHtml: string
  value?: string
  id?: string
  layout?: string
  disabled?: boolean
  className?: string
  attrs?: string
}

/** Renders one selectable option row backed by <floatprompt-radio>. */
export function optionRowMarkup(opts: OptionRowOptions): string {
  const cls = opts.className ? `floatprompt-option ${opts.className}` : "floatprompt-option"
  const parts =
    `${opts.thumb ? attr("data-thumb-option", "") : ""}` +
    `${opts.desc ? attr("data-two", "") : ""}` +
    `${flag("data-ruled-out", opts.disabled)}` +
    `${opts.attrs ?? ""}`
  const text = opts.desc
    ? `<span class="floatprompt-optiontext"><span>${esc(opts.label)}</span><small>${esc(opts.desc)}</small></span>`
    : `<span class="floatprompt-optiontext"><span>${esc(opts.label)}</span></span>`
  return (
    `<label class="${esc(cls)}"${parts}>` +
    `<floatprompt-radio${attr("value", opts.value)}${flag("disabled", opts.disabled)}><floatprompt-radio-indicator></floatprompt-radio-indicator></floatprompt-radio>` +
    `${opts.leadHtml ?? ""}${text}${opts.endHtml ?? ""}` +
    `</label>`
  )
}

/** Renders a selectable list backed by <floatprompt-radio-group>. */
export function optionListMarkup(opts: OptionListOptions): string {
  const cls = opts.className ? ` class="${esc(opts.className)}"` : ""
  const idAttr = opts.id ? attr("data-id", opts.id) : ""
  const valAttr = opts.value !== undefined && opts.value !== "" ? attr("default-value", opts.value) : ""
  const layoutAttr = opts.layout ? attr("data-layout", opts.layout) : ""
  return (
    `<floatprompt-radio-group${cls}${idAttr}${attr("aria-label", opts.label)}${valAttr}${layoutAttr}${flag("disabled", opts.disabled)}${opts.attrs ?? ""}>` +
    `${opts.itemsHtml}` +
    `</floatprompt-radio-group>`
  )
}
