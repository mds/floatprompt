// Keep the reference tied to the public schema and the actual rendered controls.
import { readFileSync } from "node:fs"
import { expect, test } from "@playwright/test"
import { frames, ORIGIN, withLocal } from "./local.ts"

const gallery = "/playground/gallery.html"
const schema = JSON.parse(readFileSync(new URL("../../src/panel/declaration.schema.json", import.meta.url), "utf8"))
const types: string[] = schema.$defs.control.properties.type.enum
const selectors = {
  slider: "floatprompt-slider:not(.floatprompt-scrubber)",
  number: ".floatprompt-numberfield",
  switch: "floatprompt-switch",
  tabs: "floatprompt-segmented-control",
  choice: ".floatprompt-option",
  select: ".floatprompt-selectfield",
  color: ".floatprompt-colorfield",
  text: "floatprompt-input input:not([type=search])",
  textarea: "floatprompt-textarea textarea",
  filter: ".floatprompt-filter",
  image: ".floatprompt-imageset:not(.floatprompt-gridcolors)",
  playback: ".floatprompt-scrubber",
  pad: ".floatprompt-padbox",
  spring: ".floatprompt-springbox",
  gradient: ".floatprompt-gradbox",
  shadows: ".floatprompt-shadowbox",
  border: ".floatprompt-borderbox",
  token: ".floatprompt-tokenbox",
  group: "floatprompt-collapsible.floatprompt-well",
  switchgroup: "[data-switchwell]",
  action: "[data-action] button",
  readonly: ".floatprompt-readonly",
  mixed: ".floatprompt-field.floatprompt-quiet",
  note: ".floatprompt-note:not(.floatprompt-hint)",
  hint: ".floatprompt-hint",
  notice: ".floatprompt-notice",
}

test("every schema control has a visible specimen in both themes and all three sizes", async () => {
  await withLocal(async (open) => {
    const page = await open(gallery)
    await page.setViewportSize({ width: 1760, height: 980 })
    await expect(page.locator(".tile[data-problems]")).toHaveCount(0)
    expect(Object.keys(selectors).sort()).toEqual([...types].sort())
    const rendered = await page.locator(".tile[data-controls]").evaluateAll((tiles) =>
      [...new Set(tiles.flatMap((t) => t.getAttribute("data-controls")!.split(" ")).filter(Boolean))].sort(),
    )
    expect(rendered).toEqual([...types].sort())
    const declaredStates = await page.evaluate(() => (window as unknown as { FloatPrompt: { FLOATPROMPT_STATES: string[] } }).FloatPrompt.FLOATPROMPT_STATES)
    const shown = await page.locator("#states floatprompt-move").evaluateAll((els) => els.map((el) => el.getAttribute("data-status")).sort())
    expect(shown).toEqual([...declaredStates].sort())
    const wall = page.locator(".wall")
    await expect(wall.locator("[data-copied]")).toBeVisible()
    await expect(wall.locator(".floatprompt-notice[data-shown] code")).toBeVisible()
    await expect(wall.locator('[data-foot="eye"] button[aria-pressed=true]')).toBeVisible()
    for (const state of ["hover", "focus", "dragging", "typing"]) await expect(wall.locator(`[data-force="${state}"]`).first()).toBeVisible()

    for (const theme of ["light", "dark"]) {
      await page.locator(`[data-theme-btn="${theme}"]`).click()
      for (const size of ["11", "13", "15"]) {
        await page.locator(`[data-size-btn="${size}"]`).click()
        await frames(page)
        const audit = await page.evaluate(({ selectors, theme, size }) => {
          const missing = Object.entries(selectors).filter(([type, part]) =>
            !Array.from(document.querySelectorAll(`.tile[data-controls~="${type}"] ${part}`)).some((el) => el.getClientRects().length),
          )
          const broken = Array.from(document.querySelectorAll<HTMLElement>(".tile")).filter((tile) => {
            const panel = tile.querySelector<HTMLElement>("[data-floatprompt]")
            return !panel || panel.dataset.theme !== theme || (panel.dataset.size ?? "11") !== size ||
              panel.offsetHeight < 10 || Math.abs(panel.getBoundingClientRect().width - tile.getBoundingClientRect().width) > 2
          })
          return { missing: missing.map(([type]) => type), broken: broken.map((tile) => tile.innerText.slice(0, 32)) }
        }, { selectors, theme, size })
        expect(audit, theme + " " + size).toEqual({ missing: [], broken: [] })
      }
    }
  })
})

