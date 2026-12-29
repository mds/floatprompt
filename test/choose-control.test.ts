// One test per control selection rule, then short forms. Every control chooseControl returns is also checked against
// the declaration schema.

import { describe, expect, it } from "vitest"
import {
  CHOICE_MAX_OPTIONS,
  COMPACT_CAP,
  ChooseControlError,
  DURATION,
  FONT_WEIGHT,
  FONT_WEIGHT_SNAPS,
  LENGTH,
  NAMED_EASINGS,
  SYSTEM_FONTS,
  TEXTAREA_MIN_CHARS,
  chooseControl,
  keywordWords,
  chooseLinkedPair,
  type ChooseControlHints,
  type Control,
} from "../src/panel/index.ts"
import { check } from "./validate.ts"

// Chooses a control and checks it against the schema before the test looks at it.
function choose(value: unknown, hints?: ChooseControlHints): Control {
  const control = chooseControl(value, hints)
  expect(check({ controls: { value: control } }), JSON.stringify(control)).toEqual([])
  return control
}

describe("a color is a color control, never text", () => {
  it.each([
    ["#3d5afe"],
    ["#fff"],
    ["rgb(61 90 254)"],
    ["rgb(61, 90, 254)"],
    ["hsl(230 99% 62%)"],
    ["oklch(0.55 0.24 268)"],
    ["rebeccapurple"],
    ["Black"],
  ])("%s", (value) => {
    expect(choose(value)).toEqual({ type: "color", value })
  })

  it("has alpha when the value has it", () => {
    for (const value of ["#00000033", "#0003", "rgba(0, 0, 0, 0.2)", "rgb(0 0 0 / 20%)", "hsl(0 0% 0% / .2)", "oklch(0.5 0.1 200 / 0.5)", "transparent"]) {
      expect(choose(value)).toEqual({ type: "color", value, alpha: true })
    }
  })

  it("a CSS variable in a color property", () => {
    expect(choose("var(--accent)", { property: "background-color" })).toEqual({ type: "color", value: "var(--accent)" })
    expect(choose("var(--line, #282828)", { property: "border-top-color" })).toEqual({ type: "color", value: "var(--line, #282828)" })
  })

  it("a color held in a CSS variable's own declaration", () => {
    expect(choose("#a78bfa", { property: "--accent" })).toEqual({ type: "color", value: "#a78bfa" })
  })

  it("a color expression shows read only, still as a color", () => {
    expect(choose("color-mix(in srgb, #3d5afe, white 12%)")).toEqual({ type: "color", expr: "color-mix(in srgb, #3d5afe, white 12%)" })
  })

  it("project colors stay offered in the picker, so a color with options is still a color", () => {
    expect(choose("#111111", { property: "color", options: ["#111111", "#3d5afe"] }).type).toBe("color")
  })

  it("a color word in a property that isn't a color is not a color", () => {
    expect(choose("Red", { property: "content" })).toEqual({ type: "text", value: "Red" })
  })
})

