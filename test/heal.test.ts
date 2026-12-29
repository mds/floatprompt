// Unit tests for runtime declaration auto-healing, broken-control isolation, and clean schema errors.

import { describe, expect, it } from "vitest"
import { checkDeclaration, healDeclaration, normalizeDeclaration } from "../src/panel/index.ts"

describe("runtime declaration auto-healing", () => {
  it("accepts navigation previews and custom section resets, including after repairs", () => {
    const reset = { action: "fit", label: "Fit view" }
    const open = { type: "action", layout: "navigation", compact: true, label: "Open art", thumb: "/cover.png" }
    const groups = [{ label: "Art", reset, controls: { open } }]
    expect(checkDeclaration({ groups })).toEqual([])
    const preview = (crop: string) => ({ controls: { open: { ...open, thumb: { src: "/cover.png", crop } } } })
    expect(checkDeclaration(preview("auto"))).toEqual([])
    expect(checkDeclaration(preview("unknown")).length).toBeGreaterThan(0)
    expect(healDeclaration({ groups: [{ ...groups[0], controls: { open: { ...open, extra: true } } }] }).declaration.groups).toEqual(groups)
    expect(checkDeclaration({ groups: [{ ...groups[0], reset: { action: "fit" } }] }).length).toBeGreaterThan(0)
    expect(checkDeclaration({ controls: { open: { type: "action", thumb: "/cover.png" } } }).length).toBeGreaterThan(0)
  })

  it("preserves slider endpoints and the readout preference when repairing other keys", () => {
    const size = { type: "slider", value: 4, min: 1, max: 7, step: 1, startIcon: "size-sm", endIcon: "size-lg", showValue: false }
    expect(checkDeclaration({ controls: { size } })).toEqual([])
    const result = healDeclaration({ controls: { size: { ...size, extra: true } } })
    expect(result.problems).toEqual([])
    expect(result.declaration.controls).toEqual({ size })
    for (const bad of [{ startIcon: 1 }, { endIcon: true }, { showValue: "false" }]) {
      expect(checkDeclaration({ controls: { size: { ...size, ...bad } } }).length).toBeGreaterThan(0)
    }
  })

  it("heals 3+ text tabs to choice and 7+ text tabs to select", () => {
    const three = healDeclaration({
      groups: [
        {
          label: "Font",
          controls: {
            fpScale: { type: "tabs", label: "Scale", options: ["Compact", "Default", "Large"], value: "Default" },
          },
        },
      ],
    })
    expect(three.problems).toEqual([])
    expect((three.declaration.groups?.[0]?.controls as Record<string, { type: string }>).fpScale?.type).toBe("choice")
    expect(three.heals[0]).toContain("rendered as choice")

    const eight = healDeclaration({
      controls: {
        font: { type: "tabs", options: ["A", "B", "C", "D", "E", "F", "G", "H"], value: "A" },
      },
    })
    expect(eight.problems).toEqual([])
    expect((eight.declaration.controls as Record<string, { type: string }>).font?.type).toBe("select")
  })

  it("infers missing slider bounds, swaps inverted bounds, and maps DialKit default/placeholder", () => {
    const res = healDeclaration({
      controls: {
        blur: { type: "slider", label: "Blur", value: 12 },
        flipped: { type: "slider", label: "Gap", value: 8, min: 32, max: 0, step: 0 },
        title: { type: "text", label: "Title", default: "Hello", placeholder: "Enter title" },
      },
    })
    expect(res.problems).toEqual([])
    const controls = res.declaration.controls as unknown as Record<string, Record<string, unknown>>
    expect(typeof controls.blur?.min).toBe("number")
    expect(typeof controls.blur?.max).toBe("number")
    expect(controls.flipped?.min).toBe(0)
    expect(controls.flipped?.max).toBe(32)
    expect(controls.flipped?.step).toBeUndefined()
    expect(controls.title).toEqual({ type: "text", label: "Title", value: "Hello" })
  })

  it("heals spring shorthands and isolates truly broken controls without losing valid siblings", () => {
    const res = healDeclaration({
      groups: [
        {
          label: "Mixed",
          controls: {
            radius: { type: "slider", label: "Radius", value: 12, min: 0, max: 32 },
            spring: { type: "spring", label: "Spring", value: 0.35, bounce: 1.4 },
            broken: { type: "bogus", label: "Bad row", value: 1 },
          },
        },
      ],
    })
    expect(res.problems).toEqual([])
    const controls = res.declaration.groups?.[0]?.controls as unknown as Record<string, Record<string, unknown>>
    expect(controls.radius?.type).toBe("slider")
    expect(controls.spring?.value).toEqual({ type: "spring", visualDuration: 0.35, bounce: 0.95 })
    expect(controls.broken?.type).toBe("notice")
    expect(String(controls.broken?.text)).toContain("Bad row")
  })

  it("strips duplicate AJV if/then noise from checkDeclaration()", () => {
    const errors = checkDeclaration({
      groups: [
        {
          label: "Font",
          controls: {
            fpScale: { type: "tabs", label: "Scale", options: ["Compact", "Default", "Large"], value: "Default" },
          },
        },
      ],
    })
    expect(errors).toEqual(["/groups/0/controls/fpScale/options: must NOT have more than 2 items"])
  })

  it("preserves versions, rich controls, choice layouts (icons/strip), and schema-valid control/group keys", () => {
    const res = healDeclaration({
      panel: "Rich",
      versions: true,
      groups: [
        {
          id: "appearance",
          label: "Appearance",
          source: "src/card.css:1",
          help: "Card visuals",
          controls: {
            grad: { type: "gradient", label: "Gradient", value: "linear-gradient(135deg, #FF24BD 0%, #3D5AFE 100%)", open: true },
            sh: { type: "shadows", label: "Shadows", value: "0px 4px 12px 0px #00000033" },
            bd: { type: "border", label: "Border", value: "1px solid #FFFFFF29", mode: "sides" },
            tok: { type: "token", label: "Token", value: "--space-4", tokens: [{ name: "--space-4", value: "16px" }], open: true },
            icons: {
              type: "choice",
              label: "Icons",
              layout: "icons",
              value: "a",
              options: [
                { label: "A", value: "a", icon: "target" },
                { label: "B", value: "b", icon: "focus" },
              ],
            },
            strip: {
              type: "choice",
              label: "Strip",
              layout: "strip",
              value: "x",
              options: [
                { label: "X", value: "x", thumb: { color: "#111" } },
                { label: "Y", value: "y", thumb: { color: "#222" } },
              ],
            },
            font: {
              type: "select",
              label: "Font",
              value: "Inter",
              groups: [{ label: "Page", options: ["Inter"] }],
              faces: { Inter: "Inter, sans-serif" },
            },
            mode: { type: "tabs", label: "Mode", value: "A", options: ["A", "B"], full: true },
            pad: { type: "slider", label: "Pad", value: 12, min: 0, max: 64, marks: [8, 16], snap: [12], scale: "linear", presets: [8, 16], typed: "12", sidesOpen: false, sidesMode: "all" },
            cols: { type: "number", label: "Cols", value: 3, tokens: { "--cols": 3 } },
            tint: { type: "color", label: "Tint", follows: "accent", swatchOf: "#3D5AFE" },
          },
        },
      ],
    })
    expect(res.problems).toEqual([])
    expect(res.heals).toEqual([])
    expect(res.declaration.versions).toBe(true)
    const g = res.declaration.groups?.[0]
    expect(g?.id).toBe("appearance")
    expect(g?.source).toBe("src/card.css:1")
    expect(g?.help).toBe("Card visuals")
    const controls = g?.controls as unknown as Record<string, Record<string, unknown>>
    expect(controls.grad?.type).toBe("gradient")
    expect(controls.sh?.type).toBe("shadows")
    expect(controls.bd?.mode).toBe("sides")
    expect(controls.tok?.open).toBe(true)
    expect(controls.icons?.layout).toBe("icons")
    expect(controls.strip?.layout).toBe("strip")
    expect(controls.font?.faces).toEqual({ Inter: "Inter, sans-serif" })
    expect(controls.mode?.full).toBe(true)
    expect(controls.pad?.sidesMode).toBe("all")
    expect(controls.cols?.tokens).toEqual({ "--cols": 3 })
    expect(controls.tint?.swatchOf).toBe("#3D5AFE")
  })

  it("preserves per-group versions and presets during runtime healing", () => {
    const res = healDeclaration({
      panel: "Studio",
      groups: [
        {
          label: "Paper",
          versions: true,
          presets: { Crisp: { damping: 0.4 }, Heavy: { damping: 0.85 } },
          controls: {
            damping: { type: "slider", label: "Damping", value: 0.4, min: 0, max: 1, step: 0.05 },
          },
        },
      ],
    })
    expect(res.problems).toEqual([])
    expect(res.heals).toEqual([])
    expect(res.declaration.groups?.[0]?.versions).toBe(true)
    expect(res.declaration.groups?.[0]?.presets).toEqual({ Crisp: { damping: 0.4 }, Heavy: { damping: 0.85 } })
  })

  it("preserves icons when healing 6+ icon tabs to choice, recurses into slider.sides, infers action navigation, and clamps spring value.bounce", () => {
    const res = healDeclaration({
      groups: [
        {
          label: "Healed",
          controls: {
            iconTabs: {
              type: "tabs",
              label: "Tool",
              value: "focus",
              options: ["focus", "target", "crosshair", "grid-2x2", "grid-3x3", "columns-3"],
              icons: {
                focus: "focus",
                target: "target",
                crosshair: "crosshair",
                "grid-2x2": "grid-2x2",
                "grid-3x3": "grid-3x3",
                "columns-3": "columns-3",
              },
            },
            pad: {
              type: "slider",
              label: "Padding",
              value: 16,
              min: 0,
              max: 64,
              sides: [
                { id: "pad-top", type: "slider", label: "Top", default: 16 },
                { id: "pad-bottom", type: "slider", label: "Bottom", value: 16, min: 0, max: 64 },
              ],
            },
            nav: { type: "action", label: "Round 1", compact: true, thumb: { color: "#9BE7FF" } },
            sp: { type: "spring", label: "Spring", value: { type: "spring", visualDuration: 0.3, bounce: 1.5 } },
          },
        },
      ],
    })
    expect(res.problems).toEqual([])
    const controls = res.declaration.groups?.[0]?.controls as unknown as Record<string, Record<string, unknown>>
    expect(controls.iconTabs?.type).toBe("choice")
    expect(controls.iconTabs?.icons).toBeUndefined()
    expect((controls.iconTabs?.options as Array<{ icon?: string }>)[0]?.icon).toBe("focus")
    expect(controls.pad?.type).toBe("slider")
    expect((controls.pad?.sides as Array<{ value?: number; max?: number }>)[0]?.value).toBe(16)
    expect(typeof (controls.pad?.sides as Array<{ max?: number }>)[0]?.max).toBe("number")
    expect(controls.nav?.layout).toBe("navigation")
    expect((controls.sp?.value as { bounce?: number })?.bounce).toBe(0.95)
  })
})