test("filtering retains edits and gallery preferences stay separate from the playground", async () => {
  await withLocal(async (open) => {
    const origin = await open("/test/browser/page.html")
    await origin.evaluate(() => {
      localStorage.setItem("floatprompt:size", "13")
      localStorage.setItem("floatprompt:grid", '{"on":true}')
    })
    const page = await open(gallery + "#states")
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.locator("#controls")).toBeHidden()
    await page.locator('[data-size-btn="15"]').click()
    const search = page.getByRole("searchbox", { name: "Search specimens" })
    await search.fill("full width fields")
    const input = page.locator('#states [data-id="title"] input')
    await input.fill("Updated title")
    await search.fill("no matches at all")
    await expect(page.locator("#empty")).toBeVisible()
    await page.locator("#clear").click()
    await expect(input).toHaveValue("Updated title")
    await page.locator('[data-view="all"]').click()
    await search.fill("clipboard blocked")
    await expect(page.locator(".tile:visible")).toHaveCount(1)
    await expect(page.locator(".tile:visible .floatprompt-notice[data-shown]")).toBeVisible()
    await search.clear()
    await frames(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    expect(await origin.evaluate(() => [localStorage.getItem("floatprompt:size"), localStorage.getItem("floatprompt:grid")])).toEqual(["13", '{"on":true}'])
  })
})

test("the six canvas examples show the shared album, live overlays and resettable edits", async () => {
  await withLocal(async (open) => {
    const page = await open(gallery + "#canvas")
    await page.setViewportSize({ width: 1400, height: 960 })
    const scene = (id: string) => page.frameLocator(`[data-example="${id}"] iframe`)
    const launcher = (id: string) => scene(id).locator("floatprompt-move")
    expect(await page.locator("#canvas .scene").evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute("data-example"))))
      .toEqual(["target", "comments", "grid", "columns", "rows", "xray"])
    await expect(page.locator("#canvas h2 span")).toHaveText("6")
    await expect(scene("target").locator(".cover")).toHaveCSS(
      "background-image", "linear-gradient(135deg, rgb(155, 231, 255) 0%, rgb(240, 189, 245) 50%, rgb(255, 214, 194) 100%)",
    )
    await expect(scene("target").locator(".cover")).toHaveJSProperty("naturalWidth", 200)
    await expect(scene("target").getByRole("button", { name: "Artwork", exact: true })).toBeVisible()
    await expect(scene("target").locator('[data-floatprompt="pick-selection"]')).toBeVisible()
    await expect(scene("target").locator(".floatprompt-grip[data-kind=padding]")).toHaveCount(4)
    await expect(scene("target").locator(".floatprompt-grip[data-kind=margin]")).toHaveCount(4)
    await expect(scene("comments").locator(".floatprompt-comment-pin")).toHaveCount(2)
    await page.locator('[data-theme-btn="dark"]').click()
    await page.locator('[data-size-btn="15"]').click()
    await expect(launcher("target")).toHaveAttribute("data-theme", "dark")
    await expect(launcher("comments")).toHaveAttribute("data-size", "15")
    await expect(scene("comments").locator(".floatprompt-comment-pin").first()).toBeVisible()
    await expect(scene("grid").locator(".floatprompt-ruler")).toHaveCount(2)
    await expect(scene("grid").locator(".floatprompt-guide")).toHaveCount(2)
    for (const mode of ["grid", "columns", "rows"]) await expect(scene(mode).locator(`[data-grid-mode="${mode}"]`)).toBeAttached()
    await expect(scene("xray").locator("html")).toHaveAttribute("data-floatprompt-xray", "")
    await expect(scene("xray").locator(".cover")).toHaveAttribute("data-floatprompt-xray-media", "")
    await expect(launcher("grid")).toHaveAttribute("data-chip", "")
    await scene("grid").locator(".floatprompt-ghost").click()
    await expect(scene("grid").locator(".floatprompt-surface")).toBeVisible()
    const radius = scene("target").locator('floatprompt-slider[data-id="border-radius"] .floatprompt-value')
    await radius.dblclick()
    const field = scene("target").locator("input.floatprompt-typein")
    await field.fill("32")
    await field.press("Enter")
    await expect(scene("target").locator(".album")).toHaveCSS("border-radius", "32px")
    await page.locator('[data-example="target"] button').click()
    await expect(scene("target").locator(".album")).toHaveCSS("border-radius", "20px")
    await expect(launcher("target")).toHaveAttribute("data-size", "15")
    await expect(launcher("target")).toHaveAttribute("data-theme", "dark")
  })
})

