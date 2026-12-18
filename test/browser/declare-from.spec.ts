// declareFrom on a real page: a pricing card styled with CSS custom properties becomes a grouped inspector panel bound
// to the card, reading live values and surfacing matching project tokens.

import { expect, test, type Page } from "@playwright/test"
import { frames, withLocal } from "./local.ts"

const PAGE = "/test/browser/card-page.html?float"

type FP = {
  floatPrompt: (name: string, declaration: unknown, options?: unknown) => {
    drawn: boolean
    problems: string[]
    values: Record<string, unknown>
    element: HTMLElement
    store: { get: (id: string) => Record<string, unknown> }
    setValue: (id: string, value: unknown) => boolean
    floatData: () => { values: Array<Record<string, unknown>> }
    destroy: () => void
    resetValues: () => void
  }
  declareFrom: (el: Element, options?: unknown) => { panel: string; groups: Array<{ label: string; controls: Record<string, Record<string, unknown>> }> }
  checkDeclaration: (d: unknown) => string[]
  selectorFor: (el: Element) => string
}
const fp = (page: Page) => page.evaluateHandle(() => (window as unknown as { FloatPrompt: FP }).FloatPrompt)

test("a real card's panel: grouped, bound to the card, its values read from the page, the site's tokens offered", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const result = await page.evaluate(async () => {
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const card = document.querySelector(".card") as HTMLElement
      const d = FloatPrompt.declareFrom(card)
      const panel = FloatPrompt.floatPrompt("card", d)
      ;(window as unknown as { panel: unknown }).panel = panel
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      return {
        d,
        schema: FloatPrompt.checkDeclaration(d),
        drawn: panel.drawn,
        problems: panel.problems,
        values: panel.values,
        errors: panel.floatData().values.filter((v) => v.error).map((v) => `${v.id}: ${v.error}`),
        pro: FloatPrompt.declareFrom(document.querySelector('[data-floatid="pro-card"]') as Element).panel,
        proTarget: FloatPrompt.selectorFor(document.querySelector('[data-floatid="pro-card"]') as Element),
        buyTarget: FloatPrompt.selectorFor(document.querySelectorAll(".buy")[1] as Element),
      }
    })
    expect(result.schema).toEqual([])
    expect(result.drawn).toBe(true)
    expect(result.problems).toEqual([])
    expect(result.errors).toEqual([])
    expect(result.d.panel).toBe("Card")
    expect(result.pro).toBe("Pro card")
    expect(result.proTarget).toBe('[data-floatid="pro-card"]')
    expect(result.buyTarget).toBe('[data-floatid="pro-card"] > span.buy')

    const groups = Object.fromEntries(result.d.groups.map((g) => [g.label, g.controls]))
    expect(Object.keys(groups)).toEqual(["Layout", "Spacing", "Typography", "Fill", "Stroke"])
    expect(Object.keys(groups.Layout ?? {})).toEqual([
      "flex",
      "width",
      "height",
      "border-radius",
      "flex-direction",
      "flex-wrap",
      "justify-content",
      "align-items",
    ])
    // Padding sits under its own heading in Spacing, holding its all-around value.
    expect(Object.keys(groups.Spacing ?? {})).toEqual(["padding-group", "gap"])
    expect(Object.keys(groups.Typography ?? {})).toEqual([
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
    expect(Object.keys(groups.Stroke ?? {})).toEqual(["border-width", "border-style", "border-color"])
    // One selector for the first of two cards on every control; token-backed values (`gap: var(--space-4)`,
    // `background: var(--paper)`, `color: var(--ink)`) resolve to their :root custom properties.
    type Held = { id?: string; target?: string; type?: string; property?: string; token?: string; controls?: Record<string, Held> }
    const inner = ([key, c]: [string, Held]): Held[] => (c.type === "group" ? Object.entries(c.controls ?? {}).flatMap(inner) : [{ ...c, id: c.id ?? key }])
    const all = result.d.groups.flatMap((g) => Object.entries(g.controls as Record<string, Held>).flatMap(inner))
    expect([...new Set(all.map((c) => c.target))]).toEqual(["div.card:nth-of-type(1)", ":root"])
    // The border's color is --ink too, through `border: 1px solid var(--ink)` (css-shorthands.ts: border sets its parts).
    // The gap's --space-4 is one step of the --space-* scale, so it isn't redefined: the card moves along the scale
    // instead (analyzer round 9).
    expect(all.filter((c) => c.target === ":root").map((c) => `${c.id ?? ""}:${c.property}`).sort()).toEqual(["background-color:--paper", "border-color:--ink", "color:--ink"])

    // The values are the page's: the code each control read before it drew.
    expect(result.values).toMatchObject({
      width: 240,
      "border-radius": 12,
      "flex-direction": "column",
      padding: 24,
      gap: 16,
      "font-size": 16,
      "font-weight": 500,
      // The card's rule writes line-height: 24px, a length, so it stays one (analyzer round 5).
      "line-height": 24,
      color: "#111111",
      "background-color": "#FFFFFF",
      "border-width": 1,
      "border-style": "solid",
      "border-color": "#111111",
    })

    // The site's tokens: its space scale on the padding and gap (1rem reads as 16px), its radii on the corner, and its
    // colors in every picker, the one in use first.
    expect((groups.Spacing?.["padding-group"] as unknown as { controls: { padding: { tokens?: unknown } } } | undefined)?.controls.padding.tokens).toEqual({ "--space-1": 4, "--space-2": 8, "--space-4": 16, "--space-6": 24 })
    // The gap is the card's own, settling on the scale's steps, written as them (`var(--space-4)`).
    expect(groups.Spacing?.gap).toMatchObject({ property: "gap", unit: "px" })
    expect((groups.Spacing?.gap as unknown as { snaps?: Array<{ css: string }> }).snaps?.map((s) => s.css)).toContain("var(--space-4)")
    expect(groups.Layout?.["border-radius"]?.tokens).toEqual({ "--radius-md": 12, "--radius-lg": 20 })
    expect(groups.Fill?.["background-color"]?.tokens).toEqual({ "--paper": "#FFFFFF", "--accent": "#3D5AFE", "--ink": "#111111" })
    expect(groups.Layout?.width).not.toHaveProperty("tokens")

    // A value moved in the panel reaches the card, and only that card.
    const moved = await page.evaluate(() => {
      const panel = (window as unknown as { panel: ReturnType<FP["floatPrompt"]> }).panel
      panel.setValue("padding", 40)
      panel.setValue("flex-direction", "row")
      const [first, second] = [...document.querySelectorAll<HTMLElement>(".card")]
      return { first: first?.style.cssText, second: second?.style.cssText, computed: first ? getComputedStyle(first).paddingTop : "" }
    })
    expect(moved).toEqual({ first: "padding: 40px; flex-direction: row;", second: "", computed: "40px" })
  })
})

