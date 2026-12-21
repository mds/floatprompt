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

test("live voice dial bridge activates an undeclared element in the panel, slides real sliders, undoes, exports diff, and resets cleanly", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ".voice-card { padding: 16px; font-size: 16px; border-radius: 8px; }"
      document.head.append(style)
      const card = document.createElement("div")
      card.className = "voice-card"
      card.textContent = "Voice dial card"
      document.body.append(card)

      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => { setOpen: (o: boolean) => void; destroy: () => void; open: boolean; element: HTMLElement } }
        panel: { setOpen: (o: boolean) => void; destroy: () => void; open: boolean; element: HTMLElement }
      }
      w.panel = w.FloatPrompt.floatPrompt(
        "voice-bridge",
        { panel: "FloatPrompt", header: true, pick: true, controls: {} },
        { theme: "dark" },
      )
      // Collapse panel to verify voice pick wakes it up.
      w.panel.setOpen(false)
    })

    const result = await page.evaluate(async () => {
      const card = document.querySelector(".voice-card") as HTMLElement
      const bridge = (window as unknown as {
        __floatpromptPanelBridge?: {
          pick: (el: Element, opts?: { openPanel?: boolean }) => { ok: boolean; selector?: string; title?: string }
          nudge: (spec: { property: string; delta?: number; unit?: string; value?: number | string }) => { handled: boolean; ok: boolean; value?: string; changesCount?: number }
          undo: () => { ok: boolean; changesCount: number }
          reset: () => { ok: boolean; changesCount: number }
          setOpen: (open: boolean) => boolean
          snapshot: () => { open: boolean; picking: boolean; pickedSelector?: string; changesCount: number; controls: Array<{ id: string; page: string }>; edited: Array<{ scope: string; id: string; page: string }> }
          diff: () => { selector?: string; changes: Array<{ prop: string; cssProp: string; before: string; after: string }> }
        }
        panel: { open: boolean; destroy: () => void; element: HTMLElement }
      }).__floatpromptPanelBridge!

      const picked = bridge.pick(card)
      const panelOpenAfterPick = (window as unknown as { panel: { open: boolean } }).panel.open
      const hasPadSlider = Boolean((window as unknown as { panel: { element: HTMLElement } }).panel.element.querySelector('floatprompt-slider[data-id="padding"]'))

      const n1 = bridge.nudge({ property: "padding", delta: 8, unit: "px" })
      // Wait a microtask so history seals step 1 cleanly before step 2.
      await Promise.resolve()
      const n2 = bridge.nudge({ property: "fontSize", delta: 4, unit: "px" })
      await Promise.resolve()
      const fallback = bridge.nudge({ property: "translateX", delta: 12, unit: "px" })

      const padAfter = getComputedStyle(card).paddingTop
      const fontAfter = getComputedStyle(card).fontSize
      const exported = bridge.diff()
      const snap = bridge.snapshot()

      // Collapsing stays collapsed during implicit pick (`openPanel: false`).
      bridge.setOpen(false)
      bridge.pick(card, { openPanel: false })
      const stayedCollapsed = !(window as unknown as { panel: { open: boolean } }).panel.open
      bridge.setOpen(true)

      const u1 = bridge.undo()
      const fontAfterUndo = getComputedStyle(card).fontSize
      const padAfterUndo = getComputedStyle(card).paddingTop

      // Exiting target mode via setPicking(false) deselects the picked element and removes its selection overlay while keeping edits.
      ;(bridge as unknown as { setPicking: (on: boolean) => boolean }).setPicking(false)
      const snapAfterExitTarget = bridge.snapshot()
      const selectionOverlayAfterExit = document.querySelectorAll('[data-floatprompt="selection"]').length
      const padAfterExitTarget = getComputedStyle(card).paddingTop
      bridge.pick(card)

      const rst = bridge.reset()
      const padAfterReset = getComputedStyle(card).paddingTop

      ;(window as unknown as { panel: { destroy: () => void } }).panel.destroy()
      const bridgeAfterDestroy = typeof (window as unknown as { __floatpromptPanelBridge?: unknown }).__floatpromptPanelBridge

      return {
        picked,
        panelOpenAfterPick,
        hasPadSlider,
        n1,
        n2,
        fallback,
        padAfter,
        fontAfter,
        exported,
        snap,
        stayedCollapsed,
        u1,
        fontAfterUndo,
        padAfterUndo,
        snapAfterExitTarget,
        selectionOverlayAfterExit,
        padAfterExitTarget,
        rst,
        padAfterReset,
        bridgeAfterDestroy,
      }
    })

    expect(result.picked.ok).toBe(true)
    expect(result.panelOpenAfterPick).toBe(true)
    expect(result.hasPadSlider).toBe(true)
    expect(result.n1).toMatchObject({ handled: true, ok: true, value: "24px" })
    expect(result.n2).toMatchObject({ handled: true, ok: true, value: "20px" })
    expect(result.fallback.handled).toBe(false)
    expect(result.padAfter).toBe("24px")
    expect(result.fontAfter).toBe("20px")
    expect(result.snap.open).toBe(true)
    expect(result.snap.controls.some((c) => c.id === "padding" && c.page === "24px")).toBe(true)
    expect(result.snap.edited.some((e) => e.id === "font-size" && e.page === "20px")).toBe(true)
    expect(result.stayedCollapsed).toBe(true)
    expect(result.exported.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ prop: "padding", before: "16px", after: "24px" }),
        expect.objectContaining({ prop: "fontSize", before: "16px", after: "20px" }),
      ]),
    )
    expect(result.u1.ok).toBe(true)
    expect(result.fontAfterUndo).toBe("16px")
    expect(result.padAfterUndo).toBe("24px")
    expect(result.snapAfterExitTarget.picking).toBe(false)
    expect(result.snapAfterExitTarget.pickedSelector).toBeUndefined()
    expect(result.selectionOverlayAfterExit).toBe(0)
    expect(result.padAfterExitTarget).toBe("24px")
    expect(result.rst.ok).toBe(true)
    expect(result.padAfterReset).toBe("16px")
    expect(result.bridgeAfterDestroy).toBe("undefined")
    expect(errors).toEqual([])
  })
})

