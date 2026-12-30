// The engine in a real headless browser: every lab card's fixture drawn from dist/floatprompt.global.js and
// dist/floatprompt.css, in Dark and in Light, and measured. Every browser is closed in a finally.

import { readFileSync, readdirSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { chromium, expect, test, type Browser, type Page } from "@playwright/test"
import { emulatePlatform } from "./local.ts"

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const FIXTURES = at("../fixtures/lab/")
const fixtures = readdirSync(FIXTURES)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((file) => ({ file, declaration: JSON.parse(readFileSync(`${FIXTURES}${file}`, "utf8")) as Record<string, unknown> }))
const THEMES = ["dark", "light"] as const
type Theme = (typeof THEMES)[number]

interface Check {
  what: string
  measured: number
  expected: number
}
interface Measured {
  checks: Check[]
  headerSpace: { edgeAbove: number | null; rowBelow: number | null; rowAbove: number | null; edgeBelow: number | null; firstRowTop: number | null } | null
  titles: string[]
  width: number
}

/** Opens the test page in the headless shell, runs `fn`, and always closes the browser. Collects console errors. */
async function withPage<T>(theme: Theme, fn: (page: Page, errors: string[]) => Promise<T>): Promise<T> {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 900, height: 1400 }, colorScheme: theme })
    await emulatePlatform(page, "macOS")
    const errors: string[] = []
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text())
    })
    page.on("pageerror", (e) => errors.push(e.message))
    // Motion snaps, so what's measured is where things rest (SKILL.md: reduced motion snaps every move).
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme })
    await page.goto(`file://${at("page.html")}`)
    await page.addScriptTag({ path: at("measure.js") })
    await page.evaluate((t) => (document.body.dataset.page = t), theme)
    return await fn(page, errors)
  } finally {
    await browser?.close()
  }
}

/** Draws a declaration and waits for UI SDK's parts to settle. Returns the panel's problems. */
async function draw(page: Page, name: string, declaration: unknown, theme: Theme): Promise<string[]> {
  return page.evaluate(
    async ({ name, declaration, theme }) => {
      for (const old of document.querySelectorAll("[data-floatprompt]")) old.remove()
      // Each card starts in its declaration's corner, not where a test left the launcher.
      localStorage.removeItem("floatprompt:indicator-corner")
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => { problems: string[] } }; panel?: unknown }
      const panel = w.FloatPrompt.floatPrompt(name, declaration, { theme })
      w.panel = panel
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      return panel.problems
    },
    { name, declaration, theme },
  )
}

// The panel's root, not its launcher: a panel with a header is the launcher's content.
const measure = (page: Page): Promise<Measured> =>
  page.evaluate(() => {
    const w = window as unknown as { fpMeasure: (root: Element) => Measured; panel: { element: Element } }
    return w.fpMeasure(w.panel.element)
  })

const off = (c: Check) => Math.abs(c.measured - c.expected) > 0.5