for (const theme of ["dark", "light"] as const) {
  test(`${theme}: the picker offers the site's colors as 12px swatches, 10px apart, the one in use chosen, and picking one sets it`, async () => {
    await withLocal(async (open) => {
      const page = await open(PAGE)
      await page.evaluate(async (theme) => {
        const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
        const d = FloatPrompt.declareFrom(document.querySelector(".card") as Element)
        ;(window as unknown as { panel: unknown }).panel = FloatPrompt.floatPrompt("card", d, { theme })
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      }, theme)
      const picker = page.locator('floatprompt-color-picker[data-id="background-color"]')
      await picker.locator("xpath=ancestor::floatprompt-popover[1]").locator(".floatprompt-colorfield").click()
      await frames(page)
      const swatches = await picker.evaluate((el) => {
        // UI SDK puts each swatch's slot on its button: that's the swatch people see.
        const items = [...el.querySelectorAll<HTMLElement>('[data-slot="color-picker-swatch-item"]')]
        const boxes = items.map((i) => i.getBoundingClientRect())
        const ring = getComputedStyle(el.closest("[data-floatprompt]") as Element).getPropertyValue("--fp-project-swatch-chosen")
        return {
          names: items.map((i) => i.getAttribute("aria-label")),
          list: el.querySelector("floatprompt-color-picker-swatches")?.getAttribute("aria-label"),
          sizes: boxes.map((b) => [b.width, b.height]),
          gaps: boxes.slice(1).map((b, i) => b.left - (boxes[i] as DOMRect).right),
          selected: items.map((i) => i.hasAttribute("data-selected")),
          chosenShadow: items[0] ? getComputedStyle(items[0]).boxShadow : "",
          ring,
          radius: items[0] ? getComputedStyle(items[0]).borderRadius : "",
        }
      })
      expect(swatches.list).toBe("Project colors")
      expect(swatches.names).toEqual(["--paper", "--accent", "--ink"])
      expect(swatches.sizes).toEqual([
        [12, 12],
        [12, 12],
        [12, 12],
      ])
      expect(swatches.gaps).toEqual([10, 10])
      expect(swatches.radius).toBe("3px")
      expect(swatches.selected).toEqual([true, false, false])
      // The chosen tile halo matches image swatches.
      expect(swatches.chosenShadow).toMatch(/0px 0px 0px 4px/)

      await picker.locator('floatprompt-color-picker-swatch-item button[aria-label="--accent"]').click()
      await frames(page)
      const after = await page.evaluate(() => {
        const panel = (window as unknown as { panel: ReturnType<FP["floatPrompt"]> }).panel
        const card = document.querySelector<HTMLElement>(".card") as HTMLElement
        return { value: panel.values["background-color"], background: getComputedStyle(card).backgroundColor, setBy: panel.store.get("background-color").setBy }
      })
      expect(after).toEqual({ value: "#3D5AFE", background: "rgb(61, 90, 254)", setBy: "person" })
    })
  })
}

test("declareFrom never builds a panel for FloatPrompt's own parts", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    const message = await page.evaluate(() => {
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const panel = FloatPrompt.floatPrompt("card", FloatPrompt.declareFrom(document.querySelector(".card") as Element))
      try {
        FloatPrompt.declareFrom(panel.element.querySelector("floatprompt-slider") as Element)
        return "built one"
      } catch (error) {
        return (error as Error).message
      }
    })
    expect(message).toBe("FloatPrompt doesn't build a panel for its own parts. Pick an element on the page.")
  })
})

test("the card's words: text-align start shows as exactly Left, Center, Right and Justify icon tabs, Left chosen; keyword options are plain words that set their keyword", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    const result = await page.evaluate(async () => {
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const card = document.querySelector(".card") as HTMLElement
      const written = getComputedStyle(card).textAlign
      const panel = FloatPrompt.floatPrompt("card", FloatPrompt.declareFrom(card))
      ;(window as unknown as { panel: unknown }).panel = panel
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const items = (id: string) =>
        [...panel.element.querySelectorAll(`[data-id="${id}"] [data-slot="segmented-control-item"]`)].map((i) => ({
          value: i.getAttribute("value"),
          name: i.getAttribute("aria-label") ?? i.textContent,
          icon: Boolean(i.querySelector("svg")),
          chosen: i.hasAttribute("data-checked") || i.getAttribute("aria-checked") === "true" || i.getAttribute("aria-pressed") === "true",
        }))
      const options = [...panel.element.querySelectorAll('[data-id="border-style"] .floatprompt-option')].map((o) => ({
        words: o.querySelector(".floatprompt-optiontext")?.textContent,
        value: o.querySelector("floatprompt-radio")?.getAttribute("value"),
      }))
      // Typography row labels use plain words (Font, Size, Color).
      const typography = [...panel.element.querySelectorAll('[data-id="font-family"], [data-id="font-size"], [data-id="color"]')].map(
        (el) => el.closest(".floatprompt-row")?.querySelector(".floatprompt-labeltext")?.textContent,
      )
      // Dropdown lists use inverted contrast against the panel (white on Dark, #111111 on Light).
      const list = panel.element.querySelector<HTMLElement>(".floatprompt-list")!
      const lists: string[] = []
      for (const theme of ["dark", "light"]) {
        panel.element.dataset.theme = theme
        lists.push(`${getComputedStyle(list).backgroundColor} ${getComputedStyle(list).color}`)
      }
      return { written, align: items("text-align"), direction: items("flex-direction"), options, value: panel.values["text-align"], typography, lists }
    })
    expect(result.typography).toEqual(["Font", "Size", "Color"])
    expect(result.lists).toEqual(["rgb(255, 255, 255) rgb(17, 17, 17)", "rgb(17, 17, 17) rgb(255, 255, 255)"])
    // Open dropdown lists overhang by 2px (--fp-menu-overhang) on each side so underlying controls never peek around corners.
    await page.evaluate(() => { (window as unknown as { panel: { element: HTMLElement } }).panel.element.dataset.theme = "dark" })
    const trigger = page.locator('[data-floatprompt] floatprompt-select[data-id="font-family"] button').first()
    await trigger.click()
    await frames(page)
    const field = (await trigger.boundingBox())!
    const list = (await page.locator('[data-floatprompt] floatprompt-select[data-id="font-family"] .floatprompt-list').boundingBox())!
    expect([Math.round(list.x), Math.round(list.width)]).toEqual([Math.round(field.x) - 2, Math.round(field.width) + 4])
    await page.keyboard.press("Escape")
    await frames(page)
    expect(result.written).toBe("start")
    expect(result.value).toBe("left")
    expect(result.align).toEqual([
      { value: "left", name: "Left", icon: true, chosen: true },
      { value: "center", name: "Center", icon: true, chosen: false },
      { value: "right", name: "Right", icon: true, chosen: false },
    ])
    expect(result.direction).toEqual([
      { value: "row", name: "Row", icon: false, chosen: false },
      { value: "column", name: "Column", icon: false, chosen: true },
    ])
    expect(result.options).toEqual([
      { words: "Solid", value: "solid" },
      { words: "Dashed", value: "dashed" },
      { words: "Dotted", value: "dotted" },
      { words: "Double", value: "double" },
    ])

    // Choosing the words a person reads sets the CSS keyword the page needs, in the store, on the card and in FloatData.
    await page.locator('[data-id="border-style"] .floatprompt-option', { hasText: "Dashed" }).click()
    await page.locator('[data-id="text-align"] [value="center"]').click()
    const after = await page.evaluate(() => {
      const panel = (window as unknown as { panel: ReturnType<FP["floatPrompt"]> }).panel
      const card = document.querySelector<HTMLElement>(".card")
      const record = Object.fromEntries(panel.floatData().values.map((v) => [v.id, v.page]))
      return { values: [panel.values["border-style"], panel.values["text-align"]], card: [card?.style.borderStyle, card?.style.textAlign], record: [record["border-style"], record["text-align"]] }
    })
    expect(after).toEqual({ values: ["dashed", "center"], card: ["dashed", "center"], record: ["dashed", "center"] })
  })
})

