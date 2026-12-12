import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import declarationSchema from "../src/panel/declaration.schema.json" with { type: "json" }
import { ICON_TABS_MAX, TABS_OPTION_COUNT } from "../src/panel/index.ts"
import { check } from "./validate.ts"

const FIXTURES = join(import.meta.dirname, "fixtures")
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"))
const jsonIn = (dir: string) => readdirSync(join(FIXTURES, dir)).filter((f) => f.endsWith(".json")).sort()

describe("every lab card's declaration validates", () => {
  const files = jsonIn("lab")
  it("has a fixture for every card in the lab's index", () => {
    const index = read(join(FIXTURES, "lab-index.json")) as Array<{ file: string }>
    expect(index.map((c) => c.file).sort()).toEqual(files)
    expect(files.length).toBeGreaterThanOrEqual(10)
  })
  for (const file of files) {
    it(file, () => expect(check(read(join(FIXTURES, "lab", file)))).toEqual([]))
  }
})

describe("the docs' example declarations validate", () => {
  for (const file of jsonIn("docs")) {
    it(file, () => expect(check(read(join(FIXTURES, "docs", file)))).toEqual([]))
  }
})

describe("declarations written for parts the lab draws on its own validate", () => {
  for (const file of jsonIn("extra")) {
    it(file, () => expect(check(read(join(FIXTURES, "extra", file)))).toEqual([]))
  }
})

describe("the fixtures cover every control type and part", () => {
  const all = ["lab", "docs", "extra"]
    .flatMap((dir) => jsonIn(dir).map((f) => join(dir, f)))
    .map((f) => readFileSync(join(FIXTURES, f), "utf8"))
    .join("\n")
  const types = (declarationSchema.$defs.control.properties.type as { enum: string[] }).enum
  for (const type of types) {
    it(`type ${type}`, () => expect(all).toContain(`"type": "${type}"`))
  }
  for (const part of ['"thumb"', '"swatch"', '"icon"', '"heading"', '"desc"', '"end"', '"disabled"', '"layout": "compact"', '"cap"', '"icons"', '"follows"', '"expr"', '"foot"', '"notice"', '"reason"', '"help"', '"source"']) {
    it(`part ${part}`, () => expect(all).toContain(part))
  }
})

describe("the schema's limits match chooseControl's", () => {
  it("two text tabs, and icon tabs up to ICON_TABS_MAX", () => {
    const tabs = declarationSchema.$defs.tabs as unknown as {
      then: { properties: { options: { maxItems: number } } }
      else: { properties: { options: { maxItems: number } } }
    }
    expect(tabs.then.properties.options.maxItems).toBe(TABS_OPTION_COUNT)
    expect(tabs.else.properties.options.maxItems).toBe(ICON_TABS_MAX)
  })
})

