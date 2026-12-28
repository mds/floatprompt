// Late targets and hot reload in a real headless browser: a bound value whose target appears after mount attaches when
// it appears, and when HMR rewrites styles under an open panel, code values re-read and matching stored values clear.

import { expect, test, type Page } from "@playwright/test"
import { frames, ORIGIN, withLocal } from "./local.ts"

const PAGE = "/test/browser/reload-page.html?float"

interface Panel {
  values: Record<string, unknown>
  element: HTMLElement
  storageKey: string
  store: { get: (id: string) => Record<string, unknown> }
  setValue: (id: string, value: unknown) => boolean
  floatData: () => { revision: number; values: Array<Record<string, unknown>>; setAsDefault: Array<{ values: Array<{ id: string; value: unknown }> }> }
  destroy: () => void
}
type Win = Window & { FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => Panel }; panel: Panel }

async function draw(page: Page, declaration: unknown) {
  await page.evaluate(async (declaration) => {
    const w = window as unknown as Win
    w.panel = w.FloatPrompt.floatPrompt("app", declaration)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  }, declaration)
}

/** Rewrites the app's stylesheet, as Vite's hot reload rewrites a <style>'s text, and waits for the panel's look. */
async function hotReload(page: Page, css: string) {
  await page.evaluate((css) => {
    const style = document.getElementById("app") as HTMLStyleElement
    style.textContent = css
  }, css)
  await frames(page)
}

/** One row's look: dimmed or not, its part enabled or not, its label a tooltip or the plain label. */
const row = (page: Page, id: string) =>
  page.evaluate((id) => {
    const part = document.querySelector(`[data-id="${id}"]`) as HTMLElement & { value?: unknown }
    const r = part.closest(".floatprompt-row") as HTMLElement
    return {
      dimmed: r.hasAttribute("data-dimmed"),
      disabled: part.hasAttribute("disabled"),
      tooltip: Boolean(r.querySelector("floatprompt-tooltip")),
      label: r.querySelector(".floatprompt-labeltext")?.textContent,
      shown: part.value,
    }
  }, id)

const LATE = {
  panel: "Later",
  controls: {
    pad: { type: "slider", label: "Padding", min: 0, max: 64, unit: "px", target: ".later", property: "padding", source: "src/later.css:3" },
    gap: { type: "slider", label: "Gap", value: 8, min: 0, max: 40, unit: "px", target: ".later", property: "gap" },
  },
  foot: { count: 0 },
}

test("a target that appears after the panel drew attaches when it appears: its code is read, its row comes back, and it's driven live", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await draw(page, LATE)
    // At first nothing matches: the rows are dimmed with the reason, and FloatData says why.
    expect(await row(page, "pad")).toMatchObject({ dimmed: true, disabled: true, tooltip: true, label: "Padding" })
    const before = await page.evaluate(() => (window as unknown as Win).panel.floatData())
    expect(before.values.find((v) => v.id === "pad")).toMatchObject({ error: 'Nothing on this page matches ".later".', code: 0 })

    await page.evaluate(() => {
      const later = document.createElement("div")
      later.className = "later"
      document.getElementById("app-root")?.append(later)
    })
    await frames(page)
    expect(await row(page, "pad")).toEqual({ dimmed: false, disabled: false, tooltip: false, label: "Padding", shown: 20 })
    expect(await row(page, "gap")).toMatchObject({ dimmed: false, disabled: false, tooltip: false, shown: 8 })
    const after = await page.evaluate(() => {
      const w = window as unknown as Win
      return { pad: w.panel.store.get("pad"), gap: w.panel.store.get("gap"), record: w.panel.floatData(), node: document.querySelector('script[data-floatowner="app"]')?.textContent ?? "" }
    })
    expect(after.pad).toMatchObject({ code: 20, page: 20, changed: false })
    expect(after.pad).not.toHaveProperty("error")
    expect(after.gap).toMatchObject({ code: 8, page: 8, changed: false })
    expect(after.record.revision).toBeGreaterThan(before.revision)
    expect(after.node).not.toContain("error")
    // The label is the plain label again, still naming its slider for screen readers and agents.
    const named = await page.locator('floatprompt-slider[data-id="pad"] [role="slider"]').getAttribute("aria-labelledby")
    expect(named && (await page.locator(`[id="${named.split(" ")[0]}"]`).textContent())).toBe("Padding")

    // Now it drives the element live, and a remounted element (hot reload replacing a component) gets the value too.
    const driven = await page.evaluate(async () => {
      const w = window as unknown as Win
      w.panel.setValue("pad", 30)
      w.panel.setValue("gap", 12)
      const first = (document.querySelector(".later") as HTMLElement).style.cssText
      document.querySelector(".later")?.remove()
      const again = document.createElement("div")
      again.className = "later"
      document.getElementById("app-root")?.append(again)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      return { first, again: again.style.cssText, computed: getComputedStyle(again).paddingTop }
    })
    expect(driven).toEqual({ first: "padding: 30px; gap: 12px;", again: "padding: 30px; gap: 12px;", computed: "30px" })
  })
})

