// Unit tests for FloatPrompt's composable UI primitives (src/panel/primitives/).

import { describe, expect, it } from "vitest"
import { cancelSliderThumbUnder, scheduleSliderThumbUnder } from "../src/panel/primitives/scrub-slider.ts"
import { thumbnailCrop, thumbnailMarkup } from "../src/panel/primitives/thumbnail.ts"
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

describe("primitives/thumbnail", () => {
  it("leaves URLs centered unless the caller requests auto crop", () => {
    expect(thumbnailMarkup("/art.jpg")).not.toContain("data-crop")
    expect(thumbnailMarkup({ src: '/a"b.jpg', crop: "auto" })).toContain('data-thumb="/a&quot;b.jpg" data-crop="auto"')
    expect(thumbnailMarkup({ color: "#fb7" })).toContain('data-swatch="#fb7"')
  })

  it("finds off-center art without enlarging a full bleed or blank image", () => {
    const width = 60
    const height = 40
    const data = new Uint8ClampedArray(width * height * 4)
    const crop = () => thumbnailCrop({ data, width, height })
    const center = { zoom: 1, x: 0.5, y: 0.5 }
    expect(crop()).toEqual(center)
    for (let i = 0; i < data.length; i += 4) data.set([24, 24, 24, 255], i)
    expect(crop()).toEqual(center)
    for (let y = 1; y < 21; y++) {
      for (let x = 37; x < 57; x++) data.set([150, 210, 255, 255], (y * width + x) * 4)
    }
    const result = crop()
    expect(result.zoom).toBeGreaterThan(1.4)
    expect(result.zoom).toBeLessThanOrEqual(1.8)
    expect(result.x).toBeGreaterThan(0.8)
    expect(result.y).toBeLessThan(0.2)
    for (let i = 0; i < data.length; i += 4) data.set([150, 210, 255, 255], i)
    expect(crop()).toEqual(center)
  })
})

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
  it("classifies dark, light, alpha, gradient, and neutral swatch edges", () => {
    expect(swatchEdge("#000000")).toBe("dark")
    expect(swatchEdge("#ffffff")).toBe("light")
    expect(swatchEdge("transparent")).toBe("alpha")
    expect(swatchEdge("#3d5afe40")).toBe("alpha")
    expect(swatchEdge("#3d5afe")).toBe("")
    expect(swatchEdge("linear-gradient(155deg, #10131a, #151923)")).toBe("dark")
    expect(swatchEdge("linear-gradient(135deg, #ffe5d4, #ffc7d4)")).toBe("light")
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
  it("keeps endpoint icons and the numeric readout independent on one scrub slider", () => {
    const range = { value: 4, min: 1, max: 7, step: 1 }
    const size = sliderMarkup({ ...range, startIcon: "size-sm", endIcon: "size-lg", showValue: false })
    expect(size).toContain("data-hide-value")
    expect(size.match(/class="floatprompt-slider-icon"/g)).toHaveLength(2)
    expect(size).toContain("<floatprompt-slider-value>")
    const one = sliderMarkup({ ...range, endIcon: "sun" })
    expect(one).not.toContain("data-hide-value")
    expect(one.match(/class="floatprompt-slider-icon"/g)).toHaveLength(1)
    expect(sliderMarkup({ ...range, startIcon: "constructor", endIcon: "<img src=x>" })).toBe(sliderMarkup(range))
    const token = sliderMarkup({ ...range, startIcon: "moon", chipHtml: "<span>sm</span>" })
    expect(token).toContain("<span>sm</span>")
    expect(token).not.toContain("floatprompt-slider-icon")
  })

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

  it("batches slider thumb-under checks in one shared rAF and cancels cleanly on disconnect", () => {
    const callbacks: Array<() => void> = []
    let cancelCalls = 0
    const fakeWin = {
      requestAnimationFrame: (cb: () => void) => {
        callbacks.push(cb)
        return callbacks.length
      },
      cancelAnimationFrame: () => {
        cancelCalls++
      },
    } as unknown as Window
    const ops: string[] = []
    const makeEntry = (name: string, gripRight: number, valueLeft: number) => ({
      slider: {
        isConnected: true,
        querySelector: () => null,
        toggleAttribute: (_attr: string, force: boolean) => {
          ops.push(`write:${name}:${force}`)
          return force
        },
      } as unknown as HTMLElement,
      thumb: {
        getBoundingClientRect: () => {
          ops.push(`read:${name}`)
          return { left: gripRight - 10, right: gripRight, width: 10 }
        },
      } as unknown as HTMLElement,
      value: {
        getBoundingClientRect: () => ({ left: valueLeft, right: valueLeft + 20, width: 20 }),
      } as unknown as HTMLElement,
    })

    const a = makeEntry("a", 95, 90)
    const b = makeEntry("b", 40, 90)
    scheduleSliderThumbUnder(fakeWin, a)
    scheduleSliderThumbUnder(fakeWin, b)
    // Both entries share a single animation frame.
    expect(callbacks).toHaveLength(1)

    callbacks[0]!()
    // Phase 1 reads happen before Phase 2 writes (no read/write interleaving).
    expect(ops).toEqual(["read:a", "read:b", "write:a:true", "write:b:false"])

    // Scheduling and cancelling the sole entry cancels the queued animation frame.
    scheduleSliderThumbUnder(fakeWin, a)
    expect(callbacks).toHaveLength(2)
    cancelSliderThumbUnder(fakeWin, a)
    expect(cancelCalls).toBe(1)
  })
})
