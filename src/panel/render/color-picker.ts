// Color picker popover: WCAG contrast header with auto-fix + boundary curve canvas,
// 2D HSB area, existing eyedropper beside stacked Hue & Opacity sliders, format selector (HSB default, Hex, RGB, HSL,
// CSS) with segmented channel inputs, and project color swatches.

import { readColor } from "../bind.ts"
import {
  optionListMarkup,
  optionRowMarkup,
  segmentedItemMarkup,
  segmentedMarkup,
  swatchMarkup,
  syncSegmentedIndicator,
  tip,
  type SwatchEdge,
} from "../primitives/index.ts"
import { attr, esc } from "./html.ts"
import { chevron, EYEDROPPER } from "./icons.ts"
import type { Listen } from "./registry.ts"

export type ColorInputFormat = "hsb" | "hex" | "rgb" | "hsl" | "css"
export type ContrastCategory = "auto" | "large" | "normal" | "graphics"
export type ContrastLevel = "aa" | "aaa"

export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

export interface Hsb {
  h: number
  s: number
  b: number
}

export interface Hsl {
  h: number
  s: number
  l: number
}

const COLOR_FORMAT_KEY = "floatprompt:color-format"
const CONTRAST_PREF_KEY = "floatprompt:color-contrast"

const CONTRAST_ICON =
  '<svg class="floatprompt-cp-icon" viewBox="0 0 12 12" fill="none" aria-hidden="true"><circle cx="6" cy="6" r="4.75" stroke="currentColor" stroke-width="1.2"/><path d="M6 1.25A4.75 4.75 0 0 1 6 10.75Z" fill="currentColor"/></svg>'
const CHECK_ICON =
  '<svg class="floatprompt-cp-icon" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 6.3 5 8.8 9.5 3.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const FAIL_ICON =
  '<svg class="floatprompt-cp-icon" viewBox="0 0 12 12" fill="none" aria-hidden="true"><circle cx="6" cy="6" r="4.5" stroke="currentColor" stroke-width="1.2"/><path d="M3 9 9 3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))

export function parseHexRgba(value: string): Rgba | undefined {
  const s = value.trim()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s)?.[1]
  if (hex) {
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0]! + hex[0]!, 16)
      const g = parseInt(hex[1]! + hex[1]!, 16)
      const b = parseInt(hex[2]! + hex[2]!, 16)
      const a = hex.length === 4 ? parseInt(hex[3]! + hex[3]!, 16) / 255 : 1
      return { r, g, b, a }
    }
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
    return { r, g, b, a }
  }
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(s)
  if (!rgb) return undefined
  const rawA = rgb[4]
  const a = rawA === undefined ? 1 : rawA.endsWith("%") ? parseFloat(rawA) / 100 : parseFloat(rawA)
  return {
    r: clamp(Math.round(Number(rgb[1])), 0, 255),
    g: clamp(Math.round(Number(rgb[2])), 0, 255),
    b: clamp(Math.round(Number(rgb[3])), 0, 255),
    a: clamp(Number.isFinite(a) ? a : 1, 0, 1),
  }
}

export function rgbaToHex({ r, g, b, a }: Rgba): string {
  const h2 = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0")
  const alphaByte = clamp(Math.round(a * 255), 0, 255)
  const base = `#${h2(r)}${h2(g)}${h2(b)}`
  return (alphaByte < 255 ? `${base}${h2(alphaByte)}` : base).toUpperCase()
}

export function rgbToHsb(r: number, g: number, b: number): Hsb {
  const rn = clamp(r, 0, 255) / 255
  const gn = clamp(g, 0, 255) / 255
  const bn = clamp(b, 0, 255) / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  const s = max === 0 ? 0 : (d / max) * 100
  return { h: Math.round(h) % 360, s: Math.round(s), b: Math.round(max * 100) }
}

function hsbToRgbFloat(h: number, s: number, b: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360
  const sn = clamp(s, 0, 100) / 100
  const vn = clamp(b, 0, 100) / 100
  const c = vn * sn
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1))
  const m = vn - c
  let r = 0
  let g = 0
  let bl = 0
  if (hn < 60) [r, g, bl] = [c, x, 0]
  else if (hn < 120) [r, g, bl] = [x, c, 0]
  else if (hn < 180) [r, g, bl] = [0, c, x]
  else if (hn < 240) [r, g, bl] = [0, x, c]
  else if (hn < 300) [r, g, bl] = [x, 0, c]
  else [r, g, bl] = [c, 0, x]
  return { r: (r + m) * 255, g: (g + m) * 255, b: (bl + m) * 255 }
}

export function hsbToRgb(h: number, s: number, b: number): { r: number; g: number; b: number } {
  const f = hsbToRgbFloat(h, s, b)
  return { r: Math.round(f.r), g: Math.round(f.g), b: Math.round(f.b) }
}

export function rgbToHsl(r: number, g: number, b: number): Hsl {
  const rn = clamp(r, 0, 255) / 255
  const gn = clamp(g, 0, 255) / 255
  const bn = clamp(b, 0, 255) / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const d = max - min
  let h = 0
  let s = 0
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1))
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h: Math.round(h) % 360, s: Math.round(s * 100), l: Math.round(l * 100) }
}

export function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360
  const sn = clamp(s, 0, 100) / 100
  const ln = clamp(l, 0, 100) / 100
  const c = (1 - Math.abs(2 * ln - 1)) * sn
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1))
  const m = ln - c / 2
  let r = 0
  let g = 0
  let bl = 0
  if (hn < 60) [r, g, bl] = [c, x, 0]
  else if (hn < 120) [r, g, bl] = [x, c, 0]
  else if (hn < 180) [r, g, bl] = [0, c, x]
  else if (hn < 240) [r, g, bl] = [0, x, c]
  else if (hn < 300) [r, g, bl] = [x, 0, c]
  else [r, g, bl] = [c, 0, x]
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((bl + m) * 255),
  }
}

export function compositeOver(fg: Rgba, bg: { r: number; g: number; b: number }): { r: number; g: number; b: number } {
  const a = clamp(fg.a, 0, 1)
  if (a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b }
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  }
}

export function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const ch = (v: number) => {
    const n = clamp(v, 0, 255) / 255
    return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
}

export function wcagContrast(fg: Rgba, bg: { r: number; g: number; b: number }): number {
  const l1 = relativeLuminance(compositeOver(fg, bg))
  const l2 = relativeLuminance(bg)
  const hi = Math.max(l1, l2)
  const lo = Math.min(l1, l2)
  return (hi + 0.05) / (lo + 0.05)
}