for (const theme of THEMES) {
  test.describe(`${theme}`, () => {
    test("every lab card draws and measures true: rows, label column, icon line, line model, titles, no errors", async () => {
      await withPage(theme, async (page, errors) => {
        const failures: string[] = []
        const summary = { checks: 0, rows: 0, labels: 0, icons: [] as number[], lines: 0 }
        for (const { file, declaration } of fixtures) {
          const problems = await draw(page, file, declaration, theme)
          // A schema problem draws a notice in place of the panel; none of the lab's cards should.
          expect(problems.filter((p) => p.startsWith("/") && !p.includes("icon")), `${file} problems`).toEqual([])
          const m = await measure(page)
          for (const c of m.checks) {
            summary.checks++
            if (c.what.startsWith("row height")) summary.rows++
            if (c.what.startsWith("label column")) summary.labels++
            if (c.what.startsWith("icon line")) summary.icons.push(Math.abs(c.measured - c.expected))
            if (/line|edge|between/.test(c.what) && !c.what.startsWith("icon")) summary.lines++
            if (off(c)) failures.push(`${file}: ${c.what}: ${c.measured}, expected ${c.expected}`)
          }
          for (const t of m.titles) failures.push(`${file}: a title outside a label: ${t}`)
          if (m.width !== 236 && !(declaration.header && !declaration.groups && !declaration.top && !declaration.rows && !declaration.controls)) {
            failures.push(`${file}: the panel is ${m.width}px wide, not 236`)
          }
        }
        console.log(
          `${theme}: ${fixtures.length} cards, ${summary.checks} checks (${summary.rows} short rows, ${summary.labels} label columns, ${summary.icons.length} icons, ${summary.lines} line spaces); icon line worst ${Math.max(0, ...summary.icons).toFixed(2)}px`,
        )
        expect(failures).toEqual([])
        expect(errors).toEqual([])
      })
    })

    test("the header sits 8 from the edge and 4 above the rows, its ghost at the top left", async () => {
      await withPage(theme, async (page) => {
        const f = fixtures.find((x) => x.file === "corners-1-ghost-top-left.json")
        if (!f) throw new Error("corners-1-ghost-top-left.json is missing")
        await draw(page, f.file, f.declaration, theme)
        const { headerSpace } = await measure(page)
        expect(headerSpace?.edgeAbove, "edge above").toBeCloseTo(8, 1)
        // 4px header bottom padding + 1px hairline + 4px cushion below hairline.
        expect(headerSpace?.rowBelow, "rows below").toBeCloseTo(9, 1)
        // The ghost is the open and close toggle: closed, the panel clips to its chip.
        await page.locator(".floatprompt-ghost").click()
        await expect(page.locator("floatprompt-popover-content[data-floatprompt]")).toHaveAttribute("data-collapsed", "")
        await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "false")
        await page.locator(".floatprompt-ghost").click({ position: { x: 4, y: 4 }, force: true })
        await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "true")
      })
    })

    test("a group opening and closing changes only its own panel's height; its rows never move", async () => {
      await withPage(theme, async (page) => {
        const f = fixtures.find((x) => x.file === "every-1-a-full-panel.json")
        await draw(page, "groups", f?.declaration, theme)
        const result = await page.evaluate(async () => {
          const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
          const root = document.querySelector("[data-floatprompt]") as HTMLElement
          const surface = root.querySelector(".floatprompt-surface") as HTMLElement
          const out: Array<{ closedNow: boolean; group: string; offsetOpen: number; offsetAgain: number; panel: number; moved: number; others: number }> = []
          for (const group of [...surface.querySelectorAll<HTMLElement>(":scope > floatprompt-collapsible.floatprompt-group")]) {
            const head = group.querySelector<HTMLElement>(":scope > .floatprompt-headrow")
            const button = head?.querySelector("button")
            const panel = group.querySelector<HTMLElement>(":scope > floatprompt-collapsible-panel")
            if (!head || !button || !panel) continue
            const wasOpen = group.hasAttribute("data-open")
            if (!wasOpen) {
              button.click()
              await frame()
            }
            const firstRow = () => panel.querySelector<HTMLElement>(".floatprompt-row, .floatprompt-headrow, .floatprompt-buttonbox")
            const offsetOpen = (firstRow()?.getBoundingClientRect().top ?? 0) - head.getBoundingClientRect().top
            const panelHeight = panel.getBoundingClientRect().height
            const others = [...surface.querySelectorAll<HTMLElement>(":scope > .floatprompt-band")].filter((b) => b !== group)
            const before = others.map((b) => [b.getBoundingClientRect().top, b.getBoundingClientRect().height])
            const height = surface.getBoundingClientRect().height
            button.click()
            await frame()
            const closedNow = !group.hasAttribute("data-open")
            const moved = height - surface.getBoundingClientRect().height
            const after = others.map((b) => b.getBoundingClientRect().height)
            const othersChanged = after.filter((h, i) => Math.abs(h - (before[i]?.[1] ?? 0)) > 0.5).length
            button.click()
            await frame()
            const offsetAgain = (firstRow()?.getBoundingClientRect().top ?? 0) - head.getBoundingClientRect().top
            if (!wasOpen) {
              button.click()
              await frame()
            }
            out.push({ closedNow, group: head.textContent?.trim() ?? "", offsetOpen, offsetAgain, panel: panelHeight, moved, others: othersChanged })
          }
          return out
        })
        console.log(`${theme} groups: ${JSON.stringify(result)}`)
        expect(result.length).toBeGreaterThan(3)
        for (const g of result) {
          expect(g.offsetAgain, `${g.group}: first row's offset`).toBeCloseTo(g.offsetOpen, 1)
          expect(g.moved, `${g.group}: the panel's height change is its own panel's height`).toBeCloseTo(g.panel, 1)
          expect(g.others, `${g.group}: other bands changed height`).toBe(0)
        }
      })
    })

    test("Command-click on a heading opens or closes every group", async () => {
      await withPage(theme, async (page) => {
        const f = fixtures.find((x) => x.file === "groups-1-open-closed-nested.json")
        await draw(page, "all", f?.declaration, theme)
        const head = page.locator(".floatprompt-head").first()
        await head.click({ modifiers: ["Meta"] })
        const states = await page.evaluate(() => [...document.querySelectorAll("floatprompt-collapsible")].map((c) => c.hasAttribute("data-open")))
        expect(new Set(states).size, `every group follows: ${states}`).toBe(1)
      })
    })

    test("tooltips are there and show their words on hover", async () => {
      await withPage(theme, async (page) => {
        const cases: Array<[string, string, string]> = [
          ["simple-1-connected.json", '[data-mode="spacing"] button', "Spacing grips"],
          ["simple-1-connected.json", '[data-mode="comment"] button', "Comment"],
          ["presets-4-dimmed-with-its-reason.json", ".floatprompt-tiplabel", ""],
        ]
        for (const [file, selector, words] of cases) {
          const f = fixtures.find((x) => x.file === file)
          await draw(page, file, f?.declaration, theme)
          const trigger = page.locator(selector).first()
          await trigger.hover()
          const tip = page.locator('[data-slot="tooltip-content"]:visible').first()
          await expect(tip, `${file}: tooltip shows`).toBeVisible({ timeout: 3000 })
          await expect(tip).toHaveCSS("background-color", "rgb(0, 0, 0)")
          await expect(tip).toHaveCSS("color", "rgb(255, 255, 255)")
          const text = (await tip.textContent())?.trim() ?? ""
          if (words) expect(text).toBe(words)
          else expect(text.length).toBeGreaterThan(0)
          await page.mouse.move(890, 1390)
        }
        // Get the Mac app footer bar sits above the footbar when the Mac app is not running, dismisses via x,
        // and links to https://floatprompt.com/download?utm_source=panel.
        const f = fixtures.find((x) => x.file === "simple-3-not-answering-get-the-app.json")
        await page.evaluate(() => localStorage.clear())
        await draw(page, "back", f?.declaration, theme)
        const bar = await page.evaluate(() => {
          const root = document.querySelector("[data-floatprompt]")!
          const link = root.querySelector<HTMLAnchorElement>('[data-pill="getapp"] .floatprompt-getapp-link')!
          return {
            text: link.textContent?.trim(),
            href: link.getAttribute("href"),
            hasClose: Boolean(root.querySelector('[data-pill="getapp"] .floatprompt-getapp-x')),
          }
        })
        expect(bar).toEqual({
          text: "Get the Mac app",
          href: "https://floatprompt.com/download?utm_source=panel",
          hasClose: true,
        })
        await page.locator('[data-pill="getapp"] .floatprompt-getapp-x').click()
        await expect(page.locator('[data-pill="getapp"]')).toBeHidden()
      })
    })

    test("nothing selects but what's typed", async () => {
      await withPage(theme, async (page) => {
        const f = fixtures.find((x) => x.file === "every-1-a-full-panel.json")
        await draw(page, "select", f?.declaration, theme)
        await page.locator(".floatprompt-headname").first().dblclick()
        expect(await page.evaluate(() => getSelection()?.toString() ?? "")).toBe("")
        const label = page.locator(".floatprompt-labeltext").nth(2)
        const b = await label.boundingBox()
        if (!b) throw new Error("no label")
        await page.mouse.move(b.x + 1, b.y + b.height / 2)
        await page.mouse.down()
        await page.mouse.move(b.x + 200, b.y + 120, { steps: 6 })
        await page.mouse.up()
        expect(await page.evaluate(() => getSelection()?.toString() ?? "")).toBe("")
        const input = page.locator('floatprompt-input[data-id="title"] input')
        await input.dblclick()
        const selected = await input.evaluate((el: HTMLInputElement) => (el.selectionEnd ?? 0) - (el.selectionStart ?? 0))
        expect(selected).toBeGreaterThan(0)
      })
    })

    test("switch colors: on is the mono track; off is the --fp-hover track with an inset --fp-knob-off pill and no stroke", async () => {
      await withPage(theme, async (page) => {
        const f = fixtures.find((x) => x.file === "numbers-2-switches.json")
        await draw(page, "switches", f?.declaration, theme)
        const colors = await page.evaluate(() => {
          const surface = document.querySelector(".floatprompt-surface") as HTMLElement
          const probe = (value: string) => {
            const el = document.createElement("i")
            el.style.color = value
            surface.append(el)
            const c = getComputedStyle(el).color
            el.remove()
            return c
          }
          const offTrack = document.querySelector('[data-slot="switch"]:not([data-checked])')
          const off = document.querySelector('[data-slot="switch-thumb"]:not([data-checked])')
          const on = document.querySelector('[data-slot="switch"][data-checked]')
          return {
            offTrack: offTrack ? getComputedStyle(offTrack).backgroundColor : null,
            hover: probe("var(--fp-hover)"),
            offKnob: off ? getComputedStyle(off).backgroundColor : null,
            offShadow: off ? getComputedStyle(off).boxShadow : null,
            expectedOffKnob: probe("var(--fp-knob-off)"),
            onTrack: on ? getComputedStyle(on).backgroundColor : null,
            mono: probe("var(--fp-sw-on)"),
          }
        })
        expect(colors.offTrack).toBe(colors.hover)
        expect(colors.offKnob).toBe(colors.expectedOffKnob)
        expect(colors.offShadow).toBe("none")
        expect(colors.onTrack).toBe(colors.mono)
      })
    })

    test("values: a drag previews and commits once; a typed value is the person's; floatchange fires once per commit", async () => {
      await withPage(theme, async (page) => {
        const f = fixtures.find((x) => x.file === "every-1-a-full-panel.json")
        await draw(page, "values", f?.declaration, theme)
        await page.evaluate(() => {
          const w = window as unknown as { panel: { element: HTMLElement; subscribe: (fn: (c: { committed: boolean }) => void) => void }; log: { previews: number; commits: number; events: number } }
          w.log = { previews: 0, commits: 0, events: 0 }
          w.panel.subscribe((c) => (c.committed ? w.log.commits++ : w.log.previews++))
          document.addEventListener("floatchange", () => w.log.events++)
        })
        const slider = page.locator('floatprompt-slider[data-id="padding"]')
        const b = await slider.boundingBox()
        if (!b) throw new Error("no slider")
        await page.mouse.move(b.x + 20, b.y + b.height / 2)
        await page.mouse.down()
        await page.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 8 })
        await page.mouse.move(b.x + 90, b.y + b.height / 2, { steps: 8 })
        await page.mouse.up()
        const afterDrag = await page.evaluate(() => {
          const w = window as unknown as { panel: { store: { get: (id: string) => { page: number; setBy?: string; changed: boolean } } }; log: Record<string, number> }
          return { log: { ...w.log }, value: w.panel.store.get("padding") }
        })
        expect(afterDrag.log.previews).toBeGreaterThan(1)
        expect(afterDrag.log.events).toBe(1)
        expect(afterDrag.value.setBy).toBe("person")
        expect(afterDrag.value.changed).toBe(true)

        // One click on the number focuses the slider for arrow-key stepping without opening typing or jumping the value.
        const value = slider.locator(".floatprompt-value")
        const vb = await value.boundingBox()
        if (!vb) throw new Error("no value")
        const was = (await page.evaluate(() => (window as unknown as { panel: { values: Record<string, number> } }).panel.values.padding)) ?? 0
        await page.mouse.click(vb.x + vb.width - 2, vb.y + vb.height / 2)
        expect(await page.locator(".floatprompt-typein").count()).toBe(0)
        expect(await page.evaluate(() => (window as unknown as { panel: { values: Record<string, number> } }).panel.values.padding)).toBe(was)
        expect(await slider.evaluate((el) => el.contains(document.activeElement))).toBe(true)
        await page.keyboard.press("ArrowDown")
        expect(await page.evaluate(() => (window as unknown as { panel: { values: Record<string, number> } }).panel.values.padding)).toBe(was - 1)
        // Focused slider keeps overflow: hidden so the indicator fill never squares off its rounded corners.
        expect(await slider.evaluate((el) => getComputedStyle(el).overflow)).toBe("hidden")
        await page.keyboard.press("ArrowUp")
        expect(await page.evaluate(() => (window as unknown as { panel: { values: Record<string, number> } }).panel.values.padding)).toBe(was)
        // A drag from the number moves the slider from its value, a pixel of pointer a pixel of track, and lands as one
        // change; then back where it was, the same way.
        const track = await slider.locator("floatprompt-slider-control").boundingBox()
        if (!track) throw new Error("no track")
        await page.mouse.move(vb.x + vb.width - 2, vb.y + vb.height / 2)
        await page.mouse.down()
        await page.mouse.move(vb.x + vb.width - 2 - track.width / 4, vb.y + vb.height / 2, { steps: 5 })
        await page.mouse.up()
        const scrubbed = await page.evaluate(() => (window as unknown as { panel: { values: Record<string, number> } }).panel.values.padding)
        expect(scrubbed).toBeLessThan(was)
        expect(await page.locator(".floatprompt-typein").count()).toBe(0)
        await page.evaluate((v) => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", v), was)
        const before = (await page.evaluate(() => (window as unknown as { log: Record<string, number> }).log.events)) ?? 0

        // Double-click the number to type one: the caret where the click was, Enter sets it through UI SDK.
        await page.mouse.dblclick(vb.x + vb.width - 2, vb.y + vb.height / 2)
        const typein = page.locator(".floatprompt-typein")
        await expect(typein).toBeFocused()
        const caret = await typein.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd, el.value.length])
        expect(caret[0]).toBe(caret[1])
        // Swiping/dragging across the slider while text editing is active must NOT slide the value.
        const beforeSwipe = (await page.evaluate(() => (window as unknown as { panel: { values: Record<string, number> } }).panel.values.padding)) ?? 0
        await page.mouse.move(track.x + 12, track.y + track.height / 2)
        await page.mouse.down()
        await page.mouse.move(track.x + track.width - 12, track.y + track.height / 2, { steps: 6 })
        await page.mouse.up()
        expect(await page.evaluate(() => (window as unknown as { panel: { values: Record<string, number> } }).panel.values.padding)).toBe(beforeSwipe)
        await expect(typein).toBeFocused()
        await typein.fill("48")
        await page.keyboard.press("Enter")
        // Return commits and deselects the slider/input so no focus ring stays behind.
        expect(await slider.evaluate((el) => el.contains(document.activeElement))).toBe(false)
        const typed = await page.evaluate(() => {
          const w = window as unknown as { panel: { store: { get: (id: string) => { page: number; setBy?: string } } }; log: Record<string, number> }
          return { value: w.panel.store.get("padding"), events: w.log.events }
        })
        expect(typed.value.page).toBe(48)
        expect(typed.value.setBy).toBe("person")
        expect(typed.events).toBe(before + 1)
        // Escape puts it back.
        await page.mouse.dblclick(vb.x + vb.width - 2, vb.y + vb.height / 2)
        await page.locator(".floatprompt-typein").fill("12")
        await page.keyboard.press("Escape")
        expect(await page.evaluate(() => (window as unknown as { panel: { values: Record<string, number> } }).panel.values.padding)).toBe(48)
        // While any text input in the panel is focused, a single click on another slider's number commits the active
        // field and opens the clicked slider's type-in directly.
        const radiusValue = page.locator('floatprompt-slider[data-id="radius"] .floatprompt-value')
        const rb = await radiusValue.boundingBox()
        if (!rb) throw new Error("no radius value")
        await page.mouse.dblclick(vb.x + vb.width - 2, vb.y + vb.height / 2)
        await page.locator(".floatprompt-typein").fill("52")
        await page.mouse.click(rb.x + rb.width - 2, rb.y + rb.height / 2)
        const radiusTypein = page.locator('floatprompt-slider[data-id="radius"] .floatprompt-typein')
        await expect(radiusTypein).toBeFocused()
        expect(await page.evaluate(() => (window as unknown as { panel: { values: Record<string, number> } }).panel.values.padding)).toBe(52)
        // A drag from another slider's number while typing still scrubs rather than opening a type-in.
        await page.mouse.move(vb.x + vb.width - 2, vb.y + vb.height / 2)
        await page.mouse.down()
        await page.mouse.move(vb.x + vb.width - 2 - track.width / 4, vb.y + vb.height / 2, { steps: 5 })
        await page.mouse.up()
        expect(await page.locator(".floatprompt-typein").count()).toBe(0)
        // Single-clicking from a regular text input also opens a slider's type-in; Escape returns to double-click only.
        const titleInput = page.locator('floatprompt-input[data-id="title"] input')
        await titleInput.click()
        await expect(titleInput).toBeFocused()
        await page.keyboard.press("Enter")
        await expect(titleInput).not.toBeFocused()
        await titleInput.click()
        await page.mouse.click(rb.x + rb.width - 2, rb.y + rb.height / 2)
        await expect(radiusTypein).toBeFocused()
        await page.keyboard.press("Escape")
        expect(await page.locator(".floatprompt-typein").count()).toBe(0)
        await page.mouse.click(rb.x + rb.width - 2, rb.y + rb.height / 2)
        expect(await page.locator(".floatprompt-typein").count()).toBe(0)
        // Depth hierarchy: level 1 headings are --fp-heading at 500, level 2 (depth-1 well headings and depth-1 row
        // labels) are --fp-heading at 400, and level 3+ (depth-2 rows) use --fp-nested-label.
        const hierarchy = await page.evaluate(() => {
          const get = (sel: string) => {
            const el = document.querySelector<HTMLElement>(`[data-floatprompt] ${sel}`)
            if (!el) return null
            const s = getComputedStyle(el)
            return { color: s.color, weight: s.fontWeight }
          }
          return {
            level1: get('.floatprompt-band[data-kind="group"] > .floatprompt-headrow .floatprompt-head'),
            depth1Row: get('.floatprompt-row[data-depth="1"] .floatprompt-label'),
            depth1SwitchWell: get('.floatprompt-well[data-switchwell][data-depth="1"] > .floatprompt-row .floatprompt-label'),
            depth2Row: get('.floatprompt-row[data-depth="2"] .floatprompt-label'),
          }
        })
        expect(hierarchy.level1?.weight).toBe("500")
        expect(hierarchy.depth1Row).toEqual({ color: hierarchy.level1?.color, weight: "400" })
        expect(hierarchy.depth1SwitchWell).toEqual({ color: hierarchy.level1?.color, weight: "400" })
        expect(hierarchy.depth2Row?.weight).toBe("400")
        expect(hierarchy.depth2Row?.color).not.toBe(hierarchy.level1?.color)
        // The controller moves a value through its part, and resets it.
        const moved = await page.evaluate(() => {
          const w = window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean; resetValues: () => void; values: Record<string, unknown> } }
          w.panel.setValue("badge", false)
          const set = w.panel.values.badge
          w.panel.resetValues()
          return { set, reset: w.panel.values.badge, padding: w.panel.values.padding }
        })
        expect(moved).toEqual({ set: false, reset: true, padding: 40 })
      })
    })
  })
}