test("panel bridge setControl drives colors, text, switches, choices, and custom declared controls safely", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ".color-card { background-color: rgb(30, 41, 59); color: rgb(255, 255, 255); padding: 16px; }"
      document.head.append(style)
      const card = document.createElement("div")
      card.className = "color-card"
      card.textContent = "Original copy"
      document.body.append(card)

      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => { destroy: () => void } }
        panel?: { destroy: () => void }
      }
      w.panel = w.FloatPrompt.floatPrompt(
        "set-control-bridge",
        {
          panel: "FloatPrompt",
          header: true,
          pick: true,
          controls: {
            glow: { type: "slider", label: "Glow", min: 0, max: 60, unit: "px", value: 12 },
            showBadge: { type: "switch", label: "Show Badge", value: false },
            tone: { type: "choice", label: "Tone", options: ["calm", "bold", "vivid"], value: "calm" },
          },
        },
        { theme: "dark" },
      )
    })

    const result = await page.evaluate(async () => {
      const card = document.querySelector(".color-card") as HTMLElement
      const bridge = (window as unknown as {
        __floatpromptPanelBridge?: {
          pick: (el: Element, opts?: { openPanel?: boolean }) => { ok: boolean }
          setControl: (id: string, value: string | number | boolean) => { handled: boolean; ok: boolean; value?: string; error?: string; changesCount?: number }
          undo: () => { ok: boolean; changesCount: number }
          snapshot: () => { controls: Array<{ id: string; type: string; page: string }> }
        }
        panel: { destroy: () => void; values: Record<string, unknown> }
      }).__floatpromptPanelBridge!

      // Drive declared custom controls directly before picking any element.
      const sliderRes = bridge.setControl("glow", 32)
      const switchOnRes = bridge.setControl("showBadge", true)
      const choiceRes = bridge.setControl("tone", "bold")

      // Pick the card and drive color + text controls, plus a declared switch while picked.
      bridge.pick(card)
      const bgRes = bridge.setControl("background-color", "#22c55e")
      await Promise.resolve()
      const textRes = bridge.setControl("text", "Updated voice copy")
      await Promise.resolve()
      const switchOffRes = bridge.setControl("showBadge", "off")

      const bgAfter = getComputedStyle(card).backgroundColor
      const textAfter = card.textContent

      // Unsafe / invalid payloads must be rejected cleanly.
      const badColor = bridge.setControl("background-color", "red; background: url(https://evil.test/x.png)")
      const unknownControl = bridge.setControl("doesNotExist", 42)
      const badSwitch = bridge.setControl("showBadge", "maybe")

      // Undo reverts the last picked-element edit (text) cleanly.
      const undoSwitch = bridge.undo()
      const undoRes = bridge.undo()
      const textAfterUndo = card.textContent
      const panelValues = { ...(window as unknown as { panel: { values: Record<string, unknown> } }).panel.values }

      ;(window as unknown as { panel: { destroy: () => void } }).panel.destroy()
      return {
        sliderRes,
        switchOnRes,
        choiceRes,
        bgRes,
        textRes,
        switchOffRes,
        bgAfter,
        textAfter,
        badColor,
        unknownControl,
        badSwitch,
        undoSwitch,
        undoRes,
        textAfterUndo,
        panelValues,
      }
    })

    expect(result.sliderRes).toMatchObject({ handled: true, ok: true, value: "32px" })
    expect(result.switchOnRes).toMatchObject({ handled: true, ok: true, value: "true" })
    expect(result.choiceRes).toMatchObject({ handled: true, ok: true, value: "bold" })
    expect(result.bgRes).toMatchObject({ handled: true, ok: true })
    expect(result.bgAfter).toBe("rgb(34, 197, 94)")
    expect(result.textRes).toMatchObject({ handled: true, ok: true, value: "Updated voice copy" })
    expect(result.textAfter).toBe("Updated voice copy")
    expect(result.switchOffRes).toMatchObject({ handled: true, ok: true, value: "false" })
    expect(result.badColor).toMatchObject({ handled: true, ok: false })
    expect(result.unknownControl).toMatchObject({ handled: false, ok: false })
    expect(result.badSwitch).toMatchObject({ handled: true, ok: false })
    expect(result.undoRes.ok).toBe(true)
    expect(result.textAfterUndo).toBe("Original copy")
    expect(errors).toEqual([])
  })
})

