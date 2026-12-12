// Reusable disclosure row header markup and chevron openchange binding.

import { attr, esc } from "../render/html.ts"
import { chevron } from "../render/icons.ts"
import { detailOf, type Listen } from "../render/registry.ts"

export interface DisclosureRowOptions {
  name: string
  open: boolean
  leadHtml?: string
  readoutHtml?: string
  actionsHtml?: string
  closeMarkHtml?: string
  rowClass?: string
  rowAttrs?: string
  triggerWrapClass?: string
  triggerClass?: string
  nameClass?: string
  chevronClass?: string
  ariaLabel?: string
  /** When true (default), chevron sits inside the trigger's .floatprompt-headend; when false, chevron sits inside actionsHtml. */
  inlineChevron?: boolean
}

/** Renders a full-width clickable disclosure header row with optional readout, actions, and Rail 1 chevron. */
export function disclosureRowMarkup(opts: DisclosureRowOptions): string {
  const rowCls = opts.rowClass ?? "floatprompt-headrow"
  const trigWrapCls = opts.triggerWrapClass ? ` class="${esc(opts.triggerWrapClass)}"` : ""
  const trigCls = opts.triggerClass ? `floatprompt-head ${opts.triggerClass}` : "floatprompt-head"
  const nameCls = opts.nameClass ? `floatprompt-headname ${opts.nameClass}` : "floatprompt-headname"
  const chevCls = opts.chevronClass ? `floatprompt-iconbox ${opts.chevronClass}` : "floatprompt-iconbox"
  const aria = opts.ariaLabel ? attr("aria-label", opts.ariaLabel) : ""
  const inlineChevron = opts.inlineChevron !== false
  const headEnd = inlineChevron
    ? `<span class="floatprompt-headend">${opts.readoutHtml ?? ""}<span class="${esc(chevCls)}" aria-hidden="true">${chevron(opts.open ? 1 : 0)}${opts.closeMarkHtml ?? ""}</span></span>`
    : opts.readoutHtml
      ? `<span class="floatprompt-headend">${opts.readoutHtml}</span>`
      : ""
  return (
    `<div class="${esc(rowCls)}"${opts.rowAttrs ?? ""}>` +
    `<floatprompt-collapsible-trigger${trigWrapCls}>` +
    `<button type="button" class="${esc(trigCls)}"${aria}>` +
    `${opts.leadHtml ?? ""}` +
    `<span class="${esc(nameCls)}">${esc(opts.name)}</span>` +
    `${headEnd}` +
    `</button>` +
    `</floatprompt-collapsible-trigger>` +
    `${opts.actionsHtml ?? ""}` +
    `</div>`
  )
}

/** Keeps a collapsible disclosure's chevron icon synced with UI SDK openchange events. */
export function bindDisclosureChevron(
  collapsible: HTMLElement,
  listen: Listen,
  opts: { chevronSelector?: string; onToggle?: (open: boolean) => void } = {},
): void {
  const selector = opts.chevronSelector ?? ".floatprompt-iconbox"
  const chevEl = collapsible.querySelector<HTMLElement>(selector)
  listen(collapsible, "openchange", (e) => {
    const open = detailOf(e).value === true
    if (chevEl) chevEl.innerHTML = chevron(open ? 1 : 0)
    opts.onToggle?.(open)
  })
}
