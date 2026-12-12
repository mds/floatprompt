// A launcher's panel taller than the window, in a real headless browser (panel.md, "Scrolling"): in a 900px window
// it stays inside the viewport with the launcher's inset at both ends, its header stays put, its controls scroll to the
// last row inside UI SDK's scroll area, the foot (count, Copy values, Set as default) is always in view, the cuts are
// hard edges, and the wheel over the panel never scrolls the page. Every browser is the
// headless shell, closed in a finally.

import { fileURLToPath } from "node:url"
import { chromium, expect, test, type Browser, type Page } from "@playwright/test"

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const VIEW = { width: 1000, height: 900 }
const INSET = 16
const KEY = "floatprompt:indicator-corner"

type Corner = "tl" | "tr" | "br" | "bl"
const WORDS: Record<Corner, string> = { tl: "top-left", tr: "top-right", br: "bottom-right", bl: "bottom-left" }

/** A tall panel: three open groups of sliders, about 40 rows, and the foot. */
const sliders = (prefix: string, n: number) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i + 1}`, { type: "slider", label: `${prefix} ${i + 1}`, value: 10, min: 0, max: 64, unit: "px" }]))
const TALL = {
  panel: "Tall",
  header: true,
  status: "connected",
  groups: [
    { label: "Layout", controls: sliders("Layout", 14) },
    { label: "Spacing", controls: sliders("Spacing", 14) },
    { label: "Effects", controls: sliders("Effects", 14) },
  ],
  foot: { count: 0 },
}

async function withPage<T>(fn: (page: Page) => Promise<T>, theme: "dark" | "light" = "dark"): Promise<T> {
  let browser: Browser | undefined
  const errors: string[] = []
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: VIEW, colorScheme: theme })
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text())
    })
    page.on("pageerror", (e) => errors.push(e.message))
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme })
    await page.goto(`file://${at("page.html")}`)
    await page.addScriptTag({ path: at("measure.js") })
    const result = await fn(page)
    expect(errors).toEqual([])
    return result
  } finally {
    await browser?.close()
  }
}

/** Draws the tall panel in a corner, on a page tall enough to scroll itself. */
async function draw(page: Page, corner: Corner, theme: "dark" | "light" = "dark"): Promise<void> {
  await page.evaluate(
    async ({ declaration, corner, key, theme }) => {
      for (const old of document.querySelectorAll("[data-floatprompt]")) old.remove()
      document.body.style.minHeight = "3000px"
      localStorage.setItem(key, corner)
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }; panel?: unknown }
      w.panel = w.FloatPrompt.floatPrompt("tall", declaration, { theme })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    },
    { declaration: TALL, corner: WORDS[corner], key: KEY, theme },
  )
  await page.waitForFunction(() => !document.querySelector("[data-instant]"))
}

/** Where everything is now, in viewport pixels. */
function where(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { panel: { element: HTMLElement } }
    const root = w.panel.element
    const r = (el: Element | null | undefined) => {
      const b = el?.getBoundingClientRect()
      return b ? { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height } : null
    }
    const scroller = root.querySelector<HTMLElement>(".floatprompt-scroller")
    const viewport = root.querySelector<HTMLElement>(".floatprompt-viewport")
    // The rows drawn: Appearance's Theme is folded away (header.md, "Appearance").
    const rows = [...root.querySelectorAll<HTMLElement>(".floatprompt-group .floatprompt-row")].filter((row) => row.getClientRects().length > 0)
    const foot = root.querySelector<HTMLElement>('[data-kind="foot"]')
    const shade = (pseudo: "::before" | "::after") => (scroller ? getComputedStyle(scroller, pseudo).content : "none")
    return {
      root: r(root),
      viewport: r(viewport),
      scrollTop: viewport?.scrollTop ?? 0,
      scrollMax: viewport ? viewport.scrollHeight - viewport.clientHeight : 0,
      scrollbar: viewport ? viewport.offsetWidth - viewport.clientWidth : -1,
      overscroll: viewport ? getComputedStyle(viewport).overscrollBehaviorY : "",
      header: r(root.querySelector(".floatprompt-header")),
      headerBand: r(root.querySelector('[data-kind="header"]')),
      firstRow: r(rows[0]),
      lastRow: r(rows.at(-1)),
      foot: r(foot),
      settings: r(root.querySelector('[data-foot="settings"]')),
      count: r(root.querySelector(".floatprompt-count")),
      reset: r(root.querySelector('[data-foot="reset"]')),
      copy: r(root.querySelector('[data-foot="copy"]')),
      top: shade("::before"),
      bottom: shade("::after"),
      pageY: window.scrollY,
      parts: scroller ? [scroller.dataset.slot, viewport?.dataset.slot, viewport?.firstElementChild?.getAttribute("data-slot")] : [],
    }
  })
}