test("UI SDK's agent test: every control is named, an agent's change is the agent's (in the store, floatchange and FloatData), and the patterns pass", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage()
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text())
    })
    await page.goto(`file://${at("agent-page.html")}`)
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
    const f = fixtures.find((x) => x.file === "every-1-a-full-panel.json")
    const result = await page.evaluate(async (declaration) => {
      const w = window as unknown as {
        FloatPrompt: {
          floatPrompt: (n: string, d: unknown, o?: unknown) => {
            store: { get: (id: string) => { page: unknown; setBy?: string } }
            element: HTMLElement
            floatData: () => { values: Array<{ id: string; page: unknown; setBy?: string }> }
          }
        }
        createAgent: () => { snapshot: () => Array<{ component: string; label?: string; actions: string[] }>; act: (a: unknown) => Promise<{ ok: boolean; error?: string }> }
        checkPattern: (root: Element, pattern: string) => Promise<void>
      }
      const agent = w.createAgent()
      const panel = w.FloatPrompt.floatPrompt("agent", declaration)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const snapshot = agent.snapshot()
      // The snapshot lists closed sections as one summary entry, which is no component.
      const unnamed = snapshot.filter((c) => !c.label && (c as { ref?: string }).ref !== "closed").map((c) => JSON.stringify(c))
      const changes: Array<{ id: string; setBy: string }> = []
      panel.element.addEventListener("floatchange", (e) => changes.push((e as CustomEvent).detail))
      const act = await agent.act({ steps: [{ ref: "Padding", action: "setValue", args: [64] }, { ref: "Badge", action: "setChecked", args: [false] }] })
      // Read who set them before the pattern checks, which press keys as a person would.
      const padding = panel.store.get("padding")
      const badge = panel.store.get("badge")
      const recorded = panel.floatData().values.filter((v) => v.id === "padding" || v.id === "badge").map((v) => [v.id, v.page, v.setBy])
      const heard = changes.map((c) => [c.id, c.setBy])
      const patterns: Record<string, string> = {}
      const root = panel.element
      const tries: Array<[string, string]> = [
        ['floatprompt-slider[data-id="padding"]', "slider"],
        ['floatprompt-switch[data-id="badge"]', "switch"],
        ['floatprompt-collapsible', "disclosure"],
      ]
      for (const [selector, pattern] of tries) {
        try {
          await w.checkPattern(root.querySelector(selector) as Element, pattern)
          patterns[pattern] = "ok"
        } catch (error) {
          patterns[pattern] = String(error)
        }
      }
      return {
        components: snapshot.length,
        unnamed,
        act,
        padding,
        badge,
        recorded,
        heard,
        patterns,
      }
    }, f?.declaration)
    console.log(`agent: ${JSON.stringify(result)}`)
    expect(result.components).toBeGreaterThan(10)
    expect(result.unnamed).toEqual([])
    expect(result.act.ok).toBe(true)
    expect(result.padding).toMatchObject({ page: 64, setBy: "agent" })
    expect(result.badge).toMatchObject({ page: false, setBy: "agent" })
    expect(result.recorded).toEqual([["padding", 64, "agent"], ["badge", false, "agent"]])
    expect(result.heard).toEqual([["padding", "agent"], ["badge", "agent"]])
    expect(result.patterns).toEqual({ slider: "ok", switch: "ok", disclosure: "ok" })
    expect(errors).toEqual([])
  } finally {
    await browser?.close()
  }
})