test("compact navigation actions show square previews and open destinations without editing a value", async () => {
  await withLocal(async (open) => {
    const page = await open(gallery + "#controls")
    const nav = page.locator('[data-action="states"]')
    const button = nav.getByRole("button", { name: "Panel states" })
    const chevron = button.locator(".floatprompt-navchev")
    await button.scrollIntoViewIfNeeded()
    await expect(nav.locator("floatprompt-radio")).toHaveCount(0)
    await expect(chevron).toHaveCSS("opacity", "0")
    const preview = button.locator(".floatprompt-thumb")
    await expect(preview).toHaveCSS("width", "14px")
    await expect(preview).toHaveCSS("height", "14px")
    await expect(preview).toHaveCSS("border-radius", "3px")
    await expect(preview).toHaveAttribute("data-crop", "auto")
    await expect(preview).toHaveCSS("background-size", /%/)
    await expect(page.locator('[data-action="canvas"] .floatprompt-thumb')).toHaveCSS("background-size", "cover")
    const edge = await preview.evaluate((el) => getComputedStyle(el).boxShadow)
    expect(edge.match(/0\.5px/g)).toHaveLength(2)
    expect(edge).toContain("inset")
    const rect = (await preview.boundingBox())!
    const next = (await page.locator('[data-action="canvas"] .floatprompt-thumb').boundingBox())!
    expect(next.y - rect.y - rect.height).toBeCloseTo(12)
    const text = (await button.locator(".floatprompt-optiontext").boundingBox())!
    expect(text.x - rect.x - rect.width).toBeCloseTo(12)
    await button.hover()
    await expect(chevron).toHaveCSS("opacity", "1")
    await expect(button).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    await page.mouse.move(0, 0)
    await expect(chevron).toHaveCSS("opacity", "0")
    const reset = page.getByRole("button", { name: "Show all specimens" })
    await reset.focus()
    await page.keyboard.press("Tab")
    await expect(button).toBeFocused()
    await expect(chevron).toHaveCSS("opacity", "1")
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/#states$/)
    await page.goBack()
    await reset.click()
    await expect(page).toHaveURL(/#all$/)
    await expect(button).toBeVisible()
  })
})

test("icon scales keep native stepping, exact entry and an accessible numeric value", async () => {
  await withLocal(async (open) => {
    const page = await open(gallery + "#controls")
    const size = page.locator('floatprompt-slider[data-id="thumbnailSize"]')
    const thumb = size.getByRole("slider", { name: "Thumbnail size" })
    // Global SVG sizing from the host page must not resize slider icons.
    const icon = size.locator(".floatprompt-slider-icon svg").first()
    const width = (await icon.boundingBox())!.width
    await page.addStyleTag({ content: "svg { width: 40px; height: 40px }" })
    expect((await icon.boundingBox())!.width).toBe(width)
    for (const id of ["thumbnailSize", "brightness"]) {
      const slider = page.locator(`floatprompt-slider[data-id="${id}"]`)
      await expect(slider.locator(".floatprompt-slider-icon[aria-hidden=true] svg")).toHaveCount(2)
      await expect(slider.locator("floatprompt-slider-value")).toBeHidden()
      await expect(slider.locator(".floatprompt-value")).toHaveText(/\d+/)
    }
    await expect(thumb).toHaveValue("4")
    await thumb.press("ArrowRight")
    await expect(thumb).toHaveValue("5")
    await thumb.press("Enter")
    const input = size.locator("input.floatprompt-typein")
    await expect(input).toHaveValue("5")
    await expect(size.locator(".floatprompt-value svg")).toBeHidden()
    await input.fill("2")
    await input.press("Enter")
    await expect(thumb).toHaveValue("2")
    await expect(size.locator(".floatprompt-value svg")).toBeVisible()
    await expect(size.locator("floatprompt-slider-value")).toBeHidden()
    await size.locator(".floatprompt-value").dblclick()
    await input.fill("6")
    await input.press("Escape")
    await expect(thumb).toHaveValue("2")
    await expect(page.locator('floatprompt-slider[data-id="rotate"] floatprompt-slider-value').first()).toBeVisible()
  })
})

test("hint dividers and icon sliders follow the panel's normal spacing and columns", async () => {
  await withLocal(async (open) => {
    const page = await open(gallery + "#states")
    const icons = page.locator('#states [data-labels="icons"]')
    await expect(icons.locator(".floatprompt-labeltext")).toHaveText(["Padding", "Gap", "Radius"])
    await expect(icons.locator("floatprompt-slider > .floatprompt-slider-icon svg")).toHaveCount(3)
    const hints = page.locator("#states .floatprompt-stack > .floatprompt-hint")
    await expect(hints).toHaveCount(2)
    for (const hint of await hints.all()) {
      await expect(hint).toHaveCSS("border-top-style", "solid")
      await expect(hint).toHaveCSS("padding-top", "8px")
      expect(await hint.evaluate((el) => el.getBoundingClientRect().left - el.closest(".floatprompt-band")!.getBoundingClientRect().left)).toBe(0)
      expect(await hint.evaluate((el) => el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom)).toBe(8)
    }
    for (const size of ["11", "13", "15"]) {
      await page.locator(`[data-size-btn="${size}"]`).click()
      await frames(page)
      const edges = await page.locator("#states .floatprompt-surface").evaluateAll((surfaces) => {
        const gaps = (surface: Element, content: Element) => {
          const s = surface.getBoundingClientRect()
          const c = content.getBoundingClientRect()
          return [s.right - c.right, s.bottom - c.bottom] as const
        }
        const ref = document.querySelector("#states .floatprompt-notice[data-shown]")!
        const expected = gaps(ref.closest(".floatprompt-surface")!, ref)
        const errors = []
        for (const surface of surfaces) {
          const leaves = surface.querySelectorAll(".floatprompt-row, .floatprompt-headrow, .floatprompt-notice, .floatprompt-hint, .floatprompt-buttonbox, .floatprompt-footbar, .floatprompt-tokenbox, .floatprompt-gradlist")
          const last = [...leaves].filter((el) => el.getClientRects().length).sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0]
          if (!last) continue
          const actual = gaps(surface, last)
          if (actual.some((n, i) => Math.abs(n - expected[i]!) > 0.5)) errors.push([surface.closest(".tile")?.textContent?.slice(0, 26), actual])
        }
        return { expected, errors }
      })
      expect(edges.errors).toEqual([])
      expect(edges.expected[0]).toBeCloseTo(edges.expected[1], 1)
      if (size === "11") expect(edges.expected).toEqual([8, 8])
      const standard = page.locator('#states [data-labels="cut"] [data-id=gap]').last()
      const width = await standard.evaluate((el) => el.getBoundingClientRect().width)
      if (size === "11") expect(width).toBe(108)
      for (const row of await icons.locator(".floatprompt-row").all()) {
        await expect(row.locator(".floatprompt-labeltext")).toBeVisible()
        expect((await row.locator("floatprompt-slider").boundingBox())!.width).toBeCloseTo(width, 0)
      }
    }
  })
})