const CARD = {
  panel: "Card",
  controls: {
    padding: { type: "slider", label: "Padding", min: 0, max: 64, unit: "px", target: ".card", property: "padding" },
    radius: { type: "slider", label: "Corner radius", min: 0, max: 32, unit: "px", target: ".card", property: "border-radius" },
  },
  foot: { count: 0 },
}

test("hot reload under an open panel: code values are read again, an unchanged value follows, and what now equals the code drops out", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await draw(page, CARD)
    const state = () =>
      page.evaluate(() => {
        const w = window as unknown as Win
        const card = document.querySelector(".card") as HTMLElement
        const stored = localStorage.getItem(w.panel.storageKey)
        return {
          padding: w.panel.store.get("padding"),
          radius: w.panel.store.get("radius"),
          inline: card.style.cssText,
          computed: getComputedStyle(card).paddingTop,
          stored: stored ? JSON.parse(stored) : null,
          record: w.panel.floatData(),
          count: w.panel.element.querySelector(".floatprompt-count")?.textContent,
          shown: (document.querySelector('[data-id="padding"]') as HTMLElement & { value: number }).value,
        }
      })

    // 1. Nobody changed the padding: the new code is the value, on the page and in the panel.
    await hotReload(page, ".card { padding: 32px; border-radius: 12px; } .later { padding: 20px; }")
    let s = await state()
    expect(s.padding).toMatchObject({ code: 32, page: 32, changed: false })
    expect(s).toMatchObject({ inline: "", computed: "32px", shown: 32, stored: null })

    // 2. The person sets the corner radius to 20; the agent writes 20 into the stylesheet and
    //    hot reload brings it in: it equals the code now, so it leaves the changed list and storage.
    await page.evaluate(() => (window as unknown as Win).panel.setValue("radius", 20))
    s = await state()
    expect(s.radius).toMatchObject({ code: 12, page: 20, changed: true })
    expect(s.stored.values).toEqual({ radius: { value: 20, setBy: "person" } })
    const revision = s.record.revision
    await hotReload(page, ".card { padding: 32px; border-radius: 20px; } .later { padding: 20px; }")
    s = await state()
    expect(s.radius).toMatchObject({ code: 20, page: 20, changed: false })
    expect(s.radius).not.toHaveProperty("setBy")
    expect(s.record.revision).toBeGreaterThan(revision)
    expect(s.stored).toBeNull()
    expect(s.inline).toBe("")
    expect(s.count).toBe("Matches code")

    // 3. An experiment that still differs stays as the person left it, over the new code.
    await page.evaluate(() => (window as unknown as Win).panel.setValue("padding", 40))
    await hotReload(page, ".card { padding: 30px; border-radius: 20px; } .later { padding: 20px; }")
    s = await state()
    expect(s.padding).toMatchObject({ code: 30, page: 40, changed: true, setBy: "person" })
    expect(s).toMatchObject({ inline: "padding: 40px;", computed: "40px", shown: 40 })
    expect(s.stored.values).toEqual({ padding: { value: 40, setBy: "person" } })
    const node = await page.evaluate(() => JSON.parse(document.querySelector('script[data-floatowner="app"]')?.textContent ?? "{}"))
    expect(node.values.find((v: { id: string }) => v.id === "padding")).toMatchObject({ code: 30, page: 40, changed: true })
  })
})

