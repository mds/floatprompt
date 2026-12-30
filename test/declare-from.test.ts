// declareFrom rules on plain data: an element's computed styles go in, a declaration grouped as an inspector panel
// comes out. The browser test (declare-from.spec.ts) runs the same rules on a real page with a styled card.

import { describe, expect, it } from "vitest"
import { cornerShapeCss, cornerShapePercent, cssValue, wordsOnly } from "../src/panel/bind.ts"
import { colorTokens, controlFor, declarationFrom, nameWords, px, sidesModeOf, tokenScale, type PageToken, type StyleSnapshot } from "../src/panel/declare-from.ts"
import { swatchMarkup } from "../src/panel/primitives/swatch.ts"
import { tabIcon } from "../src/panel/render/icons.ts"
import { check } from "./validate.ts"
import type { Control, TopGroup } from "../src/panel/types.ts"

/** Colors as the browser's canvas reads them: hex as it is, rgb() and rgba() as hex. */
const color = (text: string): string | undefined => {
  const t = text.trim()
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(t)) return t.toUpperCase()
  const m = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/.exec(t)
  if (!m) return undefined
  const hex = (n: number) => n.toString(16).padStart(2, "0")
  const alpha = m[4] === undefined ? "" : hex(Math.round(Number(m[4]) * 255))
  return `#${hex(Number(m[1]))}${hex(Number(m[2]))}${hex(Number(m[3]))}${alpha}`.toUpperCase()
}

const TOKENS: PageToken[] = [
  { name: "--accent", value: "#3d5afe" },
  { name: "--ink", value: "rgb(17, 17, 17)" },
  { name: "--space-1", value: "4px" },
  { name: "--space-2", value: "8px" },
  { name: "--space-4", value: "1rem" },
  { name: "--space-6", value: "24px" },
  { name: "--radius-md", value: "12px" },
  { name: "--radius-lg", value: "20px" },
  { name: "--shadow", value: "0 4px 16px #0003" },
]

/** A card: a flex column with even padding, a gap, a radius, a background, a border on all sides and words of its own. */
const CARD: Record<string, string> = {
  display: "flex",
  "flex-direction": "column",
  width: "320px",
  height: "180px",
  "border-top-left-radius": "12px",
  "border-top-right-radius": "12px",
  "border-bottom-right-radius": "12px",
  "border-bottom-left-radius": "12px",
  "padding-top": "24px",
  "padding-right": "24px",
  "padding-bottom": "24px",
  "padding-left": "24px",
  "row-gap": "16px",
  "column-gap": "16px",
  "font-family": '"Inter", system-ui, sans-serif',
  "font-size": "16px",
  "font-weight": "500",
  "line-height": "24px",
  "letter-spacing": "normal",
  "text-align": "start",
  color: "rgb(17, 17, 17)",
  "background-color": "rgb(61, 90, 254)",
  "border-top-width": "1px",
  "border-right-width": "1px",
  "border-bottom-width": "1px",
  "border-left-width": "1px",
  "border-top-style": "solid",
  "border-right-style": "solid",
  "border-bottom-style": "solid",
  "border-left-style": "solid",
  "border-top-color": "rgb(17, 17, 17)",
  "border-right-color": "rgb(17, 17, 17)",
  "border-bottom-color": "rgb(17, 17, 17)",
  "border-left-color": "rgb(17, 17, 17)",
  opacity: "1",
}

const snap = (styles: Record<string, string>, extra: Partial<StyleSnapshot> = {}): StyleSnapshot => ({
  style: (p) => styles[p] ?? "",
  rootFontSize: 16,
  ownText: true,
  fonts: ["Inter", "Söhne"],
  tokens: TOKENS,
  ...extra,
})

const group = (d: { groups?: TopGroup[] }, label: string) => d.groups?.find((g) => g.label === label)?.controls as Record<string, Control & Record<string, unknown>> | undefined
/** Flattens nested sub-groups (such as Padding and Margin under Spacing) into a flat control map. */
const flat = (controls: Record<string, Control & Record<string, unknown>> | undefined) =>
  controls &&
  Object.fromEntries(
    Object.entries(controls).flatMap(([id, c]) => (c.type === "group" ? Object.entries(c.controls as Record<string, Control & Record<string, unknown>>) : [[id, c]])),
  )
const spacing = (d: { groups?: TopGroup[] }) => flat(group(d, "Spacing"))