test("individual corners open mixed and recombine without changing smoothing", async () => {
  await withLocal(async (open) => {
    const page = await open(gallery + "#controls")
    const corners = page.locator("#controls [data-corner-sides]")
    const toggle = corners.locator(".floatprompt-sidestoggle")
    const master = corners.locator(".floatprompt-sides-all .floatprompt-value")
    await expect(master).toHaveText("Mixed", { useInnerText: true })
    await expect(toggle).toHaveAttribute("aria-pressed", "true")
    await toggle.click()
    await expect(corners.locator(".floatprompt-sides")).toBeHidden()
    await expect(master).toHaveText("Mixed", { useInnerText: true })
    // Entering the first corner's existing value is still a request to unify the four.
    await master.dblclick()
    const field = corners.locator("input.floatprompt-typein")
    await expect(field).toHaveValue("")
    await field.fill("16")
    await field.press("Enter")
    await toggle.click()
    await expect(corners.locator(".floatprompt-value")).toHaveText(["16", "16", "16", "16", "16", "0"], { useInnerText: true })
  })
})

for (const token of [false, true]) {
  test("editing Radius preserves the picked element's corners on Escape and undo" + (token ? " with a CSS variable" : ""), async () => {
    const scenePath = "/playground/gallery-scene.html"
    const scene = readFileSync(new URL("../../playground/gallery-scene.html", import.meta.url), "utf8")
    const body = token ? scene.replace("border-radius: 20px;", "border-radius: var(--album-radius);")
      .replace(".album {", ":root { --album-radius: 20px; } .album {") : scene
    await withLocal(async (open) => {
      const page = await open(scenePath + "?example=target")
      const album = page.locator(".album")
      const corners = page.locator("[data-corner-sides]")
      const toggle = corners.locator(".floatprompt-sidestoggle")
      const target = page.locator('[data-mode="target"] button')
      const master = corners.locator(".floatprompt-sides-all .floatprompt-value")
      const input = corners.locator("input.floatprompt-typein")
      const type = async (id: string, value: string, key = "Enter") => {
        await corners.locator(`[data-id="${id}"] .floatprompt-value`).dblclick()
        await input.fill(value)
        await input.press(key)
      }
      await toggle.click()
      for (const prop of ["color", "background-color"]) {
        await expect(toggle).toHaveCSS(prop, await target.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop))
      }
      await type("corner-shape", "60")
      const shape = await album.evaluate((el) => getComputedStyle(el).getPropertyValue("corner-shape"))
      await type("border-top-left-radius", "32")
      await expect(master).toHaveText("Mixed", { useInnerText: true })
      await expect(corners.getByRole("slider").first()).toHaveAttribute("aria-valuetext", "Mixed")
      await type("border-radius", "40", "Escape")
      await expect(album).toHaveCSS("border-top-left-radius", "32px")
      await expect(album).toHaveCSS("border-top-right-radius", "20px")
      await toggle.click()
      await type("border-radius", "40")
      await expect(album).toHaveCSS("border-radius", "40px")
      await expect(page.locator(".floatprompt-count")).toHaveText("2 changed") // Radius and Smoothing
      await toggle.click()
      const values = corners.locator(".floatprompt-value")
      await expect(values).toHaveText(["40", "40", "40", "40", "40", "60"], { useInnerText: true })
      await page.keyboard.press("Meta+z")
      await expect(values).toHaveText(["Mixed", "32", "20", "20", "20", "60"], { useInnerText: true })
      await page.keyboard.press("Meta+Shift+z")
      await expect(values).toHaveText(["40", "40", "40", "40", "40", "60"], { useInnerText: true })
      await type("border-top-left-radius", "20")
      await expect(album).toHaveCSS("border-top-left-radius", "20px")
      await expect(album).toHaveCSS("border-top-right-radius", "40px")
      await master.hover()
      const box = (await master.boundingBox())!
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2 + 14, box.y + box.height / 2, { steps: 5 })
      await page.mouse.up()
      await expect(corners.locator("[data-mixed]")).toHaveCount(0)
      const radius = await master.innerText()
      expect(Number(radius)).toBeGreaterThan(0)
      await expect(values).toHaveText([radius, radius, radius, radius, radius, "60"], { useInnerText: true })
      await expect(album).toHaveCSS("border-radius", radius + "px")
      await expect(album).toHaveCSS("corner-shape", shape)
      if (token) expect(await album.evaluate((el) => el.style.borderRadius)).toBe("")
      await page.locator('[data-foot="reset"] button').click()
      await expect(album).toHaveCSS("border-radius", "20px")
      await expect(values).toHaveText(["20", "20", "20", "20", "20", "0"], { useInnerText: true })
    }, { [ORIGIN + scenePath]: { body } })
  })
}