test("createAgent drives the updated Settings drawer, Grid Rulers, and Figma-style Color Picker via UI SDK parts", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text())
    })
    await page.goto(`file://${at("agent-page.html")}`)
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
    const result = await page.evaluate(async () => {
      document.body.style.background = "#ffffff"
      const w = window as unknown as {
        FloatPrompt: {
          floatPrompt: (n: string, d: unknown, o?: unknown) => {
            values: Record<string, unknown>
            element: HTMLElement
          }
        }
        createAgent: () => {
          snapshot: () => Array<{ ref: string; component: string; label?: string; actions: string[]; value?: unknown }>
          act: (a: { steps: Array<{ ref: string; action: string; args?: unknown[] }> }) => Promise<{ ok: boolean; error?: { message?: string } }>
        }
      }
      const agent = w.createAgent()
      const panel = w.FloatPrompt.floatPrompt("agent-new-ui", {
        panel: "Design",
        header: true,
        pick: true,
        controls: {
          accent: { type: "color", label: "Accent", value: "#D9D9D9" },
        },
        foot: { count: 0 },
      })
      const wait = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      await wait()

      // 1. Open Settings via agent and toggle Filter on, then check Grid/Comments/Filter labels exist.
      const openSettings = await agent.act({ steps: [{ ref: "Settings", action: "setPressed", args: [true] }] })
      await wait()
      const settingsSnap = agent.snapshot().filter((e) => e.ref !== "closed")
      const settingsLabels = settingsSnap.map((e) => e.label)
      const toggleFilter = await agent.act({ steps: [{ ref: "Filter", action: "setChecked", args: [true] }] })
      await wait()
      const filterVisible = !document.querySelector<HTMLElement>("[data-floatprompt] [data-filter-band]")?.hidden
      const closeSettings = await agent.act({ steps: [{ ref: "Close settings", action: "press" }] })
      await wait()

      // 2. Open Grid via agent and toggle Rulers on.
      const openGrid = await agent.act({ steps: [{ ref: "Grid", action: "setPressed", args: [true] }] })
      await wait()
      const toggleRulers = await agent.act({ steps: [{ ref: "Rulers", action: "setChecked", args: [true] }] })
      await wait()
      const rulersVisible = Boolean(document.querySelector('[data-floatprompt="grid-overlay"] .floatprompt-ruler[data-axis="x"]'))

      // 3. Open the Accent color picker popover, autocorrect AA contrast, switch Color format to RGB, and set Red via agent.
      document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-colorfield")?.click()
      await wait()
      const cpSnapBefore = agent.snapshot().filter((e) => e.ref !== "closed")
      const cpLabels = cpSnapBefore.map((e) => e.label)
      const autocorrect = await agent.act({ steps: [{ ref: "AA contrast not met. Autocorrect", action: "press" }] })
      await wait()
      const afterFix = String(panel.values.accent)
      const switchFmt = await agent.act({ steps: [{ ref: "Color format", action: "setValue", args: ["RGB"] }] })
      await wait()
      const setRed = await agent.act({ steps: [{ ref: "Red", action: "setValue", args: ["20"] }] })
      await wait()
      const afterRed = String(panel.values.accent)
      const unnamed = agent
        .snapshot()
        .filter((e) => !e.label && e.ref !== "closed" && e.component !== "more")
        .map((e) => JSON.stringify(e))

      return {
        openSettings,
        hasSettingsTools: ["Grid", "Comments", "Filter", "Close settings"].every((l) => settingsLabels.includes(l)),
        toggleFilter,
        filterVisible,
        closeSettings,
        openGrid,
        toggleRulers,
        rulersVisible,
        hasCpParts: ["Color format", "Contrast settings", "Hue", "Saturation", "Brightness", "Opacity"].every((l) => cpLabels.includes(l)),
        autocorrect,
        afterFix,
        switchFmt,
        setRed,
        afterRed,
        unnamed,
      }
    })
    expect(result.openSettings.ok, result.openSettings.error?.message).toBe(true)
    expect(result.hasSettingsTools).toBe(true)
    expect(result.toggleFilter.ok, result.toggleFilter.error?.message).toBe(true)
    expect(result.filterVisible).toBe(true)
    expect(result.closeSettings.ok, result.closeSettings.error?.message).toBe(true)
    expect(result.openGrid.ok, result.openGrid.error?.message).toBe(true)
    expect(result.toggleRulers.ok, result.toggleRulers.error?.message).toBe(true)
    expect(result.rulersVisible).toBe(true)
    expect(result.hasCpParts).toBe(true)
    expect(result.autocorrect.ok, result.autocorrect.error?.message).toBe(true)
    expect(result.afterFix).not.toBe("#D9D9D9")
    expect(result.switchFmt.ok, result.switchFmt.error?.message).toBe(true)
    expect(result.setRed.ok, result.setRed.error?.message).toBe(true)
    expect(result.afterRed.slice(0, 3)).toBe("#14")
    expect(result.unnamed).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await browser?.close()
  }
})