describe("declarations that are wrong fail with a clear error", () => {
  it("a slider with no max", () => {
    expect(check({ controls: { radius: { type: "slider", value: 24, min: 0 } } })).toContain(
      "/controls/radius: must have required property 'max'",
    )
  })

  it("a type FloatPrompt doesn't draw", () => {
    expect(check({ controls: { motion: { type: "timeline", value: 0.3 } } })).toContain(
      "/controls/motion/type: must be equal to one of the allowed values",
    )
  })

  it("spring validates Time, Physics, and Cubic forms and rejects invalid values", () => {
    expect(check({ controls: { s1: { type: "spring", visualDuration: 0.3, bounce: 0.2 } } })).toEqual([])
    expect(check({ controls: { s2: { type: "spring", stiffness: 300, damping: 25, mass: 1 } } })).toEqual([])
    expect(check({ controls: { s3: { type: "spring", mode: "cubic", duration: 0.3, curve: [0.22, 1, 0.36, 1] } } })).toEqual([])
    expect(check({ controls: { bad: { type: "spring", value: 0.3 } } }).length).toBeGreaterThan(0)
  })

  it("three words side by side as tabs", () => {
    const errors = check({ rows: [{ type: "tabs", label: "Align", options: ["Left", "Center", "Right"], value: "Left" }] })
    expect(errors).toContain("/rows/0/options: must NOT have more than 2 items")
  })

  it("three icon tabs are fine, and six are too many", () => {
    const icons = { a: "align-start", b: "align-center", c: "align-end" }
    expect(check({ rows: [{ type: "tabs", options: ["a", "b", "c"], value: "a", icons }] })).toEqual([])
    const six = ["a", "b", "c", "d", "e", "f"]
    expect(check({ rows: [{ type: "tabs", options: six, value: "a", icons }] })).toContain(
      "/rows/0/options: must NOT have more than 5 items",
    )
  })

  it("a field the control doesn't have", () => {
    expect(check({ controls: { accent: { type: "color", value: "#3d5afe", colour: "blue" } } })).toContain(
      "/controls/accent: must NOT have unevaluated properties (colour)",
    )
  })

  it("a field that belongs to another type", () => {
    expect(check({ controls: { visible: { type: "switch", value: true, min: 0 } } })).toContain(
      "/controls/visible: must NOT have unevaluated properties (min)",
    )
  })

  it("a switch whose value is words", () => {
    expect(check({ controls: { visible: { type: "switch", value: "On" } } })).toContain(
      "/controls/visible/value: must be boolean",
    )
  })

  it("a color with no value", () => {
    const errors = check({ controls: { accent: { type: "color", label: "Accent" } } })
    expect(errors).toContain("/controls/accent: must have required property 'value'")
  })

  it("a group with no controls, nested inside another group", () => {
    const errors = check({ groups: [{ label: "Effects", controls: [{ type: "group", label: "Shadow" }] }] })
    expect(errors).toContain("/groups/0/controls/0: must have required property 'controls'")
  })

  it("a top-level group with no label", () => {
    expect(check({ groups: [{ controls: [] }] })).toContain("/groups/0: must have required property 'label'")
  })

  it("a choice option with no label", () => {
    const errors = check({ rows: [{ type: "choice", options: [{ desc: "No name" }, "B", "C"], value: "B" }] })
    expect(errors.some((e) => e.startsWith("/rows/0/options/0:"))).toBe(true)
  })

  it("a field the panel doesn't have", () => {
    expect(check({ panel: "Card", theme: "dark" })).toContain("/: must NOT have additional properties (theme)")
  })

  it("a control with no type", () => {
    expect(check({ controls: { radius: { value: 24 } } })).toContain("/controls/radius: must have required property 'type'")
  })

  it("accepts PadValue and SpringValue objects inside presets", () => {
    expect(
      check({
        panel: "Motion",
        controls: {
          offset: { type: "pad", value: { x: 0, y: 0 } },
          ease: { type: "spring", visualDuration: 0.3, bounce: 0.2 },
        },
        presets: {
          Snappy: {
            offset: { x: 12, y: -8 },
            ease: { type: "spring", visualDuration: 0.2, bounce: 0.35 },
          },
          Cubic: {
            offset: { x: 0, y: 0 },
            ease: { type: "cubic", duration: 0.4, curve: [0.22, 1, 0.36, 1] },
          },
        },
      }),
    ).toEqual([])
  })

  it("accepts per-group versions and presets on top-level and nested groups", () => {
    expect(
      check({
        panel: "Studio",
        groups: [
          {
            label: "Magazine",
            versions: true,
            controls: {
              tilt: { type: "slider", label: "Tilt", value: 12, min: 0, max: 45 },
            },
          },
          {
            label: "Paper",
            versions: true,
            presets: { Crisp: { damping: 0.4 }, Heavy: { damping: 0.85 } },
            controls: {
              turn: {
                type: "group",
                label: "Turn",
                versions: true,
                presets: { Fast: { damping: 0.25 } },
                controls: {
                  damping: { type: "slider", label: "Damping", value: 0.4, min: 0, max: 1, step: 0.05 },
                },
              },
            },
          },
        ],
      }),
    ).toEqual([])
  })
})
