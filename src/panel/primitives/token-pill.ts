// Bound design token stadium pill primitive: compact pill with optional 8x8 circular color swatch.

import { esc, flag } from "../render/html.ts"
import { swatchMarkup } from "./swatch.ts"

export interface TokenPillOptions {
  name: string
  swatch?: string
}

/** Renders a bound design token stadium pill with an optional leading 8x8 circular swatch. */
export function tokenPillMarkup(opts: TokenPillOptions): string {
  const lead = opts.swatch ? swatchMarkup(opts.swatch, { shape: "circle", mode: "live" }) : ""
  const displayName = opts.name.replace(/^--/, "")
  return (
    `<span class="floatprompt-tokenval">` +
    `<span class="floatprompt-tokenlead" data-tok-lead${flag("hidden", !lead)}>${lead}</span>` +
    `<span class="floatprompt-tokenname" data-tok-name>${esc(displayName)}</span>` +
    `</span>`
  )
}