export function contrastThreshold(category: Exclude<ContrastCategory, "auto">, level: ContrastLevel): number {
  if (category === "graphics") return 3
  if (category === "large") return level === "aaa" ? 4.5 : 3
  return level === "aaa" ? 7 : 4.5
}

/**
 * For a fixed hue `h`, saturation `s` (0..100), opacity `alpha` (0..1), and opaque background `bg`, returns the
 * brightness interval `[failLow, failHigh]` (in 0..100) where WCAG contrast falls below `threshold`, or undefined when
 * every brightness passes at that saturation.
 */
export function failingBrightnessBand(
  h: number,
  s: number,
  alpha: number,
  bg: { r: number; g: number; b: number },
  threshold: number,
): { low: number; high: number } | undefined {
  const bgLum = relativeLuminance(bg)
  const ratioAt = (b: number) => wcagContrast({ ...hsbToRgbFloat(h, s, b), a: alpha }, bg)
  const lowTargetLum = (bgLum + 0.05) / threshold - 0.05
  const highTargetLum = threshold * (bgLum + 0.05) - 0.05

  // Brightness monotonically increases relative luminance for fixed (h, s, alpha); float RGB keeps the curve smooth.
  const lumAt = (b: number) => relativeLuminance(compositeOver({ ...hsbToRgbFloat(h, s, b), a: alpha }, bg))

  const findAtLum = (target: number): number | undefined => {
    const l0 = lumAt(0)
    const l100 = lumAt(100)
    if (target < l0 || target > l100) return undefined
    let lo = 0
    let hi = 100
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2
      if (lumAt(mid) < target) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }

  let failLow = 0
  if (lowTargetLum >= 0) {
    const darkEdge = findAtLum(lowTargetLum)
    if (darkEdge !== undefined) failLow = darkEdge
    else if (ratioAt(0) >= threshold && ratioAt(100) >= threshold) return undefined
  }
  let failHigh = 100
  if (highTargetLum <= 1) {
    const lightEdge = findAtLum(highTargetLum)
    if (lightEdge !== undefined) failHigh = lightEdge
  }
  if (failLow >= failHigh) return undefined
  return { low: failLow, high: failHigh }
}

/** Finds the nearest (s, b) at hue `h` that meets `threshold` WCAG contrast against `bg` (Figma autocorrect). */
export function findContrastFix(
  h: number,
  s: number,
  b: number,
  alpha: number,
  bg: { r: number; g: number; b: number },
  threshold: number,
): { s: number; b: number } | undefined {
  const passes = (sat: number, br: number) => wcagContrast({ ...hsbToRgb(h, sat, br), a: alpha }, bg) >= threshold
  if (passes(s, b)) return { s, b }

  const candidatesAt = (sat: number): number[] => {
    const band = failingBrightnessBand(h, sat, alpha, bg, threshold)
    if (!band) return [b]
    const out: number[] = []
    if (band.low > 0) {
      const dark = Math.max(0, Math.floor(band.low))
      if (passes(sat, dark)) out.push(dark)
      else if (dark > 0 && passes(sat, dark - 1)) out.push(dark - 1)
    }
    if (band.high < 100) {
      const light = Math.min(100, Math.ceil(band.high))
      if (passes(sat, light)) out.push(light)
      else if (light < 100 && passes(sat, light + 1)) out.push(light + 1)
    }
    return out
  }

  // First try adjusting brightness at the current saturation (Figma's vertical snap onto the curve).
  const direct = candidatesAt(s)
  if (direct.length) {
    direct.sort((a, c) => Math.abs(a - b) - Math.abs(c - b))
    return { s, b: direct[0]! }
  }

  // Otherwise search neighboring saturations for the closest passing point.
  let best: { s: number; b: number; dist: number } | undefined
  for (let sat = 0; sat <= 100; sat += 2) {
    for (const br of candidatesAt(sat)) {
      const dist = Math.hypot(sat - s, br - b)
      if (!best || dist < best.dist) best = { s: sat, b: br, dist }
    }
  }
  return best ? { s: best.s, b: best.b } : undefined
}

const FORMAT_LABELS: Record<ColorInputFormat, string> = {
  hsb: "HSB",
  hex: "Hex",
  rgb: "RGB",
  hsl: "HSL",
  css: "CSS",
}

function readFormat(win: Window | null | undefined): ColorInputFormat {
  try {
    const v = win?.localStorage.getItem(COLOR_FORMAT_KEY)
    if (v === "hsb" || v === "hex" || v === "rgb" || v === "hsl" || v === "css") return v
  } catch {
    // Storage unavailable.
  }
  return "hsb"
}

function writeFormat(win: Window | null | undefined, fmt: ColorInputFormat): void {
  try {
    win?.localStorage.setItem(COLOR_FORMAT_KEY, fmt)
  } catch {
    // Storage unavailable.
  }
}

function readContrastPref(win: Window | null | undefined): { category: ContrastCategory; level: ContrastLevel } {
  try {
    const raw = JSON.parse(win?.localStorage.getItem(CONTRAST_PREF_KEY) ?? "null") as { category?: string; level?: string } | null
    const category: ContrastCategory =
      raw?.category === "auto" || raw?.category === "large" || raw?.category === "normal" || raw?.category === "graphics"
        ? raw.category
        : "auto"
    const level: ContrastLevel = raw?.level === "aaa" ? "aaa" : "aa"
    return { category, level }
  } catch {
    return { category: "auto", level: "aa" }
  }
}

function writeContrastPref(win: Window | null | undefined, pref: { category: ContrastCategory; level: ContrastLevel }): void {
  try {
    win?.localStorage.setItem(CONTRAST_PREF_KEY, JSON.stringify(pref))
  } catch {
    // Storage unavailable.
  }
}

export interface ColorPickerToken {
  name: string
  value: string
  edge?: "" | "light" | "dark" | "alpha"
}

export interface ColorPickerMarkupOptions {
  id: string
  name: string
  value: string
  swatches?: string
  tokens?: readonly ColorPickerToken[]
  activeToken?: string
}