describe("declareFrom's rules", () => {
  const d = declarationFrom(snap(CARD), ".card", "Card", color)

  it("writes a declaration that passes the schema, named for the element, with the foot's buttons", () => {
    expect(check(d)).toEqual([])
    expect(d.panel).toBe("Card")
    expect(d.foot).toEqual({ count: 0 })
  })

  it("groups as a design tool does, in its order, and leaves out empty groups", () => {
    expect(d.groups?.map((g) => g.label)).toEqual(["Layout", "Spacing", "Typography", "Fill", "Stroke"])
  })

  it("holds the properties people adjust most, each id its CSS property", () => {
    expect(Object.keys(group(d, "Layout") ?? {})).toEqual(["sizing", "width", "height", "border-radius", "flex-direction"])
    expect(Object.keys(group(d, "Spacing") ?? {})).toEqual(["padding-group", "gap"])
    expect(Object.keys(group(d, "Typography") ?? {})).toEqual([
      "font-family",
      "font-size",
      "font-weight",
      "line-height",
      "letter-spacing",
      "text-align",
      "color",
      "details-group",
      "opentype-group",
      "variable-group",
    ])
    expect(Object.keys(group(d, "Fill") ?? {})).toEqual(["background-color"])
    expect(Object.keys(group(d, "Stroke") ?? {})).toEqual(["border-width", "border-style", "border-color"])
  })

  it("binds every control to the element's selector and its property, with a plain label and no source", () => {
    for (const g of d.groups ?? []) {
      for (const [id, c] of Object.entries(flat(g.controls as Record<string, Control & Record<string, unknown>>) ?? {})) {
        expect(c.target).toBe(".card")
        expect(c.property).toBe(id === "sizing" ? "width" : id)
        expect(c.label).toMatch(/^[A-Z][a-z ]+$/)
        expect(c.source).toBeUndefined()
      }
    }
  })

  it("picks each control with chooseControl, and leaves the value to the page wherever the page gives it back", () => {
    const padding = spacing(d)?.padding
    // Under its own Padding heading, its all-around value is labeled All.
    expect(padding).toMatchObject({ type: "slider", label: "All", min: 0, max: 96, step: 1, unit: "px" })
    expect(padding).not.toHaveProperty("value")
    expect(group(d, "Typography")?.color).toMatchObject({ type: "color" })
    expect(group(d, "Typography")?.color).not.toHaveProperty("value")
    expect(group(d, "Typography")?.["font-weight"]).toMatchObject({ type: "slider", min: 100, max: 900, step: 10 })
  })

  it("writes the value where the page's own form doesn't read back in the control's terms", () => {
    const t = group(d, "Typography")
    expect(t?.["line-height"]).toMatchObject({ type: "slider", value: 1.5, min: 0.8, max: 2, step: 0.01 })
    expect(t?.["letter-spacing"]).toMatchObject({ type: "slider", value: 0, unit: "em" })
    expect(t?.["font-family"]).toMatchObject({ type: "select", value: "Inter" })
    // `start` reads as left in left-to-right text: left, center and right, as icon tabs.
    expect(t?.["text-align"]).toMatchObject({
      type: "tabs",
      options: [
        { label: "Left", value: "left" },
        { label: "Center", value: "center" },
        { label: "Right", value: "right" },
      ],
      value: "left",
    })
    const rtl = group(declarationFrom(snap({ ...CARD, direction: "rtl" }), ".x", "X", color), "Typography")
    expect(rtl?.["text-align"]).toMatchObject({ value: "right" })
    // Options made from CSS keywords are the person's words; their values stay the keywords the page needs.
    expect(group(d, "Layout")?.["flex-direction"]).toMatchObject({
      type: "tabs",
      options: [
        { label: "Row", value: "row" },
        { label: "Column", value: "column" },
      ],
      value: "column",
    })
    expect(group(d, "Stroke")?.["border-style"]).toMatchObject({
      type: "choice",
      options: [
        { label: "Solid", value: "solid" },
        { label: "Dashed", value: "dashed" },
        { label: "Dotted", value: "dotted" },
        { label: "Double", value: "double" },
      ],
      value: "solid",
    })
    // An alignment the browser writes its own way reads as one of the three.
    const webkit = group(declarationFrom(snap({ ...CARD, "text-align": "-webkit-center" }), ".x", "X", color), "Typography")
    expect(webkit?.["text-align"]).toMatchObject({ value: "center" })
    expect((webkit?.["text-align"] as { options: unknown[] }).options).toHaveLength(3)
  })

  it("offers the page's color tokens as every color control's project colors, the current one first", () => {
    expect(group(d, "Typography")?.color?.tokens).toEqual({ "--ink": "#111111", "--accent": "#3D5AFE" })
    expect(group(d, "Fill")?.["background-color"]?.tokens).toEqual({ "--accent": "#3D5AFE", "--ink": "#111111" })
  })

  it("offers a length scale only where the value matches one of its tokens, as a hint", () => {
    expect(spacing(d)?.padding?.tokens).toEqual({ "--space-1": 4, "--space-2": 8, "--space-4": 16, "--space-6": 24 })
    expect(spacing(d)?.gap?.tokens).toEqual({ "--space-1": 4, "--space-2": 8, "--space-4": 16, "--space-6": 24 })
    expect(group(d, "Layout")?.["border-radius"]?.tokens).toEqual({ "--radius-md": 12, "--radius-lg": 20 })
    expect(group(d, "Layout")?.width).not.toHaveProperty("tokens")
  })

  it("offers no tokens when told not to", () => {
    const plain = declarationFrom(snap(CARD), ".card", "Card", color, { tokens: false })
    expect(JSON.stringify(plain)).not.toContain("tokens")
  })

  it("takes sources from the options, a side falling back to its shorthand", () => {
    const sides = { ...CARD, "padding-top": "8px", "padding-bottom": "8px" }
    const withSources = declarationFrom(snap(sides), ".card", "Card", color, { sources: { padding: "src/card.css:8", "border-radius": "src/card.css:9" } })
    const padding = spacing(withSources)?.padding as { source?: string; sides?: Array<{ source?: string }> } | undefined
    expect(padding?.source).toBe("src/card.css:8")
    expect(padding?.sides?.[0]?.source).toBe("src/card.css:8")
    expect(group(withSources, "Layout")?.["border-radius"]?.source).toBe("src/card.css:9")
    expect(group(withSources, "Layout")?.width?.source).toBeUndefined()
  })
})

