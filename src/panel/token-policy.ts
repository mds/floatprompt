// Token policy: resolves which page CSS custom properties back a computed value and how a control binds or snaps to
// them. declareFrom lays controls out; this decides from browser probe results (token-probe.ts) whether a value binds
// directly to a CSS custom property, snaps gently to the project's scale, or stays the element's own, and what the
// record says about it.

import { SIDES, tokenPx } from "./lengths.ts"
import type { Control, PageToken, SliderControl, Snap, StyleSnapshot } from "./types.ts"

/** The token policy for one element's snapshot. */
export function createTokenPolicy(snap: StyleSnapshot, offerTokens: boolean) {
  /**
   * A token the property follows directly (k = 1, offset = 0), with its value and where it is defined. Editing the
   * control updates the CSS variable itself so every element referencing it updates together.
   */
  const tokenOf = (property: string, kind: "length" | "color"): (PageToken & { target: string; offset: number; alias?: string; unthemed?: string; sheet?: string; alsoIn?: string[]; raw?: string }) | undefined => {
    const link = offerTokens ? snap.linked?.(property, kind) : undefined
    // A step of a scale isn't redefined: the element moves along the scale (snapsFor), written `var(--size-8)` rather
    // than mutating the shared step definition for every use.
    if (!link || link.k !== 1 || link.media || snap.isStep?.(link.name)) return undefined
    const token = snap.tokens.find((t) => t.name === link.name)
    return token ? { ...token, target: link.target, offset: link.offset, ...(link.alias ? { alias: link.alias } : {}), ...(link.unthemed ? { unthemed: link.unthemed } : {}), ...(link.sheet ? { sheet: link.sheet } : {}), ...(link.alsoIn ? { alsoIn: link.alsoIn } : {}), ...(link.raw ? { raw: link.raw } : {}) } : undefined
  }
  /** Why a value that follows a token stays the element's own: the token changes in a media query. */
  const mediaHelp = (property: string, kind: "length" | "color"): { help: string; tokenMedia: string } | Record<string, never> => {
    const link = offerTokens ? snap.linked?.(property, kind) : undefined
    return link?.media ? { help: `This follows ${link.name}, which changes in a media query, so a change here is this element's own.`, tokenMedia: link.name } : {}
  }
  // A token control sets the token where it's defined; its element's source line isn't where the change goes, so it
  // carries none (the report names the token instead). The token's text at the pick is its code's own form, for the
  // record (preserving exact oklch precision), and the token the element's rule names when this is its base.
  const asToken = <C extends Control | undefined>(c: C, token: PageToken & { target: string; alias?: string; unthemed?: string; sheet?: string; alsoIn?: string[]; raw?: string }): C => {
    if (!c) return c
    const { source: _source, ...rest } = c as Control
    const uses = snap.uses?.(token.name)
    return {
      ...rest,
      target: token.target,
      property: token.name,
      token: token.name,
      // Its definition as the source writes it (`var(--blue-9)`), never its computed value.
      tokenRaw: token.raw ?? token.value,
      ...(token.alias ? { tokenAlias: token.alias } : {}),
      ...(token.unthemed ? { tokenUnthemed: token.unthemed } : {}),
      ...(token.sheet ? { tokenSheet: token.sheet } : {}),
      ...(token.alsoIn?.length ? { tokenAlso: token.alsoIn } : {}),
      ...(uses ? { tokenUses: uses } : {}),
      help: `Sets ${token.name}, so everything that uses it changes too.`,
    } as C
  }
  /**
   * Project scale steps a length slider gently snaps toward: scale multiples (`calc(var(--spacing) * 4)`, read as k = 4
   * of `--spacing`) or discrete scale tokens (`--space-6`), each written in its native CSS syntax.
   */
  const snapsFor = (property: string, tokens: Record<string, number> | undefined, max: number): Snap[] | undefined => {
    const link = offerTokens ? snap.linked?.(property, "length") : undefined
    const base = link && link.offset === 0 && link.k !== 0 && link.k !== 1 ? snap.tokens.find((t) => t.name === link.name) : undefined
    const step = base ? tokenPx(base.value, snap.rootFontSize) : undefined
    if (link && base && step && step > 0) {
      // Steps past the slider's end too, since its range grows to hold a value set past it (room.ts); a pulled-in
      // margin (`-mt-4`, k below 0) gets the negative steps.
      // As far as the slider reaches and a little past it (its range grows: room.ts); 512px was 129 steps a side.
      const reach = Math.max(max, 2 * Math.abs(link.k * step))
      const sign = link.k < 0 ? -1 : 1
      const out: Snap[] = []
      for (let m = 0; m * step <= reach; m++) out.push({ value: Math.round(sign * m * step * 1000) / 1000, name: `${base.name.slice(2)} × ${sign * m}`, css: `calc(var(${base.name}) * ${sign * m})` })
      return out
    }
    return tokens ? Object.entries(tokens).filter(([, v]) => v <= max).map(([name, v]) => ({ value: v, name: name.slice(2), css: `var(${name})` })) : undefined
  }
  // The rules that set some sides over the shorthand's (Tailwind's `.px-6` over `.p-4`'s left and right): the agent sees
  // them, and that All alone isn't where every side comes from.
  const withOthers = <C extends SliderControl>(kind: "padding" | "margin", c: C): C => {
    if (!c.rule || !offerTokens) return c
    const others = [...new Set(SIDES.map((side) => snap.ruled?.(`${kind}-${side}`, "length")?.selector).filter((sel): sel is string => !!sel && sel !== c.rule?.selector))]
    return others.length ? { ...c, rule: { ...c.rule, others } } : c
  }
  // Padding is one token only when every side follows that same token (a side set on its own keeps the sides apart).
  const oneToken = (kind: "padding" | "margin", c: Control | undefined) => {
    if (!c?.token) return false
    const each = SIDES.map((side) => tokenOf(`${kind}-${side}`, "length"))
    return each.every((t) => t && t.name === c.token && t.target === c.target)
  }
  return { tokenOf, mediaHelp, asToken, snapsFor, withOthers, oneToken }
}