describe("deterministic runtime normalization", () => {
  it("auto-upgrades sloppy text colors/gradients/shadows/borders, On/Off options, 2-option choices/tabs, and font-weight snaps", () => {
    const res = normalizeDeclaration({
      panel: "Card",
      groups: [
        {
          label: "Style",
          controls: {
            accent: { type: "text", label: "Accent", value: "#3D5AFE", full: true },
            tint: { type: "text", label: "Tint", value: "rgba(61, 90, 254, 0.25)" },
            grad: { type: "text", label: "Surface", value: "linear-gradient(135deg, #3D5AFE, #9BE7FF)" },
            elev: { type: "text", label: "Elevation", value: "0px 4px 16px 0px #00000022", property: "box-shadow" },
            stroke: { type: "text", label: "Stroke", value: "1px solid #333333", property: "border" },
            headline: { type: "text", label: "Headline", value: "Hello world" },
            showBadge: { type: "tabs", label: "Badge", value: "On", options: ["On", "Off"] },
            billing: { type: "choice", label: "Billing", value: "Annual", options: ["Annual", "Monthly"] },
            layout: { type: "tabs", label: "Layout", value: "a", options: [{ label: "Scene", value: "a" }, { label: "Full gradient", value: "b" }] },
            weight: { type: "slider", label: "Weight", value: 600, min: 100, max: 900, step: 100, property: "font-weight" },
          },
        },
      ],
    })
    expect(checkDeclaration(res.declaration)).toEqual([])
    const controls = res.declaration.groups?.[0]?.controls as unknown as Record<string, Record<string, unknown>>
    expect(controls.accent).toMatchObject({ type: "color", value: "#3D5AFE" })
    expect(controls.accent?.full).toBeUndefined()
    expect(controls.tint).toMatchObject({ type: "color", alpha: true })
    expect(controls.grad).toMatchObject({ type: "gradient" })
    expect(controls.elev).toMatchObject({ type: "shadows" })
    expect(controls.stroke).toMatchObject({ type: "border", mode: "all" })
    expect(controls.headline).toMatchObject({ type: "text", value: "Hello world" })
    expect(controls.showBadge).toMatchObject({ type: "switch", value: true })
    expect(controls.billing).toMatchObject({ type: "tabs", value: "Annual" })
    expect(controls.layout).toMatchObject({ type: "choice", value: "a" })
    expect(Array.isArray(controls.weight?.snaps)).toBe(true)
    expect((controls.weight?.snaps as Array<{ name: string }>).some((s) => s.name === "Semibold")).toBe(true)
  })

  it("auto-folds bare 3+ vertical choices alongside siblings into collapsible chevron wells on the right spine while preserving flat ids", () => {
    const res = normalizeDeclaration({
      panel: "Settings",
      groups: [
        {
          label: "Plan View",
          open: true,
          controls: {
            variant: {
              type: "choice",
              label: "Variant",
              value: "a",
              options: [
                { label: "A: Classic", value: "a" },
                { label: "B: Minimal", value: "b" },
                { label: "C: Enterprise", value: "c" },
              ],
            },
            accountState: {
              type: "choice",
              label: "Account State",
              value: "free",
              options: [
                { label: "Free", value: "free", end: "15 left" },
                { label: "Low", value: "low", end: "3 left" },
                { label: "Pro", value: "pro" },
              ],
            },
            billing: { type: "tabs", label: "Billing", value: "annual", options: ["Annual", "Monthly"] },
          },
        },
      ],
    })
    expect(checkDeclaration(res.declaration)).toEqual([])
    const controls = res.declaration.groups?.[0]?.controls as unknown as Record<string, Record<string, unknown>>
    expect(controls.variantWell).toMatchObject({ type: "group", label: "Variant", open: true })
    const innerVariant = (controls.variantWell?.controls as Array<Record<string, unknown>>)?.[0]
    expect(innerVariant?.id).toBe("variant")
    expect(innerVariant?.name).toBe("Variant")
    expect(innerVariant?.label).toBeUndefined()
    expect(innerVariant?.options).toEqual([
      { label: "Classic", value: "a" },
      { label: "Minimal", value: "b" },
      { label: "Enterprise", value: "c" },
    ])
    expect(controls.accountStateWell).toMatchObject({ type: "group", label: "Account State", open: false })
    const innerState = (controls.accountStateWell?.controls as Array<Record<string, unknown>>)?.[0]
    expect(innerState?.id).toBe("accountState")
    expect(innerState?.label).toBeUndefined()
    expect(controls.billing).toMatchObject({ type: "tabs" })
  })

  it("skips auto-folding for picked Target-mode declarations, icon-only grids, and strip/scroll choices", () => {
    const picked = normalizeDeclaration({
      picked: "Button",
      groups: [
        {
          label: "Stroke",
          controls: {
            width: { type: "slider", label: "Width", value: 1, min: 0, max: 12, unit: "px" },
            style: { type: "choice", label: "Style", value: "solid", options: ["Solid", "Dashed", "Dotted"] },
          },
        },
      ],
    })
    const strokeControls = picked.declaration.groups?.[0]?.controls as unknown as Record<string, Record<string, unknown>>
    expect(strokeControls.style?.type).toBe("choice")
    expect(strokeControls.styleWell).toBeUndefined()

    const compact = normalizeDeclaration({
      groups: [
        {
          label: "Media",
          controls: {
            icon: {
              type: "choice",
              label: "Icon",
              value: "focus",
              options: [
                { label: "Focus", value: "focus", icon: "focus" },
                { label: "Target", value: "target", icon: "target" },
                { label: "Grid", value: "grid", icon: "grid-2x2" },
              ],
            },
            cover: {
              type: "choice",
              label: "Cover",
              layout: "strip",
              value: "a",
              options: [
                { label: "A", value: "a", thumb: { color: "#9BE7FF" } },
                { label: "B", value: "b", thumb: { color: "#D2C4FF" } },
                { label: "C", value: "c", thumb: { color: "#FFD6C2" } },
              ],
            },
          },
        },
      ],
    })
    const mediaControls = compact.declaration.groups?.[0]?.controls as unknown as Record<string, Record<string, unknown>>
    expect(mediaControls.icon?.type).toBe("choice")
    expect(mediaControls.cover?.type).toBe("choice")
  })

  it("heals legacy easing array value -> cubic curve, boolean slider sides: true -> 4 side sliders, and Time spring duration -> visualDuration", () => {
    const res = healDeclaration({
      groups: [
        {
          label: "Recovered",
          controls: {
            curve: { type: "easing", label: "Easing", value: [0.22, 1, 0.36, 1] },
            padding: { type: "slider", label: "Padding", value: 16, unit: "px", sides: true },
            pop: { type: "spring", label: "Pop", duration: 0.45, bounce: 1.8 },
          },
        },
      ],
    })
    expect(res.problems).toEqual([])
    const controls = res.declaration.groups?.[0]?.controls as unknown as Record<string, Record<string, unknown>>
    expect(controls.curve).toMatchObject({ type: "spring", mode: "cubic", curve: [0.22, 1, 0.36, 1] })
    expect(controls.curve?.value).toBeUndefined()
    expect(Array.isArray(controls.padding?.sides)).toBe(true)
    expect((controls.padding?.sides as unknown[]).length).toBe(4)
    expect(controls.pop).toMatchObject({ type: "spring", visualDuration: 0.45, bounce: 0.95 })
    expect(controls.pop?.duration).toBeUndefined()
  })
})