test("a picked element with uneven corners starts editable and can return to its authored shape", async () => {
  const scenePath = "/playground/gallery-scene.html"
  const authored = "12px 20px 22px 12px"
  const body = readFileSync(new URL("../../playground/gallery-scene.html", import.meta.url), "utf8")
    .replace("border-radius: 20px;", `border-radius: ${authored};`)
  await withLocal(async (open) => {
    const page = await open(scenePath + "?example=target")
    const album = page.locator(".album")
    const corners = page.locator("[data-corner-sides]")
    const master = corners.locator(".floatprompt-sides-all .floatprompt-value")
    await expect(master).toHaveText("Mixed", { useInnerText: true })
    await expect(corners.locator(".floatprompt-sides")).toBeVisible()
    await master.dblclick()
    const field = corners.locator("input.floatprompt-typein")
    await field.fill("40")
    await field.press("Enter")
    await expect(album).toHaveCSS("border-radius", "40px")
    await page.keyboard.press("Meta+z")
    await expect(album).toHaveCSS("border-radius", authored)
    await expect(master).toHaveText("Mixed", { useInnerText: true })
    // A controller edit must also update the individual fields, even when its value matches the first corner.
    await page.evaluate('panel.setValue("border-radius", 12)')
    await expect(album).toHaveCSS("border-radius", "12px")
    await expect(corners.locator(".floatprompt-value")).toHaveText(["12", "12", "12", "12", "12", "0"], { useInnerText: true })
  }, { [ORIGIN + scenePath]: { body } })
})

