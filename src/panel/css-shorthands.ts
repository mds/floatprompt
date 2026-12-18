// Which CSS properties set which: one shared table for the token probe, the rule finder and the source lookup.

/** A shorthand's parts. */
export const LONGHANDS: Record<string, string[]> = {
  padding: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  margin: ["margin-top", "margin-right", "margin-bottom", "margin-left"],
  inset: ["top", "right", "bottom", "left"],
  gap: ["row-gap", "column-gap"],
  "border-radius": ["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"],
  "border-width": ["border-top-width", "border-right-width", "border-bottom-width", "border-left-width"],
  "border-style": ["border-top-style", "border-right-style", "border-bottom-style", "border-left-style"],
  "border-color": ["border-top-color", "border-right-color", "border-bottom-color", "border-left-color"],
}

/** The Radius field for an individual corner, retaining any picked-element scope prefix. */
export function radiusOfCorner(id: string): string | undefined {
  const corner = /^((?:.*::)?)border-(?:top|bottom)-(?:left|right)-radius$/.exec(id)
  return corner ? `${corner[1]}border-radius` : undefined
}

/** The part of a shorthand read for it: a shorthand whose parts differ reads back as several values ("10px 8px"). */
export const PART: Record<string, string> = { padding: "padding-top", margin: "margin-top", gap: "row-gap", "border-radius": "border-top-left-radius", inset: "top" }

/**
 * The shorthands a rule may set a property with, nearest first (a source given for `padding-block-start` wins over
 * `padding`'s), logical ones too: Tailwind v4's `px-4` is `padding-inline`, its `py-2` `padding-block`;
 * a border's width is set by `border-width`, then `border`.
 */
export function shorthandsOf(property: string): string[] {
  const box = /^(padding|margin|inset)-(top|right|bottom|left)$/.exec(property)
  if (box) {
    const [, kind, side] = box
    const axis = side === "left" || side === "right" ? "inline" : "block"
    const start = side === "left" || side === "top" ? "start" : "end"
    return [`${kind}-${axis}-${start}`, `${kind}-${axis}`, `${kind}`]
  }
  const logical = /^(padding|margin)-(?:block|inline)$/.exec(property)
  if (logical?.[1]) return [logical[1]]
  if (property === "row-gap" || property === "column-gap") return ["gap"]
  if (/^border-(?:top|bottom)-(?:left|right)-radius$/.test(property)) return ["border-radius"]
  const edge = /^border-(?:top|right|bottom|left)-(width|style|color)$/.exec(property)
  if (edge) return [`border-${edge[1]}`, "border"]
  if (/^border-(?:width|style|color)$/.test(property)) return ["border"]
  if (property === "background-color") return ["background"]
  // The font shorthand sets every font longhand and the line height (e.g. `body { font: 16px/1.5 … }`).
  if (/^(?:font-(?:size|family|weight|style|variant|stretch)|line-height)$/.test(property)) return ["font"]
  return []
}

/**
 * Every property name a rule may set a property's value with: itself, its shorthands, and, for a shorthand read
 * through one part (PART), that part and its shorthands. The token probe and the rule finder both ask this.
 */
export function settersOf(property: string): string[] {
  const part = PART[property]
  return [...new Set([property, ...shorthandsOf(property), ...(part ? [part, ...shorthandsOf(part)] : [])])]
}

/**
 * A CSS Modules class's own name and module, as the source writes it: css-loader's `Card_card__x7f2a`, and Vite's
 * `_card_1x2ab_1` (its module from the stylesheet's file, `/src/components/Card.module.css`).
 */
export function moduleClass(cls: string, sheet = ""): { local: string; module: string } | undefined {
  const loader = /^([A-Za-z][\w-]*?)_([A-Za-z][\w-]*?)__[\w-]{4,}$/.exec(cls)
  if (loader?.[1] && loader[2]) return { local: loader[2], module: loader[1] }
  const vite = /^_([A-Za-z][\w-]*?)_[a-z0-9]{5}_\d+$/.exec(cls)
  if (vite?.[1]) return { local: vite[1], module: /([^/]+?)(?:\.module)?\.(?:css|scss|sass|less)$/.exec(sheet)?.[1] ?? "its module" }
  return undefined
}

/** Expands a border control value into valid CSS longhand values (`border-width`, `border-style`, `border-color`). */
export function borderLonghands(css: string): { width: string; style: string; color: string } {
  const s = (css || "").trim()
  const styleMatch = /\b(solid|dashed|dotted)\b/i.exec(s)
  const style = (styleMatch?.[1]?.toLowerCase() ?? "solid") as "solid" | "dashed" | "dotted"
  const colorMatch = /(#[0-9a-f]{3,8}|rgba?\([^)]+\)|oklch\([^)]+\)|oklab\([^)]+\)|hsl\([^)]+\)|var\([^)]+\))/i.exec(s)
  const color = colorMatch?.[1] ?? "#FFFFFF29"
  const widths = s
    .replace(/\b(solid|dashed|dotted)\b/gi, "")
    .replace(/(#[0-9a-f]{3,8}|rgba?\([^)]+\)|oklch\([^)]+\)|oklab\([^)]+\)|hsl\([^)]+\)|var\([^)]+\))/gi, "")
    .trim()
    .split(/\s+/)
    .map((t) => parseFloat(t))
    .filter((n) => Number.isFinite(n))
    .map((n) => Math.max(0, Math.min(24, Math.round(n))))
  const top = widths[0] ?? 1
  const right = widths[1] ?? top
  const bottom = widths[2] ?? top
  const left = widths[3] ?? right
  const uniform = top === right && top === bottom && top === left
  return {
    width: uniform ? `${top}px` : `${top}px ${right}px ${bottom}px ${left}px`,
    style,
    color,
  }
}