test("panel bridge addControl dynamically injects real FloatPrompt controls and adjusts them live", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ".cta-btn { border: 1px solid rgb(59, 130, 246); background-color: rgb(15, 23, 42); color: #fff; padding: 12px 20px; }"
      document.head.append(style)
      const btn = document.createElement("button")
      btn.className = "cta-btn"
      btn.textContent = "Launch"
      document.body.append(btn)

      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => { setOpen: (o: boolean) => void; destroy: () => void; open: boolean; element: HTMLElement } }
        panel?: { setOpen: (o: boolean) => void; destroy: () => void; open: boolean; element: HTMLElement }
      }
      w.panel = w.FloatPrompt.floatPrompt(
        "add-control-bridge",
        { panel: "FloatPrompt", header: true, pick: true, controls: {} },
        { theme: "dark" },
      )
      w.panel.setOpen(false)
    })

    const result = await page.evaluate(async () => {
      const btn = document.querySelector(".cta-btn") as HTMLElement
      const bridge = (window as unknown as {
        __floatpromptPanelBridge?: {
          addControl: (spec: Record<string, unknown>) => { handled: boolean; ok: boolean; id?: string; value?: string; error?: string; changesCount?: number }
          setControl: (id: string, value: string | number | boolean) => { handled: boolean; ok: boolean; value?: string }
          snapshot: () => {
            open: boolean
            groups?: string[]
            controls: Array<{ id: string; type: string; page: string; code: string; changed: boolean; min?: number; max?: number; options?: string[]; declared?: boolean }>
          }
        }
        panel: { open: boolean; destroy: () => void; element: HTMLElement }
      }).__floatpromptPanelBridge!

      const addSlider = bridge.addControl({
        id: "ctaBorderWidth",
        label: "CTA Border",
        type: "slider",
        selector: ".cta-btn",
        property: "border-width",
        min: 0,
        max: 16,
        unit: "px",
        value: 4,
      })
      const panelOpened = (window as unknown as { panel: { open: boolean } }).panel.open
      const sliderRowMounted = Boolean((window as unknown as { panel: { element: HTMLElement } }).panel.element.querySelector('floatprompt-slider[data-id="ctaBorderWidth"]'))
      const borderAfterAdd = getComputedStyle(btn).borderTopWidth

      const dialSlider = bridge.setControl("ctaBorderWidth", 8)
      const borderAfterDial = getComputedStyle(btn).borderTopWidth

      // Idempotent re-add updates value instead of duplicating row.
      const reAdd = bridge.addControl({
        id: "ctaBorderWidth",
        type: "slider",
        selector: ".cta-btn",
        property: "border-width",
        value: 6,
      })
      const borderAfterReAdd = getComputedStyle(btn).borderTopWidth
      const sliderRowCount = (window as unknown as { panel: { element: HTMLElement } }).panel.element.querySelectorAll('floatprompt-slider[data-id="ctaBorderWidth"]').length

      const addColor = bridge.addControl({
        id: "ctaBg",
        label: "CTA Fill",
        type: "color",
        selector: ".cta-btn",
        property: "background-color",
        value: "#22c55e",
      })
      const bgAfterAdd = getComputedStyle(btn).backgroundColor

      const addChoice = bridge.addControl({
        id: "accentMode",
        label: "Accent Mode",
        type: "choice",
        options: ["calm", "bold"],
        value: "bold",
      })
      const addSelect = bridge.addControl({
        id: "fontChoice",
        label: "Font",
        type: "select",
        options: ["Inter", "Geist", "Satoshi", "Newsreader", "Mono", "Display", "System"],
        value: "Geist",
      })
      const addSwitch = bridge.addControl({
        id: "showBanner",
        label: "Show Banner",
        type: "switch",
        value: true,
      })

      const badProp = bridge.addControl({ id: "evil", type: "slider", selector: ".cta-btn", property: "background; evil: 1", value: 10 })
      const badType = bridge.addControl({ id: "bad", type: "script", value: "alert(1)" })
      const badChoice = bridge.addControl({ id: "oneOpt", type: "choice", options: ["onlyOne"] })
      const dupBuiltin = bridge.addControl({ id: "grid", label: "Grid", type: "switch", value: true })

      const snap = bridge.snapshot()
      // Picking an element still keeps declared controls visible in snapshot().
      ;(bridge as unknown as { pick: (el: Element) => void }).pick(btn)
      const pickedSnap = bridge.snapshot()
      ;(window as unknown as { panel: { destroy: () => void } }).panel.destroy()

      return {
        addSlider,
        panelOpened,
        sliderRowMounted,
        borderAfterAdd,
        dialSlider,
        borderAfterDial,
        reAdd,
        borderAfterReAdd,
        sliderRowCount,
        addColor,
        bgAfterAdd,
        addChoice,
        addSelect,
        addSwitch,
        badProp,
        badType,
        badChoice,
        dupBuiltin,
        snap,
        pickedSnap,
      }
    })

    expect(result.addSlider).toMatchObject({ handled: true, ok: true, id: "ctaBorderWidth", value: "4px" })
    expect(result.panelOpened).toBe(true)
    expect(result.sliderRowMounted).toBe(true)
    expect(result.borderAfterAdd).toBe("4px")
    expect(result.dialSlider).toMatchObject({ handled: true, ok: true, value: "8px" })
    expect(result.borderAfterDial).toBe("8px")
    expect(result.reAdd).toMatchObject({ handled: true, ok: true, id: "ctaBorderWidth", value: "6px" })
    expect(result.borderAfterReAdd).toBe("6px")
    expect(result.sliderRowCount).toBe(1)
    expect(result.addColor).toMatchObject({ handled: true, ok: true, id: "ctaBg" })
    expect(result.bgAfterAdd).toBe("rgb(34, 197, 94)")
    expect(result.addChoice).toMatchObject({ handled: true, ok: true, id: "accentMode", value: "bold" })
    expect(result.addSelect).toMatchObject({ handled: true, ok: true, id: "fontChoice", value: "Geist" })
    expect(result.addSwitch).toMatchObject({ handled: true, ok: true, id: "showBanner", value: "true" })
    expect(result.badProp).toMatchObject({ ok: false })
    expect(result.badType).toMatchObject({ ok: false })
    expect(result.badChoice).toMatchObject({ ok: false })
    expect(result.dupBuiltin).toMatchObject({ ok: false })
    // Auto-grouping (Stroke, Fill, Controls) + canonical option resolution (2 short -> tabs, 7+ -> select) + bounds/options in snapshot.
    expect(result.snap.groups).toEqual(expect.arrayContaining(["Stroke", "Fill", "Controls"]))
    expect(result.snap.controls.some((c) => c.id === "ctaBorderWidth" && c.page === "6px" && c.code === "1px" && c.changed && c.min === 0 && c.max === 16)).toBe(true)
    expect(result.snap.controls.some((c) => c.id === "accentMode" && c.type === "tabs" && c.page === "bold" && Array.isArray((c as { options?: string[] }).options))).toBe(true)
    expect(result.snap.controls.some((c) => c.id === "fontChoice" && c.type === "select" && c.page === "Geist")).toBe(true)
    expect(result.snap.controls.some((c) => c.id === "showBanner" && c.page === "true")).toBe(true)
    // Declared custom controls stay visible in snapshot even when a DOM element is picked.
    expect(result.pickedSnap.controls.some((c) => c.id === "showBanner" && (c as { declared?: boolean }).declared === true)).toBe(true)
    expect(errors).toEqual([])
  })
})

