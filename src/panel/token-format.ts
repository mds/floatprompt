// A token's own form, kept when FloatPrompt writes it back (preserving oklch gamut/precision and shadcn bare HSL
// channel tokens like `222 47% 11%` used inside `hsl(var(--x))`).
// A length token keeps its unit, and a derived one its offset: shadcn's `--radius-md: calc(var(--radius) - 2px)` is
// edited through --radius, the element showing its own radius.

/** How a value reaches its token: the token's color form, or a length's unit and the offset from it. */
export interface Via {
  /** A color token's own form: `oklch()`, bare HSL channels for `hsl(var(--x))`, or hex. */
  format?: "oklch" | "hsl-channels" | "hex"
  /** A length token's own unit. */
  unit?: "px" | "rem" | "em"
  /** The element's value less this is the token's: shadcn's `calc(var(--radius) - 2px)` has -2. */
  offset?: number
  /** For an em token, the font size in px of the element that uses it, which its em is measured against. */
  em?: number
  /**
   * A `light-dark(a, b)` token: which branch the element shows (0 light, 1 dark), written in `format`, and the other
   * branch's text, kept as it is.
   */
  lightDark?: { side: 0 | 1; other: string }
}

/** A `light-dark(a, b)` value's two branches, split at its top-level comma; nothing for any other value. */
export function lightDarkParts(raw: string): [string, string] | undefined {
  const text = raw.trim()
  const m = /^light-dark\(([\s\S]*)\)$/i.exec(text)
  if (!m?.[1]) return undefined
  let depth = 0
  for (let i = 0; i < m[1].length; i++) {
    const ch = m[1][i]
    if (ch === "(") depth++
    else if (ch === ")") depth--
    else if (ch === "," && depth === 0) return [m[1].slice(0, i).trim(), m[1].slice(i + 1).trim()]
  }
  return undefined
}

/** A color token's form, from what it holds. */
export function colorFormat(raw: string): Via["format"] {
  const text = raw.trim()
  if (/^oklch\(/i.test(text)) return "oklch"
  if (/^-?[\d.]+(?:deg)?\s+[\d.]+%\s+[\d.]+%(?:\s*\/\s*[\d.]+%?)?$/.test(text)) return "hsl-channels"
  return "hex"
}

const channels = (hex: string): [number, number, number] => {
  const h = hex.replace("#", "")
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]
}
/** An 8-digit hex's alpha as CSS's ` / a`, or nothing when it's opaque. */
const alphaOf = (hex: string): string => {
  const h = hex.replace("#", "")
  if (h.length !== 8) return ""
  const a = parseInt(h.slice(6, 8), 16) / 255
  return a >= 1 ? "" : ` / ${trim(a, 3)}`
}
const trim = (n: number, places: number): string => String(Number(n.toFixed(places)))

/** A hex color in a token's own form. */
export function writeColor(hex: string, format: Via["format"]): string {
  if (format === "oklch") return hexToOklch(hex)
  if (format === "hsl-channels") return hexToHslChannels(hex)
  return hex
}

/** sRGB hex to `oklch(L C H)`, Björn Ottosson's OKLab. */
export function hexToOklch(hex: string): string {
  const lin = channels(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  const [r, g, b] = lin
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const C = Math.sqrt(A * A + B * B)
  const H = C < 1e-4 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360
  // Four decimal places for L and C, two for H, to avoid sRGB round-trip drift.
  return `oklch(${trim(L, 4)} ${trim(C, 4)} ${trim(H, 2)}${alphaOf(hex)})`
}

/** sRGB hex to bare HSL channels, `222.2 47.4% 11.2%`, as shadcn writes them. */
export function hexToHslChannels(hex: string): string {
  const [r, g, b] = channels(hex)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  let h = 0
  let s = 0
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1))
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h = (h * 60 + 360) % 360
  }
  return `${trim(h, 1)} ${trim(s * 100, 1)}% ${trim(l * 100, 1)}%${alphaOf(hex)}`
}

/** What a color token holds, as something the canvas reads: bare channels wrapped in hsl(). */
export const readableColor = (raw: string, format: Via["format"]): string => (format === "hsl-channels" ? `hsl(${raw.trim()})` : raw)

/** A length in px, for the element, written into its token: the offset taken off, in the token's unit. */
export function writeLength(px: number, via: Via, rootFontSize: number, elementFontSize: number): string {
  const value = px - (via.offset ?? 0)
  if (via.unit === "rem") return `${trim(value / (rootFontSize || 16), 4)}rem`
  if (via.unit === "em") return `${trim(value / (elementFontSize || 16), 4)}em`
  return `${trim(value, 3)}px`
}

/**
 * A value as its token holds it: a length in the token's unit less its offset, a color in its form. One function for
 * the page and the record, so the agent writes what the page shows.
 */
export function tokenText(value: unknown, via: Via, rootFontSize: number, elementFontSize = rootFontSize): string | undefined {
  if (typeof value === "number" && (via.unit || via.offset)) return writeLength(value, via, rootFontSize, via.em ?? elementFontSize)
  if (typeof value === "string" && via.lightDark) {
    const own = writeColor(value, via.format)
    return via.lightDark.side === 0 ? `light-dark(${own}, ${via.lightDark.other})` : `light-dark(${via.lightDark.other}, ${own})`
  }
  if (typeof value === "string" && via.format && via.format !== "hex") return writeColor(value, via.format)
  return undefined
}
