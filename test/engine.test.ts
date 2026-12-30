// The engine's parts that run without a page: the value store, the declaration check that runs before drawing (the
// validator compiled from the schema), short forms, the model the renderer draws, and the markup check's one exception.

import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { findProblems, isCutLabelTitle } from "../scripts/check-markup.mjs"
import { control } from "../src/panel/render/controls.ts"
import { borderLonghands, formatBorder, parseBorder } from "../src/panel/render/rich-controls.ts"
import { buildModel, expandShortForms } from "../src/panel/render/model.ts"
import { floatPrompt } from "../src/panel/index.ts"
import { FloatStore, FloatStoreError, type FloatChangeDetail, type StoreChange } from "../src/panel/store.ts"
import type { Declaration } from "../src/panel/types.ts"
import { checkDeclaration } from "../src/panel/validate.ts"
import { check } from "./validate.ts"

const FIXTURES = join(import.meta.dirname, "fixtures")
const all = ["lab", "docs", "extra"].flatMap((dir) =>
  readdirSync(join(FIXTURES, dir))
    .filter((f) => f.endsWith(".json"))
    .map((f) => ({ file: `${dir}/${f}`, declaration: JSON.parse(readFileSync(join(FIXTURES, dir, f), "utf8")) as Declaration })),
)

function storeWith() {
  const store = new FloatStore()
  store.add({ id: "radius", label: "Radius", type: "slider", code: 8, unit: "px", source: "src/card.css:4" })
  store.add({ id: "accent", label: "Accent", type: "color", code: "#3d5afe" })
  const heard: StoreChange[] = []
  const events: FloatChangeDetail[] = []
  store.subscribe((c) => heard.push(c))
  store.addEventListener("floatchange", (e) => events.push((e as CustomEvent<FloatChangeDetail>).detail))
  return { store, heard, events }
}

describe("the store", () => {
  it("holds each value at its code value, unchanged", () => {
    const { store } = storeWith()
    expect(store.get("radius")).toEqual({ id: "radius", label: "Radius", type: "slider", code: 8, page: 8, changed: false, unit: "px", source: "src/card.css:4" })
    expect(store.values()).toEqual({ radius: 8, accent: "#3d5afe" })
    expect(store.changedCount()).toBe(0)
  })

  it("a drag previews many times and fires floatchange once, at the commit", () => {
    const { store, heard, events } = storeWith()
    for (const v of [9, 10, 11, 12]) store.preview("radius", v, "person")
    store.set("radius", 12, "person")
    expect(heard.filter((c) => !c.committed)).toHaveLength(4)
    expect(heard.filter((c) => c.committed)).toHaveLength(1)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ id: "radius", value: 12, setBy: "person", revision: 1 })
    expect(store.get("radius")).toMatchObject({ page: 12, changed: true, setBy: "person" })
  })

  it("a commit that moved nothing fires nothing; a drag back to the start fires nothing", () => {
    const { store, events } = storeWith()
    expect(store.set("radius", 8)).toBe(false)
    store.preview("radius", 20, "person")
    store.set("radius", 8, "person")
    expect(events).toHaveLength(0)
    expect(store.get("radius")?.changed).toBe(false)
  })

  it("records an agent's change as the agent's", () => {
    const { store, events } = storeWith()
    store.set("radius", 16, "agent")
    expect(store.get("radius")?.setBy).toBe("agent")
    expect(events[0]?.setBy).toBe("agent")
  })

  it("colors match regardless of case", () => {
    const { store, events } = storeWith()
    store.set("accent", "#3D5AFE")
    expect(events).toHaveLength(0)
    expect(store.get("accent")?.changed).toBe(false)
  })

  it("reset puts values back to the code's, as the person's change", () => {
    const { store } = storeWith()
    store.set("radius", 30, "agent")
    store.reset()
    expect(store.get("radius")).toMatchObject({ page: 8, changed: false, setBy: "person" })
  })

  it("says plainly what it can't take", () => {
    const { store } = storeWith()
    expect(() => store.set("nope", 1)).toThrow(FloatStoreError)
    expect(() => store.set("radius", "12px")).toThrow(/holds a number/)
    expect(() => store.add({ id: "radius", label: "Again", type: "slider", code: 1 })).toThrow(/share the id/)
  })
})

describe("the check before drawing", () => {
  it("agrees with the schema's own validator on every fixture", () => {
    for (const { file, declaration } of all) expect(checkDeclaration(declaration), file).toEqual(check(declaration))
  })

  it("says what's wrong in plain words", () => {
    expect(checkDeclaration({ controls: { radius: { type: "slider", value: 8 } } })).toContain("/controls/radius: must have required property 'min'")
  })
})

