// Reusable tooltip primitive wrapping any trigger element in FloatPrompt's UI SDK tooltip parts.

import { esc } from "../render/html.ts"

export interface TipOptions {
  className?: string
  attrs?: string
  contentAttrs?: string
}

/** Wraps trigger markup in a <floatprompt-tooltip> with standard dark tooltip styling. */
export function tip(triggerHtml: string, text: string, opts: TipOptions = {}): string {
  const cls = opts.className ? ` class="${esc(opts.className)}"` : ""
  const extra = opts.attrs ?? ""
  const contentExtra = opts.contentAttrs ?? ""
  return (
    `<floatprompt-tooltip${cls}${extra}>` +
    `<floatprompt-tooltip-trigger>${triggerHtml}</floatprompt-tooltip-trigger>` +
    `<floatprompt-tooltip-content class="floatprompt-tip"${contentExtra}>${esc(text)}</floatprompt-tooltip-content>` +
    `</floatprompt-tooltip>`
  )
}