const inside = (box: { top: number; bottom: number } | null, frame: { top: number; bottom: number } | null) =>
  Boolean(box && frame && box.top >= frame.top - 0.5 && box.bottom <= frame.bottom + 0.5)

for (const corner of ["tl", "tr", "br", "bl"] as const) {
  test(`${corner}: a tall panel stays inside a 900px window with the inset, its header put, its controls scrolling to the last row`, async () => {
    await withPage(async (page) => {
      await draw(page, corner)
      const start = await where(page)
      // UI SDK's scroll area: the root, its viewport and its content.
      expect(start.parts).toEqual(["scroll-area", "scroll-area-viewport", "scroll-area-content"])
      // Capped to the window, less the 16px inset at both ends: it runs from inset to inset.
      expect(start.root?.top).toBeCloseTo(INSET, 0)
      expect(start.root?.bottom).toBeCloseTo(VIEW.height - INSET, 0)
      expect(start.root?.height).toBeCloseTo(VIEW.height - 2 * INSET, 0)
      expect(start.scrollMax).toBeGreaterThan(400)
      // No scrollbar beside the controls, and the wheel stays in the panel.
      expect(start.scrollbar).toBe(0)
      expect(start.overscroll).toBe("none")
      // The header: 8px from the panel's top in every corner; the panel never turns.
      expect((start.header?.top ?? 0) - (start.root?.top ?? 0)).toBeCloseTo(8, 1)
      // The foot is in view from the start: the Settings toggle at zero, and count/Reset/Copy stay inside when changed.
      expect(inside(start.settings, start.viewport)).toBe(true)
      expect(inside(start.foot, start.viewport)).toBe(true)
      // The cuts are hard edges: nothing drawn at either one.
      expect([start.top, start.bottom]).toEqual(["none", "none"])

      // Scrolled to the end: the last row is in view, above the foot, and the header hasn't moved.
      await page.evaluate(() => {
        const v = document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-viewport")
        if (v) v.scrollTop = v.scrollHeight
      })
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      const end = await where(page)
      expect(end.scrollTop).toBeCloseTo(end.scrollMax, 0)
      expect(end.header).toEqual(start.header)
      expect(end.root).toEqual(start.root)
      expect(inside(end.lastRow, end.viewport)).toBe(true)
      expect((end.lastRow?.bottom ?? 0) <= (end.foot?.top ?? 0) + 0.5).toBe(true)
      // The row under the header is the first row cut: never drawn over the header.
      expect((end.firstRow?.bottom ?? 0) <= (end.headerBand?.bottom ?? 0)).toBe(true)
      expect(inside(end.settings, end.viewport)).toBe(true)
      expect(inside(end.foot, end.viewport)).toBe(true)
      expect([end.top, end.bottom]).toEqual(["none", "none"])
      expect(end.pageY).toBe(0)
    })
  })
}