test("panelBridge snapshot stays read-only for comment drafts, cancels stale unpick frames, and resets/undoes cleanly", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => {
      localStorage.clear()
      const btn = document.createElement("button")
      btn.className = "round1-btn"
      btn.textContent = "Inspect me"
      btn.style.cssText = "padding: 12px; background: #1d4ed8; color: #ffffff; border-radius: 8px; margin: 120px 0 0 360px;"
      document.body.prepend(btn)

      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => unknown }
        panelA?: unknown
      }
      w.panelA = w.FloatPrompt.floatPrompt(
        "round1-a",
        {
          panel: "Round1",
          header: true,
          pick: true,
          top: [{ id: "density", type: "tabs", label: "Density", options: ["tight", "loose"], value: "tight" }],
          groups: [
            {
              label: "Custom",
              open: true,
              controls: {
                padding: { type: "switch", label: "Use Padding", value: true },
              },
            },
          ],
          foot: { count: 0 },
        },
        { status: "connected" },
      )
    })

    // 2. Open comment draft textarea with real clicks, then call bridge.snapshot(): draft must stay open in DOM.
    await page.locator('[data-floatprompt] floatprompt-toggle[data-mode="comment"] button').click()
    await page.locator(".round1-btn").click()
    const commentField = page.locator('[data-floatprompt="comments"] textarea')
    await expect(commentField).toBeVisible()
    await commentField.fill("Draft in progress")
    const draftStillConnected = await page.evaluate(() => {
      const bridge = (window as unknown as { __floatpromptPanelBridge?: { snapshot: () => unknown } }).__floatpromptPanelBridge!
      bridge.snapshot()
      const field = document.querySelector<HTMLTextAreaElement>('[data-floatprompt="comments"] textarea')
      return Boolean(field && field.isConnected && field.value === "Draft in progress")
    })
    expect(draftStillConnected).toBe(true)
    await page.keyboard.press("Escape")
    await page.locator('[data-floatprompt] floatprompt-toggle[data-mode="comment"] button').click()

    const result = await page.evaluate(async () => {
      const btn = document.querySelector(".round1-btn") as HTMLElement
      const api = (window as unknown as {
        FloatPrompt: {
          floatPrompt: (n: string, d: unknown, o?: unknown) => {
            values: Record<string, unknown>
            records: Array<{ id: string; page: unknown }>
            setValue: (id: string, value: unknown) => boolean
            destroy: () => void
          }
        }
      }).FloatPrompt
      const panelA = (window as unknown as { panelA: { values: Record<string, unknown>; destroy: () => void } }).panelA

      type Bridge = {
        pick: (el: Element) => { ok: boolean; selector?: string }
        setPicking: (on: boolean) => boolean
        setControl: (id: string, value: unknown) => { ok: boolean }
        addControl: (spec: Record<string, unknown>) => { ok: boolean; value?: string }
        undo: () => { ok: boolean; changesCount: number }
        reset: () => { ok: boolean; changesCount: number }
        snapshot: () => {
          pickedSelector?: string
          changesCount: number
          controls: Array<{ id: string; options?: string[]; page: string; code: string }>
        }
        subscribe: (fn: (snap: { changesCount: number }) => void) => () => void
        currentElement: () => Element | null
      }
      const bridge = (window as unknown as { __floatpromptPanelBridge?: Bridge }).__floatpromptPanelBridge!
      const pushedCounts: number[] = []
      const unsub = bridge.subscribe((s) => pushedCounts.push(s.changesCount))

      // 1. indexControlSpecs walks `top` so options appear in snapshot().
      const initialSnap = bridge.snapshot()
      const densityControl = initialSnap.controls.find((c) => c.id === "density")

      // 3. setPicking(false) followed in same tick by bridge.pick(btn) must survive next animation frames.
      bridge.setPicking(true)
      bridge.pick(btn)
      bridge.setPicking(false)
      const repick = bridge.pick(btn)
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
      const survivedUnpickFrame = bridge.currentElement() === btn

      // 4. SharedHost rebuild while element with colliding `padding` (number) is picked must NOT corrupt boolean `padding`.
      const panelB = api.floatPrompt(
        "round1-b",
        {
          panel: "Sibling",
          header: true,
          controls: { siblingFlag: { type: "switch", label: "Sibling", value: false } },
          foot: { count: 0 },
        },
        { status: "connected" },
      )
      const declaredPaddingAfterRebuild = panelA.values.padding
      panelB.destroy()

      // 5. panelBridge.reset() when no element is picked resets declared edits and pushes snapshot.
      const bridgeNow = (window as unknown as { __floatpromptPanelBridge?: Bridge }).__floatpromptPanelBridge!
      const unsubNow = bridgeNow.subscribe((s) => pushedCounts.push(s.changesCount))
      bridgeNow.setControl("density", "loose")
      await new Promise((res) => setTimeout(res, 75))
      const countBeforeReset = bridgeNow.snapshot().changesCount
      const resetRes = bridgeNow.reset()
      await new Promise((res) => setTimeout(res, 75))
      const countAfterReset = bridgeNow.snapshot().changesCount

      // 6. panelBridge.undo() pushes updated state to subscribers.
      bridgeNow.setControl("density", "loose")
      await new Promise((res) => setTimeout(res, 75))
      const pushesBeforeUndo = pushedCounts.length
      const undoRes = bridgeNow.undo()
      await new Promise((res) => setTimeout(res, 75))
      const pushesAfterUndo = pushedCounts.length

      // 7. addControl reads clean page code under active FloatPrompt overrides (withoutAll).
      bridgeNow.pick(btn)
      bridgeNow.setControl("border-radius", 40)
      const addedRadius = bridgeNow.addControl({
        id: "btnRadiusToken",
        label: "Button Radius",
        type: "slider",
        selector: ".round1-btn",
        property: "border-radius",
      })
      const addedSnap = bridgeNow.snapshot().controls.find((c) => c.id === "btnRadiusToken")

      unsub()
      unsubNow()
      panelA.destroy()

      return {
        densityOptions: densityControl?.options,
        repickOk: repick.ok,
        survivedUnpickFrame,
        declaredPaddingAfterRebuild,
        countBeforeReset,
        resetRes,
        countAfterReset,
        undoRes,
        undoPushed: pushesAfterUndo > pushesBeforeUndo,
        lastPushedCount: pushedCounts.at(-1),
        addedRadiusOk: addedRadius.ok,
        addedCode: addedSnap?.code,
      }
    })

    expect(result.densityOptions).toEqual(["tight", "loose"])
    expect(result.repickOk).toBe(true)
    expect(result.survivedUnpickFrame).toBe(true)
    expect(result.declaredPaddingAfterRebuild).toBe(true)
    expect(result.countBeforeReset).toBe(1)
    expect(result.resetRes).toEqual({ ok: true, changesCount: 0 })
    expect(result.countAfterReset).toBe(0)
    expect(result.undoRes).toEqual({ ok: true, changesCount: 0 })
    expect(result.undoPushed).toBe(true)
    expect(result.lastPushedCount).toBe(0)
    expect(result.addedRadiusOk).toBe(true)
    expect(result.addedCode).toBe("8px")
    expect(errors).toEqual([])
  })
})