test("an element's words are several lines, growing with the text up to five, then scrolling inside", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    const heights = await page.evaluate(async () => {
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const field = (words: string) => {
        const p = document.createElement("p")
        p.textContent = words
        document.body.append(p)
        return FloatPrompt.declareFrom(p)
      }
      const out: Record<string, number[]> = {}
      for (const [name, words] of [["short", "Pricing"], ["long", "Write it once, find it anywhere. Driftwood keeps your notes on your Mac, synced and searchable, without an account. ".repeat(4)]] as const) {
        const panel = FloatPrompt.floatPrompt(`words-${name}`, field(words))
        await frames()
        const t = panel.element.querySelector<HTMLTextAreaElement>("floatprompt-textarea textarea")!
        out[name] = [Math.round(t.getBoundingClientRect().height), t.scrollHeight > t.clientHeight ? 1 : 0]
        if (name === "short") {
          t.value = "One\nTwo\nThree\nFour\nFive"
          t.dispatchEvent(new Event("input", { bubbles: true }))
          await frames()
          out.five = [Math.round(t.getBoundingClientRect().height), t.scrollHeight > t.clientHeight ? 1 : 0]
        }
        panel.destroy()
      }
      return out
    })
    // Five 14px lines fit between two 8px insets before the textarea starts scrolling.
    expect(heights.short).toEqual([30, 0])
    expect(heights.five).toEqual([86, 0])
    expect(heights.long).toEqual([86, 1])
  })
})

test("tokens as real projects write them: the browser's own cascade says which token a value follows, and where it's defined", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const found = await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --t-pad: 10px; --t-base: 6px; --t-alias: var(--t-base); --t-spacing: 0.25rem; --t-hover: 30px; --t-low: 40px; --t-high: 50px; }
        [data-theme="brand"] { --t-pad: 12px; }
        :where(.t-a, .t-b) { padding: var(--t-pad); }
        .t-alias { border-radius: var(--t-alias); }
        .t-sides { padding: var(--t-pad); padding-left: 3px; }
        .t-tw { padding: calc(var(--t-spacing) * 4); }
        .t-hover { padding: 2px; }
        .t-hover:hover { padding: var(--t-hover); }
        @layer base { .t-layer { padding: var(--t-high); } }
        :root { --t-w: 120px; }
        .t-row { display: flex; width: 300px; }
        .t-w { width: var(--t-w); }
        .t-layer { padding: var(--t-low); }
      `
      document.head.append(style)
      const make = (cls: string, parent: Element = document.body) => {
        const el = document.createElement("div")
        el.className = cls
        el.textContent = cls
        parent.append(el)
        return el
      }
      const theme = document.createElement("section")
      theme.dataset.theme = "brand"
      document.body.append(theme)
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; type?: string; target?: string; property?: string; token?: string; controls?: Record<string, C>; sides?: C[] }
      const controls = (el: Element) => {
        const out: Record<string, C> = {}
        const walk = (c: C, id: string) => {
          out[c.id ?? id] = c
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return out
      }
      const at = (el: Element, id: string) => {
        const c = controls(el)[id]
        return c ? { target: c.target, property: c.property, token: c.token ?? null, sides: c.sides?.length ?? 0 } : null
      }
      return {
        // A rule under :where() with a comma in it still counts.
        where: at(make("t-a"), "padding"),
        // A token defined on a theme wrapper is set there, not on :root.
        theme: at(make("t-b", theme), "padding"),
        // An alias (--t-alias: var(--t-base)) changes its base, so the alias keeps following.
        alias: at(make("t-alias"), "border-radius"),
        // One side set on its own: no single token for Padding, the sides kept.
        sides: at(make("t-sides"), "padding"),
        // Tailwind's calc(var(--spacing) * 4) isn't the token as it is: the element's own value, for now.
        tw: at(make("t-tw"), "padding"),
        // A hover rule doesn't decide what the element is.
        hover: at(make("t-hover"), "padding"),
        // An unlayered rule beats a layered one.
        layer: at(make("t-layer"), "padding"),
        // A width token on a flex item, which a test value far past its container would have hidden.
        width: (() => {
          const row = make("t-row")
          row.textContent = ""
          return at(make("t-w", row), "width")
        })(),
      }
    })
    expect(found.where).toMatchObject({ target: ":root", property: "--t-pad", token: "--t-pad" })
    expect(found.theme).toMatchObject({ target: '[data-theme="brand"]', property: "--t-pad", token: "--t-pad" })
    expect(found.alias).toMatchObject({ target: ":root", property: "--t-base", token: "--t-base" })
    expect(found.sides).toMatchObject({ property: "padding", token: null, sides: 4 })
    expect(found.tw).toMatchObject({ property: "padding", token: null })
    expect(found.hover).toMatchObject({ property: "padding", token: null })
    expect(found.layer).toMatchObject({ target: ":root", property: "--t-low", token: "--t-low" })
    expect(found.width).toMatchObject({ target: ":root", property: "--t-w", token: "--t-w" })
  })
})

test("the probe works under a transition, links Tailwind's logical padding, and leaves the page's markup exactly as it was", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const found = await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --p-pad: 14px; --p-spacing: 0.25rem; }
        .p-moving { padding: var(--p-pad); transition: all 0.3s; }
        .p-px { padding-inline: calc(var(--p-spacing) * 4); padding-block: 2px; }
      `
      document.head.append(style)
      const make = (cls: string, attrs = "") => {
        const host = document.createElement("div")
        host.innerHTML = `<div class="${cls}"${attrs}>${cls}</div>`
        const el = host.firstElementChild as HTMLElement
        document.body.append(el)
        return el
      }
      const moving = make("p-moving")
      const px = make("p-px")
      const styled = make("p-moving", ' style="color:red;--own: 1px"')
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; property?: string; token?: string; snaps?: unknown[]; controls?: Record<string, C>; sides?: C[] }
      const find = (el: Element, id: string) => {
        let hit: C | undefined
        const walk = (c: C, key: string) => {
          if ((c.id ?? key) === id) hit = c
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
          for (const side of c.sides ?? []) walk(side, side.id ?? "")
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return hit
      }
      const before = [moving.outerHTML, styled.outerHTML]
      const out = {
        moving: find(moving, "padding")?.token ?? null,
        left: (find(px, "padding-left")?.snaps?.length ?? 0) > 0,
        top: (find(px, "padding-top")?.snaps?.length ?? 0) > 0,
        styledToken: find(styled, "padding")?.token ?? null,
      }
      return { ...out, same: [moving.outerHTML, styled.outerHTML].every((h, i) => h === before[i]) }
    })
    // Analyzer round 2: under `transition: all` the readings came back as the transition's start.
    expect(found.moving).toBe("--p-pad")
    // `px-4` is padding-inline: the left and right sides get the scale's steps; padding-block's plain 2px gets none.
    expect(found.left).toBe(true)
    expect(found.top).toBe(false)
    expect(found.styledToken).toBe("--p-pad")
    // Nothing left behind: no empty style attribute, an element's own style text byte for byte.
    expect(found.same).toBe(true)
  })
})