test("the wheel over the panel scrolls its controls, never the page, even past the panel's end", async () => {
  await withPage(async (page) => {
    await draw(page, "tl")
    const before = await where(page)
    const x = (before.root?.left ?? 0) + 100
    const y = (before.root?.top ?? 0) + 300
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, 300)
    await page.waitForFunction(() => (document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-viewport")?.scrollTop ?? 0) > 0)
    const after = await where(page)
    expect(after.scrollTop).toBeGreaterThan(0)
    expect(after.pageY).toBe(0)
    // At the panel's end, more wheel still leaves the page where it is (overscroll none: no bounce either).
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 600)
    await page.waitForFunction(() => {
      const v = document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-viewport")
      return v ? v.scrollTop >= v.scrollHeight - v.clientHeight - 1 : false
    })
    await page.mouse.wheel(0, 600)
    await page.waitForTimeout(200)
    expect((await where(page)).pageY).toBe(0)
    // Off the panel, the wheel scrolls the page as before.
    await page.mouse.move(800, 400)
    await page.mouse.wheel(0, 300)
    await page.waitForFunction(() => window.scrollY > 0)
  })
})

test("a panel that fits doesn't scroll: no cap reached, no shadow, the same geometry as before", async () => {
  await withPage(async (page) => {
    await page.evaluate(async (key) => {
      localStorage.setItem(key, "top-left")
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }; panel?: unknown }
      w.panel = w.FloatPrompt.floatPrompt("short", { panel: "Short", header: true, controls: { radius: [12, 0, 48] }, foot: { count: 0 } }, {})
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    }, KEY)
    const now = await where(page)
    expect(now.scrollMax).toBe(0)
    expect([now.top, now.bottom]).toEqual(["none", "none"])
    expect((now.root?.height ?? 0) < VIEW.height - 2 * INSET).toBe(true)
    const measured = await page.evaluate(() => (window as unknown as { fpMeasure: (r: Element) => { checks: Array<{ what: string; measured: number; expected: number }> } }).fpMeasure(document.querySelector("floatprompt-popover-content[data-floatprompt]") as Element))
    const off = measured.checks.filter((c) => Math.abs(c.measured - c.expected) > 0.5)
    expect(off).toEqual([])
  })
})

test("Tab to a control under the foot scrolls it into view, clear of the header and the foot", async () => {
  await withPage(async (page) => {
    await draw(page, "tl")
    // Focus the last slider of the first group, which starts below the foot.
    const result = await page.evaluate(async () => {
      const thumbs = [...document.querySelectorAll<HTMLElement>("[data-floatprompt] .floatprompt-group [role='slider']")]
      const target = thumbs[20]
      target?.focus()
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const row = target?.closest(".floatprompt-row")?.getBoundingClientRect()
      const header = document.querySelector('[data-floatprompt] [data-kind="header"]')?.getBoundingClientRect()
      const foot = document.querySelector('[data-floatprompt] [data-kind="foot"]')?.getBoundingClientRect()
      return { row: row && { top: row.top, bottom: row.bottom }, header: header?.bottom ?? 0, foot: foot?.top ?? 0, focused: document.activeElement === target }
    })
    expect(result.focused).toBe(true)
    expect((result.row?.top ?? 0) >= result.header - 0.5).toBe(true)
    expect((result.row?.bottom ?? 0) <= result.foot + 0.5).toBe(true)
  })
})

test("both themes: the header and foot sit on the surface's own ground while controls pass under them", async () => {
  for (const theme of ["dark", "light"] as const) {
    await withPage(async (page) => {
      await draw(page, "tl", theme)
      const grounds = await page.evaluate(() => {
        const root = document.querySelector("floatprompt-popover-content[data-floatprompt]") as HTMLElement
        const surface = getComputedStyle(root.querySelector(".floatprompt-surface") as Element).backgroundColor
        const band = (kind: string) => getComputedStyle(root.querySelector(`[data-kind="${kind}"]`) as Element, "::before").backgroundColor
        // The header's ground covers its own line too, which is never drawn, so nothing shows between it and the foot.
        const headerTop = getComputedStyle(root.querySelector('[data-kind="header"]') as Element, "::before").top
        return { surface, header: band("header"), foot: band("foot"), headerTop }
      })
      expect(grounds.header).toBe(grounds.surface)
      expect(grounds.foot).toBe(grounds.surface)
      expect(grounds.headerTop).toBe("-1px")
    }, theme)
  }
})