describe("a length is a slider with its unit", () => {
  it.each([
    ["padding"],
    ["padding-left"],
    ["margin"],
    ["margin-block-start"],
    ["gap"],
    ["row-gap"],
    ["border-radius"],
    ["border-top-left-radius"],
    ["width"],
    ["max-width"],
    ["height"],
    ["inset"],
    ["border-width"],
    ["border-left-width"],
  ])("%s", (property) => {
    expect(choose("24px", { property })).toEqual({ type: "slider", value: 24, min: 0, max: 96, step: 1, unit: "px" })
  })

  it("at least 0 to 64px", () => {
    expect(choose(12, { property: "border-radius" })).toEqual({ type: "slider", value: 12, min: 0, max: LENGTH.leastMax.px, step: 1, unit: "px" })
    expect(choose("0px", { property: "padding" })).toEqual({ type: "slider", value: 0, min: 0, max: 64, step: 1, unit: "px" })
  })

  it("about 4 times the current value", () => {
    expect(choose("320px", { property: "width" })).toMatchObject({ min: 0, max: 1280 })
    expect(choose("13px", { property: "gap" })).toMatchObject({ max: 64 })
    expect(choose("17px", { property: "gap" })).toMatchObject({ max: 68 })
  })

  it("rem and em step 0.25, at least 0 to 4 (64px)", () => {
    expect(choose("1.5rem", { property: "gap" })).toEqual({ type: "slider", value: 1.5, min: 0, max: 6, step: 0.25, unit: "rem" })
    expect(choose("0.5em", { property: "padding" })).toEqual({ type: "slider", value: 0.5, min: 0, max: 4, step: 0.25, unit: "em" })
  })

  it("a bare number in a length property is px", () => {
    expect(choose(16, { property: "padding" })).toMatchObject({ unit: "px", step: 1 })
  })

  it("a unit with no property is still a length", () => {
    expect(choose("40px")).toEqual({ type: "slider", value: 40, min: 0, max: 160, step: 1, unit: "px" })
    expect(choose(40, { unit: "px" })).toEqual({ type: "slider", value: 40, min: 0, max: 160, step: 1, unit: "px" })
  })

  it("a negative length gets the same reach on both sides", () => {
    expect(choose("-8px", { property: "margin-top" })).toEqual({ type: "slider", value: -8, min: -64, max: 64, step: 1, unit: "px" })
  })

  it("never a text field, even for auto: it asks instead", () => {
    expect(() => chooseControl("auto", { property: "width" })).toThrow(ChooseControlError)
  })
})

describe("a length that needs exact typing is a number field with its unit", () => {
  it("same range as the slider", () => {
    expect(choose("24px", { property: "padding", exact: true })).toEqual({ type: "number", value: 24, min: 0, max: 96, step: 1, unit: "px" })
  })

  it("a z-index or a column count is a slider (auto-expanding on type-in)", () => {
    expect(choose(10, { property: "z-index" })).toEqual({ type: "slider", value: 10, min: -10, max: 100, step: 1 })
    expect(choose("3", { property: "column-count" })).toEqual({ type: "slider", value: 3, min: 1, max: 12, step: 1 })
  })
})

describe("a font size is a slider, px or rem", () => {
  it("8 to 4 times the current size, step 1px", () => {
    expect(choose("16px", { property: "font-size" })).toEqual({ type: "slider", value: 16, min: 8, max: 64, step: 1, unit: "px" })
  })
  it("in rem, step 0.0625", () => {
    expect(choose("1.25rem", { property: "font-size" })).toEqual({ type: "slider", value: 1.25, min: 0.5, max: 5, step: 0.0625, unit: "rem" })
  })
})

describe("a font weight is a slider from 100 to 900 with named weight snaps", () => {
  it("step 100 with Thin..Black snaps, and step 10 for intermediate variable weights", () => {
    expect(choose(600, { property: "font-weight" })).toEqual({
      type: "slider",
      value: 600,
      min: FONT_WEIGHT.min,
      max: FONT_WEIGHT.max,
      step: FONT_WEIGHT.step,
      snaps: FONT_WEIGHT_SNAPS,
    })
    expect(choose(450, { property: "font-weight" })).toEqual({
      type: "slider",
      value: 450,
      min: FONT_WEIGHT.min,
      max: FONT_WEIGHT.max,
      step: FONT_WEIGHT.variableStep,
      snaps: FONT_WEIGHT_SNAPS,
    })
  })
  it("reads normal and bold as 400 and 700", () => {
    expect(choose("bold", { property: "font-weight" })).toMatchObject({ type: "slider", value: 700 })
    expect(choose("normal", { property: "font-weight" })).toMatchObject({ type: "slider", value: 400 })
  })
  it("a font with only a few weights is a choice of those", () => {
    expect(choose(500, { property: "font-weight", options: [400, 500, 700] })).toEqual({ type: "choice", options: ["400", "500", "700"], value: "500" })
  })
})