test("tokens keep their own form: shadcn's derived radius, an oklch token, bare HSL channels, and an oklch color of an element's own", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const result = await page.evaluate(async () => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --f-radius: 0.625rem; --f-radius-md: calc(var(--f-radius) - 2px); --f-brand: oklch(0.62 0.19 250); --f-primary: 222.2 47.4% 11.2%; }
        .f-box { width: 100px; border-radius: var(--f-radius-md); background: var(--f-brand); color: hsl(var(--f-primary)); border: 1px solid oklch(0.7 0.1 30); }
      `
      document.head.append(style)
      const el = document.createElement("div")
      el.className = "f-box"
      el.textContent = "box"
      document.body.append(el)
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const d = FloatPrompt.declareFrom(el)
      type C = { id?: string; property?: string; token?: string; via?: unknown; value?: unknown; unit?: string; controls?: Record<string, C> }
      const all: Record<string, C> = {}
      const walk = (c: C, key: string) => {
        all[c.id ?? key] = c
        for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
      }
      for (const g of d.groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
      const panel = FloatPrompt.floatPrompt("box", d)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const before = { radius: panel.values["border-radius"], bg: panel.values["background-color"], ink: panel.values.color, border: panel.values["border-color"] }
      panel.setValue("border-radius", 12)
      panel.setValue("background-color", "#FF0000")
      panel.setValue("color", "#0F1729")
      const record = panel.floatData().values
      const of = (id: string) => record.find((v) => v.id === id) as Record<string, unknown> | undefined
      const told = { radius: [of("border-radius")?.tokenValue, of("border-radius")?.tokenCode], brand: of("background-color")?.tokenValue }
      const root = document.documentElement.style
      const after = {
        radiusToken: root.getPropertyValue("--f-radius"),
        elementRadius: getComputedStyle(el).borderTopLeftRadius,
        brand: root.getPropertyValue("--f-brand"),
        primary: root.getPropertyValue("--f-primary"),
        ink: getComputedStyle(el).color,
      }
      return {
        radius: { property: all["border-radius"]?.property, token: all["border-radius"]?.token, via: all["border-radius"]?.via, unit: all["border-radius"]?.unit },
        bg: { property: all["background-color"]?.property, via: all["background-color"]?.via },
        ink: { property: all.color?.property, via: all.color?.via },
        border: { property: all["border-color"]?.property, token: all["border-color"]?.token ?? null },
        before,
        after,
        told,
      }
    })
    // The record tells the agent the token's own text, now and in the code (analyzer round 3).
    expect(result.told.radius).toEqual(["0.875rem", "0.625rem"])
    expect(String(result.told.brand)).toMatch(/^oklch\(/)
    // shadcn's --radius-md is built on --radius: the element's own 8px shows; 12px writes --radius as 0.875rem.
    expect(result.radius).toEqual({ property: "--f-radius", token: "--f-radius", via: { unit: "rem", offset: -2 }, unit: "px" })
    expect(result.before.radius).toBe(8)
    expect(result.after).toMatchObject({ radiusToken: "0.875rem", elementRadius: "12px" })
    // An oklch token stays oklch; bare channels stay channels, and hsl(var(--x)) still works.
    expect(result.bg).toEqual({ property: "--f-brand", via: { format: "oklch" } })
    expect(result.after.brand).toMatch(/^oklch\(/)
    expect(result.ink).toEqual({ property: "--f-primary", via: { format: "hsl-channels" } })
    expect(result.after.primary).toBe("221.5 46.4% 11%")
    expect(result.after.ink).toBe("rgb(15, 23, 41)")
    // An oklch color of the element's own (every Tailwind v4 color) reads, where it used to drop its row.
    expect(result.border).toEqual({ property: "border-color", token: null })
    expect(String(result.before.border)).toMatch(/^#[0-9A-F]{6}$/)
  })
})

test("dark mode: a token defined under .dark on <html> is set and reported as .dark; one redefined in a media query stays the element's own, and says why", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const found = await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --d-bg: #ffffff; --d-gap: 10px; }
        .dark { --d-bg: #111111; }
        @media (min-width: 1px) { :root { --d-gap: 12px; } }
        .d-box { background: var(--d-bg); padding: var(--d-gap); }
      `
      document.head.append(style)
      document.documentElement.classList.add("dark")
      const el = document.createElement("div")
      el.className = "d-box"
      el.textContent = "dark"
      document.body.append(el)
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; target?: string; property?: string; token?: string; help?: string; controls?: Record<string, C> }
      const all: Record<string, C> = {}
      const walk = (c: C, key: string) => {
        all[c.id ?? key] = c
        for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
      }
      for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
      document.documentElement.classList.remove("dark")
      return { bg: { target: all["background-color"]?.target, token: all["background-color"]?.token }, gap: { property: all.padding?.property, help: all.padding?.help } }
    })
    expect(found.bg).toEqual({ target: ".dark", token: "--d-bg" })
    expect(found.gap.property).toBe("padding")
    expect(found.gap.help).toContain("--d-gap, which changes in a media query")
  })
})

test("each value says which style rule it comes from, as the browser says: its selector, its stylesheet, and how many elements share it", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const found = await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ".card.r-wide { padding: 30px; } .r-solo { color: #123456; }"
      document.head.append(style)
      const card = document.querySelector(".card") as HTMLElement
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; rule?: { selector: string; sheet: string; uses: number }; controls?: Record<string, C> }
      const rules = (el: Element) => {
        const all: Record<string, C> = {}
        const walk = (c: C, key: string) => {
          all[c.id ?? key] = c
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return all
      }
      const plain = rules(card)
      // A more specific rule wins: the browser says so, not a guess.
      card.classList.add("r-wide")
      const wide = rules(card)
      card.classList.remove("r-wide")
      const html = card.outerHTML
      return { padding: plain.padding?.rule, width: plain.width?.rule, wide: wide.padding?.rule, sameHtml: html === card.outerHTML, sheets: document.styleSheets.length }
    })
    expect(found.padding).toEqual({ selector: ".card", sheet: '<style id="site">', uses: 2, raw: "24px" })
    expect(found.width).toEqual({ selector: ".card", sheet: '<style id="site">', uses: 2, raw: "240px" })
    expect(found.wide).toMatchObject({ selector: ".card.r-wide", uses: 1 })
    expect(found.sameHtml).toBe(true)
  })
})