/** Shared Figma-style color picker markup using UI SDK parts (select, popover, radio-group, segmented-control, button, input). */
export function colorPickerMarkup({ id, name, value, swatches = "", tokens, activeToken }: ColorPickerMarkupOptions): string {
  const fmtItems = (["hsb", "hex", "rgb", "hsl", "css"] as const)
    .map((f) => `<floatprompt-select-item${attr("value", f)}${attr("data-cp-fmt", f)}>${FORMAT_LABELS[f]}</floatprompt-select-item>`)
    .join("")
  const hasTokens = Boolean(tokens && tokens.length > 0)
  const normVal = value.trim().toUpperCase()
  const activeTokVal =
    tokens?.find((t) => (activeToken && t.name === activeToken) || t.value.trim().toUpperCase() === normVal)?.value.trim().toUpperCase() ?? ""
  const modeBar = hasTokens
    ? segmentedMarkup({
        label: "Color mode",
        value: "custom",
        className: "floatprompt-cp-mode",
        attrs: " data-cp-mode",
        itemsHtml:
          segmentedItemMarkup({ value: "custom", contentHtml: "Custom" }) +
          segmentedItemMarkup({ value: "tokens", contentHtml: "Tokens" }),
      })
    : ""
  const tokenPane = hasTokens
    ? `<div class="floatprompt-cp-pane floatprompt-cp-tokens" data-cp-pane="tokens" hidden>` +
      optionListMarkup({
        label: `${name} tokens`,
        value: activeTokVal,
        className: "floatprompt-tokengroup",
        attrs: " data-cp-token-list",
        itemsHtml: tokens!
          .map((t) => {
            const hex = t.value.trim().toUpperCase()
            const label = t.name.replace(/^--/, "")
            const edge = (t.edge as SwatchEdge | undefined) ?? undefined
            return optionRowMarkup({
              value: hex,
              label,
              className: "floatprompt-tokopt",
              attrs: attr("data-cp-tok-hex", hex),
              leadHtml: swatchMarkup(t.value, { shape: "circle", mode: "live", edge }),
            })
          })
          .join(""),
      }) +
      `</div>`
    : ""
  return (
    `<floatprompt-color-picker${attr("data-id", id)}${attr("aria-label", name)}${attr("default-value", value)} format="hex">` +
    `${modeBar}` +
    `<div class="floatprompt-cp-pane" data-cp-pane="custom">` +
    `<div class="floatprompt-cp-top" data-cp-contrast-bar>` +
    `<span class="floatprompt-cp-ratio" data-cp-ratio>${CONTRAST_ICON}<span data-cp-ratio-text>1.0 : 1</span></span>` +
    `<span class="floatprompt-cp-contrast-end">` +
    `<floatprompt-popover class="floatprompt-cp-cpop" data-cp-cpop>` +
    `<span class="floatprompt-field floatprompt-cp-aapill" data-cp-aapill>` +
    tip(
      `<floatprompt-button class="floatprompt-cp-fixbox" data-cp-fix-box><button type="button" class="floatprompt-cp-fixbtn" data-cp-fix>${FAIL_ICON}<span data-cp-badge-text>AA</span></button></floatprompt-button>`,
      "",
      { contentAttrs: " data-cp-fix-tip" },
    ) +
    `<floatprompt-popover-trigger><button type="button" class="floatprompt-cp-badge" data-cp-csettings aria-label="Contrast settings"><span class="floatprompt-cp-passlabel" data-cp-pass-label>${CHECK_ICON}<span data-cp-pass-text>AA</span></span><span class="floatprompt-iconbox">${chevron()}</span></button></floatprompt-popover-trigger>` +
    `</span>` +
    `<floatprompt-popover-content class="floatprompt-list floatprompt-cp-cmenu" data-cp-cmenu side="bottom" align="end">` +
    `<floatprompt-popover-title class="floatprompt-hiddentitle">Contrast settings</floatprompt-popover-title>` +
    `<span class="floatprompt-cp-menulabel">Category</span>` +
    `<floatprompt-radio-group class="floatprompt-cp-radiogroup" data-cp-cat-group aria-label="Contrast category" default-value="auto">` +
    `<floatprompt-radio class="floatprompt-cp-menuitem" value="auto" data-cp-cat="auto"><span data-cp-cat-auto-label>Auto</span></floatprompt-radio>` +
    `<floatprompt-radio class="floatprompt-cp-menuitem" value="large" data-cp-cat="large">Large text</floatprompt-radio>` +
    `<floatprompt-radio class="floatprompt-cp-menuitem" value="normal" data-cp-cat="normal">Normal text</floatprompt-radio>` +
    `<floatprompt-radio class="floatprompt-cp-menuitem" value="graphics" data-cp-cat="graphics">Graphics</floatprompt-radio>` +
    `</floatprompt-radio-group>` +
    `<span class="floatprompt-cp-menusep" aria-hidden="true"></span>` +
    `<span class="floatprompt-cp-menulabel">Level</span>` +
    `<floatprompt-radio-group class="floatprompt-cp-radiogroup" data-cp-lvl-group aria-label="Contrast level" default-value="aa">` +
    `<floatprompt-radio class="floatprompt-cp-menuitem" value="aa" data-cp-lvl="aa">AA</floatprompt-radio>` +
    `<floatprompt-radio class="floatprompt-cp-menuitem" value="aaa" data-cp-lvl="aaa">AAA</floatprompt-radio>` +
    `</floatprompt-radio-group>` +
    `</floatprompt-popover-content>` +
    `</floatprompt-popover>` +
    `</span>` +
    `</div>` +
    `<floatprompt-color-picker-area>` +
    `<canvas class="floatprompt-cp-curve" data-cp-curve aria-hidden="true"></canvas>` +
    `<floatprompt-color-picker-area-thumb></floatprompt-color-picker-area-thumb>` +
    `</floatprompt-color-picker-area>` +
    `<div class="floatprompt-cp-sliders-row">` +
    tip(
      `<floatprompt-color-picker-eye-dropper><button type="button" class="floatprompt-eyedropper" aria-label="Pick from the screen">${EYEDROPPER}</button></floatprompt-color-picker-eye-dropper>`,
      "Pick from the screen",
    ) +
    `<div class="floatprompt-cp-sliders">` +
    `<floatprompt-color-picker-slider channel="hue"><floatprompt-color-picker-slider-thumb></floatprompt-color-picker-slider-thumb></floatprompt-color-picker-slider>` +
    `<floatprompt-color-picker-slider channel="alpha"><floatprompt-color-picker-slider-thumb></floatprompt-color-picker-slider-thumb></floatprompt-color-picker-slider>` +
    `</div>` +
    `</div>` +
    `<div class="floatprompt-cp-inputs-row">` +
    `<div class="floatprompt-cp-fmtwrap">` +
    `<floatprompt-select class="floatprompt-cp-fmtselect" data-cp-format-select aria-label="Color format" default-value="hsb">` +
    `<floatprompt-select-trigger><button type="button" class="floatprompt-field floatprompt-selectfield floatprompt-cp-fmtbtn" data-cp-format-btn aria-label="Color format"><span data-cp-format-label>HSB</span><span class="floatprompt-iconbox">${chevron()}</span></button></floatprompt-select-trigger>` +
    `<floatprompt-select-content class="floatprompt-list" data-cp-format-menu side="bottom" align="start">${fmtItems}</floatprompt-select-content>` +
    `</floatprompt-select>` +
    `</div>` +
    `<div class="floatprompt-cp-channels" data-cp-channels>` +
    `<floatprompt-input class="floatprompt-cp-chbox" data-cp-chbox="0"><input class="floatprompt-cp-ch" data-cp-ch="0" aria-label="Hue" inputmode="numeric" /></floatprompt-input>` +
    `<floatprompt-input class="floatprompt-cp-chbox" data-cp-chbox="1"><input class="floatprompt-cp-ch" data-cp-ch="1" aria-label="Saturation" inputmode="numeric" /></floatprompt-input>` +
    `<floatprompt-input class="floatprompt-cp-chbox" data-cp-chbox="2"><input class="floatprompt-cp-ch" data-cp-ch="2" aria-label="Brightness" inputmode="numeric" /></floatprompt-input>` +
    `<span class="floatprompt-cp-alphawrap" data-cp-alpha-wrap>` +
    `<floatprompt-input class="floatprompt-cp-chbox" data-cp-chbox="3"><input class="floatprompt-cp-ch floatprompt-cp-ch-alpha" data-cp-ch="3" aria-label="Opacity" inputmode="numeric" /></floatprompt-input>` +
    `<span class="floatprompt-cp-pct" aria-hidden="true">%</span>` +
    `</span>` +
    `</div>` +
    `<div class="floatprompt-cp-csswrap" data-cp-css-wrap hidden>` +
    `<floatprompt-color-picker-input><input${attr("aria-label", `${name}, any CSS color`)} /></floatprompt-color-picker-input>` +
    `</div>` +
    `</div>` +
    `${swatches ? `<div class="floatprompt-cp-swatches">${swatches}</div>` : ""}` +
    `</div>` +
    `${tokenPane}` +
    `</floatprompt-color-picker>`
  )
}