test("filter peeks 4px toward both edges, has 8px bottom padding, removes top border/padding below, and stays sticky under the header", async () => {
  await withPage(async (page) => {
    const WITH_FILTER = {
      ...TALL,
      top: [{ type: "filter", id: "search" }],
    }
    await page.evaluate(
      async ({ declaration, key }) => {
        for (const old of document.querySelectorAll("[data-floatprompt]")) old.remove()
        localStorage.setItem(key, "top-left")
        const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }; panel?: unknown }
        w.panel = w.FloatPrompt.floatPrompt("tall-filter", declaration, { theme: "dark" })
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      },
      { declaration: WITH_FILTER, key: KEY },
    )
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))

    const before = await page.evaluate(() => {
      const root = document.querySelector("floatprompt-popover-content[data-floatprompt]") as HTMLElement
      const surface = root.querySelector(".floatprompt-surface")!.getBoundingClientRect()
      const filterBand = root.querySelector<HTMLElement>("[data-filter-band]")!
      const filterRow = filterBand.querySelector<HTMLElement>(".floatprompt-filter")!
      const firstGroup = root.querySelector<HTMLElement>('.floatprompt-band[data-kind="group"]:not([hidden])')!
      const fbs = getComputedStyle(filterBand)
      const fgs = getComputedStyle(firstGroup)
      const fr = filterRow.getBoundingClientRect()
      const hr = root.querySelector<HTMLElement>('[data-kind="header"]')!.getBoundingClientRect()
      return {
        filterPadBottom: parseFloat(fbs.paddingBottom),
        firstGroupBorderTop: parseFloat(fgs.borderTopWidth),
        firstGroupPadTop: parseFloat(fgs.paddingTop),
        peekLeft: fr.left - surface.left,
        peekRight: surface.right - fr.right,
        filterWidth: fr.width,
        filterTop: filterBand.getBoundingClientRect().top,
        headerBottom: hr.bottom,
      }
    })
    expect(before.filterPadBottom).toBeCloseTo(8, 1)
    expect(before.firstGroupBorderTop).toBe(0)
    expect(before.firstGroupPadTop).toBe(0)
    expect(before.peekLeft).toBeCloseTo(8, 1)
    expect(before.peekRight).toBeCloseTo(8, 1)
    expect(before.filterWidth).toBeCloseTo(220, 1)
    expect(before.filterTop).toBeCloseTo(before.headerBottom, 1)

    // Scroll deep down: filter band stays sticky right under the header, and the active group heading pins right below filter.
    await page.evaluate(() => {
      const v = document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-viewport")
      if (v) v.scrollTop = 450
    })
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const after = await page.evaluate(() => {
      const root = document.querySelector("floatprompt-popover-content[data-floatprompt]") as HTMLElement
      const filterBand = root.querySelector<HTMLElement>("[data-filter-band]")!
      const spacingHead = [...root.querySelectorAll<HTMLElement>('.floatprompt-band[data-kind="group"] > .floatprompt-headrow')].find(
        (h) => h.querySelector(".floatprompt-headname")?.textContent?.trim() === "Spacing",
      )!
      return {
        filterTop: filterBand.getBoundingClientRect().top,
        filterBottom: filterBand.getBoundingClientRect().bottom,
        spacingTop: spacingHead.getBoundingClientRect().top,
      }
    })
    expect(after.filterTop).toBeCloseTo(before.filterTop, 1)
    expect(after.spacingTop).toBeGreaterThanOrEqual(after.filterBottom - 0.5)
  })
})