test("prefixed tags: a host page defining ui-* custom elements before FloatPrompt loads never collides with FloatPrompt", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage()
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text())
    })
    await page.addInitScript(() => {
      class HostSlider extends HTMLElement {
        readonly hostMarker = "host-ui-slider"
      }
      class HostSelect extends HTMLElement {
        readonly hostMarker = "host-ui-select"
      }
      class HostButton extends HTMLElement {
        readonly hostMarker = "host-ui-button"
      }
      class HostPopover extends HTMLElement {
        readonly hostMarker = "host-ui-popover"
      }
      customElements.define("ui-slider", HostSlider)
      customElements.define("ui-select", HostSelect)
      customElements.define("ui-button", HostButton)
      customElements.define("ui-popover", HostPopover)
    })
    await page.goto(`file://${at("page.html")}`)
    const f = fixtures.find((x) => x.file === "every-1-a-full-panel.json")
    const result = await page.evaluate((declaration) => {
      const w = window as unknown as {
        FloatPrompt: {
          floatPrompt: (n: string, d: unknown, o?: unknown) => {
            element: HTMLElement
            values: Record<string, unknown>
            setValue: (id: string, value: unknown) => boolean
          }
        }
      }
      const panel = w.FloatPrompt.floatPrompt("collision", declaration, { always: true })
      const hostSlider = document.createElement("ui-slider") as HTMLElement & { hostMarker?: string }
      const hostSelect = document.createElement("ui-select") as HTMLElement & { hostMarker?: string }
      const uiTagsInside = [...panel.element.querySelectorAll("*")].map((el) => el.localName).filter((n) => n.startsWith("ui-"))
      panel.setValue("padding", 56)
      return {
        hostSliderMarker: hostSlider.hostMarker,
        hostSelectMarker: hostSelect.hostMarker,
        hasFloatSlider: Boolean(customElements.get("floatprompt-slider")),
        hasFloatSelect: Boolean(customElements.get("floatprompt-select")),
        uiTagsInside,
        padding: panel.values.padding,
      }
    }, f?.declaration)
    expect(result.hostSliderMarker).toBe("host-ui-slider")
    expect(result.hostSelectMarker).toBe("host-ui-select")
    expect(result.hasFloatSlider).toBe(true)
    expect(result.hasFloatSelect).toBe(true)
    expect(result.uiTagsInside).toEqual([])
    expect(result.padding).toBe(56)
    expect(errors).toEqual([])
  } finally {
    await browser?.close()
  }
})

test("Filter matches group headings (keeping nested sides/children visible), hides empty groups, and restores on clear", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage()
    await page.goto(`file://${at("agent-page.html")}`)
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
    await page.evaluate(() => {
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => unknown } }
      w.FloatPrompt.floatPrompt(
        "filter-test",
        {
          panel: "Filter test",
          top: [{ type: "filter", id: "search" }],
          groups: [
            {
              label: "Layout",
              controls: {
                width: { type: "slider", label: "Max width", min: 400, max: 1200, value: 800, unit: "px" },
              },
            },
            {
              label: "Spacing",
              open: false,
              controls: {
                sections: { type: "slider", label: "Sections", min: 16, max: 120, value: 64, unit: "px" },
                cardPadGroup: {
                  type: "group",
                  label: "Card padding",
                  controls: {
                    cardPad: {
                      type: "slider",
                      label: "All",
                      min: 0,
                      max: 64,
                      value: 24,
                      unit: "px",
                      sidesMode: "all",
                      sides: [
                        { id: "cardPad-top", type: "slider", label: "Top", min: 0, max: 64, value: 24, unit: "px" },
                        { id: "cardPad-right", type: "slider", label: "Right", min: 0, max: 64, value: 24, unit: "px" },
                        { id: "cardPad-bottom", type: "slider", label: "Bottom", min: 0, max: 64, value: 24, unit: "px" },
                        { id: "cardPad-left", type: "slider", label: "Left", min: 0, max: 64, value: 24, unit: "px" },
                      ],
                    },
                  },
                },
              },
            },
          ],
        },
        { always: true },
      )
    })
    const input = page.locator('[data-floatprompt] floatprompt-input[data-filter] input')
    await input.fill("card")
    const filtered = await page.evaluate(() => {
      const groups = [...document.querySelectorAll<HTMLElement>("[data-floatprompt] .floatprompt-group")].map((g) => ({
        name: g.querySelector(".floatprompt-headname")?.textContent,
        hidden: g.hidden,
        open: g.hasAttribute("data-open"),
      }))
      const sideset = document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-sideset")
      const sectionsRow = [...document.querySelectorAll<HTMLElement>("[data-floatprompt] .floatprompt-row")].find(
        (r) => r.querySelector(".floatprompt-labeltext")?.textContent === "Sections",
      )
      return {
        groups,
        sidesetHidden: sideset?.hidden ?? null,
        sectionsHidden: sectionsRow?.hidden ?? null,
        count: document.querySelector("[data-floatprompt] .floatprompt-filtercount")?.textContent,
      }
    })
    expect(filtered.groups).toEqual([
      { name: "Layout", hidden: true, open: true },
      { name: "Spacing", hidden: false, open: true },
    ])
    expect(filtered.sidesetHidden).toBe(false)
    expect(filtered.sectionsHidden).toBe(true)
    expect(filtered.count).toBe("1 of 3")

    // Pressing Escape clears Filter and restores Spacing's folded state.
    await input.press("Escape")
    const cleared = await page.evaluate(() => ({
      value: (document.querySelector<HTMLInputElement>("[data-floatprompt] floatprompt-input[data-filter] input"))?.value,
      groups: [...document.querySelectorAll<HTMLElement>("[data-floatprompt] .floatprompt-group")].map((g) => ({
        hidden: g.hidden,
        open: g.hasAttribute("data-open"),
      })),
      count: document.querySelector("[data-floatprompt] .floatprompt-filtercount")?.textContent,
    }))
    expect(cleared).toEqual({
      value: "",
      groups: [
        { hidden: false, open: true },
        { hidden: false, open: false },
      ],
      count: "",
    })
  } finally {
    await browser?.close()
  }
})

test("playback Play advances panel.values and notifies subscribe() live on every frame", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
    await page.goto(`file://${at("page.html")}`)
    await page.evaluate(() => {
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { values: Record<string, unknown>; subscribe: (fn: (c: { id: string; value: unknown }) => void) => () => void } }
        seen?: number[]
        panel?: { values: Record<string, unknown> }
      }
      w.seen = []
      const p = w.FloatPrompt.floatPrompt(
        "play-live",
        { panel: "Motion", controls: { timeline: { type: "playback", label: "Timeline", value: 0, max: 1.5 } } },
        { always: true },
      )
      p.subscribe((c) => {
        if (c.id === "timeline") w.seen?.push(Number(c.value))
      })
      w.panel = p
    })
    await page.locator('[data-floatprompt] .floatprompt-playbutton').click()
    await page.waitForTimeout(180)
    await page.locator('[data-floatprompt] .floatprompt-playbutton').click()
    const result = await page.evaluate(() => {
      const w = window as unknown as { seen: number[]; panel: { values: Record<string, unknown> } }
      return { count: w.seen.length, last: w.seen.at(-1) ?? 0, value: Number(w.panel.values.timeline) }
    })
    expect(result.count).toBeGreaterThan(2)
    expect(result.last).toBeGreaterThan(0.03)
    expect(result.value).toBeCloseTo(result.last, 2)
  } finally {
    await browser?.close()
  }
})