test("stacked labels, multiline padding and action insets share the same spacing across sizes", async () => {
  await withLocal(async (open) => {
    const page = await open(gallery)
    for (const size of ["11", "13", "15"]) {
      await page.locator(`[data-size-btn="${size}"]`).click()
      await frames(page)
      const summary = page.locator('[data-id="bodyCopy"] textarea')
      await expect(summary).toHaveCSS("padding", "8px")
      const gap = await summary.evaluate((el) => {
        const row = el.closest(".floatprompt-row")!
        const label = row.querySelector(".floatprompt-label")!.getBoundingClientRect()
        return [label.top - row.previousElementSibling!.getBoundingClientRect().bottom, el.getBoundingClientRect().top - label.bottom]
      })
      if (size === "11") expect(gap).toEqual([8, 4])
      const actions = page.locator('.tile .floatprompt-buttonbox:not([data-layout="navigation"]) button:visible')
      await expect(actions).toHaveCount(4)
      for (const button of await actions.all()) {
        const edges = await button.evaluate((el) => {
          const surface = el.closest(".floatprompt-surface")!.getBoundingClientRect()
          const rect = el.getBoundingClientRect()
          return [rect.left - surface.left, surface.right - rect.right]
        })
        expect(edges[0]).toBeCloseTo(gap[0]!, 1)
        expect(edges[1]).toBeCloseTo(gap[0]!, 1)
      }
      const rows = page.locator('.tile .floatprompt-buttonbox[data-layout="navigation"] button:visible')
      await expect(rows).toHaveCount(2)
      for (const button of await rows.all()) {
        const offsets = await button.evaluate((el) => {
          const group = el.closest("floatprompt-collapsible")!
          const heading = group.querySelector(".floatprompt-headname")!.getBoundingClientRect()
          const disclosure = group.querySelector(".floatprompt-head .floatprompt-iconbox")!.getBoundingClientRect()
          const arrow = el.querySelector(".floatprompt-iconbox")!.getBoundingClientRect()
          return [el.getBoundingClientRect().left - heading.left, arrow.left - disclosure.left]
        })
        expect(offsets).toEqual([0, 0])
      }
    }
  })
})