test("rich controls commit setValue/reset/step-key, preview inline colors, keep syncDisplay clean, and close typing on destroy", async () => {
  await withPage(async (page, errors) => {
    const result = await page.evaluate(async () => {
      localStorage.clear()
      const api = (window as unknown as {
        FloatPrompt: {
          floatPrompt: (n: string, d: unknown, o?: unknown) => {
            values: Record<string, unknown>
            records: Array<{ id: string; code: unknown; page: unknown; changed: boolean }>
            store?: { get: (id: string) => { code: unknown; page: unknown; changed: boolean } | undefined; syncDisplay: (id: string, v: unknown) => boolean }
            element?: HTMLElement
            setValue: (id: string, value: unknown) => boolean
            resetValues: () => void
            subscribe: (fn: (c: { id: string; committed: boolean; value: unknown }) => void) => () => void
            destroy: () => void
          }
        }
      }).FloatPrompt

      const panel = api.floatPrompt(
        "round2-rich",
        {
          panel: "Rich",
          header: true,
          controls: {
            radius: { type: "slider", label: "Radius", min: 0, max: 64, step: 1, value: 12 },
            shadow: { type: "shadows", label: "Shadow", value: "0px 4px 12px 0px #00000033" },
            stroke: { type: "border", label: "Stroke", value: "1px solid #FFFFFF29" },
            tok: {
              type: "token",
              label: "Color Token",
              value: "--accent",
              tokens: [
                { name: "--accent", value: "#3D5AFE", swatch: "#3D5AFE" },
                { name: "--pink", value: "#FF24BD", swatch: "#FF24BD" },
              ],
            },
          },
          foot: { count: 0 },
        },
        { status: "connected", standalone: true },
      )

      const events: Array<{ id: string; committed: boolean; value: unknown }> = []
      const unsub = panel.subscribe((c) => events.push({ id: c.id, committed: c.committed, value: c.value }))

      // 1. setValue commits to store for shadows, border, and token; resetValues reverts all three.
      panel.setValue("shadow", "0px 8px 24px 0px #00000066")
      panel.setValue("stroke", "3px dashed #FF24BD")
      panel.setValue("tok", "--pink")
      const afterSet = {
        shadow: panel.values.shadow,
        stroke: panel.values.stroke,
        tok: panel.values.tok,
        changedIds: panel.records.filter((r) => r.changed).map((r) => r.id).sort(),
      }
      panel.resetValues()
      const afterReset = {
        shadow: panel.values.shadow,
        stroke: panel.values.stroke,
        tok: panel.values.tok,
        changedCount: panel.records.filter((r) => r.changed).length,
      }

      // 2. Border slider step-key valuechange commits without needing valuecommit; inline color drag previews only.
      events.length = 0
      const borderWidthSlider = panel.element?.querySelector<HTMLElement>('.floatprompt-border-all floatprompt-slider')
      borderWidthSlider?.dispatchEvent(new CustomEvent("valuechange", { bubbles: true, detail: { value: 4, reason: "step-key" } }))
      const stepCommitted = events.some((e) => e.id === "stroke" && e.committed && String(e.value).startsWith("4px"))

      events.length = 0
      const borderColorPicker = panel.element?.querySelector<HTMLElement>(".floatprompt-borderbox floatprompt-color-picker")
      borderColorPicker?.dispatchEvent(new CustomEvent("valuechange", { bubbles: true, detail: { value: "#FF00AA", reason: "drag" } }))
      const colorDragOnlyPreviewed =
        events.some((e) => e.id === "stroke" && !e.committed) &&
        !events.some((e) => e.id === "stroke" && e.committed)
      borderColorPicker?.dispatchEvent(new CustomEvent("valuecommit", { bubbles: true, detail: { value: "#FF00AA", reason: "drag" } }))
      const colorCommitCommitted = events.some((e) => e.id === "stroke" && e.committed)

      // 3. syncDisplay with a fractional value on a step=1 slider does NOT flip changed to true or alter code.
      panel.store?.syncDisplay("radius", 14.4)
      const afterSyncDisplay = panel.store?.get("radius")

      // 4. Opening inline typing on a slider and destroying the panel closes the active input cleanly.
      const radiusSlider = panel.element?.querySelector<HTMLElement>('floatprompt-slider[data-id="radius"]')
      radiusSlider?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
      const typingOpened = Boolean(panel.element?.querySelector(".floatprompt-typein"))
      unsub()
      panel.destroy()
      const typingStillInDoc = Boolean(document.querySelector(".floatprompt-typein"))

      return {
        afterSet,
        afterReset,
        stepCommitted,
        colorDragOnlyPreviewed,
        colorCommitCommitted,
        afterSyncDisplay,
        typingOpened,
        typingStillInDoc,
      }
    })

    expect(result.afterSet).toEqual({
      shadow: "0px 8px 24px 0px #00000066",
      stroke: "3px dashed #FF24BD",
      tok: "--pink",
      changedIds: ["shadow", "stroke", "tok"],
    })
    expect(result.afterReset).toEqual({
      shadow: "0px 4px 12px 0px #00000033",
      stroke: "1px solid #FFFFFF29",
      tok: "--accent",
      changedCount: 0,
    })
    expect(result.stepCommitted).toBe(true)
    expect(result.colorDragOnlyPreviewed).toBe(true)
    expect(result.colorCommitCommitted).toBe(true)
    expect(result.afterSyncDisplay).toMatchObject({ code: 12, changed: false })
    expect(result.typingOpened).toBe(true)
    expect(result.typingStillInDoc).toBe(false)
    expect(errors).toEqual([])
  })
})