describe("declareFrom's rules for other elements", () => {
  it("padding all the way around, with each side under it, open when the page's sides differ", () => {
    type Sided = { value?: number; sides?: Array<{ id?: string; label?: string; property?: string; value?: number }>; sidesOpen?: boolean }
    const even = declarationFrom(snap(CARD), ".x", "X", color)
    const all = spacing(even)?.padding as Sided
    expect(Object.keys(group(even, "Spacing") ?? {})).toEqual(["padding-group", "gap"])
    expect(group(even, "Spacing")?.["padding-group"]).toMatchObject({ type: "group", label: "Padding" })
    expect(all.sides?.map((c) => [c.id, c.label, c.property])).toEqual([
      ["padding-top", "Top", "padding-top"],
      ["padding-right", "Right", "padding-right"],
      ["padding-bottom", "Bottom", "padding-bottom"],
      ["padding-left", "Left", "padding-left"],
    ])
    expect(all.sidesOpen).toBeUndefined()
    // The page's sides differ: Padding starts at the top's, kept rather than read (the page's padding is several lengths),
    // and the sides show from the start.
    const four = declarationFrom(snap({ ...CARD, "padding-top": "1px", "padding-right": "2px", "padding-bottom": "3px", "padding-left": "4px" }), ".x", "X", color)
    const sided = spacing(four)?.padding as Sided
    expect(Object.keys(group(four, "Spacing") ?? {})).toEqual(["padding-group", "gap"])
    expect(sided).toMatchObject({ value: 1, sidesOpen: true })
    expect(sided.sides?.map((c) => c.id)).toEqual(["padding-top", "padding-right", "padding-bottom", "padding-left"])
  })

  it("padding 3-mode defaults: all-zero starts expanded, symmetric pairs start in axes, token uniform keeps sides", () => {
    type Sided = {
      token?: string
      sidesMode?: string
      sidesOpen?: boolean
      sides?: Array<{ id?: string; token?: string; property?: string }>
    }
    // All-zero (0, 0, 0, 0): starts expanded in Each side so dragging one grip adds just that side.
    const zero = declarationFrom(
      snap({ ...CARD, "padding-top": "0px", "padding-right": "0px", "padding-bottom": "0px", "padding-left": "0px" }),
      ".x",
      "X",
      color,
    )
    expect(check(zero)).toEqual([])
    expect(spacing(zero)?.padding as Sided).toMatchObject({ sidesMode: "sides", sidesOpen: true })

    // Symmetric pairs (12px top/bottom, 20px left/right): starts in X/Y axes mode.
    const sym = declarationFrom(
      snap({ ...CARD, "padding-top": "12px", "padding-right": "20px", "padding-bottom": "12px", "padding-left": "20px" }),
      ".x",
      "X",
      color,
    )
    expect(check(sym)).toEqual([])
    const symPad = spacing(sym)?.padding as Sided
    expect(symPad.sidesMode).toBe("axes")
    expect(symPad.sidesOpen).toBeUndefined()

    // Token-backed uniform padding (--card-pad): starts locked in All, retains the token on All, AND still attaches
    // the 4 element-level sides so the user can break apart individual sides anytime.
    const tok = declarationFrom(
      snap(CARD, {
        tokens: [...TOKENS, { name: "--card-pad", value: "24px" }],
        linked: (prop, kind) =>
          kind === "length" && prop.startsWith("padding")
            ? { name: "--card-pad", target: ":root", k: 1, offset: 0 }
            : undefined,
      }),
      ".card",
      "Card",
      color,
    )
    expect(check(tok)).toEqual([])
    const tokPad = spacing(tok)?.padding as Sided
    expect(tokPad).toMatchObject({ token: "--card-pad", sidesMode: "all" })
    expect(tokPad.sides?.map((s) => s.id)).toEqual(["padding-top", "padding-right", "padding-bottom", "padding-left"])
    expect(tokPad.sides?.every((s) => s.token === undefined && s.property === s.id)).toBe(true)
  })

  it("margin the same way when the element has any, never a centering margin", () => {
    type Sided = { sides?: Array<{ id?: string }>; sidesOpen?: boolean }
    const none = declarationFrom(snap(CARD), ".x", "X", color)
    expect(spacing(none)).not.toHaveProperty("margin")
    const below = declarationFrom(snap({ ...CARD, "margin-top": "0px", "margin-right": "0px", "margin-bottom": "16px", "margin-left": "0px" }), ".x", "X", color)
    const m = spacing(below)?.margin as Sided
    expect(m.sides?.map((c) => c.id)).toEqual(["margin-top", "margin-right", "margin-bottom", "margin-left"])
    expect(m.sidesOpen).toBe(true)
    // A wrapper centered by its sideways margins: its sides over 120px are left out, and centering alone isn't offered.
    const centered = declarationFrom(snap({ ...CARD, "margin-top": "0px", "margin-right": "300px", "margin-bottom": "0px", "margin-left": "300px" }), ".x", "X", color)
    expect(spacing(centered)).not.toHaveProperty("margin")
  })

  it("no gap or direction for a box that isn't flex or grid, and a grid's normal gap reads as 0", () => {
    const block = declarationFrom(snap({ ...CARD, display: "block" }), ".x", "X", color)
    expect(spacing(block)).not.toHaveProperty("gap")
    expect(group(block, "Layout")).not.toHaveProperty("flex-direction")
    const grid = declarationFrom(snap({ ...CARD, display: "grid", "row-gap": "normal", "column-gap": "normal" }), ".x", "X", color)
    expect(spacing(grid)?.gap).toMatchObject({ type: "slider", value: 0, unit: "px" })
  })

  it("different row and column gaps get one each", () => {
    const d = declarationFrom(snap({ ...CARD, "row-gap": "8px" }), ".x", "X", color)
    expect(Object.keys(group(d, "Spacing") ?? {})).toEqual(["padding-group", "row-gap", "column-gap"])
  })

  it("no Typography for a box with no words of its own", () => {
    const d = declarationFrom(snap(CARD, { ownText: false }), ".x", "X", color)
    expect(d.groups?.map((g) => g.label)).not.toContain("Typography")
  })

  it("adds folded Typography subcategories (Details, OpenType, Variable) based on font capabilities and opens non-default ones", () => {
    // Plain non-variable font gets Details only (folded by default).
    const plain = declarationFrom(snap({ ...CARD, "font-family": "Arial, sans-serif" }), ".p", "P", color)
    const plainType = group(plain, "Typography")
    expect(Object.keys(plainType ?? {})).toContain("details-group")
    expect(Object.keys(plainType ?? {})).not.toContain("variable-group")
    expect(Object.keys(plainType ?? {})).not.toContain("opentype-group")
    expect(plainType?.["details-group"]?.open).toBe(false)

    // Inter (known variable + OpenType) gets Details, OpenType, and Variable, auto-opening Details when tabular-nums is set.
    const tabular = declarationFrom(snap({ ...CARD, "font-variant-numeric": "tabular-nums" }), ".t", "T", color)
    const tabType = group(tabular, "Typography")
    expect(tabType?.["details-group"]?.open).toBe(true)
    expect(tabType?.["opentype-group"]?.open).toBe(false)
    expect(tabType?.["variable-group"]?.open).toBe(false)
  })

  it("Content comes first for an element that holds only words: its Text, bound to its words", () => {
    const d = declarationFrom(snap(CARD, { text: "Notes that stay put" }), ".x", "X", color)
    expect(d.groups?.[0]?.label).toBe("Content")
    // Multi-line full-width textarea that grows up to 5 lines.
    expect(group(d, "Content")).toEqual({ text: { type: "textarea", label: "Text", full: true, target: ".x", property: "text" } })
    expect(declarationFrom(snap(CARD), ".x", "X", color).groups?.map((g) => g.label)).not.toContain("Content")
  })

  it("an inline element has no width or height", () => {
    const d = declarationFrom(snap({ ...CARD, display: "inline" }), ".x", "X", color)
    expect(group(d, "Layout")).not.toHaveProperty("width")
  })

  it("different corners open Radius's individual corners and keep all four corners plus Smoothing", () => {
    const d = declarationFrom(snap({ ...CARD, "border-top-left-radius": "0px" }), ".x", "X", color)
    expect(Object.keys(group(d, "Layout") ?? {})).toEqual(["sizing", "width", "height", "border-radius", "flex-direction"])
    const radius = group(d, "Layout")?.["border-radius"] as { sidesOpen?: boolean; sides?: Array<{ id?: string; label?: string }> } | undefined
    expect(radius?.sidesOpen).toBe(true)
    expect(radius?.sides?.map((s) => s.id)).toEqual([
      "border-top-left-radius",
      "border-top-right-radius",
      "border-bottom-right-radius",
      "border-bottom-left-radius",
      "corner-shape",
    ])
    expect(radius?.sides?.[0]?.label).toBe("Top left")
    expect(radius?.sides?.[4]?.label).toBe("Smoothing")
    expect(cornerShapeCss(0)).toBe("round")
    expect(cornerShapeCss(60)).toBe("squircle")
    expect(cornerShapeCss(100)).toBe("superellipse(4)")
    expect(cornerShapePercent("squircle")).toBe(60)
    expect(cornerShapePercent("round")).toBe(0)
    expect(cornerShapePercent("superellipse(4)")).toBe(100)
  })

  it("a border on one side gets that side's width, style and color; no border, no Stroke", () => {
    const none = { ...CARD, "border-top-width": "0px", "border-right-width": "0px", "border-left-width": "0px", "border-bottom-width": "0px" }
    expect(declarationFrom(snap(none), ".x", "X", color).groups?.map((g) => g.label)).not.toContain("Stroke")
    const bottom = { ...none, "border-bottom-width": "2px", "border-bottom-style": "dashed" }
    const d = declarationFrom(snap(bottom), ".x", "X", color)
    expect(Object.keys(group(d, "Stroke") ?? {})).toEqual(["border-bottom-width", "border-bottom-style", "border-bottom-color"])
    expect(group(d, "Stroke")?.["border-bottom-style"]).toMatchObject({ label: "Bottom style", value: "dashed" })
  })

  it("a transparent background has no Fill; an opacity below 1 is an Effect", () => {
    const d = declarationFrom(snap({ ...CARD, "background-color": "rgba(0, 0, 0, 0)", opacity: "0.6" }), ".x", "X", color)
    expect(d.groups?.map((g) => g.label)).not.toContain("Fill")
    expect(group(d, "Effects")?.opacity).toMatchObject({ type: "slider", min: 0, max: 1, step: 0.01 })
  })

  it("emits Shadows in Effects for box-shadow and Gradient in Fill for single linear/radial background-image", () => {
    const d = declarationFrom(
      snap({
        ...CARD,
        "box-shadow": "rgba(0, 0, 0, 0.2) 0px 4px 12px 0px",
        "background-image": "linear-gradient(135deg, rgb(155, 231, 255) 0%, rgb(255, 214, 194) 100%)",
      }),
      ".x",
      "X",
      color,
    )
    expect(group(d, "Effects")?.["box-shadow"]).toMatchObject({
      type: "shadows",
      label: "Shadows",
      property: "box-shadow",
      value: "rgba(0, 0, 0, 0.2) 0px 4px 12px 0px",
    })
    expect(group(d, "Fill")?.["background-image"]).toMatchObject({
      type: "gradient",
      label: "Gradient",
      property: "background-image",
      open: false,
    })
    expect(group(d, "Typography")?.["font-weight"]).toMatchObject({
      type: "slider",
      min: 100,
      max: 900,
      step: 10,
      snaps: expect.arrayContaining([expect.objectContaining({ value: 400, name: "Regular", css: "400" })]),
    })

    // Static font (Georgia) or loaded static @font-face keeps step: 100.
    const staticFont = declarationFrom(snap({ ...CARD, "font-family": "Georgia, serif" }), ".x", "X", color)
    expect(group(staticFont, "Typography")?.["font-weight"]).toMatchObject({ type: "slider", min: 100, max: 900, step: 100 })

    const staticLoadedInter = declarationFrom(
      { ...snap(CARD), fontCaps: { variable: false, weightVariable: false, openType: true } },
      ".x",
      "X",
      color,
    )
    expect(group(staticLoadedInter, "Typography")?.["font-weight"]).toMatchObject({ type: "slider", min: 100, max: 900, step: 100 })

    // Variable @font-face with custom weight range (200-800) uses step: 10 and clamps bounds + snaps to the face's range.
    const rangedVar = declarationFrom(
      { ...snap({ ...CARD, "font-family": '"CustomVar", sans-serif' }), fontCaps: { variable: true, weightVariable: true, weightRange: [200, 800], openType: true } },
      ".x",
      "X",
      color,
    )
    const rangedWeight = group(rangedVar, "Typography")?.["font-weight"] as { min?: number; max?: number; step?: number; snaps?: Array<{ value: number }> }
    expect(rangedWeight).toMatchObject({ type: "slider", min: 200, max: 800, step: 10 })
    expect(rangedWeight.snaps?.map((sn) => sn.value)).toEqual([200, 300, 400, 500, 600, 700, 800])

    // Non-100 computed weight (450) on an unrecognized font still unlocks step: 10.
    const midWeight = declarationFrom(snap({ ...CARD, "font-family": '"MysterySans", sans-serif', "font-weight": "450" }), ".x", "X", color)
    expect(group(midWeight, "Typography")?.["font-weight"]).toMatchObject({ type: "slider", min: 100, max: 900, step: 10 })

    // Replaced elements (svg, img, canvas, video) expose Width and Height in Layout even when display is "inline".
    const inlineSvg = declarationFrom(
      { ...snap({ ...CARD, display: "inline", width: "18px", height: "20px" }), replaced: true, ownText: false },
      "svg",
      "svg",
      color,
    )
    expect(group(inlineSvg, "Layout")?.width).toMatchObject({ type: "slider", label: "Width", unit: "px" })
    expect(group(inlineSvg, "Layout")?.height).toMatchObject({ type: "slider", label: "Height", unit: "px" })
    // Non-replaced inline spans still omit Width and Height.
    const inlineSpan = declarationFrom(
      { ...snap({ ...CARD, display: "inline", width: "18px", height: "20px" }), replaced: false },
      "span",
      "span",
      color,
    )
    expect(group(inlineSpan, "Layout")).not.toHaveProperty("width")
    expect(group(inlineSpan, "Layout")).not.toHaveProperty("height")
    // Multi-layer background-image with url() is skipped cleanly.
    const multi = declarationFrom(
      snap({ ...CARD, "background-image": 'linear-gradient(135deg, #fff, #000), url("/bg.png")' }),
      ".x",
      "X",
      color,
    )
    expect(group(multi, "Fill")).not.toHaveProperty("background-image")
  })

  it("a value with nothing to slide is left out, never made up", () => {
    const d = declarationFrom(snap({ ...CARD, width: "auto", "line-height": "normal", "font-weight": "bolder" }), ".x", "X", color)
    expect(group(d, "Layout")).not.toHaveProperty("width")
    expect(group(d, "Typography")).not.toHaveProperty("line-height")
    expect(group(d, "Typography")).not.toHaveProperty("font-weight")
  })

  it("a page with a long palette offers at most PROJECT_COLORS_MAX colors", () => {
    const palette = Array.from({ length: 40 }, (_, i) => ({ name: `--gray-${i}`, value: `#${String(i).padStart(2, "0")}0000` }))
    expect(Object.keys(colorTokens(palette, color) ?? {})).toHaveLength(16)
    expect(Object.keys(colorTokens(palette, color, "#390000") ?? {})[0]).toBe("--gray-39")
  })
})