describe("short forms", () => {
  it("expands DialKit's short forms with chooseControl before the check", () => {
    const problems: string[] = []
    const out = expandShortForms({ panel: "Card", controls: { radius: [24, 0, 64], visible: true, accent: "#a78bfa" } }, problems) as Declaration
    expect(problems).toEqual([])
    expect(checkDeclaration(out)).toEqual([])
    const controls = out.controls as Record<string, { type: string; label: string }>
    expect(controls.radius).toMatchObject({ type: "slider", value: 24, min: 0, max: 64, label: "radius" })
    expect(controls.visible).toMatchObject({ type: "switch", value: true })
    expect(controls.accent).toMatchObject({ type: "color", value: "#a78bfa" })
  })
})

describe("the model the renderer draws", () => {
  it("lists every fixture's sections in order and gives each value its id", () => {
    for (const { file, declaration } of all) {
      const problems: string[] = []
      const model = buildModel(declaration, problems)
      expect(problems.filter((p) => !p.includes("icon")), file).toEqual([])
      const kinds = model.sections.map((s) => s.kind)
      if (declaration.header) expect(kinds[0], file).toBe("header")
      if (declaration.foot) expect(kinds.at(-1), file).toBe("foot")
    }
  })

  it("draws the Spacing grips row as the header's Spacing mode when there's a header", () => {
    const top = [{ type: "switch" as const, id: "sp", label: "Spacing grips", value: true }]
    const withHeader = buildModel({ header: true, top, groups: [{ label: "Layout", controls: [] }] }, [])
    const without = buildModel({ top, groups: [{ label: "Layout", controls: [] }] }, [])
    // Panels with a header always include the foot band (Settings + Get the FloatPrompt Mac app bar).
    expect(withHeader.sections.map((s) => s.kind)).toEqual(["header", "group", "foot"])
    expect(without.sections.map((s) => s.kind)).toEqual(["top", "group"])
  })

  it("gives a panel that picks Select an element under its header", () => {
    const picker = buildModel({ header: true, pick: true, foot: { count: 0 } }, [])
    expect(picker.sections.map((s) => s.kind)).toEqual(["header", "wait", "foot"])
  })

  it("puts a picked element's groups inside one group named for the element", () => {
    const picked = buildModel(
      { header: true, pick: true, picked: "h1.headline", groups: [{ label: "Typography", controls: { size: { type: "slider", label: "Size", value: 52, min: 10, max: 96 } } }, { label: "Spacing", controls: { padding: { type: "slider", label: "Padding", value: 0, min: 0, max: 96 } } }] },
      [],
    )
    const element = picked.sections.find((s) => s.kind === "group")
    expect(element?.kind === "group" && element.group).toMatchObject({ label: "h1.headline", picked: true })
    expect(element?.kind === "group" && element.group.controls.map((c) => [c.type, c.label])).toEqual([["group", "Typography"], ["group", "Spacing"]])
  })

  it("says plainly when two controls share an id", () => {
    const problems: string[] = []
    buildModel({ rows: [{ type: "switch", id: "a", value: true }, { type: "switch", id: "a", value: false }] }, problems)
    expect(problems[0]).toMatch(/used twice/)
  })
})

describe("the markup check's one title", () => {
  it("allows a cut label's own words on the label part", () => {
    const line = 'return `<span class="floatprompt-label" title="${words}" aria-hidden="true">`'
    expect(isCutLabelTitle(line)).toBe(true)
    expect(findProblems(line, "a.ts")).toEqual([])
  })
  it("still fails any other title", () => {
    expect(findProblems('<button class="floatprompt-x" title="Hide">', "a.ts").map((p) => p.rule)).toEqual(["title-attribute"])
    expect(findProblems('<span class="floatprompt-label" title="Padding">', "a.ts").map((p) => p.rule)).toEqual(["title-attribute"])
    expect(findProblems('<span class="floatprompt-label" title="${words}"><i title="${words}">', "a.ts").map((p) => p.rule)).toEqual(["title-attribute"])
  })
})

describe("a choice of colors", () => {
  // Color-valued options display a leading swatch beside the label automatically.
  it("draws a swatch for an option whose value is a color, even with none given", () => {
    const markup = control(
      { type: "choice", id: "c", label: "Color", options: [{ label: "Red", value: "#ff0000" }, { label: "Teal", value: "oklch(0.7 0.1 200)" }, { label: "Plain", value: "plain" }] } as never,
      { depth: 0, problem: () => undefined },
    )
    expect(markup).toContain('data-swatch="#ff0000"')
    expect(markup).toContain('data-swatch="oklch(0.7 0.1 200)"')
    expect(markup.match(/data-swatch=/g)?.length).toBe(2)
  })
})