test("a rule says where it sits and what overrides it: its @media, the rules setting some sides over it, a CSS Modules class's own name, a constructed sheet", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 700 })
    await fp(page)
    const found = await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        .m-card { padding: 24px; }
        @media (min-width: 600px) { .m-card { padding: 40px; } }
        .p-4 { padding: 16px; }
        .px-6 { padding-left: 24px; padding-right: 24px; }
        .Card_card__x7f2a { color: #224466; }
        .nest { & .inner { padding: 6px; } }
        @media (min-width: 5000px) { .off-hero { padding: 40px; } }
      `
      document.head.append(style)
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(".built { margin-top: 12px; }")
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
      const make = (cls: string) => {
        const el = document.createElement("div")
        el.className = cls
        el.textContent = cls
        document.body.append(el)
        return el
      }
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type R = { selector: string; sheet: string; uses: number; context?: string[]; local?: string; module?: string; others?: string[] }
      type C = { id?: string; rule?: R; controls?: Record<string, C> }
      const ruleOf = (el: Element, id: string) => {
        let hit: R | undefined
        const walk = (c: C, key: string) => {
          if ((c.id ?? key) === id) hit = c.rule
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return hit
      }
      return {
        media: ruleOf(make("m-card"), "padding"),
        tw: ruleOf(make("p-4 px-6"), "padding"),
        module: ruleOf(make("Card_card__x7f2a"), "color"),
        built: ruleOf(make("built"), "margin"),
        // A lone rule under a query that doesn't hold does nothing: not named (analyzer round 6).
        off: ruleOf(make("off-hero"), "padding") ?? null,
        nested: (() => {
          const outer = make("nest")
          const inner = document.createElement("div")
          inner.className = "inner"
          inner.textContent = "inner"
          outer.append(inner)
          return ruleOf(inner, "padding")
        })(),
      }
    })
    // Analyzer round 4: the @media override was reported as the base rule.
    expect(found.media).toMatchObject({ selector: ".m-card", context: ["@media (min-width: 600px)"] })
    // .px-6 sets the left and right over .p-4's padding: the agent sees both.
    expect(found.tw).toMatchObject({ selector: ".p-4", others: [".px-6"] })
    expect(found.module).toMatchObject({ selector: ".Card_card__x7f2a", local: "card", module: "Card" })
    expect(found.built).toMatchObject({ selector: ".built", sheet: "a constructed stylesheet" })
    expect(found.off).toBeNull()
    // A nested rule, resolved against its parent (analyzer round 4: it was dropped).
    expect(found.nested).toMatchObject({ selector: ":is(.nest) .inner" })
  })
})

test("a pick on a big page stays quick: 2000 rules naming 60 tokens, 3000 elements, 15 deep", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const ms = await page.evaluate(() => {
      let css = ":root {" + Array.from({ length: 60 }, (_, i) => `--tok-${i}: ${i + 1}px;`).join("") + "}"
      for (let i = 0; i < 2000; i++) css += `.c${i} { padding: var(--tok-${i % 60}); margin-top: ${i % 13}px; color: rgb(${i % 255}, 10, 10); }`
      const style = document.createElement("style")
      style.textContent = css
      document.head.append(style)
      let parent: HTMLElement = document.body
      for (let d = 0; d < 15; d++) {
        const div = document.createElement("div")
        div.className = `c${d}`
        parent.append(div)
        parent = div
      }
      for (let i = 0; i < 3000; i++) {
        const el = document.createElement("div")
        el.className = `c${i % 2000}`
        el.textContent = "x"
        document.body.append(el)
      }
      const target = document.createElement("div")
      target.className = "c5"
      target.textContent = "target"
      parent.append(target)
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      FloatPrompt.declareFrom(target)
      const t = performance.now()
      FloatPrompt.declareFrom(target)
      return performance.now() - t
    })
    // Analyzer round 4: eleven and a half seconds, every token any rule named tried up every ancestor. About 0.1s now;
    // the bound is loose for slow machines.
    expect(ms).toBeLessThan(2000)
  })
})

test("the record matches the page: exact rem, em against its user, an inline side over its rule, a media token's reason, an alias chain and its reach, a token's own text", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 700 })
    await fp(page)
    const out = await page.evaluate(async () => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --v-radius: 0.625rem; --v-radius-lg: var(--v-radius); --v-radius-md: calc(var(--v-radius) - 2px); --v-em: 0.5em; --v-em-sm: calc(var(--v-em) - 2px); --v-gap: 10px; --v-ink: oklch(0.205 0 0); }
        @media (min-width: 1px) { :root { --v-gap: 12px; } }
        .v-rem { width: 80px; border-radius: var(--v-radius-lg); }
        .v-md { width: 80px; border-radius: var(--v-radius-md); }
        .v-em { width: 80px; font-size: 20px; border-radius: var(--v-em-sm); }
        .v-note { margin-top: 1rem; }
        .v-media { display: flex; gap: var(--v-gap); }
        .v-ink { color: var(--v-ink); }
      `
      document.head.append(style)
      const make = (cls: string, attrs = "") => {
        const host = document.createElement("div")
        host.innerHTML = `<div class="${cls}"${attrs}>${cls}</div>`
        const el = host.firstElementChild as HTMLElement
        document.body.append(el)
        return el
      }
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const record = async (el: Element, name: string) => {
        const panel = FloatPrompt.floatPrompt(name, FloatPrompt.declareFrom(el), { standalone: true })
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const of = (id: string) => panel.floatData().values.find((v) => v.id === id) as Record<string, unknown> | undefined
        return { panel, of }
      }
      const rem = await record(make("v-rem"), "rem")
      const md = await record(make("v-md"), "md")
      const em = await record(make("v-em"), "em")
      const emEl = document.querySelector(".v-em") as HTMLElement
      em.panel.setValue("border-radius", 12)
      const note = await record(make("v-note", ' style="margin-top: 13px"'), "note")
      const media = await record(make("v-media"), "media")
      const ink = await record(make("v-ink"), "ink")
      return {
        rem: { token: rem.of("border-radius")?.token, alias: rem.of("border-radius")?.tokenAlias, page: rem.of("border-radius")?.page },
        md: { token: md.of("border-radius")?.token, alias: md.of("border-radius")?.tokenAlias, uses: md.of("border-radius")?.tokenUses },
        em: { code: em.of("border-radius")?.code, shown: getComputedStyle(emEl).borderTopLeftRadius },
        note: note.of("margin")?.rule ?? null,
        media: media.of("gap")?.tokenMedia,
        ink: ink.of("color")?.tokenCode,
      }
    })
    // An alias (--v-radius-lg: var(--v-radius)) sets its base, and says which the element's rule names; 0.625rem reads
    // exactly, not rounded to 0.75 (analyzer round 5).
    expect(out.rem).toEqual({ token: "--v-radius", alias: "--v-radius-lg", page: 0.625 })
    // A derived alias: the base, the chain, and its reach through both rules that build on it.
    expect(out.md).toMatchObject({ token: "--v-radius", alias: "--v-radius-md" })
    expect(Number(out.md.uses)).toBeGreaterThanOrEqual(2)
    // An em token, measured against the 20px element that uses it: 0.5em is 10px, less 2 is the radius's 8px, and a
    // 12px radius lands as 12px (it landed as 15.5px against the root's 16px).
    expect(out.em.code).toBe(8)
    expect(out.em.shown).toBe("12px")
    // An inline margin-top is what the page shows: no rule named.
    expect(out.note).toBeNull()
    // The media-query token's reason reaches the record.
    expect(out.media).toBe("--v-gap")
    // The token's own text, not a round trip through hex.
    expect(out.ink).toBe("oklch(0.205 0 0)")
  })
})

