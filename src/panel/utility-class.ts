// The utility class to change on an element when its value came from one (Tailwind's `.p-4`), for the agent to change
// the className in source rather than the utility's CSS rule. Worked out from the property that changed, not just the
// matched rule's class (so editing a single side doesn't rewrite an axis pair like `px-6`).

import type { Snap } from "./types.ts"

/** The utility prefix for each property a spacing or size utility sets. */
const PREFIX: Record<string, string> = {
  padding: "p",
  "padding-top": "pt",
  "padding-right": "pr",
  "padding-bottom": "pb",
  "padding-left": "pl",
  margin: "m",
  "margin-top": "mt",
  "margin-right": "mr",
  "margin-bottom": "mb",
  "margin-left": "ml",
  gap: "gap",
  "row-gap": "gap-y",
  "column-gap": "gap-x",
  width: "w",
  height: "h",
}

/** The sides each box prefix sets. */
const COVERS: Record<string, string[]> = { "": ["top", "right", "bottom", "left"], x: ["left", "right"], y: ["top", "bottom"], t: ["top"], r: ["right"], b: ["bottom"], l: ["left"] }

/** A utility class as a selector: its sign, prefix and step (`.-mt-2`, `.px-1\.5`). */
function parse(selector: string): { variant: string; neg: string; prefix: string; n: string } | undefined {
  // A variant before it (`md:`, `hover:`), escaped in the selector (`.md\:p-8`), kept on every class written.
  const m = /^\.((?:[a-z0-9-]+\\:)*)(-?)([a-z][a-z0-9-]*?)-(\d+(?:\\?\.\d+)?)$/.exec(selector.trim())
  return m ? { variant: (m[1] ?? "").replace(/\\:/g, ":"), neg: m[2] ?? "", prefix: m[3] ?? "", n: (m[4] ?? "").replace("\\", "") } : undefined
}

const nameOf = (u: { variant: string; neg: string; prefix: string; n: string }) => `${u.variant}${u.neg}${u.prefix}-${u.n}`

/** A box prefix's kind (p or m) and the sides it sets: `px` is p over left and right. */
function box(prefix: string): { kind: string; sides: string[] } | undefined {
  const m = /^([pm])([xytrbl]?)$/.exec(prefix)
  return m ? { kind: m[1] ?? "", sides: COVERS[m[2] ?? ""] ?? [] } : undefined
}

/** A step of a utility scale's CSS (`calc(var(--spacing) * 6)`): its number. */
const stepOf = (css: string): number | undefined => {
  const m = /^calc\(var\(--[\w-]+\) \* (-?[\d.]+)\)$/.exec(css.trim())
  return m?.[1] === undefined ? undefined : Number(m[1])
}

/** What the record says to change on the element: the classes it has, and the ones it gets. */
export interface UtilityChange {
  from: string
  to: string
  /** For a value between steps: the nearest step's class, if the person wants the scale kept. */
  near?: string
}

/**
 * The class change for a value that came from a utility class: `property` changed to `value` (px), its rule `selector`,
 * the rules setting some of its sides over it (`others`), and the scale's steps (`snaps`). Nothing when the rule isn't a
 * utility of a prefix and a number, or the property isn't one a spacing or size utility sets.
 */
export function utilityChange(property: string, value: number, selector: string, others: readonly string[] = [], snaps: readonly Snap[] = [], code?: number): UtilityChange | undefined {
  const own = parse(selector)
  const prefix = PREFIX[property]
  if (!own || !prefix) return undefined
  // The px of one step: from the scale's steps (`calc(var(--spacing) * N)`), or, for a literal utility (Tailwind v3,
  // shadcn's `p-6 { padding: 1.5rem }`), 4px when its number times 4 is the code's value.
  const unit = snaps
    .map((s) => (typeof s.value === "number" ? { v: s.value, m: stepOf(s.css) } : undefined))
    .find((x): x is { v: number; m: number } => !!x && x.m !== undefined && x.m !== 0)
  const literal = code !== undefined && Math.abs(Number(own.n) * 4 - Math.abs(code)) < 1e-6 ? 4 : undefined
  const px = unit ? unit.v / unit.m : literal
  if (!px) return undefined
  // A step, halves too (`p-3.5`); between them, the value itself in brackets (`pl-[43px]`) and the nearest step.
  const m = Math.round((value / px) * 1000) / 1000
  const onStep = Math.abs(m * 2 - Math.round(m * 2)) < 1e-6
  const at = (p: string, n: number) => `${own.variant}${n < 0 ? "-" : ""}${p}-${Math.abs(n)}`
  const cls = (p: string) => (onStep ? at(p, m) : `${own.variant}${p}-[${value}px]`)
  const near = !onStep ? at(prefix, Math.round(m)) : undefined
  const kind = box(prefix)
  // All the way around: every utility of its kind that set a side goes, for the one class (`px-6 py-2` → `p-3`).
  if (kind && kind.sides.length === 4) {
    const all = [own, ...others.map(parse).filter((u): u is NonNullable<typeof u> => !!u && box(u.prefix)?.kind === kind.kind)]
    const from = [...new Set(all.map(nameOf))].join(" ")
    const to = cls(prefix)
    return from === to ? undefined : { from, to, ...(near ? { near } : {}) }
  }
  // One side: a class setting only that side changes; one setting more sides stays, and the side's own class follows it
  // (`px-6` → `px-6 pl-8`), as Tailwind orders a side after its axis.
  const ownBox = box(own.prefix)
  const from = nameOf(own)
  if (kind && ownBox && ownBox.kind === kind.kind && ownBox.sides.length > 1) return { from, to: `${from} ${cls(prefix)}`, ...(near ? { near } : {}) }
  const to = cls(own.prefix === prefix || !kind ? own.prefix : prefix)
  return from === to ? undefined : { from, to, ...(near ? { near } : {}) }
}

/**
 * A utility class: a digit, a variant's colon, an arbitrary value's brackets, a fraction, or a common one-word utility.
 * It says how an element looks, not what it is, so it never names an element or its kind (pick.ts, declare-from.ts).
 */
export const isUtilityClass = (cls: string): boolean =>
  /[\d:[\]/!]|^-/.test(cls) ||
  /^z-(?:\d+|auto)$/.test(cls) ||
  /^(?:flex|grid|block|inline|hidden|relative|absolute|fixed|sticky|static|container|truncate|italic|underline|uppercase|lowercase|capitalize|border|shadow|rounded|transition|antialiased|grow|shrink|contents|isolate|invisible|visible|outline|ring|blur|transform|filter|sr-only|not-sr-only|prose)$/.test(cls) ||
  // Tailwind's families, by their first word (`rounded-md`, `text-sm`, `items-center`, `bg-primary`).
  /^(?:rounded|shadow|border|text|font|items|justify|content|self|place|flex|grid|inline|bg|ring|outline|leading|tracking|overflow|object|cursor|select|pointer|whitespace|break|decoration|opacity|order|col|row|inset|top|right|bottom|left|transition|duration|ease|delay|animate|aspect|fill|stroke|gap|space|divide|align|list|underline|line|truncate|backdrop|drop|mix|origin|scale|rotate|translate|skew)-[a-z0-9-]+$/.test(cls)