describe("a font family is a long list (select)", () => {
  it("the fonts the page loads, then the system fonts", () => {
    expect(choose('"Söhne", system-ui, sans-serif', { property: "font-family", options: ["Söhne", "Söhne Mono"] })).toEqual({
      type: "select",
      groups: [
        { label: "On this page", options: ["Söhne", "Söhne Mono"] },
        { label: "System", options: [...SYSTEM_FONTS] },
      ],
      value: "Söhne",
    })
  })
  it("the current font is always one of them", () => {
    const control = choose("Georgia, serif", { property: "font-family" })
    expect(control).toMatchObject({ type: "select", value: "Georgia" })
    expect(control.type === "select" && control.groups?.[0]?.options).toEqual(["Georgia"])
  })
  it("never a text field", () => {
    expect(choose("system-ui", { property: "font-family" })).toEqual({ type: "select", options: [...SYSTEM_FONTS], value: "system-ui" })
  })
})

describe("line height is a unitless slider", () => {
  it("0.8 to 2, step 0.01", () => {
    expect(choose(1.4, { property: "line-height" })).toEqual({ type: "slider", value: 1.4, min: 0.8, max: 2, step: 0.01 })
    expect(choose("1.5", { property: "line-height" })).toEqual({ type: "slider", value: 1.5, min: 0.8, max: 2, step: 0.01 })
  })
  it("a line height in px is a length", () => {
    expect(choose("24px", { property: "line-height" })).toMatchObject({ type: "slider", unit: "px", max: 96 })
  })
})

describe("letter spacing is a slider in em", () => {
  it("-0.1 to 0.2, step 0.005", () => {
    expect(choose("-0.01em", { property: "letter-spacing" })).toEqual({ type: "slider", value: -0.01, min: -0.1, max: 0.2, step: 0.005, unit: "em" })
  })
  it("normal is 0em", () => {
    expect(choose("normal", { property: "letter-spacing" })).toMatchObject({ value: 0, unit: "em" })
  })
})

const ALIGN = {
  type: "tabs",
  options: [
    { label: "Left", value: "left" },
    { label: "Center", value: "center" },
    { label: "Right", value: "right" },
  ],
  icons: { left: "align-start", center: "align-center", right: "align-end" },
}
const ALIGN_JUSTIFIED = {
  type: "tabs",
  options: [...ALIGN.options, { label: "Justify", value: "justify" }],
  icons: { ...ALIGN.icons, justify: "align-justify" },
}

describe("text alignment is a choice of left, center and right, shown as icons; justify too on justified text", () => {
  it("as icon tabs, named in plain words, setting the CSS values", () => {
    expect(choose("center", { property: "text-align" })).toEqual({ ...ALIGN, value: "center" })
  })
  it.each([
    ["start", "left"],
    ["end", "right"],
    ["match-parent", "left"],
    ["-webkit-match-parent", "left"],
    ["-webkit-left", "left"],
    ["-webkit-center", "center"],
    ["-webkit-right", "right"],
    ["-moz-center", "center"],
    ["LEFT", "left"],
  ])("%s shows as %s, never as another option", (written, shown) => {
    expect(choose(written, { property: "text-align" })).toEqual({ ...ALIGN, value: shown })
  })
  it.each([["justify"], ["justify-all"]])("%s shows Justify as a fourth, so the text's value isn't lost", (written) => {
    expect(choose(written, { property: "text-align" })).toEqual({ ...ALIGN_JUSTIFIED, value: "justify" })
  })
  it("a value that isn't an alignment asks the person", () => {
    expect(() => chooseControl("inherit", { property: "text-align" })).toThrow(ChooseControlError)
  })
})

describe("opacity, or any 0 to 1 amount, is a slider from 0 to 1", () => {
  it("step 0.01", () => {
    expect(choose(0.6, { property: "opacity" })).toEqual({ type: "slider", value: 0.6, min: 0, max: 1, step: 0.01 })
  })
  it("a bare amount from 0 to 1 too", () => {
    expect(choose(0.6)).toEqual({ type: "slider", value: 0.6, min: 0, max: 1, step: 0.01 })
  })
})

describe("a scale or a ratio is a slider from 0 to 3", () => {
  it("step 0.01", () => {
    expect(choose(1.25, { property: "scale" })).toEqual({ type: "slider", value: 1.25, min: 0, max: 3, step: 0.01 })
  })
})