test("Pad control: drags in 2D, locks axis on Shift, types X/Y, resets on double-click and section reset, and undoes with Cmd-Z", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
    await page.goto(`file://${at("page.html")}`)
    await page.evaluate(() => {
      localStorage.clear()
      const w = window as unknown as {
        FloatPrompt: {
          floatPrompt: (
            n: string,
            d: unknown,
            o?: unknown,
          ) => {
            values: Record<string, unknown>
            floatData: () => { values: Array<{ id: string; type: string; page: unknown; code: unknown; changed: boolean }> }
            subscribe: (fn: (c: { id: string; value: unknown; committed: boolean }) => void) => () => void
          }
        }
        panel?: unknown
        log?: Array<{ value: unknown; committed: boolean }>
      }
      w.log = []
      const p = w.FloatPrompt.floatPrompt(
        "pad-test",
        {
          panel: "App icon",
          header: true,
          groups: [
            {
              label: "Disc",
              controls: {
                pos: { type: "pad", label: "Position", x: [0, -40, 40, 1], y: [0, -40, 40, 1], unit: "%" },
              },
            },
          ],
          foot: { count: 0 },
        },
        { always: true },
      )
      p.subscribe((c) => {
        if (c.id === "pos") w.log?.push({ value: c.value, committed: c.committed })
      })
      w.panel = p
    })

    const pad = page.locator('[data-floatprompt] [data-id="pos"] .floatprompt-pad')
    const box = await pad.boundingBox()
    if (!box) throw new Error("no pad box")

    // Drag to top-right quadrant: live previews during drag and commits once on release.
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.25, { steps: 4 })
    await page.mouse.up()
    const afterDrag = await page.evaluate(() => {
      const w = window as unknown as {
        panel: { values: { pos: { x: number; y: number } }; floatData: () => { values: Array<{ id: string; type: string; page: unknown; changed: boolean }> } }
        log: Array<{ value: unknown; committed: boolean }>
      }
      return {
        val: w.panel.values.pos,
        previews: w.log.filter((l) => !l.committed).length,
        commits: w.log.filter((l) => l.committed).length,
        fd: w.panel.floatData().values.find((v) => v.id === "pos"),
        count: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
      }
    })
    expect(afterDrag.val).toEqual({ x: 20, y: -20 })
    expect(afterDrag.previews).toBeGreaterThan(1)
    expect(afterDrag.commits).toBe(1)
    expect(afterDrag.fd).toMatchObject({ id: "pos", type: "pad", page: { x: 20, y: -20 }, changed: true })
    expect(afterDrag.count).toBe("1 changed")

    // Double-click the handle resets back to { x: 0, y: 0 }, and Cmd-Z restores { x: 20, y: -20 }.
    await page.mouse.dblclick(box.x + box.width * 0.75, box.y + box.height * 0.25)
    expect(await page.evaluate(() => (window as unknown as { panel: { values: { pos: unknown } } }).panel.values.pos)).toEqual({ x: 0, y: 0 })
    await page.keyboard.press("ControlOrMeta+z")
    expect(await page.evaluate(() => (window as unknown as { panel: { values: { pos: unknown } } }).panel.values.pos)).toEqual({ x: 20, y: -20 })

    // Type directly into the X pill and hit Return: commits and deselects.
    const xInput = page.locator('[data-floatprompt] [data-id="pos"] .floatprompt-padpill[data-axis="x"] .floatprompt-padnum')
    await xInput.click()
    await xInput.fill("-12")
    await page.keyboard.press("Enter")
    await expect(xInput).not.toBeFocused()
    expect(await page.evaluate(() => (window as unknown as { panel: { values: { pos: unknown } } }).panel.values.pos)).toEqual({ x: -12, y: -20 })

    // Per-section reset puts the pad back to code default.
    await page.getByRole("button", { name: "Reset Disc" }).click()
    expect(await page.evaluate(() => (window as unknown as { panel: { values: { pos: unknown } } }).panel.values.pos)).toEqual({ x: 0, y: 0 })
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("Matches code")
  } finally {
    await browser?.close()
  }
})

test("Long text tabs automatically render as a vertical choice list instead of clipping", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
    await page.goto(`file://${at("page.html")}`)
    await page.evaluate(() => {
      localStorage.clear()
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { values: Record<string, unknown> } }
        panel?: { values: Record<string, unknown> }
      }
      w.panel = w.FloatPrompt.floatPrompt(
        "tabs-overflow-test",
        {
          panel: "Settings",
          header: true,
          groups: [
            {
              label: "Window",
              controls: {
                layout: {
                  type: "tabs",
                  label: "Layout",
                  value: "scene",
                  options: [
                    { label: "Scene", value: "scene" },
                    { label: "Full gradient", value: "fg" },
                  ],
                },
                sidebar: {
                  type: "tabs",
                  label: "Sidebar",
                  value: "panel",
                  options: [
                    { label: "Panel", value: "panel" },
                    { label: "Gradient", value: "gradient" },
                  ],
                },
              },
            },
          ],
          foot: { count: 0 },
        },
        { always: true },
      )
    })

    // Layout ("Full gradient" = 13 chars > 9) auto-promotes to a vertical radio-group choice list; Sidebar ("Gradient" = 8 chars) stays tabs.
    await expect(page.locator('[data-floatprompt] floatprompt-radio-group[data-id="layout"]')).toHaveCount(1)
    await expect(page.locator('[data-floatprompt] floatprompt-segmented-control[data-id="layout"]')).toHaveCount(0)
    await expect(page.locator('[data-floatprompt] floatprompt-segmented-control[data-id="sidebar"]')).toHaveCount(1)

    // Clicking "Full gradient" updates panel.values.layout cleanly and has zero text overflow.
    const option = page.locator('[data-floatprompt] floatprompt-radio-group[data-id="layout"] .floatprompt-option', { hasText: "Full gradient" })
    const fits = await option.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    expect(fits).toBe(true)
    await option.click()
    expect(await page.evaluate(() => (window as unknown as { panel: { values: { layout: string } } }).panel.values.layout)).toBe("fg")
  } finally {
    await browser?.close()
  }
})

test("Keyboard arrows always step by whole numbers, Shift+Arrow by 10, and Option+Arrow by fractions", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
    await page.goto(`file://${at("page.html")}`)
    await page.evaluate(() => {
      localStorage.clear()
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { values: Record<string, unknown> } }
        panel?: { values: Record<string, unknown> }
      }
      w.panel = w.FloatPrompt.floatPrompt(
        "arrow-step-test",
        {
          panel: "Dark panel",
          header: true,
          groups: [
            {
              label: "Panel",
              controls: {
                panelW: { type: "slider", label: "Width", value: 34, min: 30, max: 60, step: 0.1, unit: "%" },
                pos: { type: "pad", label: "Position", x: [0, -20, 20, 0.5], y: [0, -20, 20, 0.5], unit: "%" },
              },
            },
          ],
          foot: { count: 0 },
        },
        { always: true },
      )
    })

    const read = () => page.evaluate(() => (window as unknown as { panel: { values: { panelW: number; pos: { x: number; y: number } } } }).panel.values)

    // 1. Focused slider thumb (step: 0.1, range 30..60%): Arrow = +1, Shift+Arrow = +10, Alt+Arrow = +0.1.
    const thumb = page.locator('[data-floatprompt] floatprompt-slider[data-id="panelW"] input[type="range"]')
    await thumb.focus()
    await page.keyboard.press("ArrowUp")
    expect((await read()).panelW).toBe(35)
    await page.keyboard.press("Shift+ArrowUp")
    expect((await read()).panelW).toBe(45)
    await page.keyboard.press("Alt+ArrowUp")
    expect((await read()).panelW).toBe(45.1)
    await page.keyboard.press("ArrowDown")
    expect((await read()).panelW).toBe(45)

    // 2. Slider type-in field: Arrow = +1, Shift+Arrow = +10, Alt+Arrow = +0.1.
    await page.locator('[data-floatprompt] floatprompt-slider[data-id="panelW"] .floatprompt-value').dblclick()
    await page.keyboard.press("ArrowDown")
    expect((await read()).panelW).toBe(44)
    await page.keyboard.press("Shift+ArrowDown")
    expect((await read()).panelW).toBe(34)
    await page.keyboard.press("Alt+ArrowUp")
    expect((await read()).panelW).toBe(34.1)
    await page.keyboard.press("Enter")

    // 3. 2D Pad (step: 0.5, range -20..20%): Arrow = +1, Shift+Arrow = +10, Alt+Arrow = +0.5.
    const pad = page.locator('[data-floatprompt] [data-id="pos"] .floatprompt-pad')
    await pad.focus()
    await page.keyboard.press("ArrowRight")
    expect((await read()).pos.x).toBe(1)
    await page.keyboard.press("Shift+ArrowRight")
    expect((await read()).pos.x).toBe(11)
    await page.keyboard.press("Alt+ArrowRight")
    expect((await read()).pos.x).toBe(11.5)
  } finally {
    await browser?.close()
  }
})