describe("declareFrom's helpers", () => {
  it("names a panel in words", () => {
    expect(nameWords("pricing-card")).toBe("Pricing card")
    expect(nameWords("heroTitle")).toBe("Hero title")
    expect(nameWords("card")).toBe("Card")
    expect(nameWords("")).toBe("Element")
  })

  it("reads px, and nothing else, as px", () => {
    expect(px("24px")).toBe(24)
    expect(px("-1.5px")).toBe(-1.5)
    expect(px("auto")).toBeUndefined()
    expect(px("1rem")).toBeUndefined()
  })

  it("finds a value's scale: the tokens that share the matching token's name, rem at the root's size", () => {
    expect(tokenScale(16, TOKENS, 16)).toEqual({ "--space-1": 4, "--space-2": 8, "--space-4": 16, "--space-6": 24 })
    expect(tokenScale(13, TOKENS, 16)).toBeUndefined()
    expect(tokenScale(0, [{ name: "--hero-offset", value: "0px" }, ...TOKENS], 16, "padding-top")).toBeUndefined()
    expect(tokenScale(10, [{ name: "--gutter", value: "10px" }], 16)).toEqual({ "--gutter": 10 })
  })

  it("picks the initial sides mode from four pixel values", () => {
    expect(sidesModeOf(0, 0, 0, 0)).toBe("sides")
    expect(sidesModeOf(24, 24, 24, 24)).toBe("all")
    expect(sidesModeOf(12, 20, 12, 20)).toBe("axes")
    expect(sidesModeOf(12, 0, 12, 0)).toBe("axes")
    expect(sidesModeOf(1, 2, 3, 4)).toBe("sides")
    expect(sidesModeOf(0, 0, 16, 0)).toBe("sides")
  })

  it("leaves a control out when chooseControl can't fit it", () => {
    expect(controlFor("width", "auto", "Width", ".x")).toBeUndefined()
  })

  it("emits Auto Layout controls for flex rows (Wrap, Justify, Align, Items Hug/Fill), flex children (Sizing), and uniform CSS grids (Columns)", () => {
    const row = declarationFrom(
      {
        ...snap({
          ...CARD,
          display: "flex",
          "flex-direction": "row",
          "flex-wrap": "nowrap",
          "justify-content": "normal",
          "align-items": "center",
        }),
        flexChildren: { count: 2, allGrow: false },
      },
      ".actions",
      "Actions",
      color,
    )
    const rowLayout = group(row, "Layout")
    expect(rowLayout?.["flex-wrap"]).toMatchObject({ type: "tabs", label: "Wrap", value: "nowrap" })
    expect(rowLayout?.["justify-content"]).toMatchObject({ type: "select", label: "Justify", value: "flex-start" })
    expect(rowLayout?.["align-items"]).toMatchObject({ type: "select", label: "Align", value: "center" })
    expect(rowLayout?.["items-flex"]).toMatchObject({ type: "tabs", label: "Items", target: ".actions > *", property: "flex", value: "0 0 auto" })

    const child = declarationFrom(
      {
        ...snap({ ...CARD, display: "inline-flex", "flex-grow": "0" }),
        parent: { flex: true, grid: false, direction: "row" },
      },
      ".btn",
      "Btn",
      color,
    )
    expect(group(child, "Layout")?.flex).toMatchObject({ type: "tabs", label: "Sizing", property: "flex", value: "0 0 auto" })

    const gridDecl = declarationFrom(
      snap({
        ...CARD,
        display: "grid",
        "grid-template-columns": "200px 200px 200px",
        "justify-items": "normal",
        "align-items": "start",
      }),
      ".cards",
      "Cards",
      color,
    )
    const gridLayout = group(gridDecl, "Layout")
    expect(gridLayout?.["grid-template-columns"]).toMatchObject({ type: "select", label: "Columns", value: "repeat(3, minmax(0, 1fr))" })
    expect(gridLayout?.["justify-items"]).toMatchObject({ type: "select", label: "Justify", value: "stretch" })
    expect(gridLayout?.["align-items"]).toMatchObject({ type: "select", label: "Align", value: "start" })
    expect(check(row)).toEqual([])
    expect(check(child)).toEqual([])
    expect(check(gridDecl)).toEqual([])
  })

  it("emits 3-icon Sizing tabs at the top of Layout plus Max width for constrained block elements", () => {
    const h1 = declarationFrom(
      snap({ ...CARD, display: "block", width: "540px", "max-width": "540px", height: "100px" }),
      "h1",
      "h1",
      color,
    )
    const layout = group(h1, "Layout")
    expect(Object.keys(layout ?? {}).slice(0, 3)).toEqual(["sizing", "width", "max-width"])
    expect(layout?.["max-width"]).toMatchObject({ type: "slider", label: "Max width", property: "max-width", unit: "px" })
    expect(layout?.sizing).toMatchObject({
      type: "tabs",
      label: "Sizing",
      property: "width",
      value: "540px",
      icons: { "100%": "sizing-fill", "fit-content": "sizing-hug", "540px": "sizing-fixed" },
      options: [
        { label: "Fill", value: "100%" },
        { label: "Hug", value: "fit-content" },
        { label: "Fixed", value: "540px" },
      ],
    })
    expect(check(h1)).toEqual([])
  })
})