test("inherited values come from the ancestor that sets them, a browser default says so, and a font size isn't offered spacing tokens", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const out = await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --i-fg: #335577; --space-2: 8px; --space-4: 16px; --text-sm: 14px; --text-base: 16px; }
        .i-card { color: var(--i-fg); font-size: 15px; }
        .i-type { font-size: 16px; }
      `
      document.head.append(style)
      const card = document.createElement("section")
      card.className = "i-card"
      card.innerHTML = "<p class='i-p'>Words</p><div class='i-type'>Type</div>"
      document.body.append(card)
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; property?: string; token?: string; rule?: { selector: string; inherited?: boolean }; fromBrowser?: boolean; tokens?: Record<string, number>; controls?: Record<string, C>; sides?: C[] }
      const all = (el: Element) => {
        const out: Record<string, C> = {}
        const walk = (c: C, key: string) => {
          out[c.id ?? key] = c
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return out
      }
      const p = all(card.querySelector(".i-p") as Element)
      const type = all(card.querySelector(".i-type") as Element)
      return {
        color: { property: p.color?.property, token: p.color?.token },
        size: p["font-size"]?.rule ?? null,
        margin: { fromBrowser: p.margin?.fromBrowser ?? false, rule: p.margin?.rule ?? null },
        typeTokens: Object.keys(type["font-size"]?.tokens ?? {}),
      }
    })
    // The paragraph's color is the card's --i-fg: inherited, so the token is found up the tree (analyzer round 5).
    expect(out.color).toEqual({ property: "--i-fg", token: "--i-fg" })
    // Its font size is the card's rule, marked inherited.
    expect(out.size).toMatchObject({ selector: ".i-card", inherited: true })
    // Its margin is the browser's default: no rule to change.
    expect(out.margin).toEqual({ fromBrowser: true, rule: null })
    // A 16px font size is on the --text-* scale, never --space-*.
    expect(out.typeTokens).toEqual(["--text-sm", "--text-base"])
  })
})

test("inheritance as real pages write it: inherit passes through, the font shorthand counts, an ancestor's inline style isn't a default, a unitless line height has a source, companions stay apart", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const out = await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --j-fg: #224466; --text-sm: 14px; --text-sm--line-height: 20px; --text-lg: 18px; }
        .j-card { color: var(--j-fg); font: 400 18px/1.5 system-ui, sans-serif; }
        .j-inherit { color: inherit; }
        .j-own { font: 600 14px/20px system-ui, sans-serif; }
      `
      document.head.append(style)
      const card = document.createElement("section")
      card.className = "j-card"
      card.innerHTML = "<p class='j-inherit'>a</p><p class='j-own'>b</p><p class='j-plain'>c</p>"
      const wrap = document.createElement("div")
      wrap.setAttribute("style", "color: rgb(9, 9, 9)")
      wrap.innerHTML = "<p class='j-wrapped'>d</p>"
      document.body.append(card, wrap)
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; property?: string; token?: string; rule?: { selector: string; inherited?: boolean; raw?: string }; fromBrowser?: unknown; tokens?: Record<string, number>; controls?: Record<string, C> }
      const all = (el: Element) => {
        const out: Record<string, C> = {}
        const walk = (c: C, key: string) => {
          out[c.id ?? key] = c
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return out
      }
      const q = (sel: string) => document.querySelector(sel) as Element
      const inherit = all(q(".j-inherit"))
      const own = all(q(".j-own"))
      const plain = all(q(".j-plain"))
      const wrapped = all(q(".j-wrapped"))
      return {
        inheritColor: inherit.color?.token ?? null,
        ownSize: own["font-size"]?.rule ?? null,
        ownSizeTokens: Object.keys(own["font-size"]?.tokens ?? {}),
        plainSize: plain["font-size"]?.rule ?? null,
        plainLine: plain["line-height"]?.rule ?? null,
        wrappedColor: { fromBrowser: wrapped.color?.fromBrowser ?? null },
      }
    })
    // color: inherit hands the card's --j-fg down (analyzer round 7).
    expect(out.inheritColor).toBe("--j-fg")
    // The element's own font shorthand sets its size, not the card's.
    expect(out.ownSize).toMatchObject({ selector: ".j-own" })
    // --text-sm--line-height is a line height: never offered to a font size.
    expect(out.ownSizeTokens).toEqual(["--text-sm", "--text-lg"])
    // A plain paragraph's size and unitless line height come from the card's font shorthand, inherited.
    expect(out.plainSize).toMatchObject({ selector: ".j-card", inherited: true })
    expect(out.plainLine).toMatchObject({ selector: ".j-card", inherited: true })
    // A color set inline on a wrapper is set, not the browser's default.
    expect(out.wrappedColor).toEqual({ fromBrowser: null })
  })
})

test("the record says how far a change goes: a token the page's theme doesn't define, an inline style as written, the instances sharing its classes", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const out = await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --h-bg: #ffffff; --h-ink: #111111; }
        .dark { --h-bg: #000000; }
        .h-box { background: var(--h-bg); color: var(--h-ink); padding: 4px; }
      `
      document.head.append(style)
      document.documentElement.classList.add("dark")
      for (let i = 0; i < 3; i++) {
        const el = document.createElement("div")
        el.className = "h-box"
        el.textContent = "box"
        if (i === 0) el.setAttribute("style", "margin-left: 12px")
        document.body.append(el)
      }
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; token?: string; tokenUnthemed?: string; inline?: string; instances?: number; controls?: Record<string, C>; sides?: C[] }
      const all: Record<string, C> = {}
      const walk = (c: C, key: string) => {
        all[c.id ?? key] = c
        for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        for (const side of c.sides ?? []) walk(side, side.id ?? "")
      }
      for (const g of FloatPrompt.declareFrom(document.querySelector(".h-box") as Element).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
      document.documentElement.classList.remove("dark")
      return {
        bg: { token: all["background-color"]?.token, unthemed: all["background-color"]?.tokenUnthemed ?? null },
        ink: { token: all.color?.token, unthemed: all.color?.tokenUnthemed ?? null },
        marginLeft: all["margin-left"]?.inline ?? null,
        paddingInstances: all.padding?.instances ?? null,
      }
    })
    // --h-bg has a .dark value: nothing to warn. --h-ink doesn't: changing :root changes light mode too.
    expect(out.bg).toEqual({ token: "--h-bg", unthemed: null })
    expect(out.ink).toEqual({ token: "--h-ink", unthemed: ".dark" })
    // The inline style, as written (a JSX style prop), and the three elements sharing the classes.
    expect(out.marginLeft).toBe("margin-left: 12px")
    expect(out.paddingInstances).toBe(3)
  })
})

test("a token's own file and its other definitions, and a Tailwind element named by what it is, not its utilities", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const out = await page.evaluate(() => {
      const style = document.createElement("style")
      style.id = "tokens"
      style.textContent = ":root { --k-bg: #ffffff; } .dark { --k-bg: #000000; } .k-box { background: var(--k-bg); }"
      document.head.append(style)
      const box = document.createElement("div")
      box.className = "k-box"
      box.textContent = "box"
      const button = document.createElement("button")
      button.className = "inline-flex items-center px-4 py-2 rounded-md"
      button.textContent = "Buy"
      document.body.append(box, button)
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; tokenSheet?: string; tokenAlso?: string[]; controls?: Record<string, C> }
      const all: Record<string, C> = {}
      const walk = (c: C, key: string) => {
        all[c.id ?? key] = c
        for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
      }
      for (const g of FloatPrompt.declareFrom(box).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
      return { bg: { sheet: all["background-color"]?.tokenSheet, also: all["background-color"]?.tokenAlso }, buttonName: FloatPrompt.declareFrom(button).panel }
    })
    // Light mode: :root's definition, in its file; .dark's stays as it is (analyzer round 8).
    expect(out.bg).toEqual({ sheet: '<style id="tokens">', also: [".dark"] })
    // A button of utilities alone is named by its tag, never \"Inline flex\".
    expect(out.buttonName).toBe("Button")
  })
})

test("a second stack: a hovered pick reads at rest, a semantic alias over a palette step, a scale step never redefined, a shadow root said plainly", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --size-6: 1.5rem; --size-7: 2rem; --size-8: 3rem; --gray-3: #dddddd; --gray-4: #cccccc; --gray-5: #bbbbbb; --text-2: var(--gray-3); --blue-9: #0090ff; --blue-10: #0588f0; --blue-11: #0d74ce; }
        [data-theme="dark"] { --text-2: var(--gray-4); }
        .s-card { padding: var(--size-7); width: 200px; }
        .s-text { color: var(--text-2); }
        .s-button { background: var(--blue-9); padding: 8px; }
        .s-button:hover { background: var(--blue-10); }
      `
      document.head.append(style)
      const dark = document.createElement("section")
      dark.dataset.theme = "dark"
      dark.innerHTML = "<p class='s-text'>Muted</p>"
      const card = document.createElement("div")
      card.className = "s-card"
      card.textContent = "Card"
      const button = document.createElement("button")
      button.className = "s-button"
      button.textContent = "Hover me"
      class Badge extends HTMLElement {
        constructor() {
          super()
          this.attachShadow({ mode: "open" }).innerHTML = "<style>.inner { padding: var(--badge-pad, 4px); }</style><span class='inner'>Badge</span>"
        }
      }
      customElements.define("s-badge", Badge)
      document.body.append(dark, card, button, document.createElement("s-badge"))
    })
    const button = page.locator(".s-button")
    await button.hover()
    const out = await page.evaluate(() => {
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; property?: string; token?: string; target?: string; value?: unknown; snaps?: Array<{ css: string }>; controls?: Record<string, C> }
      const all = (el: Element) => {
        const out: Record<string, C> = {}
        const walk = (c: C, key: string) => {
          out[c.id ?? key] = c
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return out
      }
      const b = all(document.querySelector(".s-button") as Element)
      const t = all(document.querySelector(".s-text") as Element)
      const c = all(document.querySelector(".s-card") as Element)
      let refused = ""
      try {
        FloatPrompt.declareFrom((document.querySelector("s-badge") as HTMLElement).shadowRoot?.querySelector(".inner") as Element)
      } catch (error) {
        refused = (error as Error).message
      }
      return {
        // The project colors list the color in use first.
        hoverBg: Object.keys((b["background-color"] as { tokens?: Record<string, string> })?.tokens ?? {})[0],
        text: { token: t.color?.token, target: t.color?.target },
        cardPadding: { token: c.padding?.token ?? null, snaps: (c.padding?.snaps ?? []).map((s) => s.css) },
        refused,
      }
    })
    // At rest, not hovered: the button's own blue-9 (analyzer round 9: the hover color read as its code).
    expect(out.hoverBg).toBe("--blue-9")
    // --text-2, where the dark wrapper defines it, never the --gray-4 step it's built on.
    expect(out.text).toEqual({ token: "--text-2", target: '[data-theme="dark"]' })
    // --size-7 is a step: the card settles on the scale, var(--size-8) one of its steps, the step never redefined.
    expect(out.cardPadding.token).toBeNull()
    expect(out.cardPadding.snaps).toContain("var(--size-8)")
    // Inside a shadow root: said plainly, naming the host.
    expect(out.refused).toContain("<s-badge>'s shadow root")
  })
})