describe("a compact list", () => {
  // Six and a half rows to start, a declared one too (choice.md, "Long lists: compact rows").
  it("caps at six and a half rows with no cap given", () => {
    const options = Array.from({ length: 9 }, (_, i) => ({ label: `Option ${i + 1}`, value: `o${i + 1}` }))
    const markup = control({ type: "choice", id: "c", label: "Pick", layout: "compact", options } as never, { depth: 0, problem: () => undefined })
    expect(markup).toContain('data-cap="6.5"')
    expect(markup).toContain("floatprompt-sizer")
  })
})

describe("icon-only choice tile grid", () => {
  it("auto-enables icon-only tile grid when every option has an icon and no desc/end/thumb/swatch", () => {
    const markup = control(
      {
        type: "choice",
        id: "iconPick",
        label: "Icon",
        value: "target",
        options: [
          { label: "Target", value: "target", icon: "target" },
          { label: "Focus", value: "focus", icon: "focus" },
          { label: "Crosshair", value: "crosshair", icon: "crosshair" },
        ],
      },
      { depth: 0, problem: () => undefined },
    )
    expect(markup).toContain('data-layout="icons"')
    expect(markup).toContain("floatprompt-icontile")
  })

  it("stays a vertical list when any option includes desc or end", () => {
    const markup = control(
      {
        type: "choice",
        id: "iconDesc",
        label: "Icon",
        value: "target",
        options: [
          { label: "Target", value: "target", icon: "target", desc: "Pick elements" },
          { label: "Focus", value: "focus", icon: "focus" },
        ],
      },
      { depth: 0, problem: () => undefined },
    )
    expect(markup).not.toContain('data-layout="icons"')
    expect(markup).not.toContain("floatprompt-icontile")
  })

  it("keeps name-only vertical choice aligned on the right control spine without data-full", () => {
    const markup = control(
      {
        type: "choice",
        id: "variant",
        name: "Variant",
        value: "a",
        options: ["Classic", "Minimal", "Editorial"],
      },
      { depth: 2, problem: () => undefined },
    )
    expect(markup).not.toContain("data-full")
    expect(markup).toContain('<span class="floatprompt-label" aria-hidden="true"></span>')
    expect(markup).toContain('data-id="variant"')
  })

  it("keeps object-form name-only choice unlabeled instead of stamping the camelCase object key as label", () => {
    const problems: string[] = []
    const model = buildModel(
      {
        groups: [
          {
            label: "Capsule",
            controls: {
              sizeGroup: {
                type: "group",
                label: "Size",
                controls: {
                  capsuleSize: { type: "choice", name: "Size", value: "medium", options: ["Small", "Medium", "Large"] },
                },
              },
            },
          },
        ],
      },
      problems,
    )
    expect(problems).toEqual([])
    const groupSec = model.sections.find((s) => s.kind === "group")
    const sizeGroup = groupSec && groupSec.kind === "group" ? groupSec.group.controls[0] : undefined
    const inner = sizeGroup && sizeGroup.type === "group" && Array.isArray(sizeGroup.controls) ? sizeGroup.controls[0] : undefined
    expect(inner?.id).toBe("capsuleSize")
    expect(inner?.label).toBeUndefined()
  })
})

describe("border longhands and SSR safety", () => {
  it("expands border sides mode into valid CSS border-width, border-style, and border-color", () => {
    const formatted = formatBorder({ mode: "sides", top: 2, right: 0, bottom: 4, left: 1, style: "dashed", color: "#FF24BD" })
    expect(parseBorder(formatted)).toEqual({ mode: "sides", top: 2, right: 0, bottom: 4, left: 1, style: "dashed", color: "#FF24BD" })
    expect(borderLonghands(formatted)).toEqual({ width: "2px 0px 4px 1px", style: "dashed", color: "#FF24BD" })
    expect(borderLonghands("1px solid #FFFFFF29")).toEqual({ width: "1px", style: "solid", color: "#FFFFFF29" })
  })

  it("returns an inert panel in SSR when document is undefined", () => {
    const ctrl = floatPrompt("ssr-test", { panel: "SSR", controls: { radius: [12, 0, 32] } })
    expect(ctrl.drawn).toBe(false)
    expect(ctrl.values).toEqual({ radius: 12 })
    ctrl.setValue("radius", 20)
    expect(ctrl.values).toEqual({ radius: 20 })
    ctrl.destroy()
  })
})
