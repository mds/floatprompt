// Page-client indicator seam in a real headless browser: a panel with a header takes over the client's corner ghost in
// either load order, follows connection states, renders ghost-only when hidden, and restores the client's own ghost on
// destroy. Uses a stub implementing the page-bridge indicator contract. Every browser closes in a finally block.

import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { chromium, expect, test, type Browser, type Page } from "@playwright/test"
import { emulatePlatform } from "./local.ts"

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const DECLARATION = JSON.parse(readFileSync(at("../fixtures/lab/simple-1-connected.json"), "utf8")) as Record<string, unknown>
delete DECLARATION.status

/** Puts a stand-in page client on the page: its own chip (a [data-client-chip] element) until an indicator takes over. */
function installClient(page: Page, initialState = "missing") {
  return page.evaluate((start) => {
    const w = window as unknown as Record<string, unknown> & { __floatpromptIndicator?: { set: (s: string) => void } }
    let delegate: { set: (s: string) => void } | null = null
    let state = start
    const mountChip = () => {
      if (document.querySelector("[data-client-chip]")) return
      const chip = document.createElement("i")
      chip.hidden = true
      chip.setAttribute("data-client-chip", "")
      document.body.append(chip)
    }
    const unmountChip = () => document.querySelector("[data-client-chip]")?.remove()
    const pre = w.__floatpromptIndicator
    if (pre && typeof pre.set === "function") delegate = pre
    if (delegate) delegate.set(state)
    else mountChip()
    w.FloatPromptPageBridge = {
      attachIndicator(next: { set: (s: string) => void }) {
        delegate = next
        unmountChip()
        next.set(state)
        let released = false
        return () => {
          if (released) return
          released = true
          if (delegate !== next) return
          delegate = null
          mountChip()
        }
      },
      get state() {
        return state
      },
    }
    w.say = (next: string) => {
      state = next
      delegate?.set(next)
    }
  }, initialState)
}

const drawPanel = (page: Page, options: Record<string, unknown> = {}) =>
  page.evaluate(
    ({ declaration, options }) => {
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }; panel?: unknown }
      w.panel = w.FloatPrompt.floatPrompt("seam", declaration, { theme: "dark", ...options })
    },
    { declaration: DECLARATION, options },
  )

const say = (page: Page, state: string) => page.evaluate((s) => (window as unknown as { say: (s: string) => void }).say(s), state)

/** The client's chip, and what the header shows. */
const header = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector<HTMLElement>("[data-floatprompt][data-status]")
    const shown = (sel: string) => {
      const el = root?.querySelector<HTMLElement>(sel)
      return !!el && !el.closest("[hidden]")
    }
    return {
      chip: document.querySelectorAll("[data-client-chip]").length,
      status: root?.dataset.status ?? null,
      // No status pill: FloatPrompt's state is the ghost's own, and its name says it (header.md, "The ghost").
      pill: Boolean(root?.querySelector('[data-pill="status"]')),
      getApp: shown('[data-pill="getapp"]'),
      word: document.querySelector("floatprompt-move .floatprompt-ghost, [data-floatprompt] .floatprompt-ghost")?.getAttribute("aria-label") ?? null,
      left: typeof (window as unknown as { __floatpromptIndicator?: unknown }).__floatpromptIndicator,
    }
  })

async function withPage(fn: (page: Page, errors: string[]) => Promise<void>): Promise<void> {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
    await emulatePlatform(page, "macOS")
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text())
    })
    await page.goto(`file://${at("page.html")}`)
    await fn(page, errors)
  } finally {
    await browser?.close()
  }
}

for (const order of ["the client first", "the panel first"] as const) {
  test(`${order}: one ghost, zero Get the app flash during handshake, and the client's chip comes back`, async () => {
    await withPage(async (page, errors) => {
      await page.evaluate(() => localStorage.removeItem("floatprompt:app-seen"))
      if (order === "the client first") {
        await installClient(page, "missing")
        expect((await header(page)).chip).toBe(1)
        await drawPanel(page)
      } else {
        await drawPanel(page)
        // Before the client says anything, the panel can't know the app's state: the ghost alone, never Get the app.
        expect(await header(page)).toMatchObject({ left: "object", status: "hidden", pill: false, getApp: false, word: "FloatPrompt" })
        await installClient(page, "missing")
      }
      // During the startup handshake grace window, an initial `missing` never flashes Get the app.
      expect(await header(page)).toMatchObject({ chip: 0, status: "hidden", pill: false, getApp: false })
      await say(page, "connected")
      expect(await header(page)).toMatchObject({ status: "connected", pill: false, getApp: false, word: "FloatPrompt: Connected" })
      expect(await page.evaluate(() => localStorage.getItem("floatprompt:app-seen"))).toBe("1")
      await say(page, "recording")
      expect(await header(page)).toMatchObject({ status: "recording", pill: false, word: "FloatPrompt: Recording" })
      await say(page, "hidden")
      expect(await header(page)).toMatchObject({ status: "hidden", pill: false, getApp: false })
      // Once the app has been seen, disconnecting (`off`) never shows Get the app.
      await say(page, "off")
      expect(await header(page)).toMatchObject({ status: "hidden", pill: false, getApp: false })
      await page.evaluate(() => (window as unknown as { panel: { destroy: () => void } }).panel.destroy())
      expect(await header(page)).toMatchObject({ chip: 1, left: "undefined" })
      expect(errors).toEqual([])
    })
  })
}