/** Parses any CSS color string (hex, rgb/rgba, oklch, oklab, color(display-p3 ...)) into RGBA. */
function parseBgColor(doc: Document, raw: string): Rgba | undefined {
  const direct = parseHexRgba(raw)
  if (direct) return direct
  const resolved = readColor(doc, raw)
  if ("value" in resolved) return parseHexRgba(resolved.value)
  return undefined
}

/** Finds an opaque RGB background behind `el` (or falls back to document body / root / white). */
function resolveContrastContext(
  doc: Document,
  targetSelector?: string,
  property?: string,
): { bg: { r: number; g: number; b: number }; autoCategory: Exclude<ContrastCategory, "auto"> } {
  const win = doc.defaultView
  const fallbackBg = () => {
    if (win) {
      const bodyBg = doc.body ? parseBgColor(doc, win.getComputedStyle(doc.body).backgroundColor) : undefined
      if (bodyBg && bodyBg.a > 0.5) return { r: bodyBg.r, g: bodyBg.g, b: bodyBg.b }
      const rootBg = doc.documentElement ? parseBgColor(doc, win.getComputedStyle(doc.documentElement).backgroundColor) : undefined
      if (rootBg && rootBg.a > 0.5) return { r: rootBg.r, g: rootBg.g, b: rootBg.b }
    }
    return { r: 255, g: 255, b: 255 }
  }
  if (!win || !targetSelector) return { bg: fallbackBg(), autoCategory: "graphics" }
  let el: Element | null = null
  try {
    el = doc.querySelector(targetSelector)
  } catch {
    el = null
  }
  if (!el) return { bg: fallbackBg(), autoCategory: "graphics" }
  const isText = property === "color"
  let autoCategory: Exclude<ContrastCategory, "auto"> = "graphics"
  if (isText) {
    const cs = win.getComputedStyle(el)
    const size = parseFloat(cs.fontSize) || 16
    const weight = parseFloat(cs.fontWeight) || 400
    autoCategory = size >= 24 || (size >= 18.66 && weight >= 700) ? "large" : "normal"
  }
  let cur: Element | null = isText ? el : el.parentElement
  while (cur) {
    const parsed = parseBgColor(doc, win.getComputedStyle(cur).backgroundColor)
    if (parsed && parsed.a > 0.5) return { bg: { r: parsed.r, g: parsed.g, b: parsed.b }, autoCategory }
    cur = cur.parentElement
  }
  return { bg: fallbackBg(), autoCategory }
}