test("a stylesheet <link> swapped by hot reload is read once it loads", async () => {
  const page = `<!doctype html><html><head><link id="css" rel="stylesheet" href="/hot/a.css"></head><body><div class="card"></div>
<script src="/dist/floatprompt.global.js"></script></body></html>`
  await withLocal(
    async (open) => {
      const p = await open("/hot/page.html?float")
      await draw(p, { controls: { padding: { type: "slider", label: "Padding", min: 0, max: 64, unit: "px", target: ".card", property: "padding" } } })
      expect(await p.evaluate(() => (window as unknown as Win).panel.store.get("padding").code)).toBe(10)
      await p.evaluate(() => {
        const old = document.getElementById("css") as HTMLLinkElement
        const next = document.createElement("link")
        next.rel = "stylesheet"
        next.href = "/hot/b.css"
        old.after(next)
        next.addEventListener("load", () => old.remove())
      })
      await expect.poll(() => p.evaluate(() => (window as unknown as Win).panel.store.get("padding").code)).toBe(14)
    },
    {
      [`${ORIGIN}/hot/page.html`]: { body: page },
      [`${ORIGIN}/hot/a.css`]: { body: ".card { padding: 10px; }", type: "text/css" },
      [`${ORIGIN}/hot/b.css`]: { body: ".card { padding: 14px; }", type: "text/css" },
    },
  )
})

test("once the panel goes, the page is watched no more", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await draw(page, LATE)
    const result = await page.evaluate(async () => {
      const w = window as unknown as Win
      const panel = w.panel
      panel.destroy()
      const later = document.createElement("div")
      later.className = "later"
      document.getElementById("app-root")?.append(later)
      ;(document.getElementById("app") as HTMLStyleElement).textContent = ".later { padding: 2px; }"
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      return { inline: later.style.cssText, roots: document.querySelectorAll("[data-floatprompt]").length, nodes: document.querySelectorAll("script[data-floatdata]").length }
    })
    expect(result).toEqual({ inline: "", roots: 0, nodes: 0 })
  })
})

test("docked panel keeps its room beside the page through :root token reads and hide toggles, then gives it back", async () => {
  const page = `<!doctype html><html><head><style>:root { --card-pad: 16px; } .card { padding: var(--card-pad); }</style></head><body><div class="card"></div>
<script src="/dist/floatprompt.global.js"></script></body></html>`
  await withLocal(
    async (open) => {
      const p = await open("/dock-root/page.html?float")
      await p.evaluate(() => {
        localStorage.setItem("floatprompt:dock", JSON.stringify({ side: "left", float: { left: 16, top: 16, height: 320 } }))
      })
      await draw(p, {
        header: true,
        foot: { count: 0 },
        controls: { pad: { type: "slider", label: "Padding", min: 0, max: 64, unit: "px", target: ":root", property: "--card-pad" } },
      })
      await p.evaluate(() => (window as unknown as Win).panel.setValue("pad", 32))
      // Wait for dock restore + force a stylesheet re-read (which runs PageWriter.withoutElements on :root).
      await expect.poll(() => p.evaluate(() => document.querySelector("[data-floatprompt=launcher]")?.getAttribute("data-dock"))).toBe("left")
      await p.evaluate(async () => {
        const s = document.createElement("style")
        s.textContent = ".card { color: #111; }"
        document.head.append(s)
        await new Promise((r) => setTimeout(r, 120))
      })
      const afterReread = await p.evaluate(() => ({
        dock: document.querySelector("[data-floatprompt=launcher]")?.getAttribute("data-dock"),
        padL: parseFloat(getComputedStyle(document.documentElement).paddingLeft),
        token: document.documentElement.style.getPropertyValue("--card-pad").trim(),
      }))
      expect(afterReread.dock).toBe("left")
      expect(afterReread.padL).toBe(236)
      expect(afterReread.token).toBe("32px")
      // Hiding style edits must lift --card-pad without moving the page.
      await p.locator('[data-kind="foot"] button.floatprompt-eyebtn').click()
      const afterHide = await p.evaluate(() => ({
        padL: parseFloat(getComputedStyle(document.documentElement).paddingLeft),
        token: document.documentElement.style.getPropertyValue("--card-pad").trim(),
      }))
      expect(afterHide.padL).toBe(236)
      expect(afterHide.token).toBe("")
      const gone = await p.evaluate(() => {
        ;(window as unknown as Win).panel.destroy()
        return { padL: getComputedStyle(document.documentElement).paddingLeft, style: document.documentElement.getAttribute("style") || null }
      })
      expect(gone).toEqual({ padL: "0px", style: null })
    },
    { [`${ORIGIN}/dock-root/page.html`]: { body: page } },
  )
})