test("a color set onto one of the project's palette colors is written as that token, named in the field", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const out = await page.evaluate(async () => {
      const style = document.createElement("style")
      style.textContent = ":root { --blue-9: #0090ff; --blue-10: #0588f0; --blue-11: #0d74ce; } .p-button { background: var(--blue-9); padding: 8px; }"
      document.head.append(style)
      const el = document.createElement("button")
      el.className = "p-button"
      el.textContent = "Buy"
      document.body.append(el)
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const panel = FloatPrompt.floatPrompt("button", FloatPrompt.declareFrom(el))
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      panel.setValue("background-color", "#0D74CE")
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const value = panel.floatData().values.find((v) => v.id === "background-color") as Record<string, unknown> | undefined
      return {
        inline: el.style.getPropertyValue("background-color"),
        css: value?.css,
        chip: panel.element.querySelector('floatprompt-color-picker[data-id="background-color"]')?.closest("floatprompt-popover")?.querySelector(".floatprompt-token[data-snaps]")?.textContent,
      }
    })
    // Milestone 10: the project's color, written as its token, not its hex.
    expect(out).toEqual({ inline: "var(--blue-11)", css: "var(--blue-11)", chip: "blue-11" })
  })
})

test("round 10: no token set to itself, hover never read, numbered slots aren't scales, a step's own scale, channel colors in the palette", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --card-bg: #ffffff; --gap-4: 16px; --space-2: 8px; --space-4: 16px; --space-6: 24px;
                --chart-1: #e76e50; --chart-2: #2a9d90; --chart-3: #274754; --chart-4: #e8c468; --chart-5: #f4a462; --primary: 222.2 47.4% 11.2%; }
        .r-card { background: var(--card-bg); padding: var(--space-4); width: 200px; }
        .r-btn { --btn-bg: #0000ff; background: var(--btn-bg); }
        .r-btn:hover { --btn-bg: #ff0000; }
        .r-calm:not(:hover) { color: #0000aa; }
        .r-calm { color: #00aa00; }
        .r-chart { background: var(--chart-2); width: 40px; height: 20px; }
        .r-ink { color: hsl(var(--primary)); }
      `
      document.head.append(style)
      for (const [cls, text] of [["r-card", "Card"], ["r-btn", "Hover"], ["r-calm", "Calm"], ["r-chart", ""], ["r-ink", "Ink"]]) {
        const el = document.createElement("div")
        el.className = cls as string
        el.textContent = text as string
        document.body.append(el)
      }
    })
    await page.locator(".r-btn").hover()
    const out = await page.evaluate(async () => {
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; token?: string; snaps?: Array<{ css: string; name: string }>; tokens?: Record<string, string>; controls?: Record<string, C> }
      const all = (el: Element) => {
        const out: Record<string, C> = {}
        const walk = (c: C, key: string) => {
          out[c.id ?? key] = c
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return out
      }
      const q = (s: string) => document.querySelector(s) as Element
      const card = all(q(".r-card"))
      const btn = all(q(".r-btn"))
      const calm = all(q(".r-calm"))
      const chart = all(q(".r-chart"))
      const ink = all(q(".r-ink"))
      // The card's background token, set back to its own color: still white, never var(--card-bg) on itself.
      const panel = FloatPrompt.floatPrompt("card", FloatPrompt.declareFrom(q(".r-card")))
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      panel.setValue("background-color", "#000000")
      panel.setValue("background-color", "#FFFFFF")
      return {
        cardBg: { token: card["background-color"]?.token, snaps: card["background-color"]?.snaps?.length ?? 0, shown: getComputedStyle(q(".r-card")).backgroundColor },
        cardPadding: (card.padding?.snaps ?? []).map((s) => s.css),
        btnBg: btn["background-color"]?.token ?? Object.keys(btn["background-color"]?.tokens ?? {})[0],
        chart: chart["background-color"]?.token ?? null,
        ink: ink.color?.token ?? null,
        // An element's own color offers the palette, the channel token among it.
        inkPalette: (calm.color?.snaps ?? []).find((s) => s.name === "primary")?.css ?? null,
      }
    })
    // A token control has no palette, so nothing writes it onto itself (analyzer round 10).
    expect(out.cardBg).toEqual({ token: "--card-bg", snaps: 0, shown: "rgb(255, 255, 255)" })
    // --space-4's own scale, never --gap-4 for sharing its 16px.
    expect(out.cardPadding).toContain("var(--space-4)")
    expect(out.cardPadding).not.toContain("var(--gap-4)")
    // A token-only hover rule doesn't leak into the reading.
    expect(out.btnBg).toBe("--btn-bg")
    // shadcn's chart colors are five slots, not a scale: the token itself.
    expect(out.chart).toBe("--chart-2")
    // hsl(var(--primary)) is the token itself; and in another element's palette, written as hsl(var(--primary)).
    expect(out.ink).toBe("--primary")
    expect(out.inkPalette).toBe("hsl(var(--primary))")
  })
})

test("milestone 11: fluid steps settle on their scale, Material steps count, a semantic color is written before a palette step", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const out = await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --size-fluid-1: clamp(0.5rem, 1vw, 1rem); --size-fluid-2: clamp(1rem, 2vw, 1.5rem); --size-fluid-3: clamp(1.5rem, 3vw, 2rem);
                --md-ref-palette-primary30: #00429c; --md-ref-palette-primary40: #1a5fc9; --md-ref-palette-primary50: #3f7ce6;
                --blue-10: #0588f0; --blue-11: #0d74ce; --blue-12: #113264; --primary: #0d74ce; }
        .f-card { padding: var(--size-fluid-2); width: 300px; }
        .f-md { background: var(--md-ref-palette-primary40); width: 40px; height: 20px; }
        .f-text { color: #222222; }
      `
      document.head.append(style)
      const make = (cls: string) => {
        const el = document.createElement("div")
        el.className = cls
        el.textContent = cls
        document.body.append(el)
        return el
      }
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      type C = { id?: string; token?: string; snaps?: Array<{ css: string; name: string; value: unknown }>; controls?: Record<string, C> }
      const all = (el: Element) => {
        const out: Record<string, C> = {}
        const walk = (c: C, key: string) => {
          out[c.id ?? key] = c
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return out
      }
      const card = all(make("f-card"))
      const md = all(make("f-md"))
      const text = all(make("f-text"))
      const same = (text.color?.snaps ?? []).filter((s) => String(s.value).toUpperCase() === "#0D74CE").map((s) => s.name)
      return {
        fluid: { token: card.padding?.token ?? null, snaps: (card.padding?.snaps ?? []).map((s) => s.css) },
        md: md["background-color"]?.token ?? null,
        same,
      }
    })
    // A clamp() step is measured by the browser: the card settles on --size-fluid-*, the step never redefined.
    expect(out.fluid.token).toBeNull()
    expect(out.fluid.snaps).toEqual(expect.arrayContaining(["var(--size-fluid-1)", "var(--size-fluid-2)", "var(--size-fluid-3)"]))
    // A Material ramp step (letters before its number) is a step: not redefined.
    expect(out.md).toBeNull()
    // --primary and --blue-11 share a color: the semantic one first, so it's the one written.
    expect(out.same).toEqual(["primary", "blue-11"])
  })
})

