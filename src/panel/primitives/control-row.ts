// Canonical 2-column 108px spine control row primitive.

import { attr, esc, flag } from "../render/html.ts"

export interface ControlRowOptions {
  labelHtml?: string
  controlHtml: string
  depth: number
  tag?: "div" | "floatprompt-field"
  tone?: "open" | "closed"
  full?: boolean
  stacked?: boolean
  align?: "top" | "bottom"
  className?: string
  attrs?: string
  endHtml?: string
}

/** Renders a canonical 2-column spine control row (or full-width / stacked variant). */
export function controlRowMarkup(opts: ControlRowOptions): string {
  const tag = opts.tag ?? "div"
  const cls = opts.className ? `floatprompt-row ${opts.className}` : "floatprompt-row"
  const tone = opts.tone ?? "open"
  const alignAttr = opts.align ? attr("data-align", opts.align) : ""
  const fullAttr = flag("data-full", opts.full)
  const stackedAttr = flag("data-stacked", opts.stacked)
  const label = opts.full ? "" : (opts.labelHtml ?? "")
  return (
    `<${tag} class="${esc(cls)}"${attr("data-depth", opts.depth)}${attr("data-tone", tone)}${alignAttr}${fullAttr}${stackedAttr}${opts.attrs ?? ""}>` +
    `${label}${opts.controlHtml}${opts.endHtml ?? ""}` +
    `</${tag}>`
  )
}
