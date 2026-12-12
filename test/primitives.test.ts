// Unit tests for FloatPrompt's composable UI primitives (src/panel/primitives/).

import { describe, expect, it } from "vitest"
import {
  controlRowMarkup,
  disclosureRowMarkup,
  iconActionMarkup,
  inlineSliderRowMarkup,
  optionListMarkup,
  optionRowMarkup,
  segmentedItemMarkup,
  segmentedMarkup,
  sliderMarkup,
  swatchEdge,
  swatchMarkup,
  tip,
  tokenPillMarkup,
} from "../src/panel/primitives/index.ts"

describe("primitives/tooltip", () => {
  it("wraps trigger HTML in floatprompt-tooltip parts and escapes text", () => {
    const html = tip('<button type="button">X</button>', 'Save <"v1">')
    expect(html).toBe(
      '<floatprompt-tooltip><floatprompt-tooltip-trigger><button type="button">X</button></floatprompt-tooltip-trigger><floatprompt-tooltip-content class="floatprompt-tip">Save &lt;&quot;v1&quot;&gt;</floatprompt-tooltip-content></floatprompt-tooltip>',
    )
  })

  it("supports optional className and extra attributes", () => {
    const html = tip("<i>+</i>", "Add", { className: "floatprompt-addrowwrap", attrs: " hidden" })
    expect(html).toContain('<floatprompt-tooltip class="floatprompt-addrowwrap" hidden>')
  })
})

describe("primitives/swatch", () => {
  it("classifies dark, light, alpha, and neutral swatch edges", () => {
    expect(swatchEdge("#000000")).toBe("dark")
    expect(swatchEdge("#ffffff")).toBe("light")
    expect(swatchEdge("transparent")).toBe("alpha")
    expect(swatchEdge("#3d5afe40")).toBe("alpha")
    expect(swatchEdge("#3d5afe")).toBe("")
  })

  it("renders rounded-square swatches by default and circular swatches for design tokens", () => {
    const raw = swatchMarkup("#3d5afe")
    expect(raw).toContain('class="floatprompt-swatch"')
    expect(raw).toContain('style="--fp-live-swatch:#3d5afe"')
    expect(raw).not.toContain('data-swatch-shape="circle"')

    const tok = swatchMarkup("#ffffff", { shape: "circle" })
    expect(tok).toContain('data-swatch-shape="circle"')
    expect(tok).toContain('data-swatch-edge="light"')

    const dataMode = swatchMarkup("#111111", { mode: "data" })
    expect(dataMode).toContain('data-swatch="#111111"')
    expect(dataMode).toContain('data-swatch-edge="dark"')
  })
})

describe("primitives/token-pill", () => {
  it("renders stadium pill with circular color swatch when swatch is present", () => {
    const html = tokenPillMarkup({ name: "--accent", swatch: "#3d5afe" })
    expect(html).toContain('<span class="floatprompt-tokenval">')
    expect(html).toContain('<span class="floatprompt-tokenlead" data-tok-lead>')
    expect(html).not.toContain('data-tok-lead hidden')
    expect(html).toContain('data-swatch-shape="circle"')
    expect(html).toContain('<span class="floatprompt-tokenname" data-tok-name>accent</span>')
  })

  it("hides swatch lead when rendering non-color tokens", () => {
    const html = tokenPillMarkup({ name: "--space-4" })
    expect(html).toContain('<span class="floatprompt-tokenlead" data-tok-lead hidden></span>')
    expect(html).toContain('<span class="floatprompt-tokenname" data-tok-name>space-4</span>')
  })
})

describe("primitives/disclosure", () => {
  it("renders inline chevron, readout, and actions cleanly", () => {
    const html = disclosureRowMarkup({
      name: "Color",
      open: false,
      readoutHtml: tokenPillMarkup({ name: "--accent", swatch: "#3d5afe" }),
      chevronClass: "floatprompt-tokenchev",
      ariaLabel: "Color",
    })
    expect(html).toContain('<div class="floatprompt-headrow">')
    expect(html).toContain('<floatprompt-collapsible-trigger>')
    expect(html).toContain('<span class="floatprompt-headname">Color</span>')
    expect(html).toContain('<span class="floatprompt-iconbox floatprompt-tokenchev" aria-hidden="true">')
    expect(html).toContain("accent")
  })
})

describe("primitives/option-list", () => {
  it("renders radio-backed option rows and lists", () => {
    const row = optionRowMarkup({
      value: "--accent",
      label: "accent",
      leadHtml: swatchMarkup("#3d5afe", { shape: "circle" }),
      className: "floatprompt-tokopt",
    })
    const list = optionListMarkup({
      label: "Color tokens",
      value: "--accent",
      className: "floatprompt-tokengroup",
      itemsHtml: row,
    })
    expect(list).toContain('<floatprompt-radio-group class="floatprompt-tokengroup" aria-label="Color tokens" default-value="--accent">')
    expect(list).toContain('<label class="floatprompt-option floatprompt-tokopt">')
    expect(list).toContain('<floatprompt-radio value="--accent"><floatprompt-radio-indicator></floatprompt-radio-indicator></floatprompt-radio>')
    expect(list).toContain('<span class="floatprompt-optiontext"><span>accent</span></span>')
  })
})

describe("primitives/icon-action, control-row, scrub-slider, segmented", () => {
  it("builds icon actions, spine rows, sliders, and segmented controls using floatprompt-* parts", () => {
    const action = iconActionMarkup({ icon: "+", label: "Add", boxClass: "floatprompt-richicon" })
    expect(action).toContain("<floatprompt-tooltip>")
    expect(action).toContain('<floatprompt-button class="floatprompt-richicon">')

    const row = controlRowMarkup({ depth: 1, labelHtml: '<span class="floatprompt-label">Gap</span>', controlHtml: "<span>16</span>" })
    expect(row).toBe('<div class="floatprompt-row" data-depth="1" data-tone="open"><span class="floatprompt-label">Gap</span><span>16</span></div>')

    const sl = sliderMarkup({ value: 16, min: 0, max: 64, step: 1, id: "gap" })
    expect(sl).toContain('<floatprompt-slider data-id="gap" default-value="16" min="0" max="64" step="1">')

    const inline = inlineSliderRowMarkup({ label: "Blur", param: "blur", value: 12, min: 0, max: 80, step: 1, depth: 2 })
    expect(inline).toContain('data-param="blur"')
    expect(inline).toContain('data-depth="2"')

    const seg = segmentedMarkup({
      label: "Mode",
      value: "custom",
      itemsHtml:
        segmentedItemMarkup({ value: "custom", contentHtml: "Custom" }) +
        segmentedItemMarkup({ value: "tokens", contentHtml: "Tokens" }),
    })
    expect(seg).toContain('<floatprompt-segmented-control aria-label="Mode" default-value="custom">')
    expect(seg).toContain("<floatprompt-segmented-control-indicator></floatprompt-segmented-control-indicator>")
  })
})