test("Get the app appears after the handshake grace only on a fresh browser where the app is not installed", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => localStorage.removeItem("floatprompt:app-seen"))
    await drawPanel(page)
    await installClient(page, "missing")
    // Quiet during the local WebSocket handshake window.
    expect(await header(page)).toMatchObject({ status: "hidden", getApp: false })
    // Appears cleanly once the grace window elapses with no connection.
    await expect.poll(async () => (await header(page)).getApp, { timeout: 2500 }).toBe(true)
    expect(await header(page)).toMatchObject({ status: "missing", getApp: true })
    expect(errors).toEqual([])
  })
})

test("when the app was seen before (installed), reloading with off or missing never shows Get the app", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => localStorage.setItem("floatprompt:app-seen", "1"))
    await drawPanel(page)
    await installClient(page, "off")
    expect(await header(page)).toMatchObject({ status: "hidden", getApp: false })
    await say(page, "missing")
    await page.waitForTimeout(950)
    expect(await header(page)).toMatchObject({ status: "hidden", getApp: false })
    // Explicit preview (`floatprompt: false` / explicit `status`) still shows Get the app immediately.
    await page.evaluate(() => (window as unknown as { panel: { destroy: () => void } }).panel.destroy())
    await drawPanel(page, { status: "off", floatprompt: false })
    expect(await header(page)).toMatchObject({ status: "off", getApp: true })
    expect(errors).toEqual([])
  })
})

test("a panel given a status, or floatprompt: false, leaves the client's chip alone", async () => {
  await withPage(async (page, errors) => {
    await installClient(page)
    await drawPanel(page, { status: "connected" })
    await say(page, "off")
    expect(await header(page)).toMatchObject({ chip: 1, status: "connected" })
    await page.evaluate(() => (window as unknown as { panel: { destroy: () => void } }).panel.destroy())
    await drawPanel(page, { floatprompt: false })
    expect(await header(page)).toMatchObject({ chip: 1, status: "off" })
    expect(errors).toEqual([])
  })
})

test("identify seam: dynamically enriches picked elements with component name and file:line source in either load order", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => {
      const card = document.createElement("div")
      card.className = "pricing-card"
      card.style.padding = "16px"
      card.style.borderRadius = "8px"
      card.textContent = "Pro plan"
      document.body.append(card)

      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }
        panel?: unknown
      }
      w.panel = w.FloatPrompt.floatPrompt(
        "identify",
        { panel: "Page", header: true, pick: true, controls: { pad: { type: "slider", label: "Pad", min: 0, max: 40, value: 12 } } },
        { theme: "dark" },
      )
    })

    // Install FloatPromptPageBridge AFTER FloatPrompt already booted (tests dynamic lookup at pick time).
    await installClient(page)
    await page.evaluate(() => {
      const w = window as unknown as {
        FloatPromptPageBridge: { identify?: (el: Element) => { component?: string; source?: string } | null }
      }
      w.FloatPromptPageBridge.identify = (el) =>
        el.classList.contains("pricing-card")
          ? { component: "PricingCard", source: "src/components/PricingCard.tsx:14" }
          : null
    })

    // Turn on Edit mode and click the pricing card.
    await page.locator('floatprompt-toggle[data-mode="target"] button').click()
    await page.locator(".pricing-card").click()

    const info = await page.evaluate(() => {
      const w = window as unknown as {
        FloatPrompt: { copyValuesText: (d: unknown) => string }
        panel: {
          setValue: (id: string, v: unknown) => boolean
          floatData: () => { values: Array<{ id: string; group?: string; source?: string }> }
          element: HTMLElement
        }
      }
      w.panel.setValue("padding", 24)
      const data = w.panel.floatData()
      const pad = data.values.find((v) => v.id === "padding")
      const heading = w.panel.element.querySelector("[data-element] .floatprompt-headname")?.textContent?.trim()
      return { heading, group: pad?.group, source: pad?.source, copy: w.FloatPrompt.copyValuesText(data) }
    })

    expect(info.heading).toBe("PricingCard (div.pricing-card)")
    expect(info.group).toContain("PricingCard (div.pricing-card)")
    expect(info.source).toBe("src/components/PricingCard.tsx:14")
    expect(info.copy).toContain("src/components/PricingCard.tsx:14")
    expect(errors).toEqual([])
  })
})