test("Coordinate pairs use equal fields with labels above, and Settings ends with its controls", async () => {
  await withLocal(async (open) => {
    const page = await open(gallery)
    await page.setViewportSize({ width: 1760, height: 980 })
    const cubic = page.locator('#states .floatprompt-springbox[data-id="cubic"]')
    const fields = cubic.locator(".floatprompt-springcoord")
    await expect(cubic.locator(".floatprompt-springcubic .floatprompt-padaxis")).toHaveText(["X1", "Y1", "X2", "Y2"])
    for (const id of ["focal", "tilt", "origin", "shadowStack", "inset"]) {
      await expect(page.locator(`[data-id="${id}"] .floatprompt-padaxis:visible`)).toHaveText(["X", "Y"])
    }
    expect(await fields.evaluateAll((inputs) => inputs.map((el) => el.getAttribute("aria-label"))))
      .toEqual(["Curve, X1", "Curve, Y1", "Curve, X2", "Curve, Y2"])
    const settings = page.locator("#controls .floatprompt-settings-band")
    await expect(settings).toBeVisible()
    await expect(settings.locator(".floatprompt-settings-foot, [data-hide-tools]")).toHaveCount(0)
    for (const theme of ["light", "dark"]) {
      await page.locator(`[data-theme-btn="${theme}"]`).click()
      for (const size of ["11", "13", "15"]) {
        await page.locator(`[data-size-btn="${size}"]`).click()
        await frames(page)
        const pairs = page.locator(".tile .floatprompt-padreadouts:visible")
        await expect(pairs).toHaveCount(7)
        expect(await pairs.evaluateAll((rows) => rows.every((row) => {
          const fields = [...row.querySelectorAll(".floatprompt-padpill")].map((el) => el.getBoundingClientRect())
          const labels = [...row.querySelectorAll(".floatprompt-padaxis")].map((el) => el.getBoundingClientRect())
          // Fractional widths can leave one Chromium layout unit (1/64px) on the second grid track.
          const [x, y] = fields
          if (!x || !y || fields.length !== 2 || labels.length !== 2) return false
          const previous = row.previousElementSibling?.matches(".floatprompt-pad") ? row.previousElementSibling
            : row.closest(".floatprompt-row")?.previousElementSibling ?? row.closest(".floatprompt-springcubic")?.previousElementSibling
          if (!previous) return false
          const columnGap = y.left - x.right
          return Math.abs(x.width - y.width) <= 1 / 64 && x.top === y.top && labels.every((label, i) => {
            const field = fields[i]!
            return Math.abs(label.top - previous.getBoundingClientRect().bottom - 2 * columnGap) < 0.1 &&
              Math.abs(field.top - label.bottom - columnGap) < 0.1 && label.left >= field.left && label.right <= field.right
          })
        }))).toBe(true)
        const graph = (await cubic.locator(".floatprompt-springgraph").boundingBox())!
        for (const pair of await cubic.locator(".floatprompt-springpair").all()) {
          const box = (await pair.boundingBox())!
          expect(box.x).toBeCloseTo(graph.x, 0)
          expect(box.width).toBeCloseTo(graph.width, 0)
          const [x, y] = await pair.locator("input").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
          expect(x).toBe(y)
        }
      }
    }
    const curve = cubic.locator(".floatprompt-springpath")
    const before = await curve.getAttribute("d")
    await fields.nth(3).fill("0.75")
    await fields.nth(3).press("Enter")
    await expect(curve).not.toHaveAttribute("d", before!)
    expect(await fields.evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value))).toEqual(["0.14", "0.93", "0.3", "0.75"])
  })
})

