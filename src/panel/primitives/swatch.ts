// Color swatch primitive: rounded-square for raw colors, circular for design tokens, with WCAG-adaptive inner edges.

import { attr, esc } from "../render/html.ts"

export type SwatchEdge = "dark" | "light" | "alpha" | ""
export type SwatchShape = "square" | "circle"

export interface SwatchOptions {
  shape?: SwatchShape
  className?: string
  /** "live" sets style="--fp-live-swatch:..." directly; "data" sets data-swatch="..." for registry hydration. */
  mode?: "live" | "data"
  /** Optional precomputed edge override. */
  edge?: SwatchEdge
  /** When true, paints --fp-live-grad instead of --fp-live-swatch. */
  gradient?: boolean
}

/** Classifies when a swatch needs a 1px inner border to stay distinct from dark/light control fields. */
export function swatchEdge(color: string): SwatchEdge {
  const s = color.trim().toLowerCase()
  if (!s) return ""
  if (s === "transparent") return "alpha"
  // For CSS gradients, sample the first hex or rgb(a) stop so dark/light gradients keep a crisp 1px inner edge.
  if (/^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.test(s)) {
    const firstStop = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})\b|rgba?\([^)]+\)/i.exec(s)?.[0]
    return firstStop ? swatchEdge(firstStop) : ""
  }
  let r = 0
  let g = 0
  let b = 0
  let a = 1
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s)?.[1]
  if (hex) {
    if (hex.length <= 4) {
      r = parseInt(hex[0]! + hex[0]!, 16)
      g = parseInt(hex[1]! + hex[1]!, 16)
      b = parseInt(hex[2]! + hex[2]!, 16)
      if (hex.length === 4) a = parseInt(hex[3]! + hex[3]!, 16) / 255
    } else {
      r = parseInt(hex.slice(0, 2), 16)
      g = parseInt(hex.slice(2, 4), 16)
      b = parseInt(hex.slice(4, 6), 16)
      if (hex.length === 8) a = parseInt(hex.slice(6, 8), 16) / 255
    }
  } else {
    const rgb = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(s)
    if (!rgb) return ""
    r = Number(rgb[1])
    g = Number(rgb[2])
    b = Number(rgb[3])
    if (rgb[4] !== undefined) a = rgb[5] === "%" ? Number(rgb[4]) / 100 : Number(rgb[4])
  }
  if (a < 0.55) return "alpha"
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  if (lum < 0.085) return "dark"
  if (lum > 0.55) return "light"
  return ""
}

/** Rejects CSS-injection characters and unsafe functions before interpolating a color or gradient into `style="..."`. */
function safeStyleColor(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed || /[;{}"]|\\/.test(trimmed) || /(?:url|expression|image-set)\s*\(/i.test(trimmed)) return ""
  return trimmed
}

/** Renders a color swatch: 12px rounded-square for raw colors, or circular for design tokens. */
export function swatchMarkup(color: string, opts: SwatchOptions = {}): string {
  const shape = opts.shape ?? "square"
  const mode = opts.mode ?? "live"
  const safe = safeStyleColor(color)
  const edge = opts.edge !== undefined ? opts.edge : swatchEdge(safe)
  const cls = opts.className ? `floatprompt-swatch ${opts.className}` : "floatprompt-swatch"
  const shapeAttr = shape === "circle" ? attr("data-swatch-shape", "circle") : ""
  const colorAttr = opts.gradient
    ? safe
      ? ` style="--fp-live-grad:${esc(safe)}"`
      : ""
    : mode === "data"
      ? attr("data-swatch", safe)
      : safe
        ? ` style="--fp-live-swatch:${esc(safe)}"`
        : ""
  const edgeAttr = opts.gradient ? "" : edge ? attr("data-swatch-edge", edge) : ""
  return `<i class="${esc(cls)}"${shapeAttr}${colorAttr}${edgeAttr} aria-hidden="true"></i>`
}