describe("host-page safety and security regressions", () => {
  it("cssValue wraps standalone CSS custom property tokens in var() for non-custom-property targets", () => {
    expect(cssValue("--space-4", undefined, "padding")).toBe("var(--space-4)")
    expect(cssValue("--space-4", undefined)).toBe("var(--space-4)")
    expect(cssValue("--space-4", undefined, "--alias")).toBe("--space-4")
    expect(cssValue("--hello", undefined, "text")).toBe("--hello")
  })

  it("wordsOnly rejects comment hydration anchors and embedded/non-text tags", () => {
    const fake = (tagName: string, childNodes: Array<{ nodeType: number }>, textContent = "Hello") =>
      ({ tagName, children: { length: 0 }, childNodes, textContent }) as unknown as Element
    expect(wordsOnly(fake("P", [{ nodeType: 3 }]))).toBe(true)
    expect(wordsOnly(fake("P", [{ nodeType: 8 }, { nodeType: 3 }]))).toBe(false)
    for (const tag of ["MATH", "CANVAS", "IFRAME", "VIDEO", "AUDIO", "OBJECT", "EMBED", "TEMPLATE", "SLOT", "NOSCRIPT"]) {
      expect(wordsOnly(fake(tag, [{ nodeType: 3 }]))).toBe(false)
    }
  })

  it("swatchMarkup rejects CSS injection characters in color and gradient values", () => {
    const bad = swatchMarkup('#ff0000; background: url("https://evil.test")')
    expect(bad).not.toContain("style=")
    const badGrad = swatchMarkup("linear-gradient(red, blue); position: fixed", { gradient: true })
    expect(badGrad).not.toContain("style=")
    const okGrad = swatchMarkup("linear-gradient(135deg, #ff0000 0%, #0000ff 100%)", { gradient: true })
    expect(okGrad).toContain('style="--fp-live-grad:linear-gradient(135deg, #ff0000 0%, #0000ff 100%)"')
  })

  it("tabIcon hardens inline SVG validation and strips unsafe attributes", () => {
    expect(tabIcon('<svg viewBox="0 0 24 24"><path d="M4 12h16" class="x" id="y" /></svg>')).toContain('<path d="M4 12h16"></path>')
    expect(tabIcon('<svg viewBox="0 0 24 24"><path d="M4 12h16" class="x" id="y" /></svg>')).not.toContain("class=\"x\"")
    expect(tabIcon('<svg viewBox="0 0 24 24"><path d="M4 12h16" /><img src=x onerror=alert(1)</svg>')).toBeUndefined()
    expect(tabIcon('<svg viewBox="0 0 24 24"><path d="M4 12h16" style="fill:red" /></svg>')).toBeUndefined()
    expect(tabIcon('<svg viewBox="0 0 24 24"><path d="M4 12h16" filter="url(#f)" /></svg>')).toBeUndefined()
    expect(tabIcon('<svg viewBox="0 0 24 24"><path d="M4 12h16" onclick="alert(1)" /></svg>')).toBeUndefined()
  })
})