describe("an angle is a slider in degrees", () => {
  it("-180 to 180, step 1", () => {
    expect(choose("45deg", { property: "rotate" })).toEqual({ type: "slider", value: 45, min: -180, max: 180, step: 1, unit: "deg" })
    expect(choose("-90deg")).toEqual({ type: "slider", value: -90, min: -180, max: 180, step: 1, unit: "deg" })
  })
  it("0 to 360 once it's past 180", () => {
    expect(choose("270deg")).toEqual({ type: "slider", value: 270, min: 0, max: 360, step: 1, unit: "deg" })
  })
  it("a bare number in rotate is degrees", () => {
    expect(choose(30, { property: "rotate" })).toMatchObject({ unit: "deg", min: -180, max: 180 })
  })
})

describe("a duration or delay is a slider in ms or s", () => {
  it("at least 0 to 1000ms, step 10ms", () => {
    expect(choose("200ms", { property: "transition-duration" })).toEqual({ type: "slider", value: 200, min: 0, max: DURATION.msLeastMax, step: 10, unit: "ms" })
  })
  it("0 to 4 times the current value", () => {
    expect(choose("400ms", { property: "animation-delay" })).toEqual({ type: "slider", value: 400, min: 0, max: 1600, step: 10, unit: "ms" })
  })
  it("in seconds", () => {
    expect(choose("0.3s")).toEqual({ type: "slider", value: 0.3, min: 0, max: 1.2, step: 0.01, unit: "s" })
  })
  it("a bare number in a duration property is ms", () => {
    expect(choose(300, { property: "transition-duration" })).toMatchObject({ unit: "ms", step: 10 })
  })
})

const EASINGS = [
  { label: "Ease", value: "ease" },
  { label: "Ease in", value: "ease-in" },
  { label: "Ease out", value: "ease-out" },
  { label: "Ease in out", value: "ease-in-out" },
  { label: "Linear", value: "linear" },
]

describe("a timing function is a choice of named easings", () => {
  it("ease, ease-in, ease-out, ease-in-out, linear, in plain words, setting their keywords", () => {
    expect(EASINGS.map((e) => e.value)).toEqual([...NAMED_EASINGS])
    expect(choose("ease-out", { property: "transition-timing-function" })).toEqual({ type: "choice", options: EASINGS, value: "ease-out" })
  })
  it("the project's easings first (7+ plain options become select)", () => {
    expect(choose("var(--ease-snap)", { property: "animation-timing-function", options: ["var(--ease-snap)", "var(--ease-soft)"] })).toEqual({
      type: "select",
      options: ["var(--ease-snap)", "var(--ease-soft)", ...EASINGS],
      value: "var(--ease-snap)",
    })
  })
  it("a cubic-bezier curve without project options opens the cubic spring editor", () => {
    const value = "cubic-bezier(.23, 1, .32, 1)"
    expect(choose(value)).toEqual({ type: "spring", mode: "cubic", duration: 0.3, curve: [0.23, 1, 0.32, 1] })
  })
  it("gradients, box-shadows, borders, spring objects, and bare CSS token options map to their rich controls", () => {
    expect(choose("linear-gradient(135deg, #9BE7FF 0%, #FFD6C2 100%)")).toEqual({
      type: "gradient",
      value: "linear-gradient(135deg, #9BE7FF 0%, #FFD6C2 100%)",
    })
    expect(choose("0px 4px 16px 0px #00000033", { property: "box-shadow" })).toEqual({
      type: "shadows",
      value: "0px 4px 16px 0px #00000033",
    })
    expect(choose("1px solid #FFFFFF24", { property: "border" })).toEqual({
      type: "border",
      value: "1px solid #FFFFFF24",
      mode: "all",
    })
    expect(choose("0px 0px 1px 0px dashed #FFC2DC", { property: "border" })).toEqual({
      type: "border",
      value: "0px 0px 1px 0px dashed #FFC2DC",
      mode: "sides",
    })
    expect(choose("1px solid #111111")).toEqual({
      type: "border",
      value: "1px solid #111111",
      mode: "all",
    })
    expect(choose("0px 2px 6px 0px #0000001A")).toEqual({
      type: "shadows",
      value: "0px 2px 6px 0px #0000001A",
    })
    expect(choose({ visualDuration: 0.3, bounce: 0.2 })).toEqual({
      type: "spring",
      visualDuration: 0.3,
      bounce: 0.2,
    })
    expect(choose({ stiffness: 300, damping: 24, mass: 1 })).toEqual({
      type: "spring",
      mode: "physics",
      stiffness: 300,
      damping: 24,
      mass: 1,
    })
    expect(choose("--space-4", { options: ["--space-2", "--space-4", "--space-6"] })).toEqual({
      type: "token",
      value: "--space-4",
      tokens: [
        { name: "--space-2", value: "--space-2" },
        { name: "--space-4", value: "--space-4" },
        { name: "--space-6", value: "--space-6" },
      ],
    })
  })
})