test("panelBridge enforces setBy agent, manualRevision conflicts, targeted revertEffect, pick:false mounting, and non-LIFO bridge stack", async () => {
    await withPage(async (page, errors) => {
      const result = await page.evaluate(() => {
        localStorage.clear()
      const api = (window as unknown as {
        FloatPrompt: {
          floatPrompt: (n: string, d: unknown, o?: unknown) => {
            values: Record<string, unknown>
            setValue: (id: string, value: unknown) => boolean
            destroy: () => void
          }
        }
      }).FloatPrompt

      type Bridge = {
        setControl: (id: string, value: unknown, opts?: { expectedManualRevision?: number }) => {
          ok: boolean
          unchanged?: boolean
          conflict?: boolean
          manualRevision?: number
          changes?: Array<{ controlId: string; scope: string; beforeValue: string; afterValue: string; manualRevision: number }>
        }
        revertEffect: (targets: Array<{ controlId: string; scope?: string; beforeValue: unknown; afterValue?: unknown; expectedManualRevision?: number }>) => {
          ok: boolean
          reverted: string[]
          skipped: Array<{ controlId: string; reason: string }>
        }
        setPicking: (on: boolean) => boolean
        setOpen: (open: boolean) => boolean
        snapshot: () => {
          manualRevision?: number
          controls: Array<{ id: string; setBy?: string; manualRevision?: number; page: string }>
        }
        manualRevision: () => number
      }

      // 1. Declared-only panel with pick: false still mounts __floatpromptPanelBridge and guards setPicking/setOpen.
      const inlineRoot = document.createElement("div")
      document.body.appendChild(inlineRoot)
      const panelA = api.floatPrompt(
        "agent-ownership-a",
        {
          panel: "DeclaredOnly",
          header: false,
          pick: false,
          controls: {
            gap: { type: "slider", label: "Gap", min: 0, max: 64, value: 8, unit: "px" },
            radius: { type: "slider", label: "Radius", min: 0, max: 32, value: 4, unit: "px" },
          },
        },
        { root: inlineRoot, status: "connected" },
      )
      const bridgeA = (window as unknown as { __floatpromptPanelBridge?: Bridge }).__floatpromptPanelBridge
      const hasBridgePickFalse = Boolean(bridgeA)
      const setPickingOnPickFalse = bridgeA!.setPicking(true)
      const setOpenFalseOnInline = bridgeA!.setOpen(false)

      // 2. Agent write sets setBy="agent" and does NOT bump manualRevision; idempotent write returns ok:true, unchanged:true.
      const agentGap = bridgeA!.setControl("gap", 16)
      const idempotentGap = bridgeA!.setControl("gap", 16)
      const agentRadius = bridgeA!.setControl("radius", 12)
      const snapAfterAgent = bridgeA!.snapshot()

      // 3. Human edit bumps manualRevision and blocks stale agent write + blocks revertEffect on human-owned control.
      const revBeforeHuman = bridgeA!.manualRevision()
      panelA.setValue("gap", 31)
      const revAfterHuman = bridgeA!.manualRevision()
      const staleAgentWrite = bridgeA!.setControl("gap", 22, { expectedManualRevision: revBeforeHuman })
      const gapAfterStaleWrite = panelA.values.gap

      // 4. Targeted revertEffect reverts agent-owned radius (12 -> 4) while skipping human-owned gap (31).
      const gapRec = agentGap.changes![0]!
      const radiusRec = agentRadius.changes![0]!
      const revertRes = bridgeA!.revertEffect([
        { controlId: gapRec.controlId, scope: gapRec.scope, beforeValue: gapRec.beforeValue, afterValue: gapRec.afterValue, expectedManualRevision: gapRec.manualRevision },
        { controlId: radiusRec.controlId, scope: radiusRec.scope, beforeValue: radiusRec.beforeValue, afterValue: radiusRec.afterValue, expectedManualRevision: radiusRec.manualRevision },
      ])
      const valuesAfterRevert = { gap: panelA.values.gap, radius: panelA.values.radius }

      // 5. Non-LIFO multi-panel unmount restores live panelA, never destroyed panelB.
      const rootB = document.createElement("div")
      const rootC = document.createElement("div")
      document.body.append(rootB, rootC)
      const panelB = api.floatPrompt("agent-ownership-b", { panel: "B", header: false, pick: false, controls: { x: { type: "slider", label: "X", min: 0, max: 10, value: 1 } } }, { root: rootB, status: "connected" })
      const panelC = api.floatPrompt("agent-ownership-c", { panel: "C", header: false, pick: false, controls: { y: { type: "slider", label: "Y", min: 0, max: 10, value: 2 } } }, { root: rootC, status: "connected" })
      panelB.destroy()
      panelC.destroy()
      const restoredBridgeIsA = (window as unknown as { __floatpromptPanelBridge?: Bridge }).__floatpromptPanelBridge === bridgeA
      panelA.destroy()
      const bridgeClearedAfterAllDestroyed = (window as unknown as { __floatpromptPanelBridge?: Bridge }).__floatpromptPanelBridge === undefined
      inlineRoot.remove()
      rootB.remove()
      rootC.remove()

      return {
        hasBridgePickFalse,
        setPickingOnPickFalse,
        setOpenFalseOnInline,
        agentGap,
        idempotentGap,
        agentRadius,
        snapGap: snapAfterAgent.controls.find((c) => c.id === "gap"),
        revBeforeHuman,
        revAfterHuman,
        staleAgentWrite,
        gapAfterStaleWrite,
        revertRes,
        valuesAfterRevert,
        restoredBridgeIsA,
        bridgeClearedAfterAllDestroyed,
      }
    })

    expect(result.hasBridgePickFalse).toBe(true)
    expect(result.setPickingOnPickFalse).toBe(false)
    expect(result.setOpenFalseOnInline).toBe(false)
    expect(result.agentGap.ok).toBe(true)
    expect(result.idempotentGap.ok).toBe(true)
    expect(result.idempotentGap.unchanged).toBe(true)
    expect(result.agentRadius.ok).toBe(true)
    expect(result.snapGap?.setBy).toBe("agent")
    expect(result.revBeforeHuman).toBe(0)
    expect(result.revAfterHuman).toBe(1)
    expect(result.staleAgentWrite.ok).toBe(false)
    expect(result.staleAgentWrite.conflict).toBe(true)
    expect(result.gapAfterStaleWrite).toBe(31)
    expect(result.revertRes.reverted).toEqual(["radius"])
    expect(result.revertRes.skipped.map((s) => s.controlId)).toEqual(["gap"])
    expect(result.valuesAfterRevert).toEqual({ gap: 31, radius: 4 })
      expect(result.restoredBridgeIsA).toBe(true)
      expect(result.bridgeClearedAfterAllDestroyed).toBe(true)
      expect(errors).toEqual([])
    })
  })