test("Artwork shares opacity across all six covers while keeping each stroke width and gradient local", async () => {
  await withLocal(async (open) => {
    const page = await open(gallery + "#canvas")
    await page.setViewportSize({ width: 1400, height: 960 })
    const frame = page.frameLocator('[data-example="target"] iframe')
    const cover = frame.locator(".cover")
    const strokes = (id = "target") => page.frameLocator(`[data-example="${id}"] iframe`).locator(".cover").evaluate((el) => {
      const svg = new DOMParser().parseFromString(decodeURIComponent((el as HTMLImageElement).src.split(",")[1]!), "image/svg+xml")
      return [svg.documentElement.getAttribute("stroke-width"), svg.documentElement.getAttribute("stroke-opacity")]
    })
    const gradient = await cover.evaluate((el) => getComputedStyle(el).backgroundImage)
    const type = async (id: string, value: string) => {
      await frame.locator(`floatprompt-slider[data-id$="${id}"] .floatprompt-value`).dblclick()
      const field = frame.locator("input.floatprompt-typein")
      await field.fill(value)
      await field.press("Enter")
    }
    const others = ["comments", "grid", "columns", "rows", "xray"]
    for (const id of ["target", ...others]) expect(await strokes(id)).toEqual(["1", "0.5"])
    await type("strokeWidth", "2.5")
    expect(await strokes()).toEqual(["2.5", "0.5"])
    await cover.click()
    await expect(frame.locator(".floatprompt-headname").filter({ hasText: "img.cover" })).toBeVisible()
    await type("strokeOpacity", "35")
    expect(await strokes()).toEqual(["2.5", "0.35"])
    for (const id of others) await expect.poll(() => strokes(id)).toEqual(["1", "0.35"])
    await page.locator('[data-example="grid"] button').click()
    const grid = page.frameLocator('[data-example="grid"] iframe')
    await grid.locator(".floatprompt-ghost").click()
    const opacity = grid.locator('floatprompt-slider[data-id="strokeOpacity"]')
    await expect(opacity.locator(".floatprompt-value")).toHaveText("35")
    await opacity.getByRole("slider").press("ArrowRight")
    await expect.poll(() => strokes()).toEqual(["2.5", "0.36"])
    await expect(frame.locator('floatprompt-slider[data-id$="strokeOpacity"] .floatprompt-value')).toHaveText("36")
    await expect(cover).toHaveCSS("background-image", gradient)
    await expect(cover).toHaveCSS("opacity", "1")
    await frame.getByRole("button", { name: "Reset Artwork" }).click()
    for (const id of ["target", ...others]) await expect.poll(() => strokes(id)).toEqual(["1", "0.5"])
  })
})

test("coordinate fields type, scrub, cancel and undo independently for pads, shadows and Bézier handles", async () => {
  const path = "/coordinate-input.html"
  const body = `<!doctype html><script src="/dist/floatprompt.global.js"></script><body>
    <div class="sample">Example</div>
    <script>
    const panel = FloatPrompt.floatPrompt("Coordinates", {
      header: true, foot: { count: 0 },
      groups: [{ label: "Position", controls: {
        point: { type: "pad", x: [20, 0, 100], y: [35, 0, 100] },
        depth: { type: "shadows", value: "1px 2px 6px 0px #00000033", target: ".sample", property: "box-shadow" },
        curve: { type: "spring", open: true, value: { type: "cubic", duration: 0.45, curve: [0.14, 0.93, 0.3, 1] } },
      }}],
    }, { always: true, standalone: true, floatprompt: false })
    </script>`
  await withLocal(async (open) => {
    const page = await open(path)
    await page.setViewportSize({ width: 900, height: 1190 })
    for (const [id, start, typed, dragged, other] of [
      ["point", "20", "15", "25", "35"], ["depth", "1", "-4", "6", "2"], ["curve", "0.14", "0.4", "0.5", "0.93"],
    ] as const) {
      const pair = page.locator(`[data-id="${id}"] .floatprompt-padreadouts`).first()
      const x = pair.locator("input").first()
      const y = pair.locator("input").last()
      await expect(x).toHaveValue(start)
      await x.click()
      await expect(x).toBeFocused()
      await x.fill(typed)
      await x.press("Escape")
      await expect(x).toHaveValue(start)
      await x.fill(typed)
      await x.press("Enter")
      await expect(x).toHaveValue(typed)
      const drag = async () => {
        await x.hover()
        const b = (await x.boundingBox())!
        await page.mouse.down()
        await page.mouse.move(b.x + b.width / 2 + 10, b.y + b.height / 2, { steps: 4 })
        await expect(x).toHaveValue(dragged)
        await expect(y).toHaveValue(other)
      }
      await drag()
      await page.keyboard.press("Escape")
      await page.mouse.up()
      await expect(x).toHaveValue(typed)
      await drag()
      await page.mouse.up()
      if (id === "depth") await expect(page.locator(".sample")).toHaveCSS("box-shadow", /6px 2px 6px 0px/)
      await page.keyboard.press("ControlOrMeta+z")
      await expect(x).toHaveValue(typed)
      await page.keyboard.press("ControlOrMeta+z")
      await expect(x).toHaveValue(start)
    }
  }, { [ORIGIN + path]: { body } })
})
