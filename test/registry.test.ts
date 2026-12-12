import { describe, expect, it } from "vitest"
import declarationSchema from "../src/panel/declaration.schema.json" with { type: "json" }
import { CONTROL_REGISTRY, contrastLine, fallback, fits, pullTo, valueType } from "../src/panel/render/registry.ts"
import type { Control } from "../src/panel/types.ts"

const NON_VALUE_TYPES = new Set(["group", "action", "readout", "filter", "hint", "mixed", "note", "notice", "readonly"])

describe("CONTROL_REGISTRY", () => {
  it("covers every value control type defined in declaration.schema.json", () => {
    const schemaTypes = (declarationSchema.$defs.control.properties.type as { enum: string[] }).enum
    const valueTypes = schemaTypes.filter((t) => !NON_VALUE_TYPES.has(t)).sort()
    expect(Object.keys(CONTROL_REGISTRY).sort()).toEqual(valueTypes)
  })

  it("maps control types to their FloatData valueType", () => {
    expect(valueType({ type: "slider", id: "r", min: 0, max: 10, value: 4 })).toBe("slider")
    expect(valueType({ type: "playback", id: "t", max: 2, value: 0 })).toBe("slider")
    expect(valueType({ type: "tabs", id: "m", options: ["a", "b"], value: "a" })).toBe("choice")
    expect(valueType({ type: "select", id: "s", options: ["a"], value: "a" })).toBe("choice")
    expect(valueType({ type: "textarea", id: "n", value: "" })).toBe("text")
    expect(valueType({ type: "switchgroup", id: "g", label: "G", value: true, controls: [] })).toBe("switch")
  })

  it("validates stored values with fits() and provides safe fallbacks", () => {
    const slider: Control = { type: "slider", id: "r", min: 4, max: 24, value: 8 }
    expect(fits(slider, 12)).toBe(true)
    expect(fits(slider, 2)).toBe(false)
    expect(fallback(slider)).toBe(4)

    const num: Control = { type: "number", id: "n", min: 1, max: 10, value: 5 }
    expect(fits(num, 5)).toBe(true)
    expect(fits(num, 11)).toBe(false)
    expect(fallback(num)).toBe(1)

    const color: Control = { type: "color", id: "c", value: "#ff0000" }
    expect(fits(color, "#112233")).toBe(true)
    expect(fits(color, "red")).toBe(false)
    expect(fallback(color)).toBe("#000000")

    const sel: Control = { type: "select", id: "s", options: ["a", { value: "b", label: "B" }], value: "a" }
    expect(fits(sel, "b")).toBe(true)
    expect(fits(sel, "c")).toBe(false)
    expect(fallback(sel)).toBe("")
  })

  it("pulls slider values within reach of project snaps and computes contrast lines", () => {
    expect(pullTo([{ value: 16, name: "space-4", css: "--space-4" }, { value: 24, name: "space-6", css: "--space-6" }], 17)).toBe(16)
    expect(pullTo([{ value: 16, name: "space-4", css: "--space-4" }, { value: 24, name: "space-6", css: "--space-6" }], 20)).toBeUndefined()
    expect(contrastLine("#000000")).toBe("21.0:1, AAA")
    expect(contrastLine("#ffffff")).toBe("1.0:1")
  })
})
