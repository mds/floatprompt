// Unit tests for runtime declaration auto-healing, broken-control isolation, and clean schema errors.

import { describe, expect, it } from "vitest"
import { checkDeclaration, healDeclaration } from "../src/panel/index.ts"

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
})