test("Dynamic built-in Motion section stays hidden on static pages, appears when page motion runs, pauses/resumes and slows animations", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
    await page.goto(`file://${at("page.html")}`)
    await page.evaluate(() => {
      localStorage.clear()
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { destroy: () => void } }
        panel?: { destroy: () => void }
        motionLog?: Array<{ paused: boolean; speed: number }>
      }
      w.motionLog = []
      w.panel = w.FloatPrompt.floatPrompt(
        "motion-auto-test",
        {
          panel: "Card",
          header: true,
          groups: [{ label: "Card", controls: { radius: [12, 0, 32] } }],
          foot: { count: 0 },
        },
        { always: true, onMotion: (s: { paused: boolean; speed: number }) => w.motionLog?.push(s) },
      )
    })

    // 1. Static page: Motion section stays hidden.
    const motionBand = page.locator("[data-floatprompt] [data-motion-section]")
    await expect(motionBand).toBeHidden()

    // 2. Start a real CSS @keyframes animation on the page -> Motion section appears dynamically!
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = "@keyframes fpTestSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } } .fp-spin { width: 40px; height: 40px; animation: fpTestSpin 2s linear infinite; }"
      document.head.append(style)
      const box = document.createElement("div")
      box.className = "fp-spin"
      document.body.append(box)
    })
    await expect(motionBand).toBeVisible({ timeout: 3000 })

    // 3. Expand Motion: uses native playback scrubber (play/pause icon toggle + scrubber + time) above Speed.
    await motionBand.locator("floatprompt-collapsible-trigger button").click()
    await motionBand.getByRole("button", { name: "Pause" }).click()
    const pausedState = await page.evaluate(() => {
      const anim = document.querySelector(".fp-spin")!.getAnimations()[0]
      return {
        playState: anim?.playState,
        count: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
        log: (window as unknown as { motionLog: unknown[] }).motionLog,
        hasScrubber: Boolean(document.querySelector("[data-motion-section] .floatprompt-scrubber")),
      }
    })
    expect(pausedState.playState).toBe("paused")
    expect(pausedState.count).toBe("Matches code")
    expect(pausedState.hasScrubber).toBe(true)
    expect(pausedState.log).toEqual([{ paused: true, speed: 1 }])

    // 4. Scrubbing seeks the page animation directly to that frame.
    const scrubber = motionBand.locator(".floatprompt-scrubber")
    const sBox = await scrubber.boundingBox()
    if (!sBox) throw new Error("no motion scrubber box")
    await page.mouse.click(sBox.x + sBox.width * 0.5, sBox.y + sBox.height * 0.5)
    const scrubbedTime = await page.evaluate(() => {
      const anim = document.querySelector(".fp-spin")!.getAnimations()[0]
      return Number(anim?.currentTime ?? 0)
    })
    expect(scrubbedTime).toBeGreaterThan(700)
    expect(scrubbedTime).toBeLessThan(1300)

    // 5. Click Play -> resumes cleanly.
    await motionBand.getByRole("button", { name: "Play" }).click()
    const resumedState = await page.evaluate(() => document.querySelector(".fp-spin")!.getAnimations()[0]?.playState)
    expect(resumedState).toBe("running")
  } finally {
    await browser?.close()
  }
})

test("Gradient reset restores the bound fill and clears the edit", async () => {
  await withPage("dark", async (page, errors) => {
    const value = "linear-gradient(135deg, #9BE7FF 0%, #F0BDF5 50%, #FFD6C2 100%)"
    await page.evaluate((fill) => {
      const cover = document.createElement("div")
      cover.id = "cover"
      cover.style.backgroundImage = fill
      document.body.append(cover)
    }, value)
    const problems = await draw(page, "gradient-reset", {
      header: true,
      foot: { count: 0 },
      groups: [{
        label: "Gradient", open: true,
        controls: { fill: { type: "gradient", label: "Fill", value, open: true, target: "#cover", property: "background-image" } },
      }],
    }, "dark")
    expect(problems).toEqual([])
    const cover = page.locator("#cover")
    const initial = await cover.evaluate((el) => getComputedStyle(el).backgroundImage)
    await page.getByRole("button", { name: "Rotate gradient 90°" }).click()
    await expect(cover).toHaveCSS("background-image", initial.replace("135deg", "225deg"))
    await page.getByRole("button", { name: "Reset Gradient", exact: true }).click()
    await expect(cover).toHaveCSS("background-image", initial)
    await expect(page.locator(".floatprompt-count")).toHaveText("Matches code")
    expect(errors).toEqual([])
  })
})

test("Compare eye beside section and footer resets hides changes on page and subscribers without touching FloatData", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
    await page.goto(`file://${at("page.html")}`)
    await page.evaluate(() => {
      localStorage.clear()
      const style = document.createElement("style")
      style.textContent = ".eye-card{border-radius:12px;padding:16px;}"
      document.head.append(style)
      const card = document.createElement("div")
      card.className = "eye-card"
      card.textContent = "Hello"
      document.body.append(card)
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }
        fp: unknown
        subLog: Array<{ id: string; value: unknown }>
      }
      w.subLog = []
      const p = w.FloatPrompt.floatPrompt(
        "eye-test",
        {
          header: true,
          grid: false,
          groups: [
            {
              label: "Card",
              controls: {
                radius: { type: "slider", label: "Radius", value: 12, min: 0, max: 32, unit: "px", target: ".eye-card", property: "border-radius" },
                strength: { type: "slider", label: "Strength", value: 50, min: 0, max: 100, unit: "%" },
              },
            },
            {
              label: "Space",
              controls: {
                pad: { type: "slider", label: "Padding", value: 16, min: 0, max: 48, unit: "px", target: ".eye-card", property: "padding" },
              },
            },
          ],
          foot: { count: 0 },
        },
        { always: true },
      ) as { subscribe: (fn: (c: { id: string; value: unknown }) => void) => void }
      p.subscribe((c) => w.subLog.push({ id: c.id, value: c.value }))
      w.fp = p
    })

    // 1. Clean state: section eyes, section resets, footer eye, and footer reset are all hidden.
    await expect(page.locator("[data-floatprompt] .floatprompt-eyewrap:not([hidden])")).toHaveCount(0)
    await expect(page.locator("[data-floatprompt] .floatprompt-footeye")).toBeHidden()

    // 2. Change controls in both sections.
    await page.evaluate(() => {
      const p = (window as unknown as { fp: { setValue: (id: string, v: unknown) => void } }).fp
      p.setValue("radius", 24)
      p.setValue("strength", 80)
      p.setValue("pad", 32)
    })
    await expect(page.locator("[data-floatprompt] .floatprompt-count")).toHaveText("3 changed")
    await expect(page.locator("[data-floatprompt] .floatprompt-eyewrap:not([hidden])")).toHaveCount(2)
    await expect(page.locator("[data-floatprompt] .floatprompt-footeye")).toBeVisible()

    // 3. Eye, Reset, and Chevron SVGs share unified non-scaling stroke width.
    const iconSizes = await page.evaluate(() => {
      const read = (sel: string) =>
        [...document.querySelectorAll(sel)].map((s) => {
          const shape = s.querySelector("path, rect, circle, line")
          const cs = shape ? getComputedStyle(shape) : null
          return {
            w: s.getAttribute("width"),
            h: s.getAttribute("height"),
            sw: s.getAttribute("stroke-width"),
            ve: cs?.vectorEffect,
            renderedSw: cs?.strokeWidth,
          }
        })
      return {
        eyes: read("[data-floatprompt] .floatprompt-eyebtn svg"),
        resets: read("[data-floatprompt] :is(.floatprompt-reset .floatprompt-resetbtn, .floatprompt-footreset) svg"),
        chevrons: read("[data-floatprompt] .floatprompt-chev"),
      }
    })
    expect(iconSizes.eyes.length).toBeGreaterThan(0)
    expect(iconSizes.resets.length).toBeGreaterThan(0)
    expect(iconSizes.chevrons.length).toBeGreaterThan(0)
    for (const s of iconSizes.eyes) expect(s).toEqual({ w: "14", h: "14", sw: "1.75", ve: "non-scaling-stroke", renderedSw: "1.05px" })
    for (const s of iconSizes.resets) expect(s).toEqual({ w: "14", h: "14", sw: "1.75", ve: "non-scaling-stroke", renderedSw: "1.05px" })
    for (const s of iconSizes.chevrons) expect({ ve: s.ve, renderedSw: s.renderedSw }).toEqual({ ve: "non-scaling-stroke", renderedSw: "1.05px" })

    // 4. Toggle Card's section eye: CSS-bound border-radius AND JS-only strength revert to code, Space stays changed, FloatData untouched.
    const cardEye = page.getByRole("button", { name: "Hide changes in Card" })
    await cardEye.click()
    await expect(page.getByRole("button", { name: "Show changes in Card" })).toHaveAttribute("aria-pressed", "true")
    const afterCardHide = await page.evaluate(() => {
      const card = document.querySelector(".eye-card") as HTMLElement
      const p = (window as unknown as { fp: { values: Record<string, unknown>; floatData: () => { values: Array<{ id: string; page: unknown }> } } }).fp
      const btn = document.querySelector('[aria-label="Show changes in Card"]') as HTMLElement
      return {
        radiusCss: getComputedStyle(card).borderRadius,
        padCss: getComputedStyle(card).padding,
        values: p.values,
        fdRadius: p.floatData().values.find((v) => v.id === "radius")?.page,
        fdStrength: p.floatData().values.find((v) => v.id === "strength")?.page,
        count: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
        bg: getComputedStyle(btn).backgroundColor,
      }
    })
    expect(afterCardHide.radiusCss).toBe("12px")
    expect(afterCardHide.padCss).toBe("32px")
    expect(afterCardHide.values.radius).toBe(12)
    expect(afterCardHide.values.strength).toBe(50)
    expect(afterCardHide.values.pad).toBe(32)
    expect(afterCardHide.fdRadius).toBe(24)
    expect(afterCardHide.fdStrength).toBe(80)
    expect(afterCardHide.count).toBe("3 changed")
    expect(afterCardHide.bg).toBe("rgba(0, 0, 0, 0)")

    // 5. Toggle Card's section eye back on -> adjusted values return.
    await page.getByRole("button", { name: "Show changes in Card" }).click()
    const afterCardShow = await page.evaluate(() => {
      const card = document.querySelector(".eye-card") as HTMLElement
      const p = (window as unknown as { fp: { values: Record<string, unknown> } }).fp
      return { radiusCss: getComputedStyle(card).borderRadius, strength: p.values.strength }
    })
    expect(afterCardShow.radiusCss).toBe("24px")
    expect(afterCardShow.strength).toBe(80)

    // 6. Toggle footer eye -> every section reverts to code on the page; moving a hidden control turns the eye back on.
    await page.getByRole("button", { name: "Hide every change" }).click()
    await expect(page.getByRole("button", { name: "Show every change" })).toHaveAttribute("aria-pressed", "true")
    const afterAllHide = await page.evaluate(() => {
      const card = document.querySelector(".eye-card") as HTMLElement
      const p = (window as unknown as { fp: { values: Record<string, unknown> } }).fp
      return { radiusCss: getComputedStyle(card).borderRadius, padCss: getComputedStyle(card).padding, values: p.values }
    })
    expect(afterAllHide.radiusCss).toBe("12px")
    expect(afterAllHide.padCss).toBe("16px")
    expect(afterAllHide.values.strength).toBe(50)

    await page.evaluate(() => {
      const p = (window as unknown as { fp: { setValue: (id: string, v: unknown) => void } }).fp
      p.setValue("strength", 90)
    })
    await expect(page.getByRole("button", { name: "Hide every change" })).toHaveAttribute("aria-pressed", "false")
    const afterMove = await page.evaluate(() => {
      const card = document.querySelector(".eye-card") as HTMLElement
      const p = (window as unknown as { fp: { values: Record<string, unknown> } }).fp
      return { radiusCss: getComputedStyle(card).borderRadius, padCss: getComputedStyle(card).padding, strength: p.values.strength }
    })
    expect(afterMove.radiusCss).toBe("24px")
    expect(afterMove.padCss).toBe("32px")
    expect(afterMove.strength).toBe(90)

    // 7. Reset hides both eyes and resets.
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    await expect(page.locator("[data-floatprompt] .floatprompt-count")).toHaveText("Matches code")
    await expect(page.locator("[data-floatprompt] .floatprompt-footeye")).toBeHidden()
    await expect(page.locator("[data-floatprompt] .floatprompt-eyewrap:not([hidden])")).toHaveCount(0)
  } finally {
    await browser?.close()
  }
})