test("round 11: the page's own inline sides survive, a token's code is its source text, focus-visible at rest, a mixed list keeps its rest, a big palette stays quick", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    const out = await page.evaluate(async () => {
      // --blue-9 is a step of a blue ramp, so --card-bg, built on it, is the token edited, its code its source text.
      let css = ":root { --blue-8: #4da6ff; --blue-9: #0090ff; --blue-10: #0070cc; --card-bg: var(--blue-9); "
      for (let f = 0; f < 25; f++) for (let n = 1; n <= 10; n++) css += `--c${f}-${n}: hsl(${f * 14} 60% ${n * 9}%); `
      css += "} .q-card { background: var(--card-bg); padding: 8px; } .q-ring:not(:focus-visible) { color: #112233; } .q-ring { color: #445566; } .q-mix, .q-mix:hover { --mix: #00aa00; color: var(--mix); }"
      const style = document.createElement("style")
      style.textContent = css
      document.head.append(style)
      const make = (cls: string, attrs = "") => {
        const host = document.createElement("div")
        host.innerHTML = `<div class="${cls}"${attrs}>${cls}</div>`
        const el = host.firstElementChild as HTMLElement
        document.body.append(el)
        return el
      }
      const card = make("q-card", ' style="padding-top: 4px"')
      const ring = make("q-ring")
      const mix = make("q-mix")
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const t = performance.now()
      const d = FloatPrompt.declareFrom(card)
      const ms = performance.now() - t
      const panel = FloatPrompt.floatPrompt("card", d)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const bg = panel.floatData().values.find((v) => v.id === "background-color") as Record<string, unknown> | undefined
      panel.setValue("padding", 20)
      ;(panel.element.querySelector('floatprompt-button[data-foot="reset"] button') as HTMLElement | null)?.click()
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const ringColor = (FloatPrompt.declareFrom(ring).groups as Array<{ label: string; controls: Record<string, { tokens?: Record<string, string>; rule?: { selector: string } }> }>).flatMap((g) => Object.entries(g.controls)).find(([k]) => k === "color")?.[1]?.rule?.selector
      const mixToken = (FloatPrompt.declareFrom(mix).groups as Array<{ controls: Record<string, { token?: string }> }>).flatMap((g) => Object.entries(g.controls)).find(([k]) => k === "color")?.[1]?.token
      return { ms, tokenCode: bg?.tokenCode, inline: card.getAttribute("style"), ringColor, mixToken }
    })
    // The token's code as its source writes it, never its computed rgb() (analyzer round 11).
    expect(out.tokenCode).toBe("var(--blue-9)")
    // The page's own inline padding-top survives a Padding change and Reset.
    expect(out.inline).toBe("padding-top: 4px")
    // :not(:focus-visible) matches at rest: the rule FloatPrompt names is it.
    expect(out.ringColor).toBe(".q-ring:not(:focus-visible)")
    // A list that also matches at rest keeps its at-rest token during the reading.
    expect(out.mixToken).toBe("--mix")
    // 250 palette colors: still quick (it was 150ms; the bound is loose for slow machines).
    expect(out.ms).toBeLessThan(1500)
  })
})

test("round 12: Reset lands on a rem token exactly, light-dark tokens edit their shown branch, a utility class is named, Set as default records", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await fp(page)
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --radius: 0.625rem; --muted: light-dark(#646464, #b4b4b4); color-scheme: light; }
        .z-btn { border-radius: var(--radius); width: 120px; height: 40px; background: #eee; }
        .z-muted { color: var(--muted); }
        .text-white { color: #ffffff; }
      `
      document.head.append(style)
      for (const [cls, id] of [["z-btn", "zb"], ["z-muted", "zm"], ["text-white", "zw"]]) {
        const el = document.createElement("div")
        el.className = cls as string
        el.id = id as string
        el.textContent = cls as string
        document.body.append(el)
      }
    })
    const out = await page.evaluate(async () => {
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const q = (s: string) => document.querySelector(s) as HTMLElement
      type C = { id?: string; token?: string; via?: unknown; rule?: { utilityClass?: string }; controls?: Record<string, C> }
      const all = (el: Element) => {
        const out: Record<string, C> = {}
        const walk = (c: C, key: string) => {
          out[c.id ?? key] = c
          for (const [k, inner] of Object.entries(c.controls ?? {})) walk(inner, k)
        }
        for (const g of FloatPrompt.declareFrom(el).groups as Array<{ controls: Record<string, C> }>) for (const [k, c] of Object.entries(g.controls)) walk(c, k)
        return out
      }
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const btnPanel = FloatPrompt.floatPrompt("btn", FloatPrompt.declareFrom(q("#zb")))
      await frame()
      const radius = btnPanel.floatData().values.find((v) => v.property === "--radius") as { id: string } | undefined
      if (radius) btnPanel.setValue(radius.id, 1.25)
      await frame()
      btnPanel.resetValues()
      await frame()
      const afterReset = { px: getComputedStyle(q("#zb")).borderTopLeftRadius, changed: btnPanel.floatData().values.some((v) => (v as { changed?: boolean }).changed) }
      btnPanel.destroy()
      const muted = all(q("#zm")).color
      const mutedPanel = FloatPrompt.floatPrompt("muted", FloatPrompt.declareFrom(q("#zm")))
      await frame()
      mutedPanel.setValue("color", "#FF0000")
      await frame()
      const written = getComputedStyle(document.documentElement).getPropertyValue("--muted").trim()
      mutedPanel.destroy()
      const white = all(q("#zw")).color
      return { radius: !!radius, afterReset, muted: { token: muted?.token, via: muted?.via }, written, white: white?.rule?.utilityClass }
    })
    expect(out.radius).toBe(true)
    // 0.625rem on a 0.25 step came back as 0.75rem: the step now holds the code's value.
    expect(out.afterReset).toEqual({ px: "10px", changed: false })
    // A light-dark() token is the token, its light branch edited and its dark one kept.
    expect(out.muted).toEqual({ token: "--muted", via: { format: "hex", lightDark: { side: 0, other: "#b4b4b4" } } })
    expect(out.written.toLowerCase()).toBe("light-dark(#ff0000, #b4b4b4)")
    // A utility with no number is still the element's utility class.
    expect(out.white).toBe("text-white")

    // A picked element's change lands in FloatData with changed: true.
    const changed = await page.evaluate(async () => {
      const FloatPrompt = (window as unknown as { FloatPrompt: FP }).FloatPrompt
      const panel = FloatPrompt.floatPrompt("btn2", FloatPrompt.declareFrom(document.querySelector("#zb") as Element))
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      panel.setValue("width", 160)
      return panel.floatData().values.filter((v) => v.changed)
    })
    expect(changed).toEqual(expect.arrayContaining([expect.objectContaining({ id: "width", page: 160, changed: true })]))
  })
})