/** Extracts the active hue (0..360) from the UI SDK color area's CSS variable so 2D drags keep exact hue without RGB rounding jank. */
function areaHueOf(area: HTMLElement | null, win: Window | null): number | undefined {
  if (!area || !win) return undefined
  const bg = win.getComputedStyle(area).getPropertyValue("--color-area-background")
  const hsl = /hsl\(\s*([\d.]+)/i.exec(bg)
  if (hsl?.[1]) return ((Number(hsl[1]) % 360) + 360) % 360
  const rgb = /rgb\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(bg)
  if (rgb) return rgbToHsb(Number(rgb[1]), Number(rgb[2]), Number(rgb[3])).h
  return undefined
}

export interface BindColorPickerOptions {
  el: HTMLElement
  listen: Listen
  targetSelector?: string
  property?: string
  onDestroy?: (fn: () => void) => void
}

/** Wires format switching (HSB default), segmented channel inputs, WCAG contrast bar, curve canvas, and autocorrect. */
export function bindColorPicker({ el, listen, targetSelector, property, onDestroy }: BindColorPickerOptions): { sync: (value: string) => void } {
  const doc = el.ownerDocument
  const win = doc.defaultView
  let dead = false
  let rafMode = 0
  let rafOpen = 0
  let rafInit = 0
  onDestroy?.(() => {
    dead = true
    if (rafMode) win?.cancelAnimationFrame(rafMode)
    if (rafOpen) win?.cancelAnimationFrame(rafOpen)
    if (rafInit) win?.cancelAnimationFrame(rafInit)
    rafMode = 0
    rafOpen = 0
    rafInit = 0
  })
  const picker = el as HTMLElement & { api?: { getValue: () => string; setValue: (v: string, opts?: { reason?: string }) => boolean } }
  const area = el.querySelector<HTMLElement>("floatprompt-color-picker-area")
  const curveCanvas = el.querySelector<HTMLCanvasElement>("[data-cp-curve]")
  const ratioText = el.querySelector<HTMLElement>("[data-cp-ratio-text]")
  const fixBox = el.querySelector<HTMLElement>("[data-cp-fix-box]")
  const fixBtn = el.querySelector<HTMLButtonElement>("[data-cp-fix]")
  const passLabel = el.querySelector<HTMLElement>("[data-cp-pass-label]")
  const passText = el.querySelector<HTMLElement>("[data-cp-pass-text]")
  const fixTip = el.querySelector<HTMLElement>("[data-cp-fix-tip]")
  const cPop = el.querySelector<HTMLElementTagNameMap["floatprompt-popover"]>("[data-cp-cpop]")
  const cMenu = el.querySelector<HTMLElement>("[data-cp-cmenu]")
  const catGroup = el.querySelector<HTMLElementTagNameMap["floatprompt-radio-group"]>("[data-cp-cat-group]")
  const lvlGroup = el.querySelector<HTMLElementTagNameMap["floatprompt-radio-group"]>("[data-cp-lvl-group]")
  const formatSelect = el.querySelector<HTMLElementTagNameMap["floatprompt-select"]>("[data-cp-format-select]")
  const formatLabel = el.querySelector<HTMLElement>("[data-cp-format-label]")
  const channelsWrap = el.querySelector<HTMLElement>("[data-cp-channels]")
  const cssWrap = el.querySelector<HTMLElement>("[data-cp-css-wrap]")
  const cssInput = cssWrap?.querySelector<HTMLInputElement>("input") ?? null
  const chBoxes = [0, 1, 2, 3].map((i) => el.querySelector<HTMLElementTagNameMap["floatprompt-input"]>(`[data-cp-chbox="${i}"]`))
  const chInputs = [0, 1, 2, 3].map((i) => el.querySelector<HTMLInputElement>(`[data-cp-ch="${i}"]`))

  let format: ColorInputFormat = readFormat(win)
  let contrastPref = readContrastPref(win)
  let currentRgba: Rgba = parseHexRgba(el.getAttribute("default-value") ?? "#000000") ?? { r: 0, g: 0, b: 0, a: 1 }
  let lastHue = rgbToHsb(currentRgba.r, currentRgba.g, currentRgba.b).h
  let lastCurveInputs = ""
  let lastCurveKey = ""
  let lastFixKey = ""
  let lastContrastMenuKey = ""
  let cachedContrastCtx: ReturnType<typeof resolveContrastContext> | undefined
  let dotPattern: CanvasPattern | null | undefined
  let editingInput: HTMLInputElement | null = null
  let syncingCh = false
  let syncingSelect = false
  let syncingContrast = false

  const pop = el.closest("floatprompt-popover")
  const popContent = el.closest<HTMLElement>("floatprompt-popover-content")
  const isClosed = (): boolean => Boolean(popContent && (popContent.hidden || popContent.getAttribute("data-state") === "closed"))
  const getContrastContext = () => {
    if (!cachedContrastCtx) cachedContrastCtx = resolveContrastContext(doc, targetSelector, property)
    return cachedContrastCtx
  }

  const getDotPattern = (ctx: CanvasRenderingContext2D): CanvasPattern | null => {
    if (dotPattern !== undefined) return dotPattern
    const tile = doc.createElement("canvas")
    tile.width = 4
    tile.height = 4
    const tctx = tile.getContext("2d")
    if (!tctx) {
      dotPattern = null
      return null
    }
    tctx.fillStyle = "rgba(255, 255, 255, 0.30)"
    tctx.fillRect(1.5, 1.5, 1, 1)
    dotPattern = ctx.createPattern(tile, "repeat")
    return dotPattern
  }

  const effectiveCategory = (autoCat: Exclude<ContrastCategory, "auto">): Exclude<ContrastCategory, "auto"> =>
    contrastPref.category === "auto" ? autoCat : contrastPref.category

  const effectiveLevel = (cat: Exclude<ContrastCategory, "auto">): ContrastLevel =>
    cat === "graphics" ? "aa" : contrastPref.level

  const applyColor = (rgba: Rgba) => {
    currentRgba = rgba
    const hex = rgbaToHex(rgba)
    picker.api?.setValue(hex, { reason: "input" })
  }

  const drawCurve = (hue: number, alpha: number, bg: { r: number; g: number; b: number }, threshold: number) => {
    if (!curveCanvas || !area || !win) return
    const inputsKey = `${hue.toFixed(2)}|${alpha.toFixed(3)}|${bg.r},${bg.g},${bg.b}|${threshold}`
    if (inputsKey === lastCurveInputs && lastCurveKey !== "") return
    const rect = curveCanvas.getBoundingClientRect()
    const w = Math.round(rect.width)
    const h = Math.round(rect.height)
    if (w <= 0 || h <= 0) return
    const dpr = Math.max(1, win.devicePixelRatio || 1)
    const curveKey = `${inputsKey}|${w}x${h}@${dpr}`
    if (curveKey === lastCurveKey) {
      lastCurveInputs = inputsKey
      return
    }
    lastCurveInputs = inputsKey
    lastCurveKey = curveKey
    if (curveCanvas.width !== Math.round(w * dpr) || curveCanvas.height !== Math.round(h * dpr)) {
      curveCanvas.width = Math.round(w * dpr)
      curveCanvas.height = Math.round(h * dpr)
    }
    const ctx = curveCanvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    const steps = Math.max(96, Math.min(240, w))
    const raw: Array<{ x: number; yLow: number; yHigh: number; low: number; high: number } | undefined> = []
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * 100
      const band = failingBrightnessBand(hue, s, alpha, bg, threshold)
      if (!band) {
        raw.push(undefined)
        continue
      }
      const x = (i / steps) * w
      raw.push({
        x,
        yHigh: ((100 - band.high) / 100) * h,
        yLow: ((100 - band.low) / 100) * h,
        low: band.low,
        high: band.high,
      })
    }
    const pts = raw.filter((p): p is NonNullable<typeof p> => Boolean(p))
    if (!pts.length) return

    // Figma-style failing contrast region: subtle scrim + crisp dot grid clipped to the failing polygon.
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(pts[0]!.x, pts[0]!.yHigh)
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.yHigh)
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i]!.x, pts[i]!.yLow)
    ctx.closePath()
    ctx.fillStyle = "rgba(0, 0, 0, 0.06)"
    ctx.fill()
    ctx.clip()
    const pattern = getDotPattern(ctx)
    if (pattern) {
      ctx.fillStyle = pattern
      ctx.fillRect(0, 0, w, h)
    } else {
      ctx.fillStyle = "rgba(255, 255, 255, 0.30)"
      const spacing = 4
      for (let gx = 2; gx < w; gx += spacing) {
        for (let gy = 2; gy < h; gy += spacing) {
          ctx.fillRect(gx - 0.5, gy - 0.5, 1, 1)
        }
      }
    }
    ctx.restore()

    // Smooth anti-aliased boundary curve that connects cleanly all the way to the top/bottom/side edges.
    ctx.save()
    ctx.strokeStyle = "rgba(255, 255, 255, 0.88)"
    ctx.lineWidth = 1
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    const strokeEdge = (pickVal: (p: NonNullable<(typeof raw)[number]>) => number, pickY: (p: NonNullable<(typeof raw)[number]>) => number) => {
      const inside = (v: number) => v > 0.05 && v < 99.95
      let drawing = false
      ctx.beginPath()
      for (let i = 0; i < raw.length; i++) {
        const p = raw[i]
        const prev = i > 0 ? raw[i - 1] : undefined
        if (!p) {
          drawing = false
          continue
        }
        const v = pickVal(p)
        const y = pickY(p)
        if (inside(v)) {
          if (!drawing) {
            if (prev) {
              const pv = pickVal(prev)
              if (pv <= 0.05 || pv >= 99.95) {
                const edgeVal = pv <= 0.05 ? 0 : 100
                const t = v !== pv ? clamp((edgeVal - pv) / (v - pv), 0, 1) : 0
                const ex = prev.x + t * (p.x - prev.x)
                const ey = edgeVal === 0 ? h : 0
                ctx.moveTo(ex, ey)
                ctx.lineTo(p.x, y)
              } else {
                ctx.moveTo(p.x, y)
              }
            } else {
              ctx.moveTo(p.x, y)
            }
            drawing = true
          } else {
            ctx.lineTo(p.x, y)
          }
        } else if (drawing && prev && inside(pickVal(prev))) {
          const pv = pickVal(prev)
          const edgeVal = v <= 0.05 ? 0 : 100
          const t = v !== pv ? clamp((edgeVal - pv) / (v - pv), 0, 1) : 1
          const ex = prev.x + t * (p.x - prev.x)
          const ey = edgeVal === 0 ? h : 0
          ctx.lineTo(ex, ey)
          drawing = false
        } else {
          drawing = false
        }
      }
      ctx.stroke()
    }
    strokeEdge((p) => p.low, (p) => p.yLow)
    strokeEdge((p) => p.high, (p) => p.yHigh)
    ctx.restore()
  }

  const syncFormatUi = () => {
    if (formatLabel) formatLabel.textContent = FORMAT_LABELS[format]
    if (formatSelect && formatSelect.api?.getValue?.() !== format) {
      syncingSelect = true
      try {
        formatSelect.api?.setValue?.(format)
      } finally {
        syncingSelect = false
      }
    }
    const isCss = format === "css"
    const isHex = format === "hex"
    if (channelsWrap) {
      channelsWrap.hidden = isCss
      channelsWrap.dataset.mode = format
    }
    if (cssWrap) cssWrap.hidden = !isCss
    const [i0, i1, i2] = chInputs
    const [, b1, b2] = chBoxes
    if (i0) {
      i0.setAttribute("aria-label", isHex ? "Hex" : format === "rgb" ? "Red" : "Hue")
      i0.setAttribute("inputmode", isHex ? "text" : "numeric")
    }
    if (b1) b1.hidden = isHex
    if (i1) {
      i1.hidden = isHex
      i1.setAttribute("aria-label", format === "rgb" ? "Green" : "Saturation")
    }
    if (b2) b2.hidden = isHex
    if (i2) {
      i2.hidden = isHex
      i2.setAttribute("aria-label", format === "rgb" ? "Blue" : format === "hsl" ? "Lightness" : "Brightness")
    }
  }

  const syncContrastMenuUi = (autoCat: Exclude<ContrastCategory, "auto">) => {
    if (!cMenu) return
    const menuKey = `${autoCat}|${contrastPref.category}|${contrastPref.level}`
    if (menuKey === lastContrastMenuKey) return
    lastContrastMenuKey = menuKey
    const autoLabel = cMenu.querySelector<HTMLElement>("[data-cp-cat-auto-label]")
    if (autoLabel) {
      const autoName = autoCat === "large" ? "Large text" : autoCat === "normal" ? "Normal text" : "Graphics"
      autoLabel.textContent = `Auto (${autoName})`
    }
    const cat = effectiveCategory(autoCat)
    const lvl = effectiveLevel(cat)
    syncingContrast = true
    try {
      if (catGroup && catGroup.api?.getValue?.() !== contrastPref.category) catGroup.api?.setValue?.(contrastPref.category)
      if (lvlGroup && lvlGroup.api?.getValue?.() !== lvl) lvlGroup.api?.setValue?.(lvl)
    } finally {
      syncingContrast = false
    }
    const aaaRadio = cMenu.querySelector<HTMLElement>('[data-cp-lvl="aaa"]')
    if (aaaRadio) aaaRadio.toggleAttribute("disabled", cat === "graphics")
  }

  const formatCssValue = ({ r, g, b, a }: Rgba): string =>
    a >= 0.995 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(2))})`

  const sync = (value: string) => {
    const parsed = parseHexRgba(value)
    if (parsed) currentRgba = parsed
    const hsb = rgbToHsb(currentRgba.r, currentRgba.g, currentRgba.b)
    if (isClosed()) {
      if (hsb.s > 0 && hsb.b > 0) lastHue = hsb.h
      return
    }
    // Prefer the color area's exact CSS hue so dragging saturation/brightness never janks the WCAG curve.
    const aHue = areaHueOf(area, win)
    if (aHue !== undefined) lastHue = aHue
    else if (hsb.s > 0 && hsb.b > 0) lastHue = hsb.h
    const alphaPct = Math.round(currentRgba.a * 100)
    const setIfIdle = (idx: number, next: string) => {
      const input = chInputs[idx]
      const box = chBoxes[idx]
      if (!input || input === editingInput) return
      if (input.value === next && box?.api?.getValue?.() === next) return
      syncingCh = true
      try {
        if (box?.api?.setValue) box.api.setValue(next)
        if (input.value !== next) input.value = next
      } finally {
        syncingCh = false
      }
    }
    if (format === "hsb") {
      setIfIdle(0, String(Math.round(lastHue) % 360))
      setIfIdle(1, String(hsb.s))
      setIfIdle(2, String(hsb.b))
    } else if (format === "rgb") {
      setIfIdle(0, String(currentRgba.r))
      setIfIdle(1, String(currentRgba.g))
      setIfIdle(2, String(currentRgba.b))
    } else if (format === "hsl") {
      const hsl = rgbToHsl(currentRgba.r, currentRgba.g, currentRgba.b)
      const h = hsl.s > 0 && hsl.l > 0 && hsl.l < 100 ? hsl.h : Math.round(lastHue) % 360
      setIfIdle(0, String(h))
      setIfIdle(1, String(hsl.s))
      setIfIdle(2, String(hsl.l))
    } else if (format === "hex") {
      setIfIdle(0, rgbaToHex({ ...currentRgba, a: 1 }).slice(1))
    } else if (format === "css" && cssInput && doc.activeElement !== cssInput) {
      const nextCss = formatCssValue(currentRgba)
      cssInput.value = nextCss
      queueMicrotask(() => {
        if (!dead && format === "css" && el.isConnected && doc.activeElement !== cssInput && cssInput.value !== nextCss) cssInput.value = nextCss
      })
    }
    setIfIdle(3, String(alphaPct))

    // Update contrast bar + 2D boundary curve.
    const ctx = getContrastContext()
    const cat = effectiveCategory(ctx.autoCategory)
    const lvl = effectiveLevel(cat)
    const threshold = contrastThreshold(cat, lvl)
    const ratio = wcagContrast(currentRgba, ctx.bg)
    const passes = ratio >= threshold
    const lvlLabel = lvl.toUpperCase()
    if (ratioText) ratioText.textContent = `${ratio.toFixed(2)} : 1`
    if (fixBtn) {
      const fixKey = `${passes ? 1 : 0}|${lvlLabel}|${threshold}`
      if (fixKey !== lastFixKey) {
        lastFixKey = fixKey
        fixBtn.innerHTML = `${passes ? CHECK_ICON : FAIL_ICON}<span data-cp-badge-text>${lvlLabel}</span>`
        fixBtn.toggleAttribute("data-pass", passes)
        fixBtn.toggleAttribute("data-fail", !passes)
        // The hidden action still has a tooltip trigger. Keep its keyboard semantics when it reappears.
        fixBtn.setAttribute("aria-disabled", String(passes))
        fixBtn.setAttribute("aria-label", passes ? `${lvlLabel} contrast met` : `${lvlLabel} contrast not met. Autocorrect`)
        if (fixBox) fixBox.hidden = passes
        if (passLabel) passLabel.hidden = !passes
        if (passText) passText.textContent = lvlLabel
        if (fixTip) fixTip.textContent = passes ? `${lvlLabel} contrast met (${threshold}:1)` : `Click to adjust to ${lvlLabel} (${threshold}:1)`
      }
    }
    syncContrastMenuUi(ctx.autoCategory)
    drawCurve(lastHue, currentRgba.a, ctx.bg, threshold)
  }

  const commitChannelInputs = () => {
    const [i0, i1, i2, i3] = chInputs
    const alphaPct = clamp(Math.round(Number(i3?.value ?? 100)), 0, 100)
    const a = Number.isFinite(alphaPct) ? alphaPct / 100 : currentRgba.a
    if (format === "hex") {
      const raw = (i0?.value ?? "").trim().replace(/^#/, "")
      const parsed = parseHexRgba(`#${raw}`)
      if (parsed) applyColor({ r: parsed.r, g: parsed.g, b: parsed.b, a })
      else sync(rgbaToHex(currentRgba))
      return
    }
    const n0 = Number(i0?.value)
    const n1 = Number(i1?.value)
    const n2 = Number(i2?.value)
    if (!Number.isFinite(n0) || !Number.isFinite(n1) || !Number.isFinite(n2)) {
      sync(rgbaToHex(currentRgba))
      return
    }
    if (format === "hsb") {
      const h = ((Math.round(n0) % 360) + 360) % 360
      lastHue = h
      const rgb = hsbToRgb(h, clamp(n1, 0, 100), clamp(n2, 0, 100))
      applyColor({ ...rgb, a })
    } else if (format === "rgb") {
      applyColor({ r: clamp(Math.round(n0), 0, 255), g: clamp(Math.round(n1), 0, 255), b: clamp(Math.round(n2), 0, 255), a })
    } else if (format === "hsl") {
      const h = ((Math.round(n0) % 360) + 360) % 360
      lastHue = h
      const rgb = hslToRgb(h, clamp(n1, 0, 100), clamp(n2, 0, 100))
      applyColor({ ...rgb, a })
    }
  }

  for (const [idx, input] of chInputs.entries()) {
    if (!input) continue
    const box = chBoxes[idx]
    if (box) {
      listen(box, "valuechange", (e) => {
        if (syncingCh || editingInput === input) return
        const d = (e as CustomEvent<{ value?: string; source?: string }>).detail
        if (d?.source === "agent" || editingInput !== input) {
          if (typeof d?.value === "string" && input.value !== d.value) input.value = d.value
          commitChannelInputs()
        }
      })
    }
    listen(input, "focusin", (e) => e.stopPropagation())
    listen(input, "focus", () => {
      editingInput = input
      input.select()
    })
    listen(input, "blur", () => {
      if (editingInput === input) editingInput = null
      commitChannelInputs()
    })
    listen(input, "keydown", (e) => {
      const k = e as KeyboardEvent
      k.stopPropagation()
      if (k.key === "Enter") {
        k.preventDefault()
        editingInput = null
        commitChannelInputs()
        input.blur()
        return
      }
      if (k.key === "Escape") {
        k.preventDefault()
        editingInput = null
        sync(rgbaToHex(currentRgba))
        input.blur()
        return
      }
      if ((k.key === "ArrowUp" || k.key === "ArrowDown") && !(format === "hex" && idx === 0)) {
        k.preventDefault()
        const delta = (k.key === "ArrowUp" ? 1 : -1) * (k.shiftKey ? 10 : 1)
        const cur = Number(input.value)
        if (!Number.isFinite(cur)) return
        const max = idx === 3 ? 100 : format === "rgb" ? 255 : idx === 0 ? 360 : 100
        const next = idx === 0 && (format === "hsb" || format === "hsl") ? ((cur + delta) % 360 + 360) % 360 : clamp(cur + delta, 0, max)
        input.value = String(next)
        commitChannelInputs()
      }
    })
  }

  if (cssInput) {
    listen(cssInput, "focusin", (e) => e.stopPropagation())
    listen(cssInput, "keydown", (e) => e.stopPropagation())
  }

  if (formatSelect) {
    listen(formatSelect, "valuechange", (e) => {
      if (syncingSelect) return
      const next = String((e as CustomEvent<{ value?: string }>).detail?.value ?? "") as ColorInputFormat
      if (next !== "hsb" && next !== "hex" && next !== "rgb" && next !== "hsl" && next !== "css") return
      format = next
      writeFormat(win, next)
      syncFormatUi()
      sync(rgbaToHex(currentRgba))
    })
  }

  if (catGroup) {
    listen(catGroup, "valuechange", (e) => {
      if (syncingContrast) return
      const next = String((e as CustomEvent<{ value?: string }>).detail?.value ?? "")
      if (next !== "auto" && next !== "large" && next !== "normal" && next !== "graphics") return
      contrastPref = { ...contrastPref, category: next }
      writeContrastPref(win, contrastPref)
      cPop?.api?.close?.()
      sync(rgbaToHex(currentRgba))
    })
  }
  if (lvlGroup) {
    listen(lvlGroup, "valuechange", (e) => {
      if (syncingContrast) return
      const next = String((e as CustomEvent<{ value?: string }>).detail?.value ?? "")
      if (next !== "aa" && next !== "aaa") return
      contrastPref = { ...contrastPref, level: next }
      writeContrastPref(win, contrastPref)
      cPop?.api?.close?.()
      sync(rgbaToHex(currentRgba))
    })
  }

  if (fixBox) {
    listen(fixBox, "action", () => {
      if (fixBox.hidden) return
      const ctx = resolveContrastContext(doc, targetSelector, property)
      const cat = effectiveCategory(ctx.autoCategory)
      const lvl = effectiveLevel(cat)
      const threshold = contrastThreshold(cat, lvl)
      const hsb = rgbToHsb(currentRgba.r, currentRgba.g, currentRgba.b)
      const hue = hsb.s > 0 && hsb.b > 0 ? hsb.h : lastHue
      const fix = findContrastFix(hue, hsb.s, hsb.b, currentRgba.a, ctx.bg, threshold)
      if (!fix) return
      lastHue = hue
      const rgb = hsbToRgb(hue, fix.s, fix.b)
      applyColor({ ...rgb, a: currentRgba.a })
    })
  }

  const modeSwitch = el.querySelector<HTMLElementTagNameMap["floatprompt-segmented-control"]>("[data-cp-mode]")
  const customPane = el.querySelector<HTMLElement>('[data-cp-pane="custom"]')
  const tokensPane = el.querySelector<HTMLElement>('[data-cp-pane="tokens"]')
  const tokenList = el.querySelector<HTMLElementTagNameMap["floatprompt-radio-group"]>("[data-cp-token-list]")
  let syncingTokens = false

  const syncTokenList = (hex: string) => {
    if (!tokenList) return
    const target = hex.trim().toUpperCase()
    const match = tokenList.querySelector<HTMLElement>(`[data-cp-tok-hex="${CSS.escape(target)}"]`)
    const nextVal = match ? target : ""
    if ((tokenList.api?.getValue?.() ?? "") === nextVal) return
    syncingTokens = true
    try {
      tokenList.api?.setValue?.(nextVal)
    } finally {
      syncingTokens = false
    }
  }

  if (modeSwitch && customPane && tokensPane) {
    listen(modeSwitch, "valuechange", (e) => {
      const mode = String((e as CustomEvent<{ value?: string }>).detail?.value ?? "custom")
      const showTokens = mode === "tokens"
      customPane.hidden = showTokens
      tokensPane.hidden = !showTokens
      if (!showTokens) {
        lastCurveInputs = ""
        lastCurveKey = ""
        if (rafMode) win?.cancelAnimationFrame(rafMode)
        rafMode = win?.requestAnimationFrame(() => {
          rafMode = 0
          if (dead || !el.isConnected) return
          sync(picker.api?.getValue?.() || rgbaToHex(currentRgba))
        }) ?? 0
      }
    })
  }

  if (tokenList) {
    listen(tokenList, "valuechange", (e) => {
      if (syncingTokens) return
      const hex = String((e as CustomEvent<{ value?: string }>).detail?.value ?? "")
      const parsed = parseHexRgba(hex)
      if (!parsed) return
      const hsb = rgbToHsb(parsed.r, parsed.g, parsed.b)
      if (hsb.s > 0 && hsb.b > 0) lastHue = hsb.h
      applyColor(parsed)
    })
  }

  const syncModeIndicator = () => syncSegmentedIndicator(modeSwitch)

  // Redraw curve and contrast context when popover opens (so canvas measures non-zero dimensions).
  if (pop) {
    listen(pop, "openchange", (e) => {
      cachedContrastCtx = undefined
      lastCurveInputs = ""
      lastCurveKey = ""
      if (rafOpen) {
        win?.cancelAnimationFrame(rafOpen)
        rafOpen = 0
      }
      if ((e as CustomEvent<{ value?: unknown }>).detail?.value === false) return
      rafOpen = win?.requestAnimationFrame(() => {
        rafOpen = 0
        if (dead || !el.isConnected || isClosed()) return
        syncModeIndicator()
        syncAll(picker.api?.getValue?.() || rgbaToHex(currentRgba))
      }) ?? 0
    })
  }
  if (!isClosed()) {
    rafInit = win?.requestAnimationFrame(() => {
      rafInit = 0
      if (dead || !el.isConnected || isClosed()) return
      syncModeIndicator()
    }) ?? 0
  }

  const syncAll = (hex: string) => {
    sync(hex)
    if (!isClosed()) syncTokenList(hex)
  }

  listen(picker, "valuechange", (e) => {
    if (isClosed()) return
    const val = String((e as CustomEvent<{ value?: string }>).detail?.value ?? "")
    if (val) syncTokenList(val)
  })

  syncFormatUi()
  if (!isClosed()) syncAll(picker.api?.getValue?.() || el.getAttribute("default-value") || "#000000")
  return { sync: syncAll }
}