test("Sticky group header keeps its backdrop sealed above nested sticky wells while scrolling", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
    await page.goto(`file://${at("page.html")}`)
    const res = await page.evaluate(async () => {
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown } }
      w.FloatPrompt.floatPrompt(
        "sticky-bleed-test",
        {
          panel: "Settings",
          header: true,
          pick: true,
          foot: { count: 0 },
          groups: [
            {
              label: "Plan View",
              open: true,
              controls: {
                sidebarGroup: {
                  type: "group",
                  label: "Sidebar",
                  open: true,
                  controls: [
                    {
                      id: "sidebar",
                      name: "Sidebar",
                      type: "choice",
                      value: "a",
                      options: ["Grouped + Calm", "Grouped + Color", "Current Flat", "Minimal", "Compact"],
                    },
                  ],
                },
                footerGroup: {
                  type: "group",
                  label: "Footer",
                  open: true,
                  controls: {
                    a: { type: "switch", label: "One", value: true },
                    b: { type: "switch", label: "Two", value: false },
                    c: { type: "switch", label: "Three", value: true },
                    d: { type: "switch", label: "Four", value: false },
                  },
                },
              },
            },
          ],
        },
        { always: true, theme: "dark" },
      )
      const root = document.querySelector("[data-floatprompt]") as HTMLElement
      const launcher = root.closest('[data-floatprompt="launcher"]') as HTMLElement
      const vp = root.querySelector(".floatprompt-viewport") as HTMLElement
      launcher.style.setProperty("--fp-live-height", "220px")
      vp.scrollTop = 64
      vp.dispatchEvent(new Event("scroll"))
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const header = root.querySelector('[data-kind="header"]')!.getBoundingClientRect()
      const groupHead = root.querySelector('[data-kind="group"]:not([hidden]) > .floatprompt-headrow') as HTMLElement
      const wellHead = root.querySelector('[data-kind="group"]:not([hidden]) .floatprompt-well > .floatprompt-headrow') as HTMLElement
      const groupR = groupHead.getBoundingClientRect()
      const beforeTop = parseFloat(getComputedStyle(groupHead, "::before").top) || 0
      return {
        groupStuck: groupHead.hasAttribute("data-stuck"),
        wellPinned: wellHead.hasAttribute("data-pinned"),
        gap: Math.round((groupR.top - header.bottom) * 10) / 10,
        beforeTop,
        sealedTop: Math.round((groupR.top + beforeTop) * 10) / 10,
        headerBottom: Math.round(header.bottom * 10) / 10,
      }
    })
    expect(res.groupStuck).toBe(true)
    expect(res.wellPinned).toBe(true)
    expect(res.sealedTop).toBeLessThanOrEqual(res.headerBottom)
  } finally {
    await browser?.close()
  }
})

test("Cmd+click expands and collapses all sections even when the host page sets data-appearance on body", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
    await page.goto(`file://${at("page.html")}`)
    await page.evaluate(() => {
      document.body.setAttribute("data-appearance", "dark")
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown } }
      w.FloatPrompt.floatPrompt(
        "cmd-click-appearance-test",
        {
          panel: "Capsule",
          header: true,
          pick: true,
          foot: { count: 0 },
          groups: [
            {
              label: "Stop Mark",
              open: true,
              controls: {
                tuning: { type: "group", label: "Tuning", open: false, controls: { a: { type: "switch", label: "Hover", value: false } } },
              },
            },
            {
              label: "Capsule",
              open: false,
              controls: {
                sizeGroup: {
                  type: "group",
                  label: "Size",
                  open: true,
                  controls: {
                    capsuleSize: { type: "choice", name: "Size", value: "medium", options: ["Small", "Medium", "Large"] },
                  },
                },
              },
            },
          ],
        },
        { always: true, theme: "dark" },
      )
    })

    const states = () =>
      page.evaluate(() => {
        const out: Record<string, boolean> = {}
        for (const c of document.querySelectorAll<HTMLElement & { api?: { isOpen?: () => boolean } }>("[data-floatprompt] floatprompt-collapsible")) {
          if (c.hidden || c.closest(".floatprompt-settings-band[data-appearance], .floatprompt-inlinesettings[data-appearance]")) continue
          const name = c.querySelector(":scope > .floatprompt-headrow .floatprompt-headname")?.textContent?.trim()
          if (name) out[name] = Boolean(c.api?.isOpen?.())
        }
        return out
      })

    // Cmd+click closed "Capsule" opens every section and nested well.
    await page.locator("[data-floatprompt] .floatprompt-head", { hasText: "Capsule" }).click({ modifiers: ["Meta"] })
    await expect.poll(states).toEqual({ "Stop Mark": true, Tuning: true, Capsule: true, Size: true })

    // Verify object-form name-only choice (`capsuleSize`) renders cleanly with no raw key text in the label column.
    const rawKeyText = await page.locator('[data-floatprompt] .floatprompt-row:has([data-id="capsuleSize"]) .floatprompt-label').textContent()
    expect(rawKeyText?.trim()).toBe("")

    // Cmd+click open "Capsule" collapses every section and nested well.
    await page.locator("[data-floatprompt] .floatprompt-head", { hasText: "Capsule" }).click({ modifiers: ["Meta"] })
    await expect.poll(states).toEqual({ "Stop Mark": false, Tuning: false, Capsule: false, Size: false })
  } finally {
    await browser?.close()
  }
})