describe("options made from CSS keywords show in plain words and set the keyword", () => {
  it("keywordWords: capitalized words, a browser's prefix dropped, words that run together split", () => {
    expect(["row", "column", "space-between", "flex-start", "uppercase", "-webkit-center", "nowrap"].map(keywordWords)).toEqual([
      "Row",
      "Column",
      "Space between",
      "Flex start",
      "Uppercase",
      "Center",
      "No wrap",
    ])
    // Anything that isn't a keyword is left as it is.
    expect(["Stack", "var(--x)", "400", "cubic-bezier(0, 0, 1, 1)"].map(keywordWords)).toEqual(["Stack", "var(--x)", "400", "cubic-bezier(0, 0, 1, 1)"])
  })
  it("two keywords are two tabs: Row and Column, setting row and column", () => {
    expect(choose("column", { property: "flex-direction", options: ["row", "column"] })).toEqual({
      type: "tabs",
      options: [
        { label: "Row", value: "row" },
        { label: "Column", value: "column" },
      ],
      value: "column",
    })
  })
  it("three or more are a list of plain words", () => {
    expect(choose("dashed", { property: "border-style", options: ["solid", "dashed", "dotted", "double"] })).toEqual({
      type: "choice",
      options: [
        { label: "Solid", value: "solid" },
        { label: "Dashed", value: "dashed" },
        { label: "Dotted", value: "dotted" },
        { label: "Double", value: "double" },
      ],
      value: "dashed",
    })
    expect(choose("space-between", { property: "justify-content", options: ["flex-start", "center", "space-between"] })).toMatchObject({
      options: [{ label: "Flex start", value: "flex-start" }, { label: "Center", value: "center" }, { label: "Space between", value: "space-between" }],
    })
    expect(choose("uppercase", { property: "text-transform", options: ["none", "uppercase", "lowercase", "capitalize"] })).toMatchObject({
      options: [{ label: "None", value: "none" }, { label: "Uppercase", value: "uppercase" }, { label: "Lowercase", value: "lowercase" }, { label: "Capitalize", value: "capitalize" }],
      value: "uppercase",
    })
  })
  it("many keywords are a dropdown of plain words", () => {
    const keywords = Array.from({ length: CHOICE_MAX_OPTIONS + 1 }, (_, i) => `step-${i + 1}`)
    const control = choose("step-2", { property: "--step", options: keywords })
    expect(control).toMatchObject({ type: "select", value: "step-2" })
    expect(control.type === "select" && control.options?.[1]).toEqual({ label: "Step 2", value: "step-2" })
  })
  it("words a person wrote stay as they are, and without a property nothing is renamed", () => {
    expect(choose("Grid", { property: "--layout", options: ["Stack", "Grid", "Flow"] })).toEqual({ type: "choice", options: ["Stack", "Grid", "Flow"], value: "Grid" })
    expect(choose("row", { options: ["row", "column"] })).toEqual({ type: "tabs", options: ["row", "column"], value: "row" })
  })
  it("the current value is checked against the options' values", () => {
    expect(() => chooseControl("Row", { property: "flex-direction", options: ["row", "column"] })).toThrow(/isn't one of the options \(row, column\)/)
  })
})

describe("on or off is a switch", () => {
  it("a boolean", () => {
    expect(choose(true)).toEqual({ type: "switch", value: true })
    expect(choose(false)).toEqual({ type: "switch", value: false })
  })
  it("never a choice of On and Off", () => {
    expect(choose("Off", { options: ["On", "Off"] })).toEqual({ type: "switch", value: false })
    expect(choose("on", { options: ["Off", "On"] })).toEqual({ type: "switch", value: true })
  })
})

describe("one of a few named options is a vertical choice; two are tabs", () => {
  it("three or more stack as a vertical list, never side by side", () => {
    expect(choose("Soft", { options: ["None", "Soft", "Figma"] })).toEqual({ type: "choice", options: ["None", "Soft", "Figma"], value: "Soft" })
  })
  it("exactly two options are two tabs", () => {
    expect(choose("Fixed", { options: ["Fixed", "Fill"] })).toEqual({ type: "tabs", options: ["Fixed", "Fill"], value: "Fixed" })
  })
  it("two options whose labels exceed 9 characters stack as a vertical choice list instead of clipping in tabs", () => {
    const options = ["After the ghost", "Before the status"]
    expect(choose("After the ghost", { options })).toEqual({ type: "choice", options, value: "After the ghost" })
    expect(choose("scene", { options: [{ label: "Scene", value: "scene" }, { label: "Full gradient", value: "fg" }] })).toEqual({
      type: "choice",
      options: [{ label: "Scene", value: "scene" }, { label: "Full gradient", value: "fg" }],
      value: "scene",
    })
  })
  it("options that are icons stay tabs", () => {
    const options = [{ label: "Left", icon: "align-start" }, { label: "Center", icon: "align-center" }, { label: "Right", icon: "align-end" }]
    expect(choose("Left", { options })).toEqual({
      type: "tabs",
      options: ["Left", "Center", "Right"],
      value: "Left",
      icons: { Left: "align-start", Center: "align-center", Right: "align-end" },
    })
  })
  it("options with a description, a swatch or a thumbnail keep their parts in a list", () => {
    const options = [{ label: "Split", thumb: { color: "#3d5afe" } }, { label: "Centered", thumb: { color: "#3d5afe", light: true } }]
    expect(choose("Split", { options })).toEqual({ type: "choice", options, value: "Split" })
  })
  it("the current value must be one of them", () => {
    expect(() => chooseControl("Grid", { options: ["Stack", "Row", "Wrap"] })).toThrow(/isn't one of the options/)
  })
})

describe("one of many options is a long list", () => {
  const many = Array.from({ length: CHOICE_MAX_OPTIONS + 1 }, (_, i) => `Option ${i + 1}`)
  it(`more than ${CHOICE_MAX_OPTIONS} plain options are a dropdown`, () => {
    expect(choose("Option 3", { options: many })).toEqual({ type: "select", options: many, value: "Option 3" })
  })
  it(`exactly ${CHOICE_MAX_OPTIONS} are still a vertical list`, () => {
    expect(choose("Option 3", { options: many.slice(0, CHOICE_MAX_OPTIONS) })).toMatchObject({ type: "choice" })
  })
  it("many options with pictures are compact rows, capped", () => {
    const options = many.map((label) => ({ label, thumb: { color: "#e4e4e4", light: true } }))
    expect(choose("Option 1", { options })).toEqual({ type: "choice", layout: "compact", cap: COMPACT_CAP, options, value: "Option 1" })
  })
})

describe("free text is a text field", () => {
  it("a title, a label, a line of copy", () => {
    expect(choose("Start free trial", { label: "Button" })).toEqual({ type: "text", value: "Start free trial", label: "Button" })
  })
  it(`more than ${TEXTAREA_MIN_CHARS} characters, or a line break, gets several lines`, () => {
    const long = "Design better interfaces with a system you can feel in every pixel."
    expect(choose(long)).toEqual({ type: "textarea", value: long })
    expect(choose("One\nTwo")).toEqual({ type: "textarea", value: "One\nTwo" })
  })
})

describe("an image or background is an image control", () => {
  it("a url()", () => {
    expect(choose('url("/hero.jpg")', { property: "background-image" })).toEqual({ type: "image", images: ["/hero.jpg"], value: 0 })
  })
  it("an image file's address", () => {
    expect(choose("/images/cover.webp")).toEqual({ type: "image", images: ["/images/cover.webp"], value: 0 })
  })
})

describe("two values that move together are two sliders and a Link switch row", () => {
  it("one shared range, linked when equal", () => {
    const [x, y, link] = chooseLinkedPair("320px", "320px", { property: "width", labels: ["Width", "Height"] })
    expect(x).toEqual({ type: "slider", value: 320, min: 0, max: 1280, step: 1, unit: "px", label: "Width" })
    expect(y).toEqual({ type: "slider", value: 320, min: 0, max: 1280, step: 1, unit: "px", label: "Height" })
    expect(link).toEqual({ type: "switch", label: "Link", value: true })
    expect(check({ rows: [x, y, link] })).toEqual([])
  })
  it("unlinked when they differ", () => {
    const [, y, link] = chooseLinkedPair("12px", "-16px", { property: "margin" })
    expect(y).toMatchObject({ min: -64, max: 64 })
    expect(link.value).toBe(false)
  })
})

describe("when no row fits, it asks instead of guessing", () => {
  it.each([
    ["auto", { property: "height" }],
    ["normal", { property: "line-height" }],
    ["var(--space-4)", {}],
    ["var(--space-4)", { property: "padding" }],
    [null, {}],
    [Number.NaN, {}],
  ])("%s %o", (value, hints) => {
    expect(() => chooseControl(value, hints)).toThrow(ChooseControlError)
  })
})

describe("DialKit's short forms", () => {
  it("[default, min, max] is a slider", () => {
    expect(choose([24, 0, 64])).toEqual({ type: "slider", value: 24, min: 0, max: 64, step: 1 })
  })
  it("[default, min, max, step] keeps its step", () => {
    expect(choose([24, 0, 64, 2])).toEqual({ type: "slider", value: 24, min: 0, max: 64, step: 2 })
  })
  it("a tuple's step follows DialKit: 0.01 up to 1, 0.1 up to 10, 1 up to 100, 10 above", () => {
    expect(choose([0.5, 0, 1])).toMatchObject({ step: 0.01 })
    expect(choose([2, 0, 10])).toMatchObject({ step: 0.1 })
    expect(choose([50, 0, 100])).toMatchObject({ step: 1 })
    expect(choose([500, 0, 1000])).toMatchObject({ step: 10 })
  })
  it("a tuple takes its unit and step from the property", () => {
    expect(choose([1.5, 0, 4], { property: "gap", unit: "rem" })).toEqual({ type: "slider", value: 1.5, min: 0, max: 4, step: 0.25, unit: "rem" })
    expect(choose([24, 0, 64], { property: "border-radius" })).toEqual({ type: "slider", value: 24, min: 0, max: 64, step: 1, unit: "px" })
  })
  it("a tuple that isn't one throws", () => {
    expect(() => chooseControl([24, 0])).toThrow(ChooseControlError)
    expect(() => chooseControl([24, 64, 0])).toThrow(/below its max/)
    expect(() => chooseControl([80, 0, 64])).toThrow(/outside/)
  })
  it.each([
    [0.4, { min: 0, max: 1, step: 0.01 }],
    [1, { min: 0, max: 1, step: 0.01 }],
    [1.2, { min: 0, max: 3.6, step: 0.1 }],
    [24, { min: 0, max: 72, step: 1 }],
    [250, { min: 0, max: 750, step: 10 }],
    [-5, { min: -15, max: 15, step: 1 }],
  ])("a bare number %s infers its range", (value, range) => {
    expect(choose(value)).toEqual({ type: "slider", value, ...range })
  })
  it("a boolean is a switch", () => {
    expect(choose(true)).toEqual({ type: "switch", value: true })
  })
  it("a hex, rgb, hsl or oklch string is a color", () => {
    for (const value of ["#a78bfa", "rgb(167 139 250)", "hsl(255 92% 76%)", "oklch(0.72 0.16 293)"]) {
      expect(choose(value)).toEqual({ type: "color", value })
    }
  })
  it("other strings are text", () => {
    expect(choose("Hello")).toEqual({ type: "text", value: "Hello" })
  })
  it("a plain object is a group, and _collapsed starts it closed", () => {
    expect(choose({ blur: [12, 0, 40], visible: true, color: "#00000033" })).toEqual({
      type: "group",
      controls: {
        blur: { type: "slider", value: 12, min: 0, max: 40, step: 1 },
        visible: { type: "switch", value: true },
        color: { type: "color", value: "#00000033", alpha: true },
      },
    })
    expect(choose({ _collapsed: true, blur: [12, 0, 40] })).toMatchObject({ type: "group", open: false })
  })
  it("groups nest", () => {
    expect(choose({ effects: { shadow: { blur: [12, 0, 40] } } })).toEqual({
      type: "group",
      controls: { effects: { type: "group", controls: { shadow: { type: "group", controls: { blur: { type: "slider", value: 12, min: 0, max: 40, step: 1 } } } } } },
    })
  })
  it("an object with a type is a declaration already", () => {
    const select = { type: "select", options: ["stack", "grid"], value: "stack" }
    expect(choose(select)).toEqual(select)
    expect(choose({ type: "action" }, { label: "Replay" })).toEqual({ type: "action", label: "Replay" })
  })
  it("pad and spring pass through, easing expands to cubic spring, and timeline says not yet", () => {
    const pad = { type: "pad", value: { x: 0, y: 0 }, x: [0, -40, 40, 1], y: [0, -40, 40, 1], unit: "%" }
    expect(choose(pad)).toEqual(pad)
    expect(choose({ x: 50, y: 50 }, { unit: "%" })).toEqual({
      type: "pad",
      value: { x: 50, y: 50 },
      x: { min: 0, max: 100, step: 1 },
      y: { min: 0, max: 100, step: 1 },
      unit: "%",
    })
    expect(choose({ x: 0, y: -8 }, { unit: "px" })).toEqual({
      type: "pad",
      value: { x: 0, y: -8 },
      x: { min: -64, max: 64, step: 1 },
      y: { min: -64, max: 64, step: 1 },
      unit: "px",
    })
    expect(choose({ type: "spring", visualDuration: 0.3, bounce: 0.2 })).toEqual({
      type: "spring",
      visualDuration: 0.3,
      bounce: 0.2,
    })
    expect(choose({ type: "easing", curve: [0.22, 1, 0.36, 1] })).toEqual({
      type: "spring",
      mode: "cubic",
      curve: [0.22, 1, 0.36, 1],
    })
    expect(() => chooseControl({ type: "timeline" })).toThrow(/doesn't draw timeline yet/)
  })
  it("gradient, shadows, border, and token declarations pass through unchanged", () => {
    const grad = { type: "gradient", value: "linear-gradient(135deg, #FF24BD 0%, #3D5AFE 100%)" }
    const shadows = { type: "shadows", value: "0px 4px 12px 0px #00000033" }
    const border = { type: "border", value: "1px solid #FFFFFF29", mode: "sides" }
    const token = { type: "token", value: "--space-4", tokens: [{ name: "--space-4", value: "16px" }] }
    expect(choose(grad)).toEqual(grad)
    expect(choose(shadows)).toEqual(shadows)
    expect(choose(border)).toEqual(border)
    expect(choose(token)).toEqual(token)
  })
})

describe("rounded, always", () => {
  it("a measured length rounds to its step: whole pixels", () => {
    expect(chooseControl("507.047px", { property: "width" })).toMatchObject({ type: "slider", value: 507, unit: "px" })
    expect(chooseControl("58.797px", { property: "height" })).toMatchObject({ value: 59 })
  })
})