test("panelBridge drives built-in tools (grid, xray, editAll, compareHidden), VersionsBook, programmatic comments, and schema-pure exportFloatData", async () => {
  await withPage(async (page, errors) => {
    const result = await page.evaluate(() => {
      localStorage.clear()
      const card = document.createElement("div")
      card.className = "step2-card"
      card.textContent = "Step 2 card"
      card.style.padding = "12px"
      document.body.appendChild(card)

      const api = (window as unknown as {
        FloatPrompt: {
          floatPrompt: (n: string, d: unknown, o?: unknown) => {
            values: Record<string, unknown>
            destroy: () => void
          }
        }
      }).FloatPrompt

      const panel = api.floatPrompt(
        "step2-tools",
        {
          panel: "Step2",
          header: true,
          pick: true,
          controls: {
            gap: { type: "slider", label: "Gap", min: 0, max: 64, value: 8, unit: "px" },
            accent: { type: "color", label: "Accent", value: "#3D5AFE" },
            dense: { type: "switch", label: "Dense", value: false },
          },
          presets: { Compact: { gap: 4, dense: true } },
          foot: { count: 0 },
        },
        { status: "connected" },
      )

      type Bridge = {
        setControl: (id: string, value: unknown) => { ok: boolean }
        addControl: (spec: Record<string, unknown>) => { ok: boolean; id?: string }
        setTool: (tool: string, on: boolean) => { ok: boolean; active: boolean }
        versions: {
          list: () => { activeId: string; items: Array<{ id: string; name: string }> }
          save: (name?: string) => { ok: boolean; id?: string; name?: string }
          select: (idOrName: string) => { ok: boolean; name?: string }
        }
        comments: {
          add: (spec: { selector?: string; text: string }) => { ok: boolean; comment?: { id: string; text: string } }
          list: () => Array<{ id: string; text: string }>
          clear: () => number
        }
        exportFloatData: (opts?: { changedOnly?: boolean }) => {
          floatData: { schema: string; values: Array<{ id: string; page: unknown; changed: boolean; setBy?: string }> }
          comments: Array<{ text: string }>
          addedControlIds?: string[]
        }
        snapshot: () => { tools?: { grid?: boolean; xray?: boolean; editAll?: boolean; compareHidden?: boolean; activeVersion?: string; versions?: string[] } }
      }

      const bridge = (window as unknown as { __floatpromptPanelBridge?: Bridge }).__floatpromptPanelBridge!

      // 1. Built-in tools
      const gridOn = bridge.setTool("grid", true)
      const snapGrid = bridge.snapshot().tools
      const xrayOn = bridge.setTool("xray", true)
      const snapXray = bridge.snapshot().tools
      const editAllOff = bridge.setTool("editAll", false)
      const compareOn = bridge.setTool("compareHidden", true)
      const snapCompare = bridge.snapshot().tools
      bridge.setTool("compareHidden", false)
      bridge.setTool("xray", false)
      bridge.setTool("grid", false)

      // 2. VersionsBook save & switch (writes with setBy: "agent")
      bridge.setControl("gap", 24)
      bridge.setControl("accent", "#FF24BD")
      bridge.setControl("dense", true)
      const savedV = bridge.versions.save("Spacious")
      const switchedCompact = bridge.versions.select("Compact")
      const gapAfterCompact = panel.values.gap
      const switchedSpacious = bridge.versions.select("Spacious")
      const gapAfterSpacious = panel.values.gap

      // 3. Programmatic comment + dynamic addControl + lossless exportFloatData
      const addedComment = bridge.comments.add({ selector: ".step2-card", text: "Tighten card rhythm" })
      const addedCtrl = bridge.addControl({
        id: "cardLetterSpacing",
        label: "Letter Spacing",
        type: "slider",
        selector: ".step2-card",
        property: "letter-spacing",
        min: -2,
        max: 8,
        step: 0.5,
        unit: "px",
        value: 2,
      })
      const exported = bridge.exportFloatData({ changedOnly: true })
      const clearedCount = bridge.comments.clear()
      panel.destroy()
      card.remove()

      return {
        gridOn,
        snapGrid,
        xrayOn,
        snapXray,
        editAllOff,
        compareOn,
        snapCompare,
        savedV,
        switchedCompact,
        gapAfterCompact,
        switchedSpacious,
        gapAfterSpacious,
        addedComment,
        addedCtrl,
        exportedSchema: exported.floatData.schema,
        exportedIds: exported.floatData.values.map((v) => v.id),
        exportedCommentCount: exported.comments.length,
        exportedAddedIds: exported.addedControlIds,
        clearedCount,
      }
    })

    expect(result.gridOn).toMatchObject({ ok: true, active: true })
    expect(result.snapGrid?.grid).toBe(true)
    expect(result.xrayOn).toMatchObject({ ok: true, active: true })
    expect(result.snapXray?.xray).toBe(true)
    expect(result.editAllOff).toMatchObject({ ok: true, active: false })
    expect(result.compareOn).toMatchObject({ ok: true, active: true })
    expect(result.snapCompare?.compareHidden).toBe(true)
    expect(result.savedV).toMatchObject({ ok: true, name: "Spacious" })
    expect(result.switchedCompact).toMatchObject({ ok: true, name: "Compact" })
    expect(result.gapAfterCompact).toBe(4)
    expect(result.switchedSpacious).toMatchObject({ ok: true, name: "Spacious" })
    expect(result.gapAfterSpacious).toBe(24)
    expect(result.addedComment.ok).toBe(true)
    expect(result.addedCtrl.ok).toBe(true)
    expect(result.exportedSchema).toBe("floatdata/1")
    expect(result.exportedIds).toEqual(expect.arrayContaining(["gap", "accent", "dense", "cardLetterSpacing"]))
    expect(result.exportedCommentCount).toBe(1)
    expect(result.exportedAddedIds).toContain("cardLetterSpacing")
    expect(result.clearedCount).toBe(1)
    expect(errors).toEqual([])
  })
})
