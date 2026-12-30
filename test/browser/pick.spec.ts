// Pick element on a real page (pick.ts): the button starts picking, a plain outline follows the pointer over the page
// (aria-hidden, marked data-floatprompt-overlay, never over FloatPrompt's own parts), a click picks the element and the panel's contents
// become its panel, the page's own clicks never fire while picking, and Escape or the button again stops. The page asks
// for FloatPrompt with ?float on a local address, as a dev page would.

import { expect, test, type Page } from "@playwright/test"
import { emulatePlatform, frames, withLocal } from "./local.ts"

const PAGE = "/test/browser/card-page.html?float"

/** Draws a panel that picks, and counts the page's own presses and clicks. */
async function drawPicker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const w = window as unknown as {
      FloatPrompt: { floatPrompt: (n: string, d: unknown) => { subscribe: (fn: (c: { id: string; value: unknown }) => void) => () => void } }
      panel: unknown
      pageClicks: number
      heard: string[]
    }
    // The launcher in the top right, clear of the cards, which sit at the top left.
    localStorage.setItem("floatprompt:indicator-corner", "top-right")
    w.pageClicks = 0
    w.heard = []
    for (const type of ["click", "mousedown", "pointerdown"]) document.addEventListener(type, (e) => { if (!(e.target as Element).closest("[data-floatprompt], floatprompt-move")) w.pageClicks++ })
    for (const card of document.querySelectorAll(".card")) card.addEventListener("click", () => w.pageClicks++)
    const panel = w.FloatPrompt.floatPrompt("page", { panel: "Page", header: true, pick: true, foot: { count: 0 } })
    panel.subscribe((change) => w.heard.push(`${change.id}=${String(change.value)}`))
    w.panel = panel
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
}

async function dockPanel(page: Page, side: "left" | "right" | null): Promise<void> {
  await page.locator('[data-floatprompt="launcher"]').evaluate((el, side) => {
    const move = el as HTMLElement & { api: { setDock(side: "left" | "right" | null, opts: { instant: boolean }): void } }
    move.api.setDock(side, { instant: true })
  }, side)
  await frames(page)
}

const state = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as {
      panel: { element: HTMLElement; values: Record<string, unknown>; floatData: () => { values: Array<{ id: string; target?: string }> }; storageKey: string; problems: string[] }
      pageClicks: number
      heard: string[]
    }
    const outline = document.querySelector<HTMLElement>('[data-floatprompt="pick-outline"]')
    const box = outline?.getBoundingClientRect()
    // Target, the first of the header's two modes: a UI SDK toggle with its icon, named for what it does (header.md).
    const button = w.panel.element.querySelector<HTMLElement>('.floatprompt-modebox[data-mode="target"] button')
    const selection = document.querySelector<HTMLElement>('[data-floatprompt="pick-selection"]')
    const chosen = selection && !selection.hidden ? selection.getBoundingClientRect() : undefined
    const element = w.panel.element.querySelector<HTMLElement>("[data-element]")
    const wait = w.panel.element.querySelector<HTMLElement>('[data-kind="wait"]')
    return {
      button: button?.getAttribute("aria-label") ?? button?.textContent ?? null,
      buttonPart: button?.closest("floatprompt-toggle")?.localName ?? null,
      buttonInHeader: Boolean(button?.closest('[data-kind="header"]')),
      pressed: button?.getAttribute("aria-pressed") ?? null,
      // Element heading and helper hint shown while waiting for a pick.
      wait: wait && !wait.hidden ? (wait.querySelector(".floatprompt-waithint")?.textContent ?? null) : null,
      waitName: wait && !wait.hidden ? (wait.querySelector(".floatprompt-headname")?.textContent ?? null) : null,
      selection: chosen ? { x: Math.round(chosen.x), y: Math.round(chosen.y), w: Math.round(chosen.width), h: Math.round(chosen.height) } : null,
      selectionLook: selection ? { border: getComputedStyle(selection).borderTopWidth, color: getComputedStyle(selection).borderTopColor, corner: getComputedStyle(selection).borderTopLeftRadius } : null,
      selectionTag: selection && !selection.hidden ? { words: selection.textContent, y: selection.dataset.tagY, x: selection.dataset.tagX, bg: getComputedStyle(selection.firstElementChild as Element).backgroundColor, ink: getComputedStyle(selection.firstElementChild as Element).color } : null,
      // The picked element's name heads its own groups (pick.md).
      pickedName: element?.querySelector(":scope > .floatprompt-headrow .floatprompt-headname, .floatprompt-headname")?.textContent ?? null,
      picking: w.panel.element.hasAttribute("data-picking"),
      outline: outline
        ? {
            hidden: outline.hidden,
            ariaHidden: outline.getAttribute("aria-hidden"),
            overlay: outline.hasAttribute("data-floatprompt-overlay"),
            box: box ? { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) } : null,
            border: getComputedStyle(outline).borderTopWidth,
            color: getComputedStyle(outline).borderTopColor,
            tagBg: getComputedStyle(outline.firstElementChild as Element).backgroundColor,
            pointer: getComputedStyle(outline).pointerEvents,
            tag: outline.textContent,
          }
        : null,
      groups: element ? [...element.querySelectorAll(":scope > floatprompt-collapsible-panel > .floatprompt-well")].map((g) => g.querySelector(".floatprompt-headname")?.textContent) : [],
      targets: [...new Set(w.panel.floatData().values.map((v) => v.target))],
      values: w.panel.values,
      storageKey: w.panel.storageKey,
      problems: w.panel.problems,
      pageClicks: w.pageClicks,
      heard: w.heard,
      cards: [...document.querySelectorAll<HTMLElement>(".card")].map((c) => c.style.cssText),
    }
  })

/** Increments unlocked, for a test of moving by the pixel (spacing-grips.md, "Increments"). */
const byThePixel = (page: Page) => page.evaluate(() => localStorage.setItem("floatprompt:increments", JSON.stringify({ lock: false, step: 4 })))

const boxOf = async (page: Page, selector: string, index = 0) => {
  const b = await page.locator(selector).nth(index).boundingBox()
  if (!b) throw new Error(`${selector} has no box`)
  return b
}

test("Pick element: the outline follows the pointer, a click picks, the page's own click never fires, and the panel becomes the element's", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)
    const start = await state(page)
    // The button: Target, a floatprompt-toggle in the header. Nothing on: the header and the panel's own rows, no hint.
    expect(start).toMatchObject({ button: "Target", buttonPart: "floatprompt-toggle", buttonInHeader: true, pressed: "false", picking: false, wait: null, outline: null, selection: null, groups: [] })

    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    // Target on, nothing picked yet: Select an element, under the header (header.md, "The modes").
    expect(await state(page)).toMatchObject({ pressed: "true", picking: true, waitName: "Element", wait: "Select an element…" })
    // The Element waiting section collapses like any group and keeps standard spacing above the divider below.
    const room = await page.evaluate(() => {
      const wait = document.querySelector<HTMLElement>('[data-floatprompt] [data-kind="wait"]')!
      const hint = wait.querySelector(".floatprompt-waithint")!.getBoundingClientRect()
      return Math.round(wait.getBoundingClientRect().bottom - hint.bottom)
    })
    expect(room).toBe(8)
    await page.locator('[data-floatprompt] [data-kind="wait"] .floatprompt-head').click()
    expect(await state(page)).toMatchObject({ waitName: "Element" })
    expect(await page.evaluate(() => (document.querySelector('[data-floatprompt] [data-kind="wait"] .floatprompt-waithint') as HTMLElement).getBoundingClientRect().height)).toBe(0)
    await page.locator('[data-floatprompt] [data-kind="wait"] .floatprompt-head').click()
    // Even after collapsing all sections with Cmd-click, toggling Target off and on re-expands Element.
    await page.locator('[data-floatprompt] [data-kind="wait"] .floatprompt-head').click({ modifiers: ["Meta"] })
    const edit = page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')
    await edit.click()
    await frames(page)
    await edit.click()
    await frames(page)
    expect(await page.evaluate(() => document.querySelector('[data-floatprompt] [data-kind="wait"]')?.hasAttribute("data-open"))).toBe(true)

    // Over the Pro card's Buy: a stroke exactly over it and its tag, decoration only. The same 2px stroke as a pick's.
    const buy = await boxOf(page, ".buy", 1)
    await page.mouse.move(buy.x + buy.width / 2, buy.y + buy.height / 2)
    const over = await state(page)
    expect(over.outline).toEqual({
      hidden: false,
      ariaHidden: "true",
      overlay: true,
      box: { x: Math.round(buy.x), y: Math.round(buy.y), w: Math.round(buy.width), h: Math.round(buy.height) },
      border: "2px",
      color: "rgb(255, 36, 189)",
      tagBg: "rgb(255, 36, 189)",
      pointer: "none",
      tag: "span.buy",
    })
    // Over FloatPrompt itself: nothing to pick, no outline.
    const ghost = await boxOf(page, '[data-floatprompt] [data-kind="header"]')
    await page.mouse.move(ghost.x + ghost.width / 2, ghost.y + ghost.height / 2)
    expect((await state(page)).outline?.hidden).toBe(true)

    // Click the first card: picked. The page heard no press and no click.
    const card = await boxOf(page, ".card", 0)
    await page.mouse.move(card.x + 20, card.y + 30)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    const picked = await state(page)
    expect(picked.pageClicks).toBe(0)
    // Target stays on: the picked card's panel keeps picking active.
    expect(picked).toMatchObject({ button: "Target", buttonInHeader: true, pressed: "true", picking: true, wait: null, problems: [] })
    // The picked card keeps a box around it, as a design tool marks what's selected.
    expect(picked.selection).toEqual({ x: Math.round(card.x), y: Math.round(card.y), w: Math.round(card.width), h: Math.round(card.height) })
    // In the grip pink, 2px with 4px corners, its tag in white on pink above it; its name heads its own groups.
    expect(picked.selectionLook).toEqual({ border: "2px", color: "rgb(255, 36, 189)", corner: "4px" })
    // Two matching cards: edits apply to both by default, indicated by the × 2 badge on the selection tag.
    expect(picked.selectionTag).toMatchObject({ words: "div.card × 2", bg: "rgb(255, 36, 189)", ink: "rgb(255, 255, 255)" })
    expect(picked.pickedName).toBe("div.card")
    // This test is about one card: Edit all instances off, and it's the card alone.
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    const one = await state(page)
    expect(one.selectionTag).toMatchObject({ words: "div.card" })
    // Edit all instances sits right under its name, as close as any heading's first row; its first group follows under a
    // line (pick.md).
    expect(
      await page.evaluate(() => {
        const element = document.querySelector("[data-floatprompt] [data-element]") as HTMLElement
        const head = element.querySelector(":scope > .floatprompt-headrow") as HTMLElement
        const same = element.querySelector('floatprompt-switch[data-id="floatprompt-same"]')?.closest(".floatprompt-row") as HTMLElement
        const first = element.querySelector(":scope > floatprompt-collapsible-panel > .floatprompt-well") as HTMLElement
        return { gap: Math.round(same.getBoundingClientRect().top - head.getBoundingClientRect().bottom), line: getComputedStyle(first).borderTopWidth }
      }),
    ).toEqual({ gap: 2, line: "0px" })
    // Over the picked card, the outline leaves it to its own stroke and tag.
    await page.mouse.move(card.x + 20, card.y + 30)
    expect((await state(page)).outline?.hidden).toBe(true)
    expect(one.groups).toEqual(["Layout", "Spacing", "Typography", "Fill", "Stroke"])
    // The card's own values on the card; its gap and colors come from the page's tokens, so they set those on :root.
    expect(one.targets).toEqual(["div.card:nth-of-type(1)", ":root"])
    expect(one.values).toMatchObject({ padding: 24, "border-radius": 12, "flex-direction": "column", "text-align": "left", "border-style": "solid" })
    expect(one.storageKey).toContain("page div.card:nth-of-type(1)")

    // Its values drive the card, and a subscriber from before the pick still hears every change.
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", 40))
    expect((await state(page)).cards).toEqual(["padding: 40px;", ""])
    expect((await state(page)).heard).toContain("padding=40")

    // Picking the other card while Target stays on preserves the first card's edits on the page and switches the panel to the second.
    const pro = await boxOf(page, ".card", 1)
    await page.mouse.click(pro.x + 20, pro.y + 30)
    await frames(page)
    const second = await state(page)
    expect(second.cards).toEqual(["padding: 40px;", ""])
    // The second card is active, and the first card's changed padding stays in FloatData too.
    expect(second.targets).toEqual(['[data-floatid="pro-card"]', ":root", "div.card:nth-of-type(1)"])
    expect(second.values).toMatchObject({ padding: 24 })

    // Picking the first again brings back its values, kept under its own selector.
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    const again = await state(page)
    expect(again.values).toMatchObject({ padding: 40 })
    expect(again.cards).toEqual(["padding: 40px;", ""])
    expect(again.pageClicks).toBe(0)
    expect(again.heard.length).toBeGreaterThan(0)
    // Its change counts again as the panel's own: the footer count says so, against the card's code.
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("1 changed")

    // Turning Target off clears selection and returns to the page panel while keeping the card's changes on the page
    // and counted; turning Target back on returns to the waiting state.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const off = await state(page)
    expect(off).toMatchObject({ selection: null, pickedName: null, cards: ["padding: 40px;", ""] })
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("1 changed")
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    expect(await state(page)).toMatchObject({ selection: null, wait: "Select an element…" })

    // The panel goes: every card is back to its own style, the ones it moved on from too.
    await page.evaluate(() => (window as unknown as { panel: { destroy: () => void } }).panel.destroy())
    expect((await state(page).catch(() => null))?.cards ?? (await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".card")].map((c) => c.style.cssText)))).toEqual(["", ""])
  })
})

test("Escape stops picking, and so does the button again; after that the page's clicks are its own", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)
    const card = await boxOf(page, ".card", 0)

    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await page.mouse.move(card.x + 20, card.y + 30)
    expect((await state(page)).outline?.hidden).toBe(false)
    await page.keyboard.press("Escape")
    expect(await state(page)).toMatchObject({ pressed: "false", picking: false, outline: null })
    // Target off: the panel's own bands are back (its foot here).
    expect(await page.evaluate(() => (document.querySelector('[data-floatprompt] [data-kind="foot"]') as HTMLElement | null)?.hidden)).toBe(false)
    // The panel stays open: Escape stopped picking, it didn't close the launcher.
    expect(await page.evaluate(() => (window as unknown as { panel: { open: boolean } }).panel.open)).toBe(true)

    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    expect((await state(page)).picking).toBe(true)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    expect(await state(page)).toMatchObject({ pressed: "false", picking: false, outline: null, groups: [] })

    // Not picking: a click on the card is the page's again.
    await page.mouse.click(card.x + 20, card.y + 30)
    const after = await state(page)
    expect(after.pageClicks).toBeGreaterThan(0)
    expect(after.groups).toEqual([])
  })
})

test("FloatPrompt's own parts are never picked: pressing the panel while picking works as always", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    // While Target waits for its first pick, Element sits under the header without hiding the rest of the panel.
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-floatprompt] .floatprompt-band")].filter((b) => !b.closest("[hidden]")).map((b) => b.dataset.kind))).toEqual(["header", "wait", "foot"])
    // Pressing the panel while picking works as always, and picks nothing: Edit's heading folds.
    await page.locator('[data-floatprompt] [data-kind="wait"] .floatprompt-head').click()
    expect(await page.evaluate(() => document.querySelector('[data-floatprompt] [data-kind="wait"]')?.hasAttribute("data-open"))).toBe(false)
    const s = await state(page)
    expect(s).toMatchObject({ picking: true, groups: [], pageClicks: 0 })
    // declareFrom refuses FloatPrompt's own elements outright.
    const refused = await page.evaluate(() => {
      try {
        ;(window as unknown as { FloatPrompt: { declareFrom: (el: Element) => unknown } }).FloatPrompt.declareFrom(document.querySelector("[data-floatprompt] .floatprompt-surface") as Element)
        return ""
      } catch (error) {
        return (error as Error).message
      }
    })
    expect(refused).toContain("doesn't build a panel for its own parts")
    await page.keyboard.press("Escape")
  })
})

test("picking part of a drawing picks the whole drawing", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg")
      icon.setAttribute("width", "40")
      icon.setAttribute("height", "40")
      icon.setAttribute("class", "icon")
      icon.innerHTML = '<g><rect class="part" x="0" y="0" width="40" height="40" fill="#3d5afe"/></g>'
      document.body.prepend(icon)
    })
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const part = await boxOf(page, "svg.icon .part")
    await page.mouse.move(part.x + 10, part.y + 10)
    const s = await state(page)
    const svg = await boxOf(page, "svg.icon")
    expect(s.outline?.box).toEqual({ x: Math.round(svg.x), y: Math.round(svg.y), w: Math.round(svg.width), h: Math.round(svg.height) })
    await page.mouse.click(part.x + 10, part.y + 10)
    await frames(page)
    expect((await state(page)).targets).toEqual(["svg.icon"])
  })
})

test("Content: an element that holds only words gets its Text, written in place and given back when the panel goes", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const buy = await boxOf(page, ".buy", 0)
    await page.mouse.click(buy.x + buy.width / 2, buy.y + buy.height / 2)
    await frames(page)
    const s = await state(page)
    expect(s.groups[0]).toBe("Content")
    expect(s.values).toMatchObject({ text: "Buy" })
    const words = () => page.evaluate(() => document.querySelectorAll(".buy")[0]?.textContent)
    // Typed in the panel, the words reach the page, as words: markup stays text.
    await page.locator('floatprompt-textarea[data-id="text"] textarea').fill("Get <b>it</b>")
    expect(await words()).toBe("Get <b>it</b>")
    expect(await page.evaluate(() => document.querySelectorAll(".buy")[0]?.children.length)).toBe(0)
    await page.evaluate(() => (window as unknown as { panel: { destroy: () => void } }).panel.destroy())
    expect(await words()).toBe("Buy")
    expect(await page.evaluate(() => document.querySelector('[data-floatprompt="pick-selection"]'))).toBeNull()
  })
})

test("Edit is one mode: it picks and puts the grips on the page, with no settings section; Reset puts the values back", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)
    const look = () =>
      page.evaluate(() => {
        const root = (window as unknown as { panel: { element: HTMLElement } }).panel.element
        return {
          // Edit owns targeting and spacing; Comment owns pin placement.
          modes: [...root.querySelectorAll<HTMLElement>(".floatprompt-header [data-mode]")].map((m) => m.dataset.mode),
          target: root.querySelector('.floatprompt-modebox[data-mode="target"] button')?.getAttribute("aria-pressed"),
          // No Adjust spacing, Lock increments, or Step headings exposed on default root.
          headings: [...root.querySelectorAll<HTMLElement>(".floatprompt-headname")].filter((h) => !h.closest("[hidden]")).map((h) => h.textContent),
          grips: Boolean(document.querySelector('[data-floatprompt="grips"]')),
        }
      })
    expect(await look()).toMatchObject({ modes: ["comment", "target"], target: "false", grips: false })
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    // Edit on, nothing picked: Select an element, and the grips on the page.
    expect(await look()).toMatchObject({ target: "true", headings: ["Element"], grips: true })
    expect((await state(page)).wait).toBe("Select an element…")
    // A pick: Edit and the grips stay on.
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    const picked = await look()
    expect(picked).toMatchObject({ target: "true", grips: true })
    expect(picked.headings).not.toContain("Adjust spacing")
    // A change, then Reset: both cards alike change together, and both get their own style back.
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", 40))
    expect((await state(page)).cards).toEqual(["padding: 40px;", "padding: 40px;"])
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    expect((await state(page)).cards).toEqual(["", ""])
    // Edit off: the grips go, and so does the pick.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    expect(await look()).toMatchObject({ target: "false", grips: false })
  })
})

test("the tag moves where the window has no room: below an element at the window's top, against the right edge at its right", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      const make = (id: string, css: string) => {
        const el = document.createElement("div")
        el.id = id
        el.textContent = id
        el.style.cssText = `position: fixed; width: 40px; height: 20px; background: #ddd; ${css}`
        document.body.append(el)
      }
      make("topleft", "top: 0; left: 300px;")
      // Low enough to stay clear of the launcher in the top right.
      make("right", "bottom: 40px; right: 0;")
      make("tall", "top: 0; left: 400px; height: 100vh;")
    })
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const tagAt = async (selector: string) => {
      const b = await boxOf(page, selector)
      await page.mouse.move(b.x + 5, b.y + 10)
      return page.evaluate(() => {
        const o = document.querySelector<HTMLElement>('[data-floatprompt="pick-outline"]')
        const tag = o?.querySelector<HTMLElement>(".floatprompt-picktag")
        return {
          y: o?.dataset.tagY,
          x: o?.dataset.tagX,
          words: o?.textContent,
          border: o ? getComputedStyle(o).borderTopColor : "",
          tagBg: tag ? getComputedStyle(tag).backgroundColor : "",
          glide: o?.hasAttribute("data-glide") ?? false,
          dur: o ? getComputedStyle(o).transitionDuration : "",
        }
      })
    }
    // First hover snaps instantly (no glide from 0,0); moving to subsequent elements glides smoothly.
    await page.emulateMedia({ reducedMotion: "no-preference" })
    expect(await tagAt(".card")).toMatchObject({ y: "above", x: "left", words: "div.card", border: "rgb(255, 36, 189)", tagBg: "rgb(255, 36, 189)", glide: false })
    expect(await tagAt("#topleft")).toMatchObject({ y: "below", x: "left", words: "div#topleft", glide: true, dur: "0.15s, 0.15s, 0.15s" })
    expect(await tagAt("#right")).toMatchObject({ y: "above", x: "right", words: "div#right", glide: true })
    expect(await tagAt("#tall")).toMatchObject({ y: "inside", words: "div#tall", glide: true })
    await page.emulateMedia({ reducedMotion: "reduce" })
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-floatprompt="pick-outline"]')!).transitionDuration)).toBe("0s")
    await page.evaluate(() => window.dispatchEvent(new Event("scroll")))
    expect(await page.evaluate(() => document.querySelector('[data-floatprompt="pick-outline"]')?.hasAttribute("data-glide"))).toBe(false)
    await page.keyboard.press("Escape")
  })
})

test("Padding: 3-mode switch (All / X-Y / Each side); All moves every side, a side moves only itself", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await byThePixel(page)
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    const sides = () =>
      page.evaluate(() => {
        const set = document.querySelector<HTMLElement>('[data-floatprompt] .floatprompt-sideset[data-base="padding"]')
        const all = set?.querySelector<HTMLElement>(".floatprompt-sides-all")
        const axes = set?.querySelector<HTMLElement>(".floatprompt-sides-axes")
        const rows = set?.querySelector<HTMLElement>(".floatprompt-sides")
        return {
          mode: set?.dataset.sidesMode ?? null,
          allShown: all ? !all.hidden : null,
          axesShown: axes ? !axes.hidden : null,
          sidesShown: rows ? !rows.hidden : null,
          labels: rows ? [...rows.querySelectorAll(".floatprompt-labeltext")].map((l) => l.textContent) : [],
          axesLabels: axes ? [...axes.querySelectorAll(".floatprompt-labeltext")].map((l) => l.textContent) : [],
        }
      })
    // The card's sides are even: starts locked on All with X/Y and individual sides hidden.
    expect(await sides()).toMatchObject({
      mode: "all",
      allShown: true,
      axesShown: false,
      sidesShown: false,
      labels: ["Top", "Right", "Bottom", "Left"],
      axesLabels: ["X", "Y"],
    })
    // All, one step by key: every side follows.
    await page.locator('floatprompt-slider[data-id="padding"] input[role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    await frames(page)
    const values = await page.evaluate(() => (window as unknown as { panel: { values: Record<string, unknown> } }).panel.values)
    expect(values).toMatchObject({ padding: 25, "padding-top": 25, "padding-right": 25, "padding-bottom": 25, "padding-left": 25 })

    // Switch to Each side: individual rows appear and moving one side moves only itself.
    await page.getByRole("radio", { name: "Padding: each side" }).click()
    await frames(page)
    expect(await sides()).toMatchObject({ mode: "sides", allShown: false, axesShown: false, sidesShown: true })
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding-left", 40))
    expect(await page.evaluate(() => { const c = getComputedStyle(document.querySelector(".card") as Element); return [c.paddingTop, c.paddingLeft] })).toEqual(["25px", "40px"])

    // Switch to X / Y: paired sliders appear and horizontal/vertical sides equalize.
    await page.getByRole("radio", { name: "Padding: horizontal and vertical" }).click()
    await frames(page)
    expect(await sides()).toMatchObject({ mode: "axes", allShown: false, axesShown: true, sidesShown: false })
    expect(await page.evaluate(() => { const c = getComputedStyle(document.querySelector(".card") as Element); return [c.paddingTop, c.paddingBottom, c.paddingLeft, c.paddingRight] })).toEqual(["25px", "25px", "40px", "40px"])

    // Locked back to All: every side goes back to All's value.
    await page.getByRole("radio", { name: "Padding: all sides" }).click()
    await frames(page)
    expect(await sides()).toMatchObject({ mode: "all", allShown: true, axesShown: false, sidesShown: false })
    const locked = await page.evaluate(() => (window as unknown as { panel: { values: Record<string, unknown> } }).panel.values)
    expect(locked).toMatchObject({ padding: 25, "padding-top": 25, "padding-right": 25, "padding-bottom": 25, "padding-left": 25 })
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".card") as Element).paddingLeft)).toBe("25px")

    // Drag All: every side moves with it while the drag is still going.
    const bar = await page.locator('floatprompt-slider[data-id="padding"]').boundingBox()
    await page.mouse.move(bar!.x + bar!.width * 0.3, bar!.y + bar!.height / 2)
    await page.mouse.down()
    await page.mouse.move(bar!.x + bar!.width * 0.6, bar!.y + bar!.height / 2, { steps: 6 })
    await frames(page)
    const mid = await page.evaluate(() => {
      const shown = (id: string) => document.querySelector<HTMLInputElement>(`[data-floatprompt] floatprompt-slider[data-id="${id}"] input[role="slider"]`)?.value
      return { all: shown("padding"), left: shown("padding-left"), top: shown("padding-top"), page: getComputedStyle(document.querySelector(".card") as Element).paddingLeft }
    })
    await page.mouse.up()
    expect(mid.all).not.toBe("25")
    expect(mid).toMatchObject({ left: mid.all, top: mid.all, page: `${mid.all}px` })
  })
})

test("the spacing grips: hover shows an element's padding as bands, a drag picks it and moves its padding by the pixel, Escape puts it back", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await byThePixel(page)
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.move(card.x + 6, card.y + 6)
    const bands = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grips"] .floatprompt-grip')].map((g) => ({ id: g.dataset.id, value: g.textContent, grow: g.dataset.grow, cursor: getComputedStyle(g).cursor })),
      )
    // The card has no margin, so no margin bands render. Padding shows a band for every side including 0px.
    // Drag direction is measured per band from how the element's edge moves; cursor is a plain two-way resize.
    expect((await bands()).filter((b) => b.id?.startsWith("margin"))).toEqual([])
    expect((await bands()).filter((b) => b.id?.startsWith("padding"))).toEqual([
      { id: "padding-top", value: "24", grow: "down", cursor: "ns-resize" },
      { id: "padding-right", value: "24", grow: "right", cursor: "ew-resize" },
      { id: "padding-bottom", value: "24", grow: "down", cursor: "ns-resize" },
      { id: "padding-left", value: "24", grow: "right", cursor: "ew-resize" },
    ])
    // A fixed-height box grows its bottom padding inward, so dragging up increases it.
    expect(
      await page.evaluate(() => {
        const card = document.querySelectorAll<HTMLElement>(".card")[1] as HTMLElement
        card.style.boxSizing = "border-box"
        card.style.height = "200px"
        return true
      }),
    ).toBe(true)
    const pro = await boxOf(page, ".card", 1)
    await page.mouse.move(pro.x + 6, pro.y + 6)
    expect((await bands()).find((b) => b.id === "padding-bottom")?.grow).toBe("up")
    await page.evaluate(() => {
      const card = document.querySelectorAll<HTMLElement>(".card")[1] as HTMLElement
      card.style.removeProperty("box-sizing")
      card.style.removeProperty("height")
    })
    await page.mouse.move(card.x + 6, card.y + 6)
    // Decoration only: hidden from assistive tech, marked as FloatPrompt's overlays mark theirs.
    expect(await page.evaluate(() => { const r = document.querySelector('[data-floatprompt="grips"]'); return [r?.getAttribute("aria-hidden"), r?.hasAttribute("data-floatprompt-overlay")] })).toEqual(["true", true])

    // Dragging the top band down 16px picks the card and updates all linked sides together to 40px.
    const top = await boxOf(page, '.floatprompt-grip[data-id="padding-top"]')
    await page.mouse.move(top.x + top.width / 2, top.y + top.height / 2)
    await page.mouse.down()
    await page.mouse.move(top.x + top.width / 2, top.y + top.height / 2 + 16, { steps: 5 })
    await page.mouse.up()
    await frames(page)
    const after = await state(page)
    expect(after.pickedName).toBe("div.card")
    expect(after.values).toMatchObject({ padding: 40, "padding-top": 40, "padding-right": 40, "padding-left": 40 })
    expect(await page.evaluate(() => { const c = getComputedStyle(document.querySelector(".card") as Element); return [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft] })).toEqual(["40px", "40px", "40px", "40px"])
    // Target stays on through the pick, and the sides stay linked and hidden.
    expect(await page.evaluate(() => ({
      spacing: document.querySelector('.floatprompt-modebox[data-mode="target"] button')?.getAttribute("aria-pressed"),
      sides: !(document.querySelector(".floatprompt-sides") as HTMLElement | null)?.hidden,
      count: document.querySelector(".floatprompt-count")?.textContent,
    }))).toMatchObject({ spacing: "true", sides: false })

    // The sides open: a side's band moves only that side.
    await page.getByRole("radio", { name: "Padding: each side" }).click()
    await page.mouse.move(card.x + 6, card.y + 6)
    const right = await boxOf(page, '.floatprompt-grip[data-id="padding-right"]')
    await page.mouse.move(right.x + right.width / 2, right.y + right.height / 2)
    await page.mouse.down()
    // The card's right edge moves right as its right padding grows: to the right adds.
    await page.mouse.move(right.x + right.width / 2 + 8, right.y + right.height / 2, { steps: 5 })
    await page.mouse.up()
    await frames(page)
    expect(await page.evaluate(() => { const c = getComputedStyle(document.querySelector(".card") as Element); return [c.paddingTop, c.paddingRight] })).toEqual(["40px", "48px"])
    await page.getByRole("radio", { name: "Padding: all sides" }).click()
    await frames(page)

    // Another drag moves by the pixel too. Escape mid-drag puts the side back.
    await page.mouse.move(card.x + 6, card.y + 6)
    const again = await boxOf(page, '.floatprompt-grip[data-id="padding-left"]')
    await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2)
    await page.mouse.down()
    await page.mouse.move(again.x + again.width / 2 + 7, again.y + again.height / 2, { steps: 4 })
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".card") as Element).paddingLeft)).toBe("47px")
    await page.keyboard.press("Escape")
    await page.mouse.up()
    await frames(page)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".card") as Element).paddingLeft)).toBe("40px")

    // Target off: the grips go.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    expect(await page.evaluate(() => document.querySelector('[data-floatprompt="grips"]'))).toBeNull()
  })
})

test("the grips' gaps, sides at 0, and Cmd-Z taking back a drag and Shift-Cmd-Z putting it back", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const ids = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grips"] .floatprompt-grip')].map((g) => `${g.dataset.id}=${g.textContent}`))
    const gap = () => page.evaluate(() => getComputedStyle(document.querySelector(".pricing") as Element).columnGap)
    // Between the two cards: the row's flex gap renders a band, and 0px padding sides render bands too (no margin bands).
    const one = await boxOf(page, ".card", 0)
    const two = await boxOf(page, ".card", 1)
    const between = { x: (one.x + one.width + two.x) / 2, y: one.y + 40 }
    await page.mouse.move(between.x, between.y)
    const shown = await ids()
    expect(shown).toContain("column-gap=24")
    expect(shown).toHaveLength(5)
    expect(shown.filter((b) => b !== "column-gap=24").every((b) => b.endsWith("=0"))).toBe(true)

    // Drag the gap 8px right: the row is picked, and its gap lands on 32.
    const band = await boxOf(page, '.floatprompt-grip[data-id="column-gap"]')
    await page.mouse.move(band.x + band.width / 2, band.y + band.height / 2)
    await page.mouse.down()
    await page.mouse.move(band.x + band.width / 2 + 8, band.y + band.height / 2, { steps: 4 })
    // Mid-drag, the panel's Gap slider updates live alongside the canvas band.
    expect(await page.evaluate(() => (document.querySelector('[data-floatprompt] floatprompt-slider[data-id="gap"]') as HTMLElement & { api: { getValue: () => number } }).api.getValue())).toBe(32)
    await page.mouse.up()
    await frames(page)
    expect(await gap()).toBe("32px")
    expect((await state(page)).pickedName).toBe("section.pricing")

    // Cmd-Z takes it back; Shift-Cmd-Z puts it back.
    await page.mouse.move(10, 10)
    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect(await gap()).toBe("24px")
    await page.keyboard.press("ControlOrMeta+Shift+z")
    await frames(page)
    expect(await gap()).toBe("32px")
  })
})

test("a grip adds the way its band grows on the page, its cursor the two-way resize, one pixel of pointer a pixel of value", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await byThePixel(page)
    await page.evaluate(() => {
      // An auto-height block grows downward as bottom padding increases, so dragging down increases it.
      const block = document.createElement("div")
      block.id = "block"
      block.textContent = "Notes that stay put"
      block.style.cssText = "margin: 8px 0 16px; padding: 0 0 20px; font: 40px/1 system-ui; background: #eee;"
      // A centered box: both edges of a side's band move apart alike, so its own side's way adds.
      const box = document.createElement("div")
      box.id = "centered"
      box.textContent = "Centered"
      box.style.cssText = "width: 200px; margin: 40px auto 0; padding: 20px; background: #eee;"
      document.body.prepend(block, box)
    })
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const grow = (id: string) => page.locator(`.floatprompt-grip[data-id="${id}"]`).getAttribute("data-grow")
    const cursor = (id: string) => page.locator(`.floatprompt-grip[data-id="${id}"]`).evaluate((g) => getComputedStyle(g).cursor)
    const block = await boxOf(page, "#block")
    await page.mouse.move(block.x + block.width / 2, block.y + 10)
    await frames(page)
    expect(await grow("padding-bottom")).toBe("down")
    expect(await grow("padding-top")).toBe("down")
    expect(await grow("margin-bottom")).toBe("down")
    expect(await cursor("padding-bottom")).toBe("ns-resize")
    expect(await cursor("padding-left")).toBe("ew-resize")
    // Dragged down, the bottom padding grows, its edge under the pointer the whole way.
    const band = await boxOf(page, '.floatprompt-grip[data-id="padding-bottom"]')
    await page.mouse.move(band.x + band.width / 2, band.y + band.height / 2)
    await page.mouse.down()
    await page.mouse.move(band.x + band.width / 2, band.y + band.height / 2 + 12, { steps: 6 })
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#block") as Element).paddingBottom)).toBe("32px")
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-floatprompt-gripping"))).toBe("y")
    const grown = await boxOf(page, '.floatprompt-grip[data-id="padding-bottom"]')
    // Only the bottom: its first drag picks the block, whose uneven sides stay their own.
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#block") as Element).paddingTop)).toBe("0px")
    expect(Math.round(grown.y + grown.height - (band.y + band.height))).toBe(12)
    // Past where it started and back, it never turns: back up to zero, and no lower.
    await page.mouse.move(band.x + band.width / 2, band.y + band.height / 2 - 40, { steps: 8 })
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#block") as Element).paddingBottom)).toBe("0px")
    await page.keyboard.press("Escape")
    await page.mouse.up()
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#block") as Element).paddingBottom)).toBe("20px")

    const centered = await boxOf(page, "#centered")
    await page.mouse.move(centered.x + 5, centered.y + centered.height / 2)
    await frames(page)
    expect(await grow("padding-left")).toBe("left")
    expect(await grow("padding-right")).toBe("right")
    const left = await boxOf(page, '.floatprompt-grip[data-id="padding-left"]')
    await page.mouse.move(left.x + left.width / 2, left.y + left.height / 2)
    await page.mouse.down()
    await page.mouse.move(left.x + left.width / 2 - 10, left.y + left.height / 2, { steps: 5 })
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#centered") as Element).paddingLeft)).toBe("30px")
    await page.mouse.up()
  })
})

test("a picked element's sides show as they are on the page: one value, closed under All; different, each its own row", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await byThePixel(page)
    await page.evaluate(() => {
      for (const [id, padding] of [["even", "8px"], ["uneven", "8px 8px 20px"]] as const) {
        const box = document.createElement("div")
        box.id = id
        box.textContent = id
        box.style.cssText = `padding: ${padding}; margin: 0 0 8px; background: #eee;`
        document.body.prepend(box)
      }
    })
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const pickAt = async (sel: string) => {
      const b = await boxOf(page, sel)
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
      await frames(page)
    }
    const shown = () =>
      page.evaluate(() => {
        const set = document.querySelector<HTMLElement>('[data-floatprompt] .floatprompt-sideset[data-base="padding"]')
        return { mode: set?.dataset.sidesMode ?? null, open: !set?.querySelector<HTMLElement>(".floatprompt-sides")?.hidden }
      })
    const set = (id: string, v: number) => page.evaluate(([i, n]) => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue(i as string, n), [id, v])
    // In code: even closed in All, uneven open in Each side.
    await pickAt("#even")
    expect(await shown()).toEqual({ mode: "all", open: false })
    await pickAt("#uneven")
    expect(await shown()).toEqual({ mode: "sides", open: true })
    // The uneven one made even on the page, the even one made uneven: picked again, each shows as it is now.
    await set("padding-bottom", 8)
    await pickAt("#even")
    await page.getByRole("radio", { name: "Padding: each side" }).click()
    await set("padding-left", 30)
    await pickAt("#uneven")
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#uneven") as Element).padding)).toBe("8px")
    expect(await shown()).toEqual({ mode: "all", open: false })
    await pickAt("#even")
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#even") as Element).paddingLeft)).toBe("30px")
    expect(await shown()).toEqual({ mode: "sides", open: true })
  })
})

test("Increments, first in a picked element's Spacing: locked at 4px, a slider's drag, its keys and a grip's drag land on the step; unlocked, the pixel", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await page.evaluate(() => {
      const box = document.createElement("div")
      box.id = "odd"
      box.textContent = "Odd"
      box.style.cssText = "padding: 13px; margin: 0 0 8px; background: #eee;"
      document.body.prepend(box)
    })
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const odd = await boxOf(page, "#odd")
    await page.mouse.click(odd.x + odd.width / 2, odd.y + odd.height / 2)
    await frames(page)
    // Switch Increments Scope from default Global to Per element so Units appears inside a picked element's Spacing.
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    await page.locator('[data-settings-inline] [data-id="floatprompt-snap-scope"]').getByRole("radio", { name: "Per element" }).click()
    await frames(page)
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    // Per-element Increments sits first inside the picked element: step slider at 4px, 1px = free movement.
    const increments = () =>
      page.evaluate(() => {
        const row = document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-row[data-increments]")
        const group = row?.closest("floatprompt-collapsible")
        return {
          heading: group?.querySelector(".floatprompt-headname")?.textContent?.trim(),
          first: group?.querySelector("floatprompt-collapsible-panel > *") === row,
          labels: [...(row?.querySelectorAll(".floatprompt-labeltext") ?? [])].map((l) => l.textContent),
          step: row?.querySelector("floatprompt-slider floatprompt-slider-value")?.textContent,
        }
      })
    expect(await increments()).toEqual({ heading: "div#odd", first: true, labels: ["Increments"], step: "4" })
    const pad = () => page.evaluate(() => getComputedStyle(document.querySelector("#odd") as Element).paddingTop)
    // The code's 13px stays until it's moved: Reset and Escape put back exactly 13.
    expect(await pad()).toBe("13px")
    // An arrow key from 13 lands on the next step up, 16, then 20; down from 20 is 16.
    await page.locator('floatprompt-slider[data-id="padding"] input[role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    expect(await pad()).toBe("16px")
    await page.keyboard.press("ArrowRight")
    expect(await pad()).toBe("20px")
    await page.keyboard.press("ArrowLeft")
    expect(await pad()).toBe("16px")
    // A drag of the slider lands on multiples of 4 only.
    const track = await boxOf(page, '[data-floatprompt] floatprompt-slider[data-id="padding"] floatprompt-slider-control')
    const seen = new Set<string>()
    await page.mouse.move(track.x + track.width * 0.2, track.y + track.height / 2)
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(track.x + track.width * (0.2 + i * 0.013), track.y + track.height / 2)
      await frames(page)
      seen.add(await pad())
    }
    await page.mouse.up()
    for (const v of seen) expect(parseFloat(v) % 4, v).toBe(0)
    // Reset puts back the code's 13px exactly.
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    await frames(page)
    expect(await pad()).toBe("13px")
    // A grip's drag lands on the step too, and Escape puts back 13.
    await page.mouse.move(odd.x + odd.width / 2, odd.y + 4)
    await frames(page)
    const band = await boxOf(page, '.floatprompt-grip[data-id="padding-top"]')
    const way = (await page.locator('.floatprompt-grip[data-id="padding-top"]').getAttribute("data-grow")) === "up" ? -1 : 1
    await page.mouse.move(band.x + band.width / 2, band.y + band.height / 2)
    await page.mouse.down()
    await page.mouse.move(band.x + band.width / 2, band.y + band.height / 2 + way * 6, { steps: 6 })
    expect(await pad()).toBe("20px")
    await page.keyboard.press("Escape")
    await page.mouse.up()
    expect(await pad()).toBe("13px")
    // A step of 8, then unlocked: kept for the origin, and drags move by the pixel again.
    // Step slider settles on 1, 2, 4, 8, 12, 16, 20, or 24 when dragged/keyed, and accepts any integer px when typed.
    const stepSlider = page.locator(`[data-floatprompt] .floatprompt-row[data-increments] floatprompt-slider`)
    await page.evaluate(() => {
      const vp = document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-viewport")
      if (vp) vp.scrollTop = 0
    })
    await frames(page)
    const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem("floatprompt:increments") ?? "null"))
    const stepTrack = await boxOf(page, "[data-floatprompt] .floatprompt-row[data-increments] floatprompt-slider-control")
    const stops = new Set<number>()
    await page.mouse.move(stepTrack.x + stepTrack.width * 0.12, stepTrack.y + stepTrack.height / 2)
    await page.mouse.down()
    for (let i = 1; i <= 16; i++) {
      await page.mouse.move(stepTrack.x + stepTrack.width * (0.12 + i * 0.05), stepTrack.y + stepTrack.height / 2)
      await frames(page)
      stops.add(Number(await stepSlider.evaluate((el) => (el as HTMLElementTagNameMap["floatprompt-slider"]).api.getValue())))
    }
    await page.mouse.up()
    for (const v of stops) expect([1, 2, 4, 8, 12, 16, 20, 24], String(v)).toContain(v)
    await stepSlider.locator('input[role="slider"]').focus()
    await page.keyboard.press("Home")
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("ArrowRight")
    expect((await kept()).step).toBe(4)
    await page.keyboard.press("ArrowRight")
    expect((await kept()).step).toBe(8)
    await stepSlider.locator(".floatprompt-value").dblclick()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("6")
    await page.keyboard.press("Enter")
    await frames(page)
    expect((await kept()).step).toBe(6)
    await stepSlider.locator('input[role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    expect((await kept()).step).toBe(8)
    // Setting step to 1px via Home restores free 1px movement.
    await page.keyboard.press("Home")
    await frames(page)
    expect(await kept()).toMatchObject({ step: 1, scope: "element" })
    expect(await increments()).toMatchObject({ step: "1" })
    await page.locator('floatprompt-slider[data-id="padding"] input[role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    expect(await pad()).toBe("14px")
  })
})

test("a click on a grip, even with a small wobble, never changes a value: it picks the element under it", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.move(card.x + 6, card.y + 6)
    const top = await boxOf(page, '.floatprompt-grip[data-id="padding-top"]')
    // A press that moves 2px, under UI SDK's drag threshold, then lets go.
    await page.mouse.move(top.x + 40, top.y + top.height / 2)
    await page.mouse.down()
    await page.mouse.move(top.x + 41, top.y + top.height / 2 + 2, { steps: 2 })
    await page.mouse.up()
    await frames(page)
    const s = await state(page)
    expect(s.cards).toEqual(["", ""])
    expect(s.pickedName).toBe("div.card")
    expect(s.values).toMatchObject({ "padding-top": 24 })
  })
})

test("a picked element's changes outlive a reload: on the page at once, counted in Values, and Reset gives every one back", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 120, card.y + 40)
    await frames(page)
    // Each card alone, for this test.
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", 40))
    // Picking the other card leaves the first's change on the page.
    const pro = await boxOf(page, ".card", 1)
    await page.mouse.click(pro.x + 120, pro.y + 40)
    await frames(page)
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("border-radius", 20))

    // Reload: both changes persist on the page before picking anything, and the footer counts them.
    await page.reload()
    await drawPicker(page)
    const cards = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".card")].map((c) => getComputedStyle(c).paddingTop + " " + getComputedStyle(c).borderTopLeftRadius))
    expect(await cards()).toEqual(["40px 12px", "24px 20px"])
    const count = () => page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)
    expect(await count()).toBe("2 changed")

    // Picking one (both cards alike, the default again after a reload): nothing jumps, each card's own change stays
    // its own, and the count stays.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const first = await boxOf(page, ".card", 0)
    await page.mouse.click(first.x + 120, first.y + 40)
    await frames(page)
    expect(await cards()).toEqual(["40px 12px", "24px 20px"])
    expect(await count()).toBe("2 changed")

    // Reset restores every changed element back to its original styles.
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    expect(await cards()).toEqual(["24px 12px", "24px 12px"])
    expect(await count()).toBe("Matches code")
    // And it stays that way through a reload.
    await page.reload()
    await drawPicker(page)
    expect(await cards()).toEqual(["24px 12px", "24px 12px"])
    expect(await count()).toBe("Matches code")
  })
})

test("All like it: by default a pick's values change every element like it, its words only its own; off, it alone", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 120, card.y + 40)
    await frames(page)
    // The switch, on, says how many; both cards carry the stroke, the tag only the picked one's, with the count.
    const look = () =>
      page.evaluate(() => ({
        same: document.querySelector('floatprompt-switch[data-id="floatprompt-same"]')?.closest(".floatprompt-row")?.textContent?.trim(),
        on: document.querySelector('floatprompt-switch[data-id="floatprompt-same"]')?.hasAttribute("data-checked"),
        strokes: document.querySelectorAll('[data-floatprompt="pick-selection"]:not([hidden])').length,
        tags: [...document.querySelectorAll<HTMLElement>('[data-floatprompt="pick-selection"]:not([data-notag])')].map((b) => b.textContent),
      }))
    expect(await look()).toEqual({ same: "Edit all instances", on: true, strokes: 2, tags: ["div.card × 2"] })
    // A size changes both cards; Values counts it once.
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", 32))
    expect((await state(page)).cards).toEqual(["padding: 32px;", "padding: 32px;"])
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("1 changed")
    // Off: the card alone, its stroke alone; the change to both stays on the page.
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    expect(await look()).toMatchObject({ on: false, strokes: 1, tags: ["div.card"] })
    expect((await state(page)).cards).toEqual(["padding: 32px;", "padding: 32px;"])
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    expect((await state(page)).cards).toEqual(["", ""])
  })
})

test("headings stay under the header while their section scrolls, a picked element's groups under its name; an open panel's edge shows its grip on hover", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 420 })
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    const read = () =>
      page.evaluate(() => {
        const head = document.querySelector<HTMLElement>("[data-floatprompt] [data-element] > .floatprompt-headrow")!
        const header = document.querySelector<HTMLElement>('[data-floatprompt] [data-kind="header"]')!
        return { gap: Math.round(head.getBoundingClientRect().top - header.getBoundingClientRect().bottom), ground: getComputedStyle(head, "::before").backgroundColor }
      })
    // Scrolled well into the card's groups, its name sits 4px under the header hairline, on the panel's ground.
    await page.evaluate(() => (document.querySelector("[data-floatprompt] .floatprompt-viewport") as HTMLElement).scrollTop = 300)
    await frames(page)
    const pinned = await read()
    expect(Math.abs(pinned.gap - 4)).toBeLessThanOrEqual(1)
    expect(pinned.ground).not.toBe("rgba(0, 0, 0, 0)")
    // Each scrolled group heading sticks right under the element's name over the rows passing beneath it.
    // Whichever group is under the name at a scroll point: tried at a few, since a group going by is pushed off.
    const stuckAt = () => page.evaluate(() => {
      const element = document.querySelector<HTMLElement>("[data-floatprompt] [data-element] > .floatprompt-headrow")!.getBoundingClientRect()
      const heads = [...document.querySelectorAll<HTMLElement>("[data-floatprompt] [data-element] floatprompt-collapsible.floatprompt-well > .floatprompt-headrow")]
      const stuck = heads.find((h) => Math.abs(h.getBoundingClientRect().top - element.bottom) <= 1)
      if (!stuck) return null
      const r = stuck.getBoundingClientRect()
      const over = document.elementFromPoint(r.right - 40, r.top + r.height / 2)
      return { words: stuck.textContent?.trim(), on: stuck.contains(over) }
    })
    const found: Array<{ words?: string; on: boolean }> = []
    for (const y of [100, 140, 180, 220]) {
      await page.evaluate((y) => { (document.querySelector("[data-floatprompt] .floatprompt-viewport") as HTMLElement).scrollTop = y }, y)
      await frames(page)
      const one = await stuckAt()
      if (one) found.push(one)
    }
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((f) => f.on)).toBe(true)

    // The bottom resize edge is a live hit target directly on the panel's lower border.
    const edgeHit = await page.evaluate(() => {
      const edge = document.querySelector<HTMLElement>('[data-floatprompt="launcher"] > .floatprompt-edge[data-resize="s"]')!
      const r = edge.getBoundingClientRect()
      return {
        height: r.height,
        width: r.width,
        cursor: getComputedStyle(edge).cursor,
        hit: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === edge,
      }
    })
    expect(edgeHit.width).toBeGreaterThan(100)
    expect(edgeHit.height).toBeGreaterThan(0)
    expect(edgeHit.cursor).toBe("ns-resize")
    expect(edgeHit.hit).toBe(true)
  })
})

test("the pinned edge: the lowest pinned heading casts a shadow while controls pass under it, the foot one above it, open or folded; its line only when nothing's under it", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 520 })
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    const scrollTo = async (y: number) => {
      await page.evaluate((y) => { document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-viewport")!.scrollTop = y }, y)
      await frames(page)
      await page.waitForTimeout(400)
    }
    const edges = () =>
      page.evaluate(() => {
        const pinned = [...document.querySelectorAll<HTMLElement>("[data-floatprompt] [data-pinned]")]
        const foot = document.querySelector<HTMLElement>('[data-floatprompt] [data-kind="foot"]')!
        return {
          pinned: pinned.length,
          shadow: pinned[0] ? getComputedStyle(pinned[0], "::after").opacity : null,
          covering: foot.hasAttribute("data-covering"),
          footShadow: getComputedStyle(foot, "::after").opacity,
          // Shadow sits above the footer pointing upward, never below it outside the panel.
          footShadowAbove: parseFloat(getComputedStyle(foot, "::after").top) < 0 && getComputedStyle(foot, "::after").backgroundImage.startsWith("linear-gradient(to top"),
          line: getComputedStyle(foot).borderTopColor !== "rgba(0, 0, 0, 0)",
        }
      })
    // At the top nothing passes under the header, and the footer covers controls below with its shadow instead of a line.
    await scrollTo(0)
    expect(await edges()).toMatchObject({ pinned: 0, covering: true, footShadow: "1", footShadowAbove: true, line: false })
    // Scrolled: exactly one pinned row casts a shadow.
    await scrollTo(140)
    expect(await edges()).toMatchObject({ pinned: 1, shadow: "1" })
    // At the very bottom the foot covers nothing: its line is back.
    await scrollTo(100000)
    expect(await edges()).toMatchObject({ covering: false, footShadow: "0", line: true })
  })
})

test("a spacing slider under the pointer shows its bands on the page, striped as if dragged", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    const lit = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grips"] .floatprompt-grip[data-active]')].map((g) => g.dataset.id))
    // Hovering Padding highlights all four padding bands on the card.
    const padding = await boxOf(page, 'floatprompt-slider[data-id="padding"]')
    await page.mouse.move(padding.x + padding.width / 2, padding.y + padding.height / 2)
    await frames(page)
    expect(await lit()).toEqual(["padding-top", "padding-right", "padding-bottom", "padding-left"])
    // While dragging the slider, the canvas bands track the card's padding live on every step.
    const top = () =>
      page.evaluate(() => {
        const band = document.querySelector<HTMLElement>('[data-floatprompt="grips"] .floatprompt-grip[data-id="padding-top"]')
        return [band?.textContent, Math.round(band?.getBoundingClientRect().height ?? 0), parseFloat(getComputedStyle(document.querySelector(".card")!).paddingTop)]
      })
    const track = await boxOf(page, '[data-floatprompt] floatprompt-slider[data-id="padding"] floatprompt-slider-control')
    await page.mouse.move(track.x + track.width * 0.2, track.y + track.height / 2)
    await page.mouse.down()
    for (const at of [0.25, 0.3, 0.35]) {
      await page.mouse.move(track.x + track.width * at, track.y + track.height / 2)
      await frames(page)
      const [words, height, pad] = await top()
      expect([Number(words), height]).toEqual([pad, pad])
    }
    await page.mouse.up()
    // Its keys too, lit while it has focus.
    await page.mouse.move(padding.x - 60, padding.y + padding.height / 2)
    await page.locator('floatprompt-slider[data-id="padding"] input[role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    await frames(page)
    const [words, height, pad] = await top()
    expect([Number(words), height]).toEqual([pad, pad])
    // Off it, they go.
    await page.locator('floatprompt-slider[data-id="padding"] input[role="slider"]').blur()
    await page.mouse.move(padding.x - 60, padding.y + padding.height / 2)
    await frames(page)
    expect(await lit()).toEqual([])
  })
})

test("the panel's height follows its content: a height set by hand is a ceiling, never empty room", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 800 })
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    const height = () => page.evaluate(() => Math.round(document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')!.getBoundingClientRect().height))
    const edit = page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')
    await edit.click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    // A picked card's panel, as tall as the window allows: its height, set by a double click on the header's bar.
    const bar = await boxOf(page, "[data-floatprompt] .floatprompt-header")
    await page.mouse.dblclick(bar.x + bar.width / 2, bar.y + bar.height / 2)
    await page.waitForTimeout(500)
    const tall = await height()
    // Target off: the panel shrinks dynamically to match its shorter root content.
    await edit.click()
    await frames(page)
    await page.waitForTimeout(300)
    const small = await height()
    expect(small).toBeLessThan(tall / 2)
    // Picked again, it grows back, never past the height set.
    await edit.click()
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    await page.waitForTimeout(300)
    const again = await height()
    expect(again).toBeGreaterThan(small)
    expect(again).toBeLessThanOrEqual(tall)
  })
})

test("a panel sized while it shows little keeps no ceiling: the next pick grows it again, and a tiny kept height is let go", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 800 })
    // Stored heights smaller than OPEN_ROOM (e.g. 92px) are ignored so the panel never stays stuck tiny.
    await page.evaluate(() => {
      localStorage.clear()
      localStorage.setItem("floatprompt:launcher-size", JSON.stringify({ width: 0, height: 92 }))
    })
    await drawPicker(page)
    const height = () => page.evaluate(() => Math.round(document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')!.getBoundingClientRect().height))
    const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem("floatprompt:launcher-size") ?? "null"))
    const edit = page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')
    const card = await boxOf(page, ".card", 0)
    const pickCard = async () => {
      await page.mouse.click(card.x + 20, card.y + 30)
      await frames(page)
      await page.waitForTimeout(300)
    }
    await edit.click()
    await pickCard()
    expect(await height()).toBeGreaterThan(300)
    // Edit on with nothing picked: Select an element…, a short panel. Its bottom edge dragged and let go keeps no
    // ceiling, and the next pick is as tall as before.
    await edit.click()
    await edit.click()
    await frames(page)
    await page.waitForTimeout(300)
    const short = await height()
    expect(short).toBeLessThan(150)
    const edge = await boxOf(page, '[data-floatprompt="launcher"] [data-resize="s"]')
    await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2)
    await page.mouse.down()
    await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2 - 30, { steps: 5 })
    await page.mouse.up()
    await frames(page)
    expect((await kept())?.height ?? 0).toBe(0)
    await pickCard()
    expect(await height()).toBeGreaterThan(300)
  })
})

test("entering Edit waiting, picking a new element, and unpicking cancel any previous dragged height", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 800 })
    await page.evaluate(() => {
      localStorage.clear()
      localStorage.setItem("floatprompt:indicator-corner", "top-right")
    })
    await drawPicker(page)
    const measure = () =>
      page.evaluate(() => {
        const l = document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')!
        return {
          height: Math.round(l.getBoundingClientRect().height),
          sized: l.hasAttribute("data-sized-height"),
          kept: JSON.parse(localStorage.getItem("floatprompt:launcher-size") ?? "null"),
        }
      })
    const dragBottomTo = async (targetY: number) => {
      const edge = await boxOf(page, '[data-floatprompt="launcher"] [data-resize="s"]')
      await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2)
      await page.mouse.down()
      await page.mouse.move(edge.x + edge.width / 2, targetY, { steps: 6 })
      await page.mouse.up()
      await frames(page)
    }

    // 1. Drag main panel taller (creating empty space above Values with data-sized-height).
    await dragBottomTo(560)
    const stretched = await measure()
    expect(stretched.height).toBeGreaterThan(450)
    expect(stretched.sized).toBe(true)

    // 2. Turn Target on (waiting state: Element / Select an element...): preserves panel height instead of collapsing tiny.
    const edit = page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')
    await edit.click()
    await frames(page)
    const waiting = await measure()
    expect(Math.abs(waiting.height - stretched.height)).toBeLessThanOrEqual(2)
    expect(waiting.sized).toBe(true)

    // 3. Drag the waiting panel tall, then pick an element: picked panel opens at its own full height (not clipped or stretched).
    await dragBottomTo(320)
    expect((await measure()).sized).toBe(true)
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    await page.waitForTimeout(300)
    const picked = await measure()
    expect(picked.height).toBeGreaterThan(450)
    expect(picked.sized).toBe(false)
    expect(picked.kept?.height ?? 0).toBe(0)

    // 4. Drag picked element short, then pick a different element: new picked panel opens at its own full height.
    await dragBottomTo(350)
    const shrunk = await measure()
    expect(shrunk.height).toBeLessThan(picked.height - 80)
    expect(shrunk.sized).toBe(true)
    const buy = await boxOf(page, ".buy", 0)
    await page.mouse.click(buy.x + 10, buy.y + 10)
    await frames(page)
    await page.waitForTimeout(300)
    const nextPicked = await measure()
    expect(nextPicked.height).toBeGreaterThan(shrunk.height + 80)
    expect(nextPicked.sized).toBe(false)
    expect(nextPicked.kept?.height ?? 0).toBe(0)

    // 5. Drag picked element short, then turn Edit off: main panel returns at its own height (no dragged height kept).
    await dragBottomTo(350)
    expect((await measure()).sized).toBe(true)
    await edit.click()
    await frames(page)
    await page.waitForTimeout(300)
    const back = await measure()
    expect(back.sized).toBe(false)
    expect(back.kept?.height ?? 0).toBe(0)
  })
})

test("Edit is the icon alone, plain until it's on, then the grips' pink; a double click on the ghost opens every section", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    const edit = () =>
      page.evaluate(() => {
        const b = document.querySelector<HTMLElement>('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')!
        const surface = document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-surface")!
        const probe = document.createElement("i")
        surface.append(probe)
        probe.style.color = "var(--fp-text)"
        const text = getComputedStyle(probe).color
        probe.style.color = "var(--fp-hover)"
        const gray = getComputedStyle(probe).color
        probe.style.color = "var(--fp-grip)"
        const pink = getComputedStyle(probe).color
        probe.style.backgroundColor = "var(--fp-edit-on)"
        const pinkTint = getComputedStyle(probe).backgroundColor
        probe.remove()
        return { words: b.textContent, name: b.getAttribute("aria-label"), width: Math.round(b.getBoundingClientRect().width), ground: getComputedStyle(b).backgroundColor, ink: getComputedStyle(b).color, border: getComputedStyle(b).boxShadow, text, gray, pink, pinkTint, surface: getComputedStyle(surface).backgroundColor }
      })
    // Icon-only Target button with transparent resting background until active.
    const off = await edit()
    expect(off).toMatchObject({ words: "", name: "Target", width: 22, ground: "rgba(0, 0, 0, 0)" })
    // Active state: 16% grip pink fill behind pink icon, no border.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const on = await edit()
    expect(on.ink).toBe(on.pink)
    expect(on.ground).toBe(on.pinkTint)
    expect(on.border).toBe("none")
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()

    // With every section collapsed, double-clicking the ghost expands all sections.
    await page.evaluate(() => { for (const c of document.querySelectorAll<HTMLElement & { api: { setOpen: (o: boolean) => void } }>("[data-floatprompt] floatprompt-collapsible")) c.api.setOpen(false) })
    await frames(page)
    await page.locator(".floatprompt-ghost").dblclick()
    await frames(page)
    const opened = await page.evaluate(() => ({
      open: (document.querySelector("floatprompt-popover-content[data-floatprompt]") as HTMLElement).hasAttribute("data-collapsed") === false,
      folded: [...document.querySelectorAll<HTMLElement>("[data-floatprompt] floatprompt-collapsible")].filter((c) => !c.closest("[hidden]") && !c.hasAttribute("data-open")).length,
    }))
    expect(opened).toEqual({ open: true, folded: 0 })
    // From closed too: a double click on the chip opens it, every section open.
    await page.evaluate(() => { for (const c of document.querySelectorAll<HTMLElement & { api: { setOpen: (o: boolean) => void } }>("[data-floatprompt] floatprompt-collapsible")) c.api.setOpen(false) })
    await page.locator(".floatprompt-ghost").click()
    await page.waitForTimeout(400)
    expect(await page.evaluate(() => (document.querySelector("floatprompt-popover-content[data-floatprompt]") as HTMLElement).hasAttribute("data-collapsed"))).toBe(true)
    await page.locator(".floatprompt-ghost").dblclick()
    await frames(page)
    expect(await page.evaluate(() => ({
      open: !(document.querySelector("floatprompt-popover-content[data-floatprompt]") as HTMLElement).hasAttribute("data-collapsed"),
      folded: [...document.querySelectorAll<HTMLElement>("[data-floatprompt] floatprompt-collapsible")].filter((c) => !c.closest("[hidden]") && !c.hasAttribute("data-open")).length,
    }))).toEqual({ open: true, folded: 0 })
  })
})

test("minimal footer shows Settings toggle, Matches code, and 24px primary Copy at zero, with Reset hidden until changed", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    const buttons = () =>
      page.evaluate(() => ({
        settings: Boolean(document.querySelector('[data-floatprompt] [data-foot="settings"] button')),
        count: document.querySelector('[data-floatprompt] .floatprompt-count')?.textContent,
        resetHidden: Boolean(document.querySelector('[data-floatprompt] [data-foot="reset"]')?.closest("[hidden]")),
        copy: document.querySelector('[data-floatprompt] [data-foot="copy"] button')?.textContent,
        copyPrimary: Boolean(document.querySelector('[data-floatprompt] [data-foot="copy"] button[data-primary]')),
        setDefault: Boolean(document.querySelector('[data-floatprompt] [data-foot="default"]')),
      }))
    expect(await buttons()).toEqual({ settings: true, count: "Matches code", resetHidden: true, copy: "Copy", copyPrimary: true, setDefault: false })
  })
})

test("Settings inline from footer: Theme sets the panel and launcher light, dark or the Mac's, at once, and it's kept", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    const look = () =>
      page.evaluate(() => {
        const root = (window as unknown as { panel: { element: HTMLElement } }).panel.element
        const order = [...root.querySelectorAll<HTMLElement>(".floatprompt-surface > .floatprompt-band:not([hidden])")].map((b) => b.dataset.kind)
        return {
          theme: root.dataset.theme,
          launcher: root.closest<HTMLElement>('[data-floatprompt="launcher"]')?.dataset.theme,
          last: order.at(-1),
          inlineVisible: Boolean(root.querySelector<HTMLElement>("[data-settings-inline]:not([hidden])")),
          kept: localStorage.getItem("floatprompt:theme"),
        }
      })
    // Inline Settings starts closed, and the minimal foot is last.
    expect(await look()).toEqual({ theme: "dark", launcher: "dark", last: "foot", inlineVisible: false, kept: null })
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    // Light: the panel and launcher at once, and kept for the origin.
    // Three icon tabs in one row (monitor / sun / moon for System / Light / Dark).
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll('[data-settings-inline] [data-id="floatprompt-theme"] floatprompt-segmented-control-item')].map((o) => [
          o.getAttribute("aria-label"),
          Boolean(o.querySelector("svg")),
        ]),
      ),
    ).toEqual([["System", true], ["Light", true], ["Dark", true]])
    await page.locator('[data-settings-inline] [data-id="floatprompt-theme"] floatprompt-segmented-control-item[aria-label="Light"]').click()
    expect(await look()).toMatchObject({ theme: "light", launcher: "light", inlineVisible: true, kept: "light" })
    // System: the Mac's look (the test browser's is light), following it live.
    await page.locator('[data-settings-inline] [data-id="floatprompt-theme"] floatprompt-segmented-control-item[aria-label="System"]').click()
    await page.emulateMedia({ colorScheme: "dark" })
    await frames(page)
    expect(await look()).toMatchObject({ theme: "dark", kept: "system" })
    await page.emulateMedia({ colorScheme: "light" })
    await frames(page)
    expect(await look()).toMatchObject({ theme: "light" })
    // Kept: drawn again, it's still the Mac's.
    await drawPicker(page)
    expect((await look()).theme).toBe("light")
  })
})

test("Settings Filter switch manually overrides Filter visibility, and 25+ controls auto-enable Filter by default", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    const drawWithCount = (count: number) =>
      page.evaluate(async (n) => {
        const w = window as unknown as {
          FloatPrompt: { floatPrompt: (name: string, d: unknown) => { destroy: () => void } }
          panel?: { destroy: () => void }
        }
        w.panel?.destroy()
        const controls: Record<string, unknown> = {}
        for (let i = 1; i <= n; i++) controls[`c${i}`] = { type: "slider", label: `Item ${i}`, min: 0, max: 100, value: 10 }
        w.panel = w.FloatPrompt.floatPrompt("filter-pref", { panel: "Test", header: true, groups: [{ label: "Layout", controls }], foot: { count: 0 } })
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      }, count)
    const filterState = () =>
      page.evaluate(() => {
        const band = document.querySelector<HTMLElement>("[data-floatprompt] [data-filter-band]")
        const sw = document.querySelector<HTMLElement>('[data-settings-inline] floatprompt-switch[data-id="floatprompt-filter-toggle"]')
        return {
          visible: Boolean(band && !band.hidden),
          checked: sw?.hasAttribute("data-checked") ?? false,
          kept: localStorage.getItem("floatprompt:filter"),
        }
      })

    // Small panel (6 items): Filter is off by default.
    await drawWithCount(6)
    expect(await filterState()).toEqual({ visible: false, checked: false, kept: null })

    // Open inline Settings and flip Filter on manually: Header group hosts Grid, Comments, Filter, Versions in order.
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    expect(
      await page.evaluate(() => {
        const headerWell = [...document.querySelectorAll("[data-settings-inline] .floatprompt-well")].find(
          (w) => w.querySelector(".floatprompt-headname")?.textContent?.trim() === "Header",
        )
        return [...(headerWell?.querySelectorAll(".floatprompt-labeltext") ?? [])].map((el) => el.textContent?.trim())
      }),
    ).toEqual(["Grid", "Comments", "Filter", "Versions"])
    await page.locator('[data-settings-inline] floatprompt-switch[data-id="floatprompt-filter-toggle"]').click()
    await frames(page)
    expect(await filterState()).toEqual({ visible: true, checked: true, kept: "1" })

    // Type into Filter, then turn Filter off: query clears and Filter hides.
    const input = page.locator("[data-floatprompt] floatprompt-input[data-filter] input")
    await input.fill("Item 1")
    await page.locator('[data-settings-inline] floatprompt-switch[data-id="floatprompt-filter-toggle"]').click()
    await frames(page)
    expect(await filterState()).toEqual({ visible: false, checked: false, kept: "0" })
    expect(await input.inputValue()).toBe("")

    // Clear stored override and draw a huge panel (25 items): Filter auto-enables by default.
    await page.evaluate(() => localStorage.removeItem("floatprompt:filter"))
    await drawWithCount(25)
    expect(await filterState()).toEqual({ visible: true, checked: true, kept: null })

    // Settings > Grid tool switch hides/shows the header Grid icon (and its Grid section when off), persisting per origin.
    const gridToolState = () =>
      page.evaluate(() => {
        const btnWrap = document.querySelector<HTMLElement>('[data-floatprompt] floatprompt-tooltip:has([data-foot="grid"])')
        const sw = document.querySelector<HTMLElement>('[data-settings-inline] floatprompt-switch[data-id="floatprompt-tool-grid"]')
        return {
          btnVisible: Boolean(btnWrap && !btnWrap.hidden),
          checked: sw?.hasAttribute("data-checked") ?? false,
          kept: localStorage.getItem("floatprompt:tool-grid"),
        }
      })
    expect(await gridToolState()).toEqual({ btnVisible: true, checked: true, kept: null })
    await page.locator('[data-settings-inline] floatprompt-switch[data-id="floatprompt-tool-grid"]').click()
    await frames(page)
    expect(await gridToolState()).toEqual({ btnVisible: false, checked: false, kept: "0" })
    await page.locator('[data-settings-inline] floatprompt-switch[data-id="floatprompt-tool-grid"]').click()
    await frames(page)
    expect(await gridToolState()).toEqual({ btnVisible: true, checked: true, kept: "1" })
  })
})

test("Grid top heading hosts Figma-style Grid/Columns/Rows/Page modes (opt-out via grid: false), and Settings hosts Snapping, Grips, and Get the app", async () => {
  await withLocal(async (open, context) => {
    await emulatePlatform(context(), "macOS")
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)

    // 0. Grid sits as its own folded top-level section (no extra Page wrapper, and Grid is not inside Settings).
    expect(
      await page.evaluate(() => ({
        gridHeading: document.querySelector("[data-floatprompt] [data-grid-section] .floatprompt-headname")?.textContent?.trim(),
        gridOpen: document.querySelector("[data-floatprompt] [data-grid-section]")?.hasAttribute("data-open"),
        gridInSettings: Boolean(document.querySelector('[data-settings-inline] [data-id="floatprompt-grid"]')),
        typeIcons: [...document.querySelectorAll('[data-id="floatprompt-grid-type"] floatprompt-segmented-control-item')].map((el) => [
          el.getAttribute("aria-label"),
          Boolean(el.querySelector("svg")),
        ]),
        hasCssGridsSwitch: Boolean(document.querySelector('[data-id="floatprompt-grid-page"]')),
      })),
    ).toEqual({
      gridHeading: "Grid",
      gridOpen: false,
      gridInSettings: false,
      typeIcons: [
        ["Grid", true],
        ["Columns", true],
        ["Rows", true],
      ],
      hasCssGridsSwitch: false,
    })

    // Open Grid via the foot toggle (one click shows overlay + opens Grid section) and test all 3 viewport guide modes.
    await page.evaluate(() => {
      const g = document.createElement("div")
      g.id = "test-css-grid"
      g.style.cssText = "display:grid;grid-template-columns:100px 100px;grid-template-rows:40px;gap:8px;width:208px;height:40px;"
      g.innerHTML = "<div>1</div><div>2</div>"
      document.body.append(g)
    })
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    // Mode 1: Grid (uniform full-viewport pixel grid, Pink by default).
    expect(
      await page.evaluate(() => {
        const ov = document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')
        const r = ov?.getBoundingClientRect()
        return {
          hidden: ov?.hidden,
          mode: ov?.dataset.gridMode,
          color: ov?.dataset.gridColor,
          colorVar: ov?.style.getPropertyValue("--fp-live-grid-color"),
          size: ov?.style.getPropertyValue("--fp-live-grid-size"),
          fullWidth: Boolean(r && r.width === window.innerWidth),
          fullHeight: Boolean(r && r.height === window.innerHeight),
          customHidden: document.querySelector('[data-id="floatprompt-grid-color"] [data-grid-swatch="custom"]')?.hasAttribute("hidden"),
        }
      }),
    ).toEqual({ hidden: false, mode: "grid", color: "pink", colorVar: "var(--fp-grip)", size: "8px", fullWidth: true, fullHeight: true, customHidden: true })

    // Color swatch strip switches live between Pink, Blue, and Custom (opened via the matching + button).
    await page.locator('[data-id="floatprompt-grid-color"] [data-grid-swatch="blue"]').click()
    await frames(page)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')?.style.getPropertyValue("--fp-live-grid-color"))).toBe("var(--fp-pick)")
    await page.locator("[data-grid-custom-trigger]").click()
    await frames(page)
    expect(await page.evaluate(() => document.querySelector('[data-id="floatprompt-grid-color"] [data-grid-swatch="custom"]')?.hasAttribute("hidden"))).toBe(false)
    await page.keyboard.press("Escape")
    await frames(page)
    await page.locator('[data-id="floatprompt-grid-color"] [data-grid-swatch="pink"]').click()
    await frames(page)

    // Mode 2: Columns (12 vertical bands by default, Stretch hides Width and shows Margin; Center shows Width and hides Margin).
    await page.locator('[data-id="floatprompt-grid-type"] floatprompt-segmented-control-item[value="columns"]').click()
    await frames(page)
    expect(
      await page.evaluate(() => ({
        mode: document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')?.dataset.gridMode,
        bands: document.querySelectorAll('[data-floatprompt="grid-overlay"] .floatprompt-gridband[data-axis="col"]').length,
        sizeHidden: document.querySelector('[data-id="floatprompt-grid-size"]')?.closest(".floatprompt-row")?.hasAttribute("hidden"),
        widthHidden: document.querySelector('[data-id="floatprompt-grid-track-size"]')?.closest(".floatprompt-row")?.hasAttribute("hidden"),
        marginLabel: document.querySelector('[data-id="floatprompt-grid-margin"]')?.closest(".floatprompt-row")?.querySelector(".floatprompt-labeltext")?.textContent?.trim(),
      })),
    ).toEqual({ mode: "columns", bands: 12, sizeHidden: true, widthHidden: true, marginLabel: "Margin" })
    await page.locator('[data-id="floatprompt-grid-align-col"] button').click()
    await page.locator('[data-id="floatprompt-grid-align-col"] floatprompt-select-item[value="start"]').click()
    await frames(page)
    expect(
      await page.evaluate(() => ({
        widthHidden: document.querySelector('[data-id="floatprompt-grid-track-size"]')?.closest(".floatprompt-row")?.hasAttribute("hidden"),
        widthLabel: document.querySelector('[data-id="floatprompt-grid-track-size"]')?.closest(".floatprompt-row")?.querySelector(".floatprompt-labeltext")?.textContent?.trim(),
        marginLabel: document.querySelector('[data-id="floatprompt-grid-margin"]')?.closest(".floatprompt-row")?.querySelector(".floatprompt-labeltext")?.textContent?.trim(),
      })),
    ).toEqual({ widthHidden: false, widthLabel: "Width", marginLabel: "Offset" })

    // Mode 3: Rows (horizontal bands, track label switches to Height).
    await page.locator('[data-id="floatprompt-grid-type"] floatprompt-segmented-control-item[value="rows"]').click()
    await frames(page)
    expect(
      await page.evaluate(() => ({
        mode: document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')?.dataset.gridMode,
        bands: document.querySelectorAll('[data-floatprompt="grid-overlay"] .floatprompt-gridband[data-axis="row"]').length,
        trackLabel: document.querySelector('[data-id="floatprompt-grid-track-size"]')?.closest(".floatprompt-row")?.querySelector(".floatprompt-labeltext")?.textContent?.trim(),
      })),
    ).toEqual({ mode: "rows", bands: 12, trackLabel: "Height" })

    // Show switch and CSS grids switch are absent (Grid header/foot toggle drives visibility directly).
    expect(await page.locator('[data-id="floatprompt-grid"]').count()).toBe(0)
    expect(await page.locator('[data-id="floatprompt-grid-page"]').count()).toBe(0)

    // Pick .card so selection overlay and grips are active (and Grid stays live on the page while picking).
    const box = await boxOf(page, ".card")
    await page.locator('[data-floatprompt] floatprompt-toggle[data-mode="target"]').click()
    await page.mouse.click(box.x + 12, box.y + 12)
    await frames(page)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')?.hidden)).toBe(false)

    // Open inline Settings drawer from the footer toggle.
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)

    // 1. Increments section (open by default): Scope sits above Step, default 4px, and clicking the heading collapses the well.
    expect(
      await page.evaluate(() => {
        const well = document.querySelector('[data-settings-inline] [data-id="floatprompt-snap-scope"]')?.closest(".floatprompt-well")
        return {
          snapOrder: [...(well?.querySelectorAll(".floatprompt-labeltext") ?? [])].map((el) => el.textContent?.trim()),
          snapStep: well?.querySelector('[data-id="floatprompt-snap-step"] floatprompt-slider-value')?.textContent?.trim(),
        }
      }),
    ).toEqual({ snapOrder: ["Scope", "Step"], snapStep: "4" })
    await page.locator('[data-settings-inline] .floatprompt-well:has([data-id="floatprompt-snap-scope"]) .floatprompt-head').click()
    await frames(page)
    expect(
      await page.evaluate(() => {
        const well = document.querySelector('[data-settings-inline] [data-id="floatprompt-snap-scope"]')?.closest(".floatprompt-well")
        return {
          snapOpen: well?.hasAttribute("data-open"),
          snapBodyHidden: well?.querySelector("floatprompt-collapsible-panel")?.hasAttribute("hidden"),
        }
      }),
    ).toEqual({ snapOpen: false, snapBodyHidden: true })

    // 2. Removed Target grips controls stay absent from Settings while spacing grips still work live on hover.
    expect(await page.locator('[data-id="floatprompt-targeting-tag"]').count()).toBe(0)
    expect(await page.locator('[data-id="floatprompt-targeting-outline"]').count()).toBe(0)
    expect(await page.locator('[data-id="floatprompt-targeting-grips"]').count()).toBe(0)
    expect(await page.locator('[data-id="floatprompt-targeting-padding"]').count()).toBe(0)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await frames(page)
    expect(await page.locator('[data-floatprompt="grips"] .floatprompt-grip[data-kind="padding"]').count()).toBeGreaterThan(0)

    // 3. grid: false omits the built-in Grid top heading.
    await page.evaluate(async () => {
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { destroy: () => void } }
        panel?: { destroy: () => void }
      }
      w.panel?.destroy()
      w.panel = w.FloatPrompt.floatPrompt("no-grid", { panel: "Test", header: true, grid: false, controls: { a: 10 }, foot: { count: 0 } }, { floatprompt: false })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    expect(await page.locator("[data-floatprompt] [data-grid-section]").count()).toBe(0)

    // 4. Get the Mac app footer bar (with UTMs).
    await page.evaluate(async () => {
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { destroy: () => void; setStatus?: (s: string) => void } }
        panel?: { destroy: () => void }
      }
      localStorage.removeItem("floatprompt:settings-inline-open")
      w.panel?.destroy()
      w.panel = w.FloatPrompt.floatPrompt("getapp-test", { panel: "Test", header: true, status: "off", controls: { a: 10 }, foot: { count: 0 } }, { floatprompt: false })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    expect(
      await page.evaluate(() => {
        const footerLink = document.querySelector<HTMLAnchorElement>('[data-pill="getapp"] a')?.getAttribute("href") ?? ""
        return {
          barHidden: document.querySelector<HTMLElement>('[data-pill="getapp"]')?.hidden,
          hasSettingsLink: document.querySelector("[data-settings-getapp]") !== null,
          footerUtm: footerLink === "https://floatprompt.com/download?utm_source=panel",
        }
      }),
    ).toEqual({ barHidden: false, hasSettingsLink: false, footerUtm: true })
    await page.locator('[data-pill="getapp"] .floatprompt-xbox button').click()
    await frames(page)
    expect(
      await page.evaluate(() => ({
        pillHidden: document.querySelector<HTMLElement>('[data-pill="getapp"]')?.hidden,
        hasSettingsLink: document.querySelector("[data-settings-getapp]") !== null,
        kept: localStorage.getItem("floatprompt:get-the-app-hidden"),
      })),
    ).toEqual({ pillHidden: true, hasSettingsLink: false, kept: "1" })

    // When FloatPrompt Mac app is connected, Get the app stays completely hidden.
    await page.evaluate(async () => {
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { destroy: () => void } }
        panel?: { destroy: () => void }
      }
      localStorage.removeItem("floatprompt:settings-inline-open")
      w.panel?.destroy()
      w.panel = w.FloatPrompt.floatPrompt("getapp-conn", { panel: "Test", header: true, status: "connected", controls: { a: 10 }, foot: { count: 0 } }, { floatprompt: false })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('[data-pill="getapp"]')?.hidden)).toBe(true)

    // By default on localhost, Settings keeps internal Dev controls hidden so end users never see them.
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    expect(await page.locator('[data-floatprompt] [data-settings-inline] floatprompt-collapsible.floatprompt-well .floatprompt-head', { hasText: /^Dev$/ }).count()).toBe(0)

    // With explicit opt-in (floatprompt:dev = "1" or ?floatdev), Settings > Dev > Get the app lets contributors preview the pill while connected.
    await page.evaluate(async () => {
      localStorage.setItem("floatprompt:dev", "1")
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { destroy: () => void } }
        panel?: { destroy: () => void }
      }
      localStorage.removeItem("floatprompt:settings-inline-open")
      w.panel?.destroy()
      w.panel = w.FloatPrompt.floatPrompt("getapp-conn", { panel: "Test", header: true, status: "connected", controls: { a: 10 }, foot: { count: 0 } }, { floatprompt: false })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    await page.locator('[data-floatprompt] [data-settings-inline] floatprompt-collapsible.floatprompt-well .floatprompt-head', { hasText: /^Dev$/ }).click()
    await frames(page)
    await page.locator('[data-floatprompt] [data-settings-inline] floatprompt-switch[data-id="floatprompt-dev-getapp"]').click()
    await frames(page)
    expect(
      await page.evaluate(() => ({
        pillHidden: document.querySelector<HTMLElement>('[data-pill="getapp"]')?.hidden,
        kept: localStorage.getItem("floatprompt:dev-get-the-app"),
      })),
    ).toEqual({ pillHidden: false, kept: "1" })
    await page.locator('[data-floatprompt] [data-settings-inline] floatprompt-switch[data-id="floatprompt-dev-getapp"]').click()
    await frames(page)
    expect(
      await page.evaluate(() => ({
        pillHidden: document.querySelector<HTMLElement>('[data-pill="getapp"]')?.hidden,
        kept: localStorage.getItem("floatprompt:dev-get-the-app"),
      })),
    ).toEqual({ pillHidden: true, kept: null })
    await page.evaluate(() => localStorage.removeItem("floatprompt:dev"))
  })
})

test("Grid auto-detects a page's existing CSS grid and centered container, and Match page grid re-syncs live", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    // 1. Uniform centered 3-column CSS grid is auto-detected on a fresh visit (no saved floatprompt:grid).
    await page.evaluate(() => {
      localStorage.clear()
      document.body.style.padding = "0"
      const wrap = document.createElement("div")
      wrap.style.cssText = "max-width:736px;margin:0 auto;"
      const g = document.createElement("div")
      g.id = "site-grid"
      g.style.cssText = "display:grid;grid-template-columns:repeat(3,1fr);gap:20px;height:120px;"
      g.innerHTML = "<div>1</div><div>2</div><div>3</div>"
      wrap.append(g)
      document.body.prepend(wrap)
    })
    await drawPicker(page)
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    expect(
      await page.evaluate(() => {
        const bands = [...document.querySelectorAll('[data-floatprompt="grid-overlay"] .floatprompt-gridband')]
        const gridRect = document.getElementById("site-grid")!.getBoundingClientRect()
        const matchRow = document.querySelector('[data-id="floatprompt-grid-match"]')?.closest(".floatprompt-row")
        return {
          mode: document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')?.dataset.gridMode,
          count: bands.length,
          firstLeftDiff: Math.abs(Math.round(bands[0]!.getBoundingClientRect().left - gridRect.left)),
          width: Math.round(bands[0]!.getBoundingClientRect().width),
          matchChecked: document.querySelector('[data-id="floatprompt-grid-match"]')?.hasAttribute("data-checked") ?? false,
          matchLabel: matchRow?.querySelector(".floatprompt-labeltext")?.textContent?.trim(),
        }
      }),
    ).toEqual({ mode: "columns", count: 3, firstLeftDiff: 0, width: 232, matchChecked: true, matchLabel: "Page" })

    // The page moves beside the right dock, and the matched columns follow #site-grid.
    await page.evaluate(() => {
      const move = document.querySelector<HTMLElement & { api?: { setDock?: (s: string, o?: object) => void } }>('[data-floatprompt="launcher"]')
      move?.api?.setDock?.("right", { instant: true })
    })
    await frames(page)
    await frames(page)
    const dockedGrid = await page.evaluate(() => {
      const ov = document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')!
      const bands = [...ov.querySelectorAll(".floatprompt-gridband")]
      const gridRect = document.getElementById("site-grid")!.getBoundingClientRect()
      const panelRect = document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')!.getBoundingClientRect()
      return {
        ovRight: Math.round(ov.getBoundingClientRect().right),
        panelRight: Math.round(panelRect.right),
        firstLeftDiff: Math.abs(Math.round(bands[0]!.getBoundingClientRect().left - gridRect.left)),
        matchChecked: document.querySelector('[data-id="floatprompt-grid-match"]')?.hasAttribute("data-checked") ?? false,
      }
    })
    expect(Math.abs(dockedGrid.ovRight - dockedGrid.panelRight)).toBeLessThanOrEqual(1)
    expect(dockedGrid.firstLeftDiff).toBeLessThanOrEqual(2)
    expect(dockedGrid.matchChecked).toBe(true)
    await page.evaluate(() => {
      const move = document.querySelector<HTMLElement & { api?: { setDock?: (s: string | null) => void } }>('[data-floatprompt="launcher"]')
      move?.api?.setDock?.(null)
    })
    await frames(page)

    // 2. Toggling Page off switches back to uniform 8px grid; turning Grid off and back on enables Page by default
    // again, and changing the page grid to 4 columns re-syncs live to 4 columns.
    await page.locator('[data-id="floatprompt-grid-match"]').click()
    await frames(page)
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')?.dataset.gridMode)).toBe("grid")

    // An explicit Page selection shows the layout even after hiding the custom grid.
    const match = page.locator('[data-id="floatprompt-grid-match"]')
    const eye = page.locator('[data-id="floatprompt-grid-eye"] button')
    await eye.click()
    await expect(eye).toHaveAttribute("aria-label", "Show grid")
    await match.click()
    await expect(page.locator('[data-floatprompt="grid-overlay"] .floatprompt-gridband')).toHaveCount(3)
    await expect(eye).toHaveAttribute("aria-label", "Hide grid")
    await match.click()
    await expect(page.locator('[data-floatprompt="grid-overlay"]')).toHaveAttribute("data-grid-mode", "grid")

    await page.evaluate(() => {
      document.getElementById("site-grid")!.style.gridTemplateColumns = "repeat(4,1fr)"
    })
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    expect(
      await page.evaluate(() => ({
        bands: document.querySelectorAll('[data-floatprompt="grid-overlay"] .floatprompt-gridband').length,
        matchChecked: document.querySelector('[data-id="floatprompt-grid-match"]')?.hasAttribute("data-checked") ?? false,
      })),
    ).toEqual({ bands: 4, matchChecked: true })

    // 3. With no CSS grid, a centered max-width page container seeds a 12-column centered grid matching its width.
    await page.evaluate(async () => {
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { destroy: () => void } }
        panel?: { destroy: () => void }
      }
      w.panel?.destroy()
      localStorage.clear()
      localStorage.setItem("floatprompt:indicator-corner", "top-right")
      document.getElementById("site-grid")?.remove()
      const main = document.createElement("main")
      main.style.cssText = "max-width:720px;margin:0 auto;height:300px;"
      document.body.prepend(main)
      w.panel = w.FloatPrompt.floatPrompt("container-grid", { panel: "Container", header: true, foot: { count: 0 } }, { floatprompt: false })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    expect(
      await page.evaluate(() => {
        const bands = [...document.querySelectorAll('[data-floatprompt="grid-overlay"] .floatprompt-gridband')]
        return {
          mode: document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')?.dataset.gridMode,
          count: bands.length,
        }
      }),
    ).toEqual({ mode: "columns", count: 12 })

    // A dock or a responsive layout can remove the match after the row was drawn.
    await match.click()
    await page.locator("main").first().evaluate((el) => {
      el.style.maxWidth = "none"
    })
    await match.click()
    await expect(match).toHaveAttribute("aria-checked", "false")
    await expect(match).toBeHidden()
  })
})

test("Auto Layout: Items Fill on a flex row fills both buttons equally, Sizing Fill works on flex children, and Grid Columns switches live", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      localStorage.clear()
      const actions = document.createElement("div")
      actions.className = "actions"
      actions.style.cssText = "display:flex;gap:12px;width:412px;padding:12px;background:#f5f5f5;margin:16px;"
      actions.innerHTML = `<button class="cta" style="padding:8px 16px;">Primary</button><button class="cta" style="padding:8px 16px;">Secondary</button>`
      const grid = document.createElement("div")
      grid.className = "card-grid"
      grid.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;width:624px;padding:12px;margin:16px;background:#f5f5f5;"
      grid.innerHTML = "<div>A</div><div>B</div><div>C</div>"
      document.body.prepend(grid)
      document.body.prepend(actions)
    })
    await drawPicker(page)

    // 1. Pick the flex row container (.actions) and click Items -> Fill: both buttons split 50/50.
    const actionsBox = await boxOf(page, ".actions")
    await page.locator('[data-floatprompt] floatprompt-toggle[data-mode="target"]').click()
    await page.mouse.click(actionsBox.x + actionsBox.width - 4, actionsBox.y + 4)
    await frames(page)
    const beforeBtns = await page.evaluate(() => [...document.querySelectorAll(".actions .cta")].map((b) => Math.round(b.getBoundingClientRect().width)))
    expect(beforeBtns[0]).toBeLessThan(150)

    await page.locator('[data-floatprompt] [data-id="items-flex"] floatprompt-segmented-control-item[value="1 1 0%"]').click()
    await frames(page)
    const afterBtns = await page.evaluate(() => [...document.querySelectorAll(".actions .cta")].map((b) => Math.round(b.getBoundingClientRect().width)))
    expect(afterBtns[0]).toBeGreaterThan(170)
    expect(Math.abs((afterBtns[0] ?? 0) - (afterBtns[1] ?? 0))).toBeLessThanOrEqual(2)

    // Reset restores both buttons.
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    await frames(page)
    expect(await page.evaluate(() => [...document.querySelectorAll(".actions .cta")].map((b) => Math.round(b.getBoundingClientRect().width)))).toEqual(beforeBtns)

    // 2. Pick one button (.cta) directly: with same-kind on by default, Sizing -> Fill expands both buttons 50/50.
    const btnBox = await boxOf(page, ".actions .cta")
    await page.mouse.click(btnBox.x + btnBox.width / 2, btnBox.y + btnBox.height / 2)
    await frames(page)
    await page.locator('[data-floatprompt] [data-id="flex"] floatprompt-segmented-control-item[value="1 1 0%"]').click()
    await frames(page)
    const childFilled = await page.evaluate(() => [...document.querySelectorAll(".actions .cta")].map((b) => Math.round(b.getBoundingClientRect().width)))
    expect(childFilled[0]).toBeGreaterThanOrEqual(190)
    expect(Math.abs((childFilled[0] ?? 0) - (childFilled[1] ?? 0))).toBeLessThanOrEqual(2)
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    await frames(page)

    // 3. Pick the 3-column CSS grid (.card-grid) and change Columns to 2 columns via the select UI.
    const gridBox = await boxOf(page, ".card-grid")
    await page.mouse.click(gridBox.x + gridBox.width - 4, gridBox.y + 4)
    await frames(page)
    await page.locator('[data-floatprompt] floatprompt-select[data-id="grid-template-columns"] button').click()
    await page.locator('[data-floatprompt] floatprompt-select-item[value="repeat(2, minmax(0, 1fr))"]').click()
    await frames(page)
    const tracksAfter = await page.evaluate(() => getComputedStyle(document.querySelector(".card-grid")!).gridTemplateColumns.split(/\s+/).length)
    expect(tracksAfter).toBe(2)
  })
})

test("a double click on the header's bar toggles full height without changing which sections are open, and keeps corner icons 8px flush", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 800 })
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    // Verify symmetrical 8px corner margins on Edit (top-right), Copy (bottom-right), and Settings (bottom-left) flush with the hairline.
    const corners = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')!.getBoundingClientRect()
      const edit = document.querySelector<HTMLElement>('[data-floatprompt] .floatprompt-modebox[data-mode="target"] .floatprompt-mode')!.getBoundingClientRect()
      const settings = document.querySelector<HTMLElement>('[data-floatprompt] .floatprompt-footicon')!.getBoundingClientRect()
      const copy = document.querySelector<HTMLElement>('[data-floatprompt] .floatprompt-footcopy')!.getBoundingClientRect()
      return {
        editTop: Math.round(edit.top - panel.top),
        editRight: Math.round(panel.right - edit.right),
        settingsLeft: Math.round(settings.left - panel.left),
        settingsBottom: Math.round(panel.bottom - settings.bottom),
        copyRight: Math.round(panel.right - copy.right),
        copyBottom: Math.round(panel.bottom - copy.bottom),
      }
    })
    expect(corners).toEqual({
      editTop: 8,
      editRight: 9,
      settingsLeft: 8,
      settingsBottom: 8,
      copyRight: 8,
      copyBottom: 8,
    })

    const size = () =>
      page.evaluate(() => {
        const l = document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')!
        const r = l.getBoundingClientRect()
        const folded = [...document.querySelectorAll<HTMLElement>("[data-floatprompt] floatprompt-collapsible")].filter((c) => !c.closest("[hidden]") && !c.hasAttribute("data-open")).length
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), folded, sized: l.hasAttribute("data-sized-height") }
      })
    // Reveal Grid section and fold it so we can verify double-clicking the header preserves open/folded state.
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    await page.locator("[data-floatprompt] .floatprompt-band[data-kind='group']:not([hidden]) .floatprompt-head").first().click()
    await frames(page)
    const before = await size()
    expect(before.folded).toBeGreaterThan(0)
    const bar = await boxOf(page, "[data-floatprompt] .floatprompt-header")
    // First double-click stretches to full viewport height with open space above the pinned foot, leaving sections untouched.
    await page.mouse.dblclick(bar.x + bar.width / 2, bar.y + bar.height / 2)
    await page.waitForTimeout(400)
    const full = await size()
    expect(full).toMatchObject({ top: 16, bottom: 784, height: 768, folded: before.folded, sized: true })

    // Cmd-clicking a section heading while stretched opens/folds all sections without snapping panel height back down.
    const head = await boxOf(page, "[data-floatprompt] .floatprompt-band[data-kind='group']:not([hidden]) .floatprompt-head")
    await page.keyboard.down("Meta")
    await page.mouse.click(head.x + head.width / 2, head.y + head.height / 2)
    await page.keyboard.up("Meta")
    await page.waitForTimeout(250)
    const afterCmdOpen = await size()
    expect(afterCmdOpen).toMatchObject({ height: 768, folded: 0, sized: true })
    await page.keyboard.down("Meta")
    await page.mouse.click(head.x + head.width / 2, head.y + head.height / 2)
    await page.keyboard.up("Meta")
    await page.waitForTimeout(250)
    const afterCmdClose = await size()
    expect(afterCmdClose).toMatchObject({ height: 768, folded: before.folded, sized: true })

    // Second double-click on the header returns to dynamic content height, still leaving sections untouched.
    await page.mouse.dblclick(bar.x + bar.width / 2, full.top + (bar.y - before.top) + bar.height / 2)
    await page.waitForTimeout(400)
    const back = await size()
    expect(back).toMatchObject({ height: before.height, folded: before.folded, sized: false })
  })
})

test("a picked element's panel reads its code, not its kept changes: an uneven margin made even shows closed under All, never dimmed", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    const margin = () =>
      page.evaluate(() => {
        const style = document.createElement("style")
        style.textContent = ".pricing > .card:first-child { margin: 8px 0 16px 0; }"
        document.head.append(style)
      })
    await margin()
    await drawPicker(page)
    const edit = page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')
    await edit.click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    const set = (id: string, v: number) => page.evaluate(([id, v]) => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue(id as string, v), [id, v] as const)
    for (const side of ["margin-right", "margin-bottom", "margin-left"]) await set(side, 8)
    // Reload: the even 8px is on the page at once; picked again, the panel is built from the code's 8, 0, 16, 0.
    await page.reload()
    await margin()
    await drawPicker(page)
    await edit.click()
    const again = await boxOf(page, ".card", 0)
    await page.mouse.click(again.x + 20, again.y + 30)
    await frames(page)
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    const look = await page.evaluate(() => {
      const all = document.querySelector('[data-floatprompt] floatprompt-slider[data-id="margin"]')?.closest<HTMLElement>(".floatprompt-row")
      const sides = all?.closest(".floatprompt-sideset")?.querySelector<HTMLElement>(".floatprompt-sides")
      const w = window as unknown as { panel: { values: Record<string, unknown> } }
      return { dimmed: all?.hasAttribute("data-dimmed"), sides: sides ? !sides.hidden : null, values: w.panel.values, page: getComputedStyle(document.querySelector(".card")!).marginBottom }
    })
    // Uniform padding starts collapsed under All.
    expect(look).toMatchObject({ dimmed: false, sides: false, page: "8px" })
    expect(look.values).toMatchObject({ margin: 8, "margin-right": 8, "margin-bottom": 8, "margin-left": 8 })
  })
})

test("Cmd-Z takes back the last change from the panel too, even with its slider focused, and steps back across elements", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await byThePixel(page)
    await drawPicker(page)
    const edit = page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')
    await edit.click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    const styles = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".card")].map((c) => [getComputedStyle(c).paddingTop, getComputedStyle(c).borderTopLeftRadius]))
    // Keyboard stepping on Padding (24 -> 25) keeps slider focus and supports Cmd-Z undo.
    await page.locator('floatprompt-slider[data-id="padding"] input[role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    await frames(page)
    expect((await styles())[0]).toEqual(["25px", "12px"])
    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect((await styles())[0]).toEqual(["24px", "12px"])
    await page.keyboard.press("ControlOrMeta+Shift+z")
    await frames(page)
    expect((await styles())[0]).toEqual(["25px", "12px"])
    // Another element: its change, then two takes-back, the second picking the first card again.
    const pro = await boxOf(page, ".card", 1)
    await page.mouse.click(pro.x + 20, pro.y + 30)
    await frames(page)
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("border-radius", 20))
    expect((await styles())[1]).toEqual(["24px", "20px"])
    await page.mouse.move(5, 5)
    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect((await styles())[1]).toEqual(["24px", "12px"])
    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect(await styles()).toEqual([["24px", "12px"], ["24px", "12px"]])
    expect((await state(page)).storageKey).toContain("div.card:nth-of-type(1)")
  })
})

test("Cmd-Z passes over a step whose element is gone, never stuck on it", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    const set = (id: string, v: number) => page.evaluate(([id, v]) => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue(id as string, v), [id, v] as const)
    await set("padding", 40)
    // The second card's Buy, picked and changed, then gone from the page: its step has nothing left to put back.
    const buy = await boxOf(page, ".card:nth-of-type(2) .buy")
    await page.mouse.click(buy.x + buy.width / 2, buy.y + buy.height / 2)
    await frames(page)
    expect((await state(page)).pickedName).toContain("buy")
    await set("font-size", 30)
    await page.evaluate(() => document.querySelector(".card:nth-of-type(2) .buy")?.remove())
    await page.mouse.move(5, 5)
    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".card")!).paddingTop)).toBe("24px")
  })
})

test("a control with help keeps its label as its name: the help tooltip sits inside UI SDK's label part", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(async () => {
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown) => unknown } }
      w.FloatPrompt.floatPrompt("help", {
        panel: "Help",
        controls: {
          radius: { type: "slider", label: "Radius", help: "How round the card's corners are", min: 0, max: 32, value: 12, unit: "px" },
          shadow: { type: "switch", label: "Shadow", help: "A soft shadow under the card", value: true },
        },
      })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    // UI SDK: a slider's thumb and a switch are named by the field's label (slider.md "Accessibility", field.md).
    await expect(page.getByRole("slider", { name: "Radius" })).toHaveCount(1)
    await expect(page.getByRole("switch", { name: "Shadow" })).toHaveCount(1)
    // The help still shows from the label's words.
    await page.getByRole("button", { name: "Radius" }).hover()
    await expect(page.getByText("How round the card's corners are")).toBeVisible()
  })
})

test("while picking, the page shows one cursor, the arrow; the panel keeps its own", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    const cursors = () =>
      page.evaluate(() => {
        const page = [...document.querySelectorAll("body *")].filter((el) => !el.closest("[data-floatprompt]"))
        const mode = document.querySelector('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')!
        return { page: [...new Set(page.map((el) => getComputedStyle(el).cursor))], panel: getComputedStyle(mode).cursor }
      })
    const before = await cursors()
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    // Picking enforces a single default arrow cursor across page elements.
    const during = await cursors()
    expect(during.page).toEqual(["default"])
    expect(during.panel).toBe(before.panel)
    await page.keyboard.press("Escape")
    await frames(page)
    expect((await cursors()).page).toEqual(before.page)
  })
})

test("All like it takes a class's variants along: the ghost button picked, every .btn changes with it", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    // Two buttons, as Driftwood's hero has them: one class, two variants.
    await page.evaluate(() => {
      const actions = document.createElement("div")
      actions.className = "actions"
      actions.innerHTML = '<a class="btn primary" href="#a">Get it</a> <a class="btn ghost" href="#b">See how</a>'
      document.body.prepend(actions)
    })
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const ghost = await boxOf(page, ".btn.ghost")
    await page.mouse.click(ghost.x + 8, ghost.y + 8)
    await frames(page)
    // Class-matched elements default to editing all sibling instances together.
    const same = () => page.evaluate(() => document.querySelector('floatprompt-switch[data-id="floatprompt-same"]')?.closest(".floatprompt-row")?.textContent?.trim())
    expect(await same()).toBe("Edit all instances")
    expect(await page.evaluate(() => document.querySelectorAll('[data-floatprompt="pick-selection"]:not([hidden])').length)).toBe(2)
  })
})

test("a typed padding moves the page as it's typed; Enter commits it once, undo puts each side back, Escape cancels", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await byThePixel(page)
    await drawPicker(page)
    // A button as Driftwood's: a padding of 12 / 20.
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ".btn { display: inline-block; padding: 12px 20px; }"
      document.head.append(style)
      const a = document.createElement("a")
      a.className = "btn"
      a.href = "#a"
      a.textContent = "Get it"
      document.body.prepend(a)
    })
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const btn = await boxOf(page, ".btn")
    await page.mouse.click(btn.x + 4, btn.y + 4)
    await frames(page)
    const pad = () => page.evaluate(() => getComputedStyle(document.querySelector(".btn")!).padding)
    const differ = () => page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)
    // A 12px 20px button opens in X / Y mode: typing into X moves left + right live as it's typed.
    const xNumber = page.locator('[data-floatprompt] floatprompt-slider[data-axis="x"] .floatprompt-value')
    // Typing into a slider updates the page live on each keystroke.
    await xNumber.dblclick()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("4")
    expect(await pad()).toBe("12px 4px")
    // The inline type-in inherits the slider's typing fill with no nested background box.
    expect(await page.locator(".floatprompt-typein").evaluate((i) => { const c = getComputedStyle(i); return [c.backgroundColor, c.paddingLeft, c.borderRadius] })).toEqual(["rgba(0, 0, 0, 0)", "0px", "0px"])
    await page.keyboard.type("4")
    expect(await pad()).toBe("12px 44px")
    await page.keyboard.press("Enter")
    await frames(page)
    expect(await pad()).toBe("12px 44px")
    // One undo step, and both horizontal sides back to their own.
    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect(await pad()).toBe("12px 20px")
    expect(await differ()).toBe("Matches code")
    // Escape puts the page back as it was, and the pick stays.
    await xNumber.dblclick()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("30")
    expect(await pad()).toBe("12px 30px")
    await page.keyboard.press("Escape")
    await frames(page)
    expect(await pad()).toBe("12px 20px")
    expect(await differ()).toBe("Matches code")
    expect(await page.locator('[data-floatprompt] floatprompt-slider[data-id="padding"]').count()).toBe(1)
    // Setting All after per-side edits overrides every side in one change.
    for (const side of ["top", "right", "bottom", "left"])
      await page.evaluate((side) => (document.querySelector(`[data-floatprompt] floatprompt-slider[data-id="padding-${side}"]`) as unknown as { api: { setValue: (v: number) => void } }).api.setValue(30), side)
    expect(await differ()).toBe("4 changed")
    await page.getByRole("radio", { name: "Padding: all sides" }).click()
    await frames(page)
    const number = page.locator('[data-floatprompt] floatprompt-slider[data-id="padding"] .floatprompt-value')
    await number.dblclick()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("44")
    await page.keyboard.press("Enter")
    await frames(page)
    expect(await pad()).toBe("44px")
    expect(await differ()).toBe("1 changed")
    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect(await pad()).toBe("30px")
  })
})

test("a change made for every element like it replaces what one of them kept on its own: the latest change wins", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    const pads = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".card")].map((c) => getComputedStyle(c).paddingTop))
    const setPadding = (v: number) => page.evaluate((v) => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", v), v)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    // The first card alone: its own padding.
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    await setPadding(21)
    await frames(page)
    // Switching back to Edit all instances overrides individual instance inline styles.
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    await setPadding(41)
    await frames(page)
    expect(await pads()).toEqual(["41px", "41px"])
    // And it holds through another pick and a reload.
    await page.keyboard.press("Escape")
    await frames(page)
    await page.reload()
    await drawPicker(page)
    expect(await pads()).toEqual(["41px", "41px"])
  })
})

test("a section opened below what the panel shows grows up into view above the foot", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 520 })
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    // Scrolled to the end, Fill (folded, last) just above the foot.
    await page.evaluate(() => {
      const v = document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-viewport")!
      v.scrollTop = v.scrollHeight
    })
    await frames(page)
    await page.locator("[data-floatprompt] .floatprompt-head", { hasText: /^Fill/ }).click()
    await page.waitForTimeout(500)
    // Expanding a near-bottom section scrolls it into view above the footer.
    const gap = await page.evaluate(() => {
      const section = [...document.querySelectorAll("[data-floatprompt] .floatprompt-head")].find((h) => h.textContent?.trim().startsWith("Fill"))!.closest("floatprompt-collapsible")!
      const foot = document.querySelector('[data-floatprompt] .floatprompt-band[data-kind="foot"]')!
      return Math.round(foot.getBoundingClientRect().top - section.getBoundingClientRect().bottom)
    })
    expect(gap).toBeGreaterThanOrEqual(0)
  })
})

test("opening a mid-panel section with plenty of room below never shifts scrollTop or content above it", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1000, height: 640 })
    await page.evaluate(async () => {
      localStorage.clear()
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown) => { destroy: () => void } }
        panel?: { destroy: () => void }
      }
      w.panel?.destroy()
      const sliders = (prefix: string, n: number) => {
        const out: Record<string, unknown> = {}
        for (let i = 1; i <= n; i++) out[`${prefix}${i}`] = { type: "slider", label: `${prefix} ${i}`, min: 0, max: 100, value: 10 }
        return out
      }
      w.panel = w.FloatPrompt.floatPrompt("no-shift", {
        panel: "Page",
        header: true,
        groups: [
          { label: "Layout", open: true, controls: sliders("Lay", 4) },
          { label: "Cards", open: false, controls: sliders("Card", 14) },
          { label: "Motion", open: false, controls: sliders("Mot", 2) },
        ],
        foot: { count: 0 },
      })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    const before = await page.evaluate(() => ({
      scrollTop: document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-viewport")!.scrollTop,
      firstRowTop: Math.round(document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-group .floatprompt-row")!.getBoundingClientRect().top),
    }))
    expect(before.scrollTop).toBe(0)
    await page.locator("[data-floatprompt] .floatprompt-head", { hasText: /^Cards$/ }).click()
    await page.waitForTimeout(350)
    const after = await page.evaluate(() => ({
      scrollTop: document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-viewport")!.scrollTop,
      firstRowTop: Math.round(document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-group .floatprompt-row")!.getBoundingClientRect().top),
    }))
    expect(after.scrollTop).toBe(0)
    expect(after.firstRowTop).toBe(before.firstRowTop)
  })
})

test("margin bands make one full box, overlapping at the corners as padding's do", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ".card { margin: 10px 20px; }"
      document.head.append(style)
    })
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    // Into the card's padding, so the card itself is under the pointer.
    await page.mouse.move(card.x + 6, card.y + 6)
    await frames(page)
    const band = (id: string) =>
      page.evaluate((id) => {
        const g = document.querySelector<HTMLElement>(`[data-floatprompt="grips"] .floatprompt-grip[data-id="${id}"]`)!.getBoundingClientRect()
        return { x: Math.round(g.x), y: Math.round(g.y), w: Math.round(g.width), h: Math.round(g.height) }
      }, id)
    // Margin bands extend into a full bounding box overlapping at the corners.
    const top = await band("margin-top")
    expect(top).toMatchObject({ x: Math.round(card.x - 20), w: Math.round(card.width + 40), h: 10 })
    const left = await band("margin-left")
    expect(left).toMatchObject({ y: Math.round(card.y - 10), h: Math.round(card.height + 20), w: 20 })
  })
})

test("a slider's range grows to hold a value set past its end, from a grip or a typed number", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    const slider = () =>
      page.evaluate(() => {
        const s = document.querySelector('[data-floatprompt] floatprompt-slider[data-id="padding"]') as unknown as HTMLElement & { api: { getValue: () => number } }
        return { value: s.api.getValue(), max: Number(s.getAttribute("max")) }
      })
    const before = await slider()
    // Typing a value past slider max dynamically expands max so the slider holds and writes the value.
    const past = before.max + 100
    await page.locator('[data-floatprompt] floatprompt-slider[data-id="padding"] .floatprompt-value').dblclick()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type(String(past))
    await page.keyboard.press("Enter")
    await frames(page)
    const after = await slider()
    expect(after.value).toBe(past)
    expect(after.max).toBeGreaterThan(past)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".card")!).paddingTop)).toBe(`${past}px`)
  })
})

test("a value its rule sets with a token edits the token: every element using it changes, the field names it, Reset puts it back", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    // A single-purpose token (not a step of a scale): the cards' gap is --card-gap.
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ":root { --card-gap: 1rem; } .card { gap: var(--card-gap); }"
      document.head.append(style)
    })
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 120, card.y + 40)
    await frames(page)
    // Token-backed properties display their CSS custom property name and edit the token directly.
    expect(await page.evaluate(() => document.querySelector('[data-floatprompt] floatprompt-slider[data-id="gap"] .floatprompt-token')?.textContent)).toBe("card-gap")
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("gap", 2))
    await frames(page)
    const read = () =>
      page.evaluate(() => ({
        root: document.documentElement.style.getPropertyValue("--card-gap"),
        gaps: [...document.querySelectorAll(".card")].map((c) => getComputedStyle(c).rowGap),
        inline: [...document.querySelectorAll<HTMLElement>(".card")].map((c) => c.style.cssText),
      }))
    // The token on :root, so both cards (every element using it) change, and neither card gets a style of its own.
    expect(await read()).toEqual({ root: "2rem", gaps: ["32px", "32px"], inline: ["", ""] })
    const data = await page.evaluate(() => (window as unknown as { panel: { floatData: () => { values: Array<{ id: string }> } } }).panel.floatData().values.find((v) => v.id === "gap"))
    expect(data).toMatchObject({ target: ":root", property: "--card-gap", unit: "rem", page: 2, code: 1, changed: true, element: "section.pricing > div.card" })
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    await frames(page)
    expect(await read()).toEqual({ root: "", gaps: ["16px", "16px"], inline: ["", ""] })
  })
})

test("a value on the project's scale settles on its steps: Tailwind's calc(var(--spacing) * n) is written back as a step, pixels between", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await byThePixel(page)
    await drawPicker(page)
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ":root { --spacing: 0.25rem; } .tw { display: block; width: 120px; padding: calc(var(--spacing) * 4); }"
      document.head.append(style)
      const el = document.createElement("div")
      el.className = "tw"
      el.textContent = "Tailwind"
      document.body.prepend(el)
    })
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const tw = await boxOf(page, ".tw")
    await page.mouse.click(tw.x + tw.width / 2, tw.y + tw.height / 2)
    await frames(page)
    const read = () =>
      page.evaluate(() => {
        const s = document.querySelector('[data-floatprompt] floatprompt-slider[data-id="padding"]') as unknown as HTMLElement & { api: { getValue: () => number } }
        return { value: s.api.getValue(), chip: s.querySelector(".floatprompt-token")?.textContent ?? null, inline: document.querySelector<HTMLElement>(".tw")!.style.getPropertyValue("padding-top") }
      })
    // Values on a scale step show the scale chip.
    expect(await read()).toEqual({ value: 16, chip: "spacing × 4", inline: "" })
    // Dragging onto a step writes the scale expression; nearby pixels stay free rather than snapping to a hard grid.
    const drag = (v: number) => page.evaluate((v) => (document.querySelector('[data-floatprompt] floatprompt-slider[data-id="padding"]') as unknown as { api: { setValue: (v: number, o: unknown) => void } }).api.setValue(v, { reason: "drag" }), v)
    await drag(24)
    await frames(page)
    expect(await read()).toEqual({ value: 24, chip: "spacing × 6", inline: "calc(var(--spacing) * 6)" })
    await drag(23)
    await frames(page)
    expect(await read()).toEqual({ value: 23, chip: "", inline: "23px" })
    // Between steps, the pixel as it is.
    await drag(26)
    await frames(page)
    expect(await read()).toEqual({ value: 26, chip: "", inline: "26px" })
    // The agent is told the CSS: a step, typed exactly.
    await page.locator('[data-floatprompt] floatprompt-slider[data-id="padding"] .floatprompt-value').dblclick()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("32")
    await page.keyboard.press("Enter")
    await frames(page)
    const data = await page.evaluate(() => (window as unknown as { panel: { floatData: () => { values: Array<{ id: string }> } } }).panel.floatData().values.find((v) => v.id === "padding"))
    expect(data).toMatchObject({ page: 32, css: "calc(var(--spacing) * 8)" })
  })
})

test("a sparse scale pulls a drag onto its tokens: the card's 23px lands on --space-6", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    await page.evaluate(() => (document.querySelector('[data-floatprompt] floatprompt-slider[data-id="padding"]') as unknown as { api: { setValue: (v: number, o: unknown) => void } }).api.setValue(23, { reason: "drag" }))
    await frames(page)
    expect(
      await page.evaluate(() => {
        const s = document.querySelector('[data-floatprompt] floatprompt-slider[data-id="padding"]') as unknown as HTMLElement & { api: { getValue: () => number } }
        return { value: s.api.getValue(), chip: s.querySelector(".floatprompt-token")?.textContent }
      }),
    ).toEqual({ value: 24, chip: "space-6" })
  })
})

test("a Tailwind utility's value moved to another step names the class to change on the element", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ":root { --spacing: 0.25rem; } @layer utilities { .p-4 { padding: calc(var(--spacing) * 4); } .w-32 { width: calc(var(--spacing) * 32); } }"
      document.head.append(style)
      const el = document.createElement("div")
      el.className = "p-4 w-32 tw-box"
      el.textContent = "Tailwind"
      document.body.prepend(el)
    })
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const box = await boxOf(page, ".tw-box")
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await frames(page)
    await page.locator('[data-floatprompt] floatprompt-slider[data-id="padding"] .floatprompt-value').dblclick()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("24")
    await page.keyboard.press("Enter")
    await frames(page)
    const data = await page.evaluate(() => (window as unknown as { panel: { floatData: () => { values: Array<{ id: string }> } } }).panel.floatData().values.find((v) => v.id === "padding"))
    // Milestone 8: the agent changes the className, p-4 to p-6, never the utility's rule.
    expect(data).toMatchObject({ css: "calc(var(--spacing) * 6)", utility: { from: "p-4", to: "p-6" } })
  })
})

test("Phase 1 ledger: picked edits stay in FloatData and Set as default across picks, Edit off and reload", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const first = await boxOf(page, ".card", 0)
    await page.mouse.click(first.x + 20, first.y + 30)
    await frames(page)
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", 40))

    // Pick a second element: the first card keeps 40px on the page AND in FloatData.
    const second = await boxOf(page, ".card", 1)
    await page.mouse.click(second.x + 20, second.y + 30)
    await frames(page)
    const afterSecondPick = await page.evaluate(() => {
      const w = window as unknown as { panel: { floatData: () => { values: Array<{ id: string; target?: string; property?: string; page: unknown; changed: boolean }> } } }
      return {
        hint: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
        changed: w.panel.floatData().values.filter((v) => v.changed),
      }
    })
    expect(afterSecondPick.hint).toBe("1 changed")
    expect(afterSecondPick.changed.some((v) => v.target === "div.card:nth-of-type(1)" && v.property === "padding" && v.page === 40)).toBe(true)

    // Edit the second card too and turn Edit off: both changes stay in FloatData.
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("border-radius", 20))
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const afterEditOff = await page.evaluate(() => {
      const w = window as unknown as {
        panel: { floatData: () => { values: Array<{ id: string; target?: string; property?: string; page: unknown; changed: boolean }> } }
      }
      const fd = w.panel.floatData()
      return {
        hint: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
        changed: fd.values.filter((v) => v.changed),
      }
    })
    expect(afterEditOff.hint).toBe("2 changed")
    const card1Pad = afterEditOff.changed.find((v) => v.target === "div.card:nth-of-type(1)" && v.property === "padding")
    const card2Rad = afterEditOff.changed.find((v) => v.target === '[data-floatid="pro-card"]' && v.property === "border-radius")
    expect(card1Pad).toMatchObject({ page: 40, changed: true })
    expect(card2Rad).toMatchObject({ page: 20, changed: true })

    // Reload: before picking anything, FloatData already holds both restored changes.
    await page.reload()
    await drawPicker(page)
    const afterReload = await page.evaluate(() => {
      const w = window as unknown as {
        panel: { floatData: () => { values: Array<{ id: string; target?: string; property?: string; page: unknown; changed: boolean }> } }
      }
      const fd = w.panel.floatData()
      return {
        hint: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
        changed: fd.values.filter((v) => v.changed),
      }
    })
    expect(afterReload.hint).toBe("2 changed")
    expect(afterReload.changed.some((v) => v.target === "div.card:nth-of-type(1)" && v.property === "padding" && v.page === 40)).toBe(true)
    expect(afterReload.changed.some((v) => v.target === '[data-floatid="pro-card"]' && v.property === "border-radius" && v.page === 20)).toBe(true)
  })
})

test("Phase 1 ledger: declared bound edits stay on the page, in panel.values and in FloatData while picking", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(async () => {
      localStorage.clear()
      localStorage.setItem("floatprompt:indicator-corner", "top-right")
      document.documentElement.style.setProperty("--max-width", "1080px")
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown) => { setValue: (id: string, v: unknown) => boolean; values: Record<string, unknown>; floatData: () => unknown } }
        panel: unknown
      }
      w.panel = w.FloatPrompt.floatPrompt("landing", {
        panel: "Landing",
        header: true,
        pick: true,
        groups: [
          {
            label: "Layout",
            controls: {
              width: { type: "slider", label: "Max width", min: 720, max: 1440, step: 10, unit: "px", value: 1080, target: ":root", property: "--max-width" },
              padding: { type: "slider", label: "Card pad", min: 8, max: 64, unit: "px", value: 24, target: ":root", property: "--space-6" },
            },
          },
        ],
        foot: { count: 0 },
      })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    // Adjust a declared bound control, then turn Edit on and pick a card.
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("width", 1120))
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--max-width"))).toBe("1120px")

    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)

    const whilePicked = await page.evaluate(() => {
      const w = window as unknown as {
        panel: { values: Record<string, unknown>; floatData: () => { values: Array<{ id: string; page: unknown; changed: boolean }> } }
      }
      return {
        maxWidth: document.documentElement.style.getPropertyValue("--max-width"),
        declaredWidth: w.panel.values.width,
        declaredPadding: w.panel.values.padding,
        floatWidth: w.panel.floatData().values.find((v) => v.id === "width"),
      }
    })
    // Bug 2: --max-width stays on :root while picking.
    expect(whilePicked.maxWidth).toBe("1120px")
    // Bug 3: declared keys stay in panel.values and are never dropped or overwritten by colliding picked keys.
    expect(whilePicked.declaredWidth).toBe(1120)
    expect(whilePicked.declaredPadding).toBe(24)
    expect(whilePicked.floatWidth).toMatchObject({ page: 1120, changed: true })

    // Change the picked card's padding too, then turn Edit off: both remain live and counted.
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", 40))
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const afterUnpick = await page.evaluate(() => {
      const w = window as unknown as {
        panel: { values: Record<string, unknown>; floatData: () => { values: Array<{ id: string; target?: string; property?: string; page: unknown; changed: boolean }> } }
      }
      return {
        maxWidth: document.documentElement.style.getPropertyValue("--max-width"),
        cardPad: getComputedStyle(document.querySelector(".card")!).paddingTop,
        hint: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
        declaredPadding: w.panel.values.padding,
        changed: w.panel.floatData().values.filter((v) => v.changed),
      }
    })
    expect(afterUnpick.maxWidth).toBe("1120px")
    expect(afterUnpick.cardPad).toBe("40px")
    expect(afterUnpick.declaredPadding).toBe(24)
    expect(afterUnpick.hint).toBe("2 changed")
    expect(afterUnpick.changed.some((v) => v.id === "width" && v.page === 1120)).toBe(true)
    expect(afterUnpick.changed.some((v) => v.property === "padding" && v.page === 40)).toBe(true)
  })
})

test("Phase 1 ledger: re-picking preserves override order, reads clean code, and Reset notifies non-bound declared controls while picked", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(async () => {
      localStorage.clear()
      localStorage.setItem("floatprompt:indicator-corner", "top-right")
      document.body.dataset.hero = "split"
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown) => { subscribe: (fn: (c: { id: string; value: unknown }) => void) => () => void; setValue: (id: string, v: unknown) => boolean; values: Record<string, unknown> } }
        panel: unknown
      }
      const panel = w.FloatPrompt.floatPrompt("landing", {
        panel: "Landing",
        header: true,
        pick: true,
        groups: [
          {
            label: "Layout",
            controls: {
              hero: { type: "choice", label: "Hero", options: ["split", "centered", "stacked"], value: "split" },
            },
          },
        ],
        foot: { count: 0 },
      })
      panel.subscribe(({ id, value }) => {
        if (id === "hero") document.body.dataset.hero = String(value)
      })
      w.panel = panel
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    // Change a non-bound declared control, then edit all cards to 40px and card 0 alone to 18px.
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("hero", "centered"))
    expect(await page.evaluate(() => document.body.dataset.hero)).toBe("centered")

    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card0 = await boxOf(page, ".card", 0)
    await page.mouse.click(card0.x + 20, card0.y + 30)
    await frames(page)
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", 40))

    // Turn Edit all instances off on card 0: its code must still read 24px (not 40px from the shared scope).
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    const singleCode = await page.evaluate(() => (window as unknown as { panel: { store: { get: (id: string) => { code: unknown } | undefined } } }).panel.store.get("padding")?.code)
    expect(singleCode).toBe(24)

    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", 18))
    expect(await page.evaluate(() => [...document.querySelectorAll(".card")].map((c) => getComputedStyle(c).paddingTop))).toEqual(["18px", "40px"])

    // Toggle Edit all instances back on without editing: card 0 must stay 18px (never clobbered by the older 40px).
    await page.locator('floatprompt-switch[data-id="floatprompt-same"]').click()
    await frames(page)
    expect(await page.evaluate(() => [...document.querySelectorAll(".card")].map((c) => getComputedStyle(c).paddingTop))).toEqual(["18px", "40px"])

    // Reset while picked must also revert the non-bound declared `hero` control via subscribe.
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    await frames(page)
    expect(
      await page.evaluate(() => ({
        hero: document.body.dataset.hero,
        cards: [...document.querySelectorAll(".card")].map((c) => getComputedStyle(c).paddingTop),
      })),
    ).toEqual({ hero: "split", cards: ["24px", "24px"] })
  })
})

test("3-mode padding: zero starts expanded, token uniform keeps mode switch, symmetric X/Y links grips and sliders", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await byThePixel(page)
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = `
        :root { --tok-pad: 24px; }
        #zero-box { padding: 0; width: 200px; }
        #tok-box { padding: var(--tok-pad); width: 200px; }
        #pill-btn { display: inline-block; padding: 12px 20px; }
      `
      document.head.append(style)
      for (const [id, text] of [["zero-box", "Zero"], ["tok-box", "Token"], ["pill-btn", "Button"]] as const) {
        const el = document.createElement("div")
        el.id = id
        el.textContent = text
        document.body.append(el)
      }
    })
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()

    const modeOf = () =>
      page.evaluate(() => ({
        mode: document.querySelector<HTMLElement>('[data-floatprompt] .floatprompt-sideset[data-base="padding"]')?.dataset.sidesMode ?? null,
        hasSwitch: Boolean(document.querySelector('[data-floatprompt] .floatprompt-sidesmode[data-for="padding"]')),
        x: document.querySelector<HTMLInputElement>('[data-floatprompt] floatprompt-slider[data-axis="x"] input[role="slider"]')?.value ?? null,
        y: document.querySelector<HTMLInputElement>('[data-floatprompt] floatprompt-slider[data-axis="y"] input[role="slider"]')?.value ?? null,
      }))

    // Scenario 1: all-zero padding starts expanded in Each side mode; dragging bottom moves ONLY bottom.
    const z = await boxOf(page, "#zero-box")
    await page.mouse.click(z.x + 20, z.y + 8)
    await frames(page)
    expect(await modeOf()).toMatchObject({ mode: "sides", hasSwitch: true })
    await page.mouse.move(z.x + 20, z.y + 8)
    const zBot = await boxOf(page, '.floatprompt-grip[data-id="padding-bottom"]')
    await page.mouse.move(zBot.x + zBot.width / 2, zBot.y + zBot.height / 2)
    await page.mouse.down()
    await page.mouse.move(zBot.x + zBot.width / 2, zBot.y + zBot.height / 2 + 12, { steps: 4 })
    await page.mouse.up()
    await frames(page)
    expect(await page.evaluate(() => { const cs = getComputedStyle(document.querySelector("#zero-box")!); return [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft] })).toEqual(["0px", "0px", "12px", "0px"])

    // Scenario 2: uniform token-backed padding starts in All WITH the 3-mode switch so you can break apart one side.
    const t = await boxOf(page, "#tok-box")
    await page.mouse.click(t.x + 20, t.y + 20)
    await frames(page)
    expect(await modeOf()).toMatchObject({ mode: "all", hasSwitch: true })
    await page.getByRole("radio", { name: "Padding: each side" }).click()
    await frames(page)
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding-left", 40))
    expect(await page.evaluate(() => ({
      tok: getComputedStyle(document.documentElement).getPropertyValue("--tok-pad").trim(),
      pad: [getComputedStyle(document.querySelector("#tok-box")!).paddingTop, getComputedStyle(document.querySelector("#tok-box")!).paddingLeft],
    }))).toEqual({ tok: "24px", pad: ["24px", "40px"] })
    // Switching back to All clears the individual override so --tok-pad drives all four sides again.
    await page.getByRole("radio", { name: "Padding: all sides" }).click()
    await frames(page)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#tok-box")!).paddingLeft)).toBe("24px")

    // Scenario 3: symmetric 12px 20px opens in X/Y mode; dragging right grip moves BOTH left and right and updates X.
    const b = await boxOf(page, "#pill-btn")
    await page.mouse.click(b.x + 20, b.y + 15)
    await frames(page)
    expect(await modeOf()).toMatchObject({ mode: "axes", hasSwitch: true, x: "20", y: "12" })
    await page.mouse.move(b.x + 20, b.y + 15)
    const bRight = await boxOf(page, '.floatprompt-grip[data-id="padding-right"]')
    await page.mouse.move(bRight.x + bRight.width / 2, bRight.y + bRight.height / 2)
    await page.mouse.down()
    await page.mouse.move(bRight.x + bRight.width / 2 + 10, bRight.y + bRight.height / 2, { steps: 4 })
    await page.mouse.up()
    await frames(page)
    expect(await page.evaluate(() => { const cs = getComputedStyle(document.querySelector("#pill-btn")!); return [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft] })).toEqual(["12px", "30px", "12px", "30px"])
    expect((await modeOf()).x).toBe("30")
    // One Cmd-Z undoes both left and right together.
    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect(await page.evaluate(() => { const cs = getComputedStyle(document.querySelector("#pill-btn")!); return [cs.paddingRight, cs.paddingLeft] })).toEqual(["20px", "20px"])
  })
})

test("Delete / Backspace hides the picked element (display: none), Cmd-Z restores it, Reset puts it back, typing never triggers it", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()

    // Pick card 0 (two .card instances exist): Backspace hides ONLY card 0, leaving card 1 visible and Edit mode on.
    const card0 = await boxOf(page, ".card", 0)
    await page.mouse.click(card0.x + 20, card0.y + 30)
    await frames(page)
    await page.keyboard.press("Backspace")
    await frames(page)

    const afterHide = await page.evaluate(() => {
      const cards = [...document.querySelectorAll<HTMLElement>(".card")]
      const data = JSON.parse(document.querySelector('script[data-floatdata="1"]')?.textContent ?? "{}") as {
        values?: Array<{ id?: string; property?: string; page?: unknown; changed?: boolean }>
      }
      return {
        displays: cards.map((c) => getComputedStyle(c).display),
        editPressed: document.querySelector('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')?.getAttribute("aria-pressed"),
        hint: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
        hiddenEntry: data.values?.find((v) => v.property === "display") ?? null,
      }
    })
    expect(afterHide.displays[0]).toBe("none")
    expect(afterHide.displays[1]).not.toBe("none")
    expect(afterHide.editPressed).toBe("true")
    expect(afterHide.hint).toBe("1 changed")
    expect(afterHide.hiddenEntry).toMatchObject({ property: "display", page: "none", changed: true })

    // Cmd-Z brings card 0 back and re-picks it.
    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect(await page.evaluate(() => getComputedStyle(document.querySelectorAll(".card")[0]!).display)).not.toBe("none")
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("Matches code")

    // Shift-Cmd-Z hides card 0 again.
    await page.keyboard.press("ControlOrMeta+Shift+z")
    await frames(page)
    expect(await page.evaluate(() => getComputedStyle(document.querySelectorAll(".card")[0]!).display)).toBe("none")

    // Reload keeps card 0 hidden until Reset.
    await page.reload()
    await drawPicker(page)
    expect(await page.evaluate(() => getComputedStyle(document.querySelectorAll(".card")[0]!).display)).toBe("none")
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("1 changed")

    // Reset puts card 0 back.
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    await frames(page)
    expect(await page.evaluate(() => getComputedStyle(document.querySelectorAll(".card")[0]!).display)).not.toBe("none")
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("Matches code")

    // Typing Backspace inside Content's textarea edits text and never hides the element.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const buy = await boxOf(page, ".card > :first-child", 0)
    await page.mouse.click(buy.x + 8, buy.y + 8)
    await frames(page)
    const textField = page.locator("[data-floatprompt] textarea")
    await textField.focus()
    await page.keyboard.press("Backspace")
    await frames(page)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".card > :first-child")!).display)).not.toBe("none")
  })
})

test("Picking an element surfaces matching declared controls (CSS vars and group/control targets) synced live with the declared scope", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(async () => {
      localStorage.clear()
      localStorage.setItem("floatprompt:indicator-corner", "top-right")
      const style = document.createElement("style")
      style.textContent = `
        :root { --gsat: 100%; }
        .demo-can { position: relative; width: 120px; height: 120px; display: flex; align-items: center; justify-content: center; margin: 16px; }
        .demo-gr { position: absolute; inset: 0; background: linear-gradient(135deg, #a78bfa, #f472b6); filter: saturate(var(--gsat)); }
        .demo-gh { position: relative; width: 48px; height: 48px; background: #fff; border-radius: 12px; }
        .demo-other { width: 120px; height: 40px; background: #333; color: #fff; margin: 16px; }
      `
      document.head.append(style)
      const wrap = document.createElement("div")
      wrap.innerHTML = `<div class="demo-can"><div class="demo-gr"></div><div class="demo-gh"></div></div><div class="demo-other">Other</div>`
      document.body.prepend(wrap)

      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown) => { subscribe: (fn: (c: { id: string; value: unknown; committed: boolean }) => void) => () => void; values: Record<string, unknown>; floatData: () => { values: Array<{ id: string; page: unknown; changed: boolean }> } } }
        panel: unknown
        heard: Array<{ id: string; value: unknown; committed: boolean }>
      }
      w.heard = []
      const panel = w.FloatPrompt.floatPrompt("icon-lab", {
        panel: "App icon",
        header: true,
        pick: true,
        groups: [
          {
            label: "Gradient",
            controls: {
              saturation: { type: "slider", label: "Saturation", value: 100, min: 0, max: 400, step: 5, unit: "%", target: ":root", property: "--gsat" },
            },
          },
          {
            label: "Ghost",
            target: ".demo-gh",
            controls: {
              bleed: { type: "slider", label: "Bleed", value: 40, min: 0, max: 100, step: 1, unit: "%" },
            },
          },
        ],
        foot: { count: 0 },
      })
      panel.subscribe((c) => {
        w.heard.push({ id: c.id, value: c.value, committed: c.committed })
        if (c.id === "bleed") document.querySelector<HTMLElement>(".demo-gh")?.setAttribute("data-bleed", String(c.value))
      })
      w.panel = panel
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })

    const wellNames = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("[data-floatprompt] [data-element] > floatprompt-collapsible-panel > .floatprompt-well")].map((w) => ({
          name: w.querySelector(":scope > .floatprompt-headrow .floatprompt-headname")?.textContent?.trim(),
          open: w.hasAttribute("data-open"),
        })),
      )

    // Turn Edit on and pick .demo-gh: only Ghost matches (explicit group target), not Gradient.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const gh = await boxOf(page, ".demo-gh")
    await page.mouse.click(gh.x + gh.width / 2, gh.y + gh.height / 2)
    await frames(page)
    expect((await wellNames()).map((w) => w.name)).toContain("Ghost")
    expect((await wellNames()).map((w) => w.name)).not.toContain("Gradient")

    // Pick .demo-gr directly: only Gradient matches (automatic --gsat CSS variable lookup), not Ghost.
    const gr = await boxOf(page, ".demo-gr")
    await page.mouse.click(gr.x + 8, gr.y + 8)
    await frames(page)
    const grWells = await wellNames()
    expect(grWells.find((w) => w.name === "Gradient")?.open).toBe(true)
    expect(grWells.map((w) => w.name)).not.toContain("Ghost")

    // Pick .demo-other: neither declared group matches.
    const other = await boxOf(page, ".demo-other")
    await page.mouse.click(other.x + 12, other.y + 12)
    await frames(page)
    expect((await wellNames()).map((w) => w.name)).not.toContain("Gradient")
    expect((await wellNames()).map((w) => w.name)).not.toContain("Ghost")

    // Pick .demo-can (contains both .demo-gr and .demo-gh): BOTH Gradient and Ghost surface.
    const can = await boxOf(page, ".demo-can")
    await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>(".demo-gr")
      if (el) el.style.pointerEvents = "none"
    })
    await page.mouse.click(can.x + 8, can.y + 8)
    await frames(page)
    const canWells = (await wellNames()).map((w) => w.name)
    expect(canWells.slice(0, 2)).toEqual(["Gradient", "Ghost"])

    // Adjust both proxy controls inside the picked element's panel: real declared ids fire, count is 2 (no double-count),
    // and FloatData never exposes __fp_declared__ proxy ids.
    await page.locator('[data-floatprompt] floatprompt-slider[data-id="__fp_declared__:saturation"] .floatprompt-value').dblclick()
    await page.locator(".floatprompt-typein").fill("220")
    await page.keyboard.press("Enter")
    await page.locator('[data-floatprompt] floatprompt-slider[data-id="__fp_declared__:bleed"] .floatprompt-value').dblclick()
    await page.locator(".floatprompt-typein").fill("75")
    await page.keyboard.press("Enter")
    await frames(page)

    const live = await page.evaluate(() => {
      const w = window as unknown as {
        panel: { values: Record<string, unknown>; floatData: () => { values: Array<{ id: string; page: unknown; changed: boolean }> } }
        heard: Array<{ id: string; value: unknown; committed: boolean }>
      }
      const fd = w.panel.floatData()
      return {
        satCss: document.documentElement.style.getPropertyValue("--gsat"),
        bleedAttr: document.querySelector(".demo-gh")?.getAttribute("data-bleed"),
        values: { saturation: w.panel.values.saturation, bleed: w.panel.values.bleed },
        count: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
        hasProxyInFloatData: fd.values.some((v) => v.id.includes("__fp_declared__")),
        hasProxyInHeard: w.heard.some((h) => h.id.includes("__fp_declared__")),
        changedIds: fd.values.filter((v) => v.changed).map((v) => [v.id, v.page]),
      }
    })
    expect(live.satCss).toBe("220%")
    expect(live.bleedAttr).toBe("75")
    expect(live.values).toEqual({ saturation: 220, bleed: 75 })
    expect(live.count).toBe("2 changed")
    expect(live.hasProxyInFloatData).toBe(false)
    expect(live.hasProxyInHeard).toBe(false)
    expect(live.changedIds).toEqual([
      ["saturation", 220],
      ["bleed", 75],
    ])

    // Per-section reset on Gradient inside the picked element resets only saturation; Cmd-Z restores it.
    await page.getByRole("button", { name: "Reset Gradient" }).click()
    await frames(page)
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("1 changed")
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--gsat"))).toBe("")

    await page.keyboard.press("ControlOrMeta+z")
    await frames(page)
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("2 changed")
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--gsat"))).toBe("220%")

    // Turn Edit off: main panel reflects both changes cleanly.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    expect(
      await page.evaluate(() => ({
        sat: document.querySelector('[data-floatprompt] floatprompt-slider[data-id="saturation"] floatprompt-slider-value')?.textContent,
        bleed: document.querySelector('[data-floatprompt] floatprompt-slider[data-id="bleed"] floatprompt-slider-value')?.textContent,
        count: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
      })),
    ).toEqual({ sat: "220", bleed: "75", count: "2 changed" })
  })
})

test("Surfaced declared CSS --var controls live-sync untouched sibling readouts in the picked element panel", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      localStorage.clear()
      const style = document.createElement("style")
      style.textContent = ":root { --sync-r: 12px; } .sync-box { width: 120px; height: 80px; border-radius: var(--sync-r); background: #222; }"
      document.head.append(style)
      const box = document.createElement("div")
      box.className = "sync-box"
      document.body.prepend(box)
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => unknown }
        panel?: unknown
      }
      w.panel = w.FloatPrompt.floatPrompt(
        "sync-test",
        {
          panel: "Box",
          header: true,
          pick: true,
          groups: [
            {
              label: "Shape",
              target: ".sync-box",
              controls: {
                boxR: { type: "slider", label: "Radius", value: 12, min: 0, max: 64, step: 1, unit: "px", target: ":root", property: "--sync-r" },
              },
            },
          ],
          foot: { count: 0 },
        },
        { always: true },
      )
    })
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const box = await boxOf(page, ".sync-box")
    await page.mouse.click(box.x + 12, box.y + 12)
    await frames(page)

    // Adjust surfaced declared Radius from 12 -> 32: built-in border-radius readout updates to 32 live with 1 changed!
    await page.locator('[data-floatprompt] floatprompt-slider[data-id="__fp_declared__:boxR"] .floatprompt-value').dblclick()
    await page.locator(".floatprompt-typein").fill("32")
    await page.keyboard.press("Enter")
    await frames(page)

    const result = await page.evaluate(() => ({
      builtInRadius: document.querySelector('[data-floatprompt] floatprompt-slider[data-id="border-radius"] floatprompt-slider-value')?.textContent,
      count: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
    }))
    expect(result).toEqual({ builtInRadius: "32", count: "1 changed" })
  })
})

test("Target pushes declared sections down and promotes edited elements to the top with only their changed properties", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      localStorage.clear()
      localStorage.setItem("floatprompt:indicator-corner", "top-right")
      document.body.style.background = "#ffffff"
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => unknown }
        panel?: unknown
      }
      w.panel = w.FloatPrompt.floatPrompt(
        "promoted-test",
        {
          panel: "Studio",
          header: true,
          pick: true,
          groups: [
            {
              label: "Layout",
              open: false,
              controls: { gap: { type: "slider", label: "Gap", value: 16, min: 0, max: 64, step: 1, unit: "px" } },
            },
            {
              label: "Theme",
              open: false,
              controls: { tint: { type: "switch", label: "Tint", value: false } },
            },
          ],
          foot: { count: 0 },
        },
        { always: true },
      )
    })

    const topHeadings = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-floatprompt="launcher"] .floatprompt-surface > .floatprompt-band')]
          .filter((b) => !b.closest("[hidden]"))
          .map((b) => ({
            kind: b.dataset.kind,
            promoted: b.getAttribute("data-promoted"),
            element: b.hasAttribute("data-element"),
            open: b.hasAttribute("data-open"),
            name: b.querySelector(":scope > .floatprompt-headrow .floatprompt-headname")?.textContent?.trim() ?? null,
          }))
          .filter((b) => b.kind !== "header" && b.kind !== "foot"),
      )

    // 1. Target ON pushes declared groups down instead of hiding them.
    const targetBtn = page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')
    await targetBtn.click()
    await frames(page)
    expect((await topHeadings()).map((h) => h.name)).toEqual(["Element", "Layout", "Theme"])

    // 2. Pick first .card, change margin-top only; declared groups stay visible below.
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 12, card.y + 8)
    await frames(page)
    expect((await topHeadings()).map((h) => h.name)).toEqual(["div.card", "Layout", "Theme"])
    await page.evaluate(() => {
      const p = (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel
      p.setValue("padding-top", 40)
    })
    await frames(page)

    // 3. While still in Target mode, pick span.buy and change padding all-around:
    //    div.card appears promoted below span.buy, above Layout & Theme.
    const buy = await boxOf(page, ".buy", 0)
    await page.mouse.click(buy.x + buy.width / 2, buy.y + buy.height / 2)
    await frames(page)
    expect((await topHeadings()).map((h) => h.name)).toEqual(["span.buy", "div.card", "Layout", "Theme"])
    await page.evaluate(() => {
      const p = (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel
      p.setValue("padding", 28)
    })
    await frames(page)

    // 4. Exit Target mode: span.buy stacks on top of div.card (newest first), both collapsed, above Layout & Theme.
    await targetBtn.click()
    await frames(page)
    const promoted = await topHeadings()
    expect(promoted.map((h) => ({ name: h.name, promoted: Boolean(h.promoted), open: h.open }))).toEqual([
      { name: "span.buy", promoted: true, open: false },
      { name: "div.card", promoted: true, open: false },
      { name: "Layout", promoted: false, open: false },
      { name: "Theme", promoted: false, open: false },
    ])

    // 5. Expanding each promoted row shows ONLY the changed property (no extra groups or untouched sliders),
    //    footer count is 2 (no double-count), and FloatData never exposes __fp_picked__ proxy ids.
    const buyHead = page.getByRole("button", { name: "span.buy", exact: true })
    await buyHead.click()
    await frames(page)
    const cardHead = page.getByRole("button", { name: "div.card", exact: true })
    await cardHead.click()
    await frames(page)

    const details = await page.evaluate(() => {
      const w = window as unknown as { panel: { floatData: () => { values: Array<{ id: string; changed: boolean }> } } }
      const infoByHeading = (heading: string) => {
        const band = [...document.querySelectorAll<HTMLElement>("[data-floatprompt] .floatprompt-band[data-promoted]")].find(
          (b) => b.querySelector(":scope > .floatprompt-headrow .floatprompt-headname")?.textContent?.trim() === heading,
        )
        const wells = [...(band?.querySelectorAll<HTMLElement>(".floatprompt-well > .floatprompt-headrow .floatprompt-headname") ?? [])].map((n) => n.textContent?.trim())
        const hasSides = Boolean(band?.querySelector(".floatprompt-sidesmode"))
        return { wells, hasSides }
      }
      const fd = w.panel.floatData()
      return {
        buy: infoByHeading("span.buy"),
        card: infoByHeading("div.card"),
        count: document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent,
        hasPickedProxy: fd.values.some((v) => v.id.includes("__fp_picked__")),
      }
    })
    expect(details).toEqual({
      buy: { wells: ["Padding"], hasSides: true },
      card: { wells: ["Padding"], hasSides: true },
      count: "2 changed",
      hasPickedProxy: false,
    })

    // 6. Eyeball on span.buy hides ONLY span.buy's padding on the page while div.card keeps its padding-top.
    const buyBefore = await page.evaluate(() => ({
      buyPad: getComputedStyle(document.querySelector(".buy")!).paddingTop,
      cardTop: getComputedStyle(document.querySelector(".card")!).paddingTop,
    }))
    expect(buyBefore).toEqual({ buyPad: "28px", cardTop: "40px" })
    const buyEye = page.getByRole("button", { name: "Hide changes in span.buy" })
    await buyEye.click()
    await frames(page)
    const buyHidden = await page.evaluate(() => ({
      buyPad: getComputedStyle(document.querySelector(".buy")!).paddingTop,
      cardTop: getComputedStyle(document.querySelector(".card")!).paddingTop,
    }))
    expect(buyHidden.buyPad).not.toBe("28px")
    expect(buyHidden.cardTop).toBe("40px")
    await page.getByRole("button", { name: "Show changes in span.buy" }).click()
    await frames(page)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".buy")!).paddingTop)).toBe("28px")

    // 7. Hovering a promoted row header highlights that element in pink on the page.
    await cardHead.hover()
    await frames(page)
    expect(await page.locator('[data-floatprompt="pick-selection"]').first().isVisible()).toBe(true)

    // 8. Reset on span.buy resets span.buy and removes its promoted row while div.card stays promoted.
    await page.getByRole("button", { name: "Reset span.buy" }).click()
    await frames(page)
    expect((await topHeadings()).map((h) => h.name)).toEqual(["div.card", "Layout", "Theme"])
    expect(await page.evaluate(() => document.querySelector("[data-floatprompt] .floatprompt-count")?.textContent)).toBe("1 changed")
  })
})

test("Grid Rulers frame the page canvas across dock changes and preserve guides with rulers off", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)

    // Turn Grid on via header button: Rulers default ON with Grid and pad the page on top and left.
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    const rulersSwitch = page.locator('[data-floatprompt] floatprompt-switch[data-id="floatprompt-grid-rulers"]')
    await expect(rulersSwitch).toBeVisible()
    await expect(rulersSwitch).toHaveAttribute("data-checked", "")

    const topRuler = page.locator('[data-floatprompt="grid-overlay"] .floatprompt-ruler[data-axis="x"]')
    const leftRuler = page.locator('[data-floatprompt="grid-overlay"] .floatprompt-ruler[data-axis="y"]')
    await expect(topRuler).toBeVisible()
    await expect(leftRuler).toBeVisible()

    // Drag a horizontal guide down from the top ruler and a vertical guide right from the left ruler (Alt disables magnetic snap).
    const topBox = (await topRuler.boundingBox())!
    await page.mouse.move(topBox.x + 120, topBox.y + 10)
    await page.mouse.down()
    await page.keyboard.down("Alt")
    await page.mouse.move(topBox.x + 120, 140, { steps: 4 })
    await page.mouse.up()
    await page.keyboard.up("Alt")
    await frames(page)

    const leftBox = (await leftRuler.boundingBox())!
    await page.mouse.move(leftBox.x + 10, leftBox.y + 100)
    await page.mouse.down()
    await page.keyboard.down("Alt")
    await page.mouse.move(220, leftBox.y + 100, { steps: 4 })
    await page.mouse.up()
    await page.keyboard.up("Alt")
    await frames(page)

    const guidesAfterDrag = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grid-overlay"] .floatprompt-guide')].map((g) => ({
        axis: g.dataset.axis,
        at: g.style.getPropertyValue("--fp-live-guide-at"),
      })),
    )
    expect(guidesAfterDrag).toEqual([
      { axis: "y", at: "140px" },
      { axis: "x", at: "220px" },
    ])

    const launcher = page.locator('[data-floatprompt="launcher"]')
    const overlay = page.locator('[data-floatprompt="grid-overlay"]')
    const tickCanvas = await topRuler.locator("canvas").elementHandle()
    const initial = await overlay.boundingBox()
    await expect(overlay.locator(".floatprompt-ruler-corner")).toHaveText("0")
    const guide = overlay.locator('.floatprompt-guide[data-axis="x"]')
    await expect(guide.first().locator(".floatprompt-guide-tag")).toHaveText("200px")
    await dockPanel(page, "left")
    const dockW = (await launcher.boundingBox())!.width
    expect(await overlay.boundingBox()).toEqual(initial)
    expect((await topRuler.boundingBox())!.x).toBeCloseTo(dockW + 20, 0)
    expect((await overlay.locator(".floatprompt-ruler-corner").boundingBox())!.x).toBeCloseTo(dockW, 0)
    expect(await tickCanvas!.evaluate((el) => el.isConnected)).toBe(true)
    const left = (await leftRuler.boundingBox())!
    expect(left.x).toBeCloseTo(dockW, 0)

    // A guide pulled out of the side ruler to window 300px reads cleanly relative to the page's canvas left edge.
    await page.mouse.move(left.x + 10, 100)
    await page.mouse.down()
    await page.keyboard.down("Alt")
    await page.mouse.move(300, 100, { steps: 5 })
    await page.mouse.up()
    await page.keyboard.up("Alt")
    await frames(page)
    const added = guide.nth(1)
    await expect(added.locator(".floatprompt-guide-tag")).toHaveText(`${Math.round(300 - (dockW + 20))}px`)
    const at300 = await added.boundingBox()
    expect(at300!.x + at300!.width / 2).toBeCloseTo(300, 1)
    const rulerAfterEdit = await topRuler.locator("canvas").elementHandle()
    // Cover the guide by widening the dock, then reveal it on the other side.
    await page.mouse.move(left.x - 1, 120)
    await page.mouse.down()
    await page.mouse.move(460, 120, { steps: 6 })
    await page.mouse.up()
    await frames(page)
    expect((await leftRuler.boundingBox())!.x).toBeCloseTo(460, 0)
    for (const side of [null, "left", "right"] as const) {
      await dockPanel(page, side)
      expect(await added.boundingBox()).toEqual(at300)
      expect((await topRuler.boundingBox())!.x).toBeCloseTo(side === "left" ? 480 : 20, 0)
      expect(await rulerAfterEdit!.evaluate((el) => el.isConnected)).toBe(true)
      expect((await leftRuler.boundingBox())!.x).toBeCloseTo(side === "left" ? 460 : 0, 0)
    }
    // Remove the extra guide before checking the visibility toggle.
    await dockPanel(page, null)
    await added.dblclick({ position: { x: at300!.width / 2, y: 100 } })
    await expect(guide).toHaveCount(1)

    // Turn Rulers OFF: ruler bars hide while dragged guides remain visible inside Grid.
    await rulersSwitch.click()
    await frames(page)
    await expect(topRuler).toHaveCount(0)
    await expect(page.locator('[data-floatprompt="grid-overlay"] .floatprompt-guide')).toHaveCount(2)

    // Grid section eyeball temporarily hides the grid bands / pixel grid while keeping dragged guides visible.
    await page.getByRole("button", { name: "Hide grid" }).click()
    await frames(page)
    expect(await page.locator('[data-floatprompt="grid-overlay"]').getAttribute("data-grid-mode")).toBe("hidden")
    await expect(page.locator('[data-floatprompt="grid-overlay"] .floatprompt-guide')).toHaveCount(2)
    await page.getByRole("button", { name: "Show grid" }).click()
    await frames(page)
    expect(await page.locator('[data-floatprompt="grid-overlay"]').getAttribute("data-grid-mode")).not.toBe("hidden")

    // Double-clicking a guide removes it cleanly.
    await page.locator('[data-floatprompt="grid-overlay"] .floatprompt-guide[data-axis="y"]').dblclick()
    await frames(page)
    await expect(page.locator('[data-floatprompt="grid-overlay"] .floatprompt-guide')).toHaveCount(1)

    // Rulers row eyeball hides/shows guides without deleting them, and undo arrow clears all guides.
    const hideGuidesBtn = page.getByRole("button", { name: "Hide guides" })
    await expect(hideGuidesBtn).toBeVisible()
    await hideGuidesBtn.click()
    await frames(page)
    await expect(page.locator('[data-floatprompt="grid-overlay"] .floatprompt-guide')).toHaveCount(0)
    await page.getByRole("button", { name: "Show guides" }).click()
    await frames(page)
    await expect(page.locator('[data-floatprompt="grid-overlay"] .floatprompt-guide')).toHaveCount(1)
    await page.getByRole("button", { name: "Clear guides" }).click()
    await frames(page)
    await expect(page.locator('[data-floatprompt="grid-overlay"] .floatprompt-guide')).toHaveCount(0)
    await expect(page.locator("[data-grid-guides-eye-wrap]")).toBeHidden()
    await expect(page.locator("[data-grid-guides-reset-wrap]")).toBeHidden()
  })
})

test("Settings layout: no Position/Grid rows, Units hidden under Global scope, and Filter above Comments and Grid", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(async () => {
      localStorage.clear()
      localStorage.setItem("floatprompt:indicator-corner", "top-right")
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown) => unknown }
        panel: unknown
      }
      w.panel = w.FloatPrompt.floatPrompt("settings-cleanup", {
        panel: "Page",
        header: true,
        pick: true,
        groups: [{ label: "Layout", controls: { gap: { type: "slider", label: "Gap", min: 0, max: 40, value: 16, unit: "px" } } }],
        foot: { count: 0 },
      })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })

    // Open inline Settings drawer: Appearance, Increments, then Grid / Comments / Filter on/off rows.
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    const settingsInfo = await page.evaluate(() => {
      const inline = document.querySelector<HTMLElement>("[data-floatprompt] [data-settings-inline]")
      const body = inline?.querySelector<HTMLElement>(".floatprompt-settings-body")
      const topItems = [...(body?.children ?? [])]
        .filter((el) => !(el as HTMLElement).hidden)
        .map((el) =>
          el.querySelector(":scope > .floatprompt-headrow .floatprompt-headname")?.textContent?.trim() ??
          el.querySelector(".floatprompt-labeltext")?.textContent?.trim() ??
          "",
        )
      return {
        inlineVisible: Boolean(inline && !inline.hidden),
        topItems,
        hasPosition: Boolean(inline?.querySelector('[data-id="floatprompt-settings-position"]')),
        hasGrips: Boolean(inline?.querySelector('[data-id="floatprompt-targeting-padding"]')),
      }
    })
    expect(settingsInfo).toEqual({
      inlineVisible: true,
      topItems: ["Appearance", "Increments", "Header"],
      hasPosition: false,
      hasGrips: false,
    })

    // Turning Grid and Comments off in Settings hides their header icons (and restores them when turned back on).
    const gridHeaderBtn = page.locator('[data-floatprompt] [data-foot="grid"] button')
    const commentHeaderBtn = page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="comment"] button')
    await expect(gridHeaderBtn).toBeVisible()
    await expect(commentHeaderBtn).toBeVisible()
    await page.locator('[data-settings-inline] floatprompt-switch[data-id="floatprompt-tool-grid"]').click()
    await page.locator('[data-settings-inline] floatprompt-switch[data-id="floatprompt-tool-comments"]').click()
    await frames(page)
    await expect(gridHeaderBtn).toBeHidden()
    await expect(commentHeaderBtn).toBeHidden()
    await page.locator('[data-settings-inline] floatprompt-switch[data-id="floatprompt-tool-grid"]').click()
    await page.locator('[data-settings-inline] floatprompt-switch[data-id="floatprompt-tool-comments"]').click()
    await frames(page)
    await expect(gridHeaderBtn).toBeVisible()
    await expect(commentHeaderBtn).toBeVisible()

    // When Filter is off, unpinned section headrows must NOT extend ::before over their band's 1px border-top divider.
    const dividerAndChev = await page.evaluate(() => {
      const headrow = document.querySelector<HTMLElement>('[data-floatprompt] .floatprompt-band[data-kind="group"] > .floatprompt-headrow')
      const openChev = document.querySelector<HTMLElement>('[data-floatprompt] [data-slot="collapsible"][data-open] > .floatprompt-headrow .floatprompt-chev')
      const closedChev = document.querySelector<HTMLElement>('[data-floatprompt] [data-slot="collapsible"]:not([data-open]) > .floatprompt-headrow .floatprompt-chev')
      const root = document.querySelector<HTMLElement>('[data-floatprompt="panel"]') ?? document.querySelector<HTMLElement>("[data-floatprompt]")
      return {
        beforeTop: headrow ? parseFloat(getComputedStyle(headrow, "::before").top) : NaN,
        openColor: openChev ? getComputedStyle(openChev).color : "",
        closedColor: closedChev ? getComputedStyle(closedChev).color : "",
        textColor: root ? getComputedStyle(root).color : "",
      }
    })
    expect(dividerAndChev.beforeTop).toBeGreaterThanOrEqual(-2)
    // Open and closed chevrons share default gray --fp-icon at rest.
    expect(dividerAndChev.openColor).toBe(dividerAndChev.closedColor)
    expect(dividerAndChev.openColor).not.toBe(dividerAndChev.textColor)

    // Turn Filter on, open Grid, and open Comments: Filter sits directly under Header, ABOVE Grid and Comments.
    await page.locator('[data-settings-inline] floatprompt-switch[data-id="floatprompt-filter-toggle"]').click()
    await frames(page)
    await gridHeaderBtn.click()
    await frames(page)
    await commentHeaderBtn.click()
    await frames(page)
    const bandOrder = await page.evaluate(() => {
      const surface = document.querySelector<HTMLElement>("[data-floatprompt] .floatprompt-surface")!
      return [...surface.children]
        .filter((el) => !(el as HTMLElement).hidden)
        .map((el) =>
          el.hasAttribute("data-filter-band")
            ? "filter"
            : el.hasAttribute("data-grid-section")
              ? "grid"
              : (el as HTMLElement).dataset.kind ?? "",
        )
    })
    expect(bandOrder.indexOf("header")).toBe(0)
    expect(bandOrder.indexOf("filter")).toBe(1)
    expect(bandOrder.indexOf("grid")).toBeGreaterThan(bandOrder.indexOf("filter"))
    expect(bandOrder.indexOf("comments")).toBeGreaterThan(bandOrder.indexOf("filter"))

    // Pick an element: Units row in Spacing is hidden under default Global scope and appears when Scope switches to Per element.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 80, card.y + 40)
    await frames(page)
    expect(await page.locator("[data-floatprompt] .floatprompt-row[data-increments]").isHidden()).toBe(true)

    await page.locator('[data-settings-inline] [data-id="floatprompt-snap-scope"] floatprompt-segmented-control-item[value="element"]').click()
    await frames(page)
    expect(await page.locator("[data-floatprompt] .floatprompt-row[data-increments]").isVisible()).toBe(true)

    await page.locator('[data-settings-inline] [data-id="floatprompt-snap-scope"] floatprompt-segmented-control-item[value="global"]').click()
    await frames(page)
    expect(await page.locator("[data-floatprompt] .floatprompt-row[data-increments]").isHidden()).toBe(true)
  })
})

test("Grid Rulers draw 100px-only ticks, magnetically snap to edges/baselines/midpoints, and stay at their window position while docking narrows the page", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    // A centered container makes a change in the host page width immediately visible.
    await page.evaluate(() => {
      const pricing = document.querySelector<HTMLElement>(".pricing")!
      pricing.style.maxWidth = "640px"
      pricing.style.margin = "0 auto"
    })
    await drawPicker(page)

    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    await expect(page.locator('[data-floatprompt] floatprompt-switch[data-id="floatprompt-grid-rulers"]')).toHaveAttribute("data-checked", "")

    // 1. Top ruler draws ticks ONLY at 100px intervals from the page's (0, 0) canvas edge (no 10px or 50px hash marks),
    // and Rulers reserve 20px of top and left page room just like docking.
    const tickInk = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-floatprompt="grid-overlay"] .floatprompt-ruler[data-axis="x"] canvas')!
      const ctx = canvas.getContext("2d")!
      const dpr = Math.max(1, window.devicePixelRatio || 1)
      const hasInkAt = (pxOnPage: number) => {
        const x = Math.round(pxOnPage * dpr)
        const y = Math.round(14 * dpr)
        const data = ctx.getImageData(Math.max(0, x - 1), y, 3, 4).data
        for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) return true
        return false
      }
      const cs = getComputedStyle(document.documentElement)
      return {
        at30: hasInkAt(30),
        at50: hasInkAt(50),
        at100: hasInkAt(100),
        at200: hasInkAt(200),
        padTop: cs.paddingTop,
        padLeft: cs.paddingLeft,
        rulerTopVar: cs.getPropertyValue("--fp-ruler-top").trim(),
        rulerLeftVar: cs.getPropertyValue("--fp-ruler-left").trim(),
      }
    })
    expect(tickInk).toEqual({
      at30: false,
      at50: false,
      at100: true,
      at200: true,
      padTop: "20px",
      padLeft: "20px",
      rulerTopVar: "20px",
      rulerLeftVar: "20px",
    })

    // 2. Magnetic snapping to card left edge, gap midpoint, and card bottom edge.
    const boxes = await page.evaluate(() => {
      const cards = [...document.querySelectorAll<HTMLElement>(".card")].map((c) => c.getBoundingClientRect())
      const c1 = cards[0]!
      const c2 = cards[1]!
      return {
        c1Left: Math.round(c1.left),
        c1Right: Math.round(c1.right),
        c2Left: Math.round(c2.left),
        midX: Math.round((c1.right + c2.left) / 2),
        c1Bottom: Math.round(c1.bottom),
      }
    })
    const leftRuler = page.locator('[data-floatprompt="grid-overlay"] .floatprompt-ruler[data-axis="y"]')
    const topRuler = page.locator('[data-floatprompt="grid-overlay"] .floatprompt-ruler[data-axis="x"]')
    const leftBox = (await leftRuler.boundingBox())!
    const topBox = (await topRuler.boundingBox())!

    // Drag vertical guide within 3px of Card 1 left edge -> snaps to exact c1Left.
    await page.mouse.move(leftBox.x + 10, leftBox.y + 80)
    await page.mouse.down()
    await page.mouse.move(boxes.c1Left + 3, leftBox.y + 80, { steps: 6 })
    await page.mouse.up()
    await frames(page)

    // Drag vertical guide within 3px of midpoint between Card 1 and Card 2 -> snaps to exact midX.
    await page.mouse.move(leftBox.x + 10, leftBox.y + 120)
    await page.mouse.down()
    await page.mouse.move(boxes.midX - 3, leftBox.y + 120, { steps: 6 })
    await page.mouse.up()
    await frames(page)

    // Drag horizontal guide within 3px of Card 1 bottom edge -> snaps to exact c1Bottom.
    await page.mouse.move(topBox.x + 100, topBox.y + 10)
    await page.mouse.down()
    await page.mouse.move(topBox.x + 100, boxes.c1Bottom - 3, { steps: 6 })
    await page.mouse.up()
    await frames(page)

    const snappedGuides = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grid-overlay"] .floatprompt-guide')].map((g) => ({
        axis: g.dataset.axis,
        at: Math.round(parseFloat(g.style.getPropertyValue("--fp-live-guide-at"))),
      })),
    )
    expect(snappedGuides).toEqual([
      { axis: "x", at: boxes.c1Left },
      { axis: "x", at: boxes.midX },
      { axis: "y", at: boxes.c1Bottom },
    ])

    // 3. The page centers beside the docked panel. Guides keep their window coordinates.
    const geometry = () => page.evaluate(() => ({
      center: ((box) => box.left + box.width / 2)(document.querySelector(".pricing")!.getBoundingClientRect()),
      guides: [...document.querySelectorAll(".floatprompt-guide-line")].map((line) => line.getBoundingClientRect().left),
      styles: document.documentElement.style.cssText,
    }))
    const original = await geometry()
    for (const side of ["left", "right", null] as const) {
      await dockPanel(page, side)
      const panel = (await page.locator('[data-floatprompt="launcher"]').boundingBox())!.width
      const shift = side === "left" ? panel / 2 : side === "right" ? -panel / 2 : 0
      const now = await geometry()
      expect(now.center).toBeCloseTo(original.center + shift, 0)
      expect({ ...now, center: 0 }).toEqual({ ...original, center: 0 })
      if (side === "left") {
        // When docked left with Rulers on, 0-corner and X ruler shift right beside the panel, page padding stacks
        // (panel + 20px), and .floatprompt-rulers::before fills the 0..panel strip in --fp-surface with zero bleed.
        const dockedRulers = await page.evaluate(() => {
          const corner = document.querySelector('[data-floatprompt="grid-overlay"] .floatprompt-ruler-corner')!.getBoundingClientRect()
          const xBar = document.querySelector('[data-floatprompt="grid-overlay"] .floatprompt-ruler[data-axis="x"]')!.getBoundingClientRect()
          const rulers = document.querySelector('[data-floatprompt="grid-overlay"] .floatprompt-rulers')!
          const before = getComputedStyle(rulers, "::before")
          const cs = getComputedStyle(document.documentElement)
          return {
            cornerLeft: Math.round(corner.left),
            xBarLeft: Math.round(xBar.left),
            padLeft: Math.round(parseFloat(cs.paddingLeft)),
            padTop: Math.round(parseFloat(cs.paddingTop)),
            backdropW: Math.round(parseFloat(before.width)),
            backdropBg: before.backgroundColor,
          }
        })
        expect(dockedRulers.cornerLeft).toBe(Math.round(panel))
        expect(dockedRulers.xBarLeft).toBe(Math.round(panel) + 20)
        expect(dockedRulers.padLeft).toBe(Math.round(panel) + 20)
        expect(dockedRulers.padTop).toBe(20)
        expect(dockedRulers.backdropW).toBe(Math.round(panel))
        expect(dockedRulers.backdropBg).not.toBe("rgba(0, 0, 0, 0)")
      }
    }
    // Turning Rulers off restores padding-top and padding-left to 0 cleanly.
    await page.locator('[data-floatprompt] floatprompt-switch[data-id="floatprompt-grid-rulers"]').click()
    await frames(page)
    const afterRulersOff = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement)
      return { top: cs.paddingTop, left: cs.paddingLeft }
    })
    expect(afterRulersOff).toEqual({ top: "0px", left: "0px" })
  })
})

test("Docking narrows the page: selection follows, picking never moves it, and page padding is kept", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.addStyleTag({ content: "html { padding: 0 10px; }" })
    await drawPicker(page)
    const read = () => page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement)
      return { left: cs.paddingLeft, right: cs.paddingRight, var: cs.getPropertyValue("--fp-dock-left"), wide: document.documentElement.scrollWidth > innerWidth }
    })
    const panel = async () => (await page.locator('[data-floatprompt="launcher"]').boundingBox())!.width
    // Docked with its animation, as a drag does.
    await page.locator('[data-floatprompt="launcher"]').evaluate((el) => (el as HTMLElement & { api: { setDock(s: string): void } }).api.setDock("left"))
    await expect.poll(async () => (await read()).left).toBe(`${(await panel()) + 10}px`)
    expect(await read()).toEqual({ left: `${(await panel()) + 10}px`, right: "10px", var: `${await panel()}px`, wide: false })

    // Picking redraws the panel. The page never gets its full width back in between.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await page.evaluate(() => {
      const w = window as unknown as { widths: Set<number> }
      w.widths = new Set()
      new ResizeObserver(() => w.widths.add(document.body.getBoundingClientRect().left)).observe(document.body)
    })
    const card = (await page.locator(".card").first().boundingBox())!
    await page.mouse.click(card.x + 40, card.y + 6)
    await frames(page)
    await page.waitForTimeout(100)
    expect(await page.evaluate(() => (window as unknown as { widths: Set<number> }).widths.size)).toBe(1)

    // The selection outline stays on the element while the page moves.
    const gap = () => page.evaluate(() => {
      const outline = document.querySelector('[data-floatprompt="pick-selection"]')!.getBoundingClientRect()
      return Math.round(outline.left - document.querySelector(".card")!.getBoundingClientRect().left)
    })
    const before = await gap()
    for (const side of ["right", "left", null] as const) {
      await dockPanel(page, side)
      await frames(page)
      expect(await gap()).toBe(before)
    }
    expect(await read()).toEqual({ left: "10px", right: "10px", var: "", wide: false })

    // Closing a docked panel gives the room back.
    await dockPanel(page, "left")
    await page.evaluate(() => (window as unknown as { panel: { setOpen(open: boolean): void } }).panel.setOpen(false))
    await expect.poll(async () => (await read()).left).toBe("10px")
  })
})

test("Page room shifts fixed and sticky chrome cleanly across top, bottom, and corners without touching backdrops or inline styles", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.addStyleTag({
      content: `
        body { min-height: 2000px; }
        .t-fixed-vw { position: fixed; top: 0; left: 0; width: 100vw; height: 48px; background: #222; z-index: 10; }
        .t-pill-tx { position: fixed; top: 16px; left: 50%; transform: translateX(-50%); width: 320px; height: 40px; background: #333; z-index: 11; }
        .t-pill-auto { position: fixed; top: 64px; left: 0; right: 0; margin: 0 auto; width: 100%; max-width: 300px; height: 36px; background: #444; z-index: 11; }
        .t-chip-left { position: fixed; top: 16px; left: 16px; width: 80px; height: 32px; background: #555; z-index: 12; }
        .t-chip-right { position: fixed; top: 16px; right: 16px; width: 80px; height: 32px; background: #666; z-index: 12; }
        .t-sticky { position: sticky; top: 0; height: 40px; background: #2a2; z-index: 9; }
        .t-backdrop { position: fixed; inset: 0; pointer-events: none; z-index: 1; }
        .t-bottom { position: fixed; bottom: 0; left: 0; right: 0; height: 40px; background: #777; z-index: 10; }
        .t-bubble { position: fixed; bottom: 28px; left: 28px; width: 112px; height: 112px; border-radius: 50%; background: #234; z-index: 10; }
        .t-fixed-side { position: fixed; top: 58px; left: 0; bottom: 0; width: 168px; background: #181818; z-index: 10; }
        .t-nested-fixed { position: fixed; top: 18px; left: 28px; width: 20px; height: 20px; background: #fff; z-index: 11; }
        .t-aware { position: fixed; top: var(--fp-canvas-top, 0px); left: 120px; width: 100px; height: 32px; background: #888; z-index: 12; }
      `,
    })
    await page.evaluate(() => {
      const mk = (cls: string) => {
        const el = document.createElement("div")
        el.className = cls
        return el
      }
      document.body.prepend(mk("t-sticky"))
      for (const cls of ["t-fixed-vw", "t-pill-tx", "t-pill-auto", "t-chip-left", "t-chip-right", "t-backdrop", "t-bottom", "t-bubble", "t-aware"]) {
        document.body.append(mk(cls))
      }
      const side = mk("t-fixed-side")
      side.append(mk("t-nested-fixed"))
      document.body.append(side)
    })

    const snap = () =>
      page.evaluate(() => {
        const vw = document.documentElement.clientWidth
        const vh = window.innerHeight
        const r = (sel: string) => {
          const el = document.querySelector(sel)!
          const b = el.getBoundingClientRect()
          return {
            top: Math.round(b.top),
            left: Math.round(b.left),
            right: Math.round(b.right),
            bottom: Math.round(b.bottom),
            width: Math.round(b.width),
            center: Math.round(b.left + b.width / 2),
            inline: el.getAttribute("style") ?? "",
          }
        }
        const cs = getComputedStyle(document.documentElement)
        return {
          vw,
          vh,
          canvasTop: cs.getPropertyValue("--fp-canvas-top").trim(),
          canvasLeft: cs.getPropertyValue("--fp-canvas-left").trim(),
          canvasRight: cs.getPropertyValue("--fp-canvas-right").trim(),
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          tagged: document.querySelectorAll("[data-fp-room]").length,
          fixedVw: r(".t-fixed-vw"),
          pillTx: r(".t-pill-tx"),
          pillAuto: r(".t-pill-auto"),
          chipLeft: r(".t-chip-left"),
          chipRight: r(".t-chip-right"),
          sticky: r(".t-sticky"),
          backdrop: r(".t-backdrop"),
          bottom: r(".t-bottom"),
          bubble: r(".t-bubble"),
          nestedFixed: r(".t-nested-fixed"),
          aware: r(".t-aware"),
        }
      })

    const before = await snap()
    await drawPicker(page)

    // Turn Grid + Rulers on (floating panel).
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    const floating = await snap()
    expect(floating.canvasTop).toBe("20px")
    expect(floating.canvasLeft).toBe("20px")
    expect(floating.canvasRight).toBe("0px")
    expect(floating.fixedVw).toMatchObject({ top: 20, left: 20, width: floating.vw - 20, inline: "" })
    expect(floating.pillTx).toMatchObject({ top: 36, center: Math.round((20 + floating.vw) / 2), inline: "" })
    expect(floating.pillAuto).toMatchObject({ top: 84, center: Math.round((20 + floating.vw) / 2), inline: "" })
    expect(floating.chipLeft).toMatchObject({ top: 36, left: 36, inline: "" })
    expect(floating.chipRight).toMatchObject({ top: 36, right: floating.vw - 16, inline: "" })
    // Self-aware element uses --fp-canvas-top directly and must NOT double-shift to 40px.
    expect(floating.aware.top).toBe(20)
    // Full-screen backdrop stays untouched; bottom dock and bottom-left bubble keep their Y edge and clear left ruler.
    expect(floating.backdrop).toMatchObject({ top: 0, left: 0, width: floating.vw, bottom: floating.vh })
    expect(floating.bottom).toMatchObject({ bottom: floating.vh, left: 20, right: floating.vw, center: Math.round((20 + floating.vw) / 2) })
    expect(floating.bubble).toMatchObject({ bottom: floating.vh - 28, left: 48 })

    // Scroll down 300px: sticky top header must stay pinned at y = 20 right below the top ruler.
    await page.evaluate(() => window.scrollTo(0, 300))
    await frames(page)
    expect((await snap()).sticky.top).toBe(20)
    await page.evaluate(() => window.scrollTo(0, 0))
    await frames(page)

    // Dock Left + Rulers ON: full-width narrows, pills re-center, chips clear, centered column grid re-centers, zero overflow.
    await page.locator('[data-id="floatprompt-grid-type"] floatprompt-segmented-control-item[value="columns"]').click()
    await frames(page)
    await dockPanel(page, "left")
    const panelW = Math.round((await page.locator('[data-floatprompt="launcher"]').boundingBox())!.width)
    const leftDocked = await snap()
    const leftInset = panelW + 20
    const colCenterLeft = await page.evaluate(() => {
      const cols = [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grid-overlay"] .floatprompt-gridband[data-axis="col"]')]
      if (!cols.length) return -1
      const first = cols[0]!.getBoundingClientRect()
      const last = cols[cols.length - 1]!.getBoundingClientRect()
      return Math.round((first.left + last.right) / 2)
    })
    expect(colCenterLeft).toBe(Math.round((leftInset + leftDocked.vw) / 2))
    expect(leftDocked.overflow).toBe(false)
    expect(leftDocked.canvasLeft).toBe(`${leftInset}px`)
    expect(leftDocked.fixedVw).toMatchObject({ top: 20, left: leftInset, width: leftDocked.vw - leftInset, inline: "" })
    expect(leftDocked.pillTx).toMatchObject({ top: 36, center: Math.round((leftInset + leftDocked.vw) / 2), inline: "" })
    expect(leftDocked.pillAuto).toMatchObject({ top: 84, width: 300, center: Math.round((leftInset + leftDocked.vw) / 2), inline: "" })
    expect(leftDocked.chipLeft).toMatchObject({ top: 36, left: leftInset + 16, inline: "" })
    expect(leftDocked.chipRight).toMatchObject({ top: 36, right: leftDocked.vw - 16, inline: "" })
    expect(leftDocked.bottom).toMatchObject({ bottom: leftDocked.vh, left: leftInset, right: leftDocked.vw, center: Math.round((leftInset + leftDocked.vw) / 2) })
    expect(leftDocked.bubble).toMatchObject({ bottom: leftDocked.vh - 28, left: leftInset + 28 })
    expect(leftDocked.nestedFixed).toMatchObject({ top: 38, left: leftInset + 28 })
    expect(leftDocked.aware.top).toBe(20)

    // Late-mounted fixed header appended while room is active is caught automatically.
    await page.evaluate(() => {
      const late = document.createElement("div")
      late.className = "t-late-fixed"
      late.style.cssText = "position:fixed;top:0;left:0;right:0;height:44px;background:#922;z-index:13"
      document.body.append(late)
    })
    await expect
      .poll(() =>
        page.evaluate(() => {
          const b = document.querySelector(".t-late-fixed")!.getBoundingClientRect()
          return { top: Math.round(b.top), left: Math.round(b.left), right: Math.round(b.right) }
        }),
      )
      .toEqual({ top: 20, left: leftInset, right: leftDocked.vw })

    // Dock Right + Rulers ON: right chip clears right dock, full-width narrows on both sides, pills re-center.
    await dockPanel(page, "right")
    const rightDocked = await snap()
    expect(rightDocked.overflow).toBe(false)
    expect(rightDocked.canvasLeft).toBe("20px")
    expect(rightDocked.canvasRight).toBe(`${panelW}px`)
    expect(rightDocked.fixedVw).toMatchObject({ top: 20, left: 20, right: rightDocked.vw - panelW, width: rightDocked.vw - 20 - panelW })
    expect(rightDocked.pillTx).toMatchObject({ top: 36, center: Math.round((20 + rightDocked.vw - panelW) / 2) })
    expect(rightDocked.chipRight).toMatchObject({ top: 36, right: rightDocked.vw - panelW - 16 })
    expect(rightDocked.bottom).toMatchObject({ bottom: rightDocked.vh, left: 20, right: rightDocked.vw - panelW, center: Math.round((20 + rightDocked.vw - panelW) / 2) })
    expect(rightDocked.bubble).toMatchObject({ bottom: rightDocked.vh - 28, left: 48 })

    // Target mode declareFrom on the shifted fixed header reads clean styles without mutating inline style.
    const picked = await page.evaluate(() => {
      const w = window as unknown as { FloatPrompt: { declareFrom: (el: Element) => { panel?: string } } }
      const el = document.querySelector(".t-fixed-vw")!
      const decl = w.FloatPrompt.declareFrom(el)
      return { hasPanel: Boolean(decl.panel), inline: el.getAttribute("style") ?? "" }
    })
    expect(picked).toEqual({ hasPanel: true, inline: "" })

    // Teardown: undock + turn Rulers off restores exact original geometry and removes all [data-fp-room] attrs.
    await dockPanel(page, null)
    await page.locator('[data-floatprompt] floatprompt-switch[data-id="floatprompt-grid-rulers"]').click()
    await frames(page)
    const after = await snap()
    expect(after.tagged).toBe(0)
    expect(after.canvasTop).toBe("")
    expect(after.canvasLeft).toBe("")
    expect(after.canvasRight).toBe("")
    expect(after.fixedVw).toEqual(before.fixedVw)
    expect(after.pillTx).toEqual(before.pillTx)
    expect(after.pillAuto).toEqual(before.pillAuto)
    expect(after.chipLeft).toEqual(before.chipLeft)
    expect(after.chipRight).toEqual(before.chipRight)
    expect(after.backdrop).toEqual(before.backdrop)
    expect(after.bottom).toEqual(before.bottom)
    expect(after.bubble).toEqual(before.bubble)
    expect(after.nestedFixed).toEqual(before.nestedFixed)
  })
})

test("Target hover clears when stationary; selection outlines show during canvas/panel edits and clear when mousing off, clicking neutral panel space, or pausing", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)

    const card = (await page.locator(".card").first().boundingBox())!
    // 1. Hovering a card's padded edge (where both pick-outline and spacing grips render) clears cleanly when stationary >1.2s.
    await page.mouse.move(card.x + 12, card.y + 12)
    await frames(page)
    await expect(page.locator('[data-floatprompt="pick-outline"]')).toBeVisible()
    await page.waitForTimeout(1400)
    await expect(page.locator('[data-floatprompt="pick-outline"]')).toBeHidden()
    expect(await page.locator('[data-floatprompt="grips"] .floatprompt-grip').count()).toBe(0)
    // Moving again brings it right back.
    await page.mouse.move(card.x + 56, card.y + 44)
    await frames(page)
    await expect(page.locator('[data-floatprompt="pick-outline"]')).toBeVisible()

    // 2. Clicking picks the card and shows selection outlines initially.
    await page.mouse.click(card.x + 56, card.y + 44)
    await frames(page)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBeGreaterThan(0)

    // 3. Hovering and adjusting a control inside the picked element's panel section keeps selection outlines visible.
    const widthSlider = page.locator('[data-floatprompt] .floatprompt-band[data-element] floatprompt-slider[data-id="width"]').first()
    const sliderBox = (await widthSlider.boundingBox())!
    await page.mouse.move(sliderBox.x + sliderBox.width / 2, sliderBox.y + sliderBox.height / 2)
    await frames(page)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBeGreaterThan(0)

    // Dragging the slider keeps selection outlines visible throughout the drag.
    await page.mouse.down()
    await page.mouse.move(sliderBox.x + sliderBox.width / 2 + 12, sliderBox.y + sliderBox.height / 2)
    await frames(page)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBeGreaterThan(0)
    await page.mouse.up()
    await frames(page)

    // 4. Mousing off the picked element's section (onto the panel header) hides selection outlines immediately.
    const header = page.locator('[data-floatprompt] .floatprompt-band[data-kind="header"]').first()
    const headerBox = (await header.boundingBox())!
    await page.mouse.move(headerBox.x + headerBox.width / 2, headerBox.y + headerBox.height / 2)
    await frames(page)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBe(0)

    // 5. Moving back onto the picked element's control restores selection outlines; clicking neutral panel space clears them immediately.
    await page.mouse.move(sliderBox.x + sliderBox.width / 2, sliderBox.y + sliderBox.height / 2)
    await frames(page)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBeGreaterThan(0)
    const neutralLabel = page.locator('[data-floatprompt] .floatprompt-band[data-element] .floatprompt-row:has(floatprompt-slider[data-id="width"]) .floatprompt-labeltext').first()
    const labelBox = (await neutralLabel.boundingBox())!
    await page.mouse.click(labelBox.x + labelBox.width / 2, labelBox.y + labelBox.height / 2)
    await frames(page)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBe(0)

    // 6. Moving back onto the picked element's control and pausing >1.2s clears selection outlines cleanly.
    await page.mouse.move(sliderBox.x + sliderBox.width / 2 + 4, sliderBox.y + sliderBox.height / 2)
    await frames(page)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBeGreaterThan(0)
    await page.waitForTimeout(1400)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBe(0)

    // 7. Physically grabbing a spacing grip on the canvas shows both the selection outline and the active spacing band.
    await page.mouse.move(card.x + 12, card.y + 40)
    await frames(page)
    const grip = page.locator('[data-floatprompt="grips"] .floatprompt-grip[data-id="padding-left"]').first()
    const gripBox = (await grip.boundingBox())!
    await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(gripBox.x + gripBox.width / 2 + 12, gripBox.y + gripBox.height / 2)
    await frames(page)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBeGreaterThan(0)
    expect(await page.locator('[data-floatprompt="grips"] .floatprompt-grip[data-active]').count()).toBeGreaterThan(0)
    await page.mouse.up()
  })
})

test("Color picker layout: HSB default with channel inputs, format switcher, alpha slider, contrast bar, and AA autocorrect", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      localStorage.clear()
      localStorage.setItem("floatprompt:indicator-corner", "top-right")
      document.body.style.background = "#ffffff"
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => unknown }
        panel?: unknown
      }
      w.panel = w.FloatPrompt.floatPrompt(
        "color-test",
        {
          panel: "Colors",
          header: true,
          controls: {
            accent: { type: "color", label: "Accent", value: "#D9D9D9" },
          },
          foot: { count: 0 },
        },
        { always: true },
      )
    })

    // Open color popover.
    await page.locator("[data-floatprompt] .floatprompt-colorfield").click()
    await frames(page)
    const picker = page.locator('[data-floatprompt] floatprompt-color-picker[data-id="accent"]')
    await expect(picker).toBeVisible()

    // Defaults to HSB with 4 inputs (H, S, B, Opacity %), Hue + Alpha sliders, and contrast bar.
    await expect(picker.locator("[data-cp-format-label]")).toHaveText("HSB")
    const initial = await picker.evaluate((el) => ({
      ch: [0, 1, 2, 3].map((i) => el.querySelector<HTMLInputElement>(`[data-cp-ch="${i}"]`)?.value),
      hasHue: Boolean(el.querySelector('floatprompt-color-picker-slider[channel="hue"]')),
      hasAlpha: Boolean(el.querySelector('floatprompt-color-picker-slider[channel="alpha"]')),
      hasEyedropper: Boolean(el.querySelector(".floatprompt-eyedropper")),
      hasCurve: Boolean(el.querySelector("canvas[data-cp-curve]")),
      ratio: el.querySelector("[data-cp-ratio-text]")?.textContent,
      failing: el.querySelector("[data-cp-fix]")?.hasAttribute("data-fail"),
    }))
    expect(initial).toMatchObject({
      ch: ["0", "0", "85", "100"],
      hasHue: true,
      hasAlpha: true,
      hasEyedropper: true,
      hasCurve: true,
      failing: true,
    })

    // Click AA autocorrect button: adjusts brightness onto the passing boundary (>= 3:1 for Graphics).
    await picker.locator("[data-cp-fix]").click()
    await frames(page)
    const fixed = await picker.evaluate((el) => ({
      passing: el.querySelector("[data-cp-fix]")?.hasAttribute("data-pass"),
      ratio: parseFloat(el.querySelector("[data-cp-ratio-text]")?.textContent ?? "0"),
      b: Number(el.querySelector<HTMLInputElement>('[data-cp-ch="2"]')?.value),
    }))
    const fixBtn = picker.locator("[data-cp-fix]")
    expect(fixed.passing).toBe(true)
    await expect(fixBtn).toHaveAttribute("aria-disabled", "true")
    await expect(fixBtn).toHaveJSProperty("disabled", false)
    await expect(fixBtn).toBeHidden()
    expect(fixed.ratio).toBeGreaterThanOrEqual(3)
    expect(fixed.b).toBeLessThan(85)

    // Edit HSB channel inputs directly (e.g., Hue=210, Sat=80, Brightness=60) and verify live hex update.
    const ch0 = picker.locator('[data-cp-ch="0"]')
    const ch1 = picker.locator('[data-cp-ch="1"]')
    const ch2 = picker.locator('[data-cp-ch="2"]')
    await ch0.fill("210")
    await ch0.press("Enter")
    await ch1.fill("80")
    await ch1.press("Enter")
    await ch2.fill("60")
    await ch2.press("Enter")
    await frames(page)

    // Switch format to Hex, RGB, HSL, CSS cleanly.
    await picker.locator("[data-cp-format-btn]").click()
    await picker.locator('[data-cp-fmt="hex"]').click()
    await frames(page)
    await expect(picker.locator("[data-cp-format-label]")).toHaveText("Hex")
    const hexVal = await picker.locator('[data-cp-ch="0"]').inputValue()
    expect(hexVal).toMatch(/^[0-9A-F]{6}$/)
    expect(await picker.locator('[data-cp-ch="1"]').isHidden()).toBe(true)

    await picker.locator("[data-cp-format-btn]").click()
    await picker.locator('[data-cp-fmt="rgb"]').click()
    await frames(page)
    await expect(picker.locator("[data-cp-format-label]")).toHaveText("RGB")
    expect(await picker.locator('[data-cp-ch="1"]').isVisible()).toBe(true)
  })
})

test("promoted spacing sliders light live canvas padding bands and outline even with Target mode off", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => localStorage.clear())
    await drawPicker(page)

    // Pick card 0, switch Padding to X/Y axes, tweak Y, then turn Target mode off so card 0 is promoted.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    await page.getByRole("radio", { name: "Padding: horizontal and vertical" }).click()
    await frames(page)
    await page.locator('[data-floatprompt] floatprompt-slider[data-axis="y"] .floatprompt-value').dblclick()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("36")
    await page.keyboard.press("Enter")
    await frames(page)
    // Turn Target off.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)

    // Expand the promoted section and hover its Y padding slider: live pink padding-top & padding-bottom bands + outline appear!
    const promoted = page.locator('[data-floatprompt] .floatprompt-band[data-promoted]').first()
    await promoted.locator(":scope > .floatprompt-headrow .floatprompt-head").click()
    await frames(page)
    await promoted.locator('floatprompt-slider[data-axis="y"]').hover()
    await frames(page)
    const onY = await page.evaluate(() => ({
      bands: [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grips"][data-preview] .floatprompt-grip[data-active]')].map((b) => [
        b.dataset.id,
        b.querySelector(".floatprompt-gripvalue")?.textContent,
      ]),
      hasOutline: document.querySelectorAll('[data-floatprompt="pick-selection"]:not([hidden])').length > 0,
    }))
    expect(onY.hasOutline).toBe(true)
    expect(onY.bands).toEqual([["padding-top", "36"], ["padding-bottom", "36"]])

    // Move to the X padding slider: bands switch to padding-left & padding-right!
    await promoted.locator('floatprompt-slider[data-axis="x"]').hover()
    await frames(page)
    const onX = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grips"][data-preview] .floatprompt-grip[data-active]')].map((b) => [
        b.dataset.id,
        b.querySelector(".floatprompt-gripvalue")?.textContent,
      ]),
    )
    expect(onX).toEqual([["padding-right", "24"], ["padding-left", "24"]])

    // Dragging the X slider updates the canvas band pixel value live!
    await promoted.locator('floatprompt-slider[data-axis="x"] .floatprompt-value').dblclick()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("44")
    await page.keyboard.press("Enter")
    await frames(page)
    await promoted.locator('floatprompt-slider[data-axis="x"]').hover()
    await frames(page)
    const onXAfter = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grips"][data-preview] .floatprompt-grip[data-active]')].map((b) => [
        b.dataset.id,
        b.querySelector(".floatprompt-gripvalue")?.textContent,
      ]),
    )
    expect(onXAfter).toEqual([["padding-right", "44"], ["padding-left", "44"]])

    // Moving the pointer off the panel clears both the preview bands and the outline cleanly.
    await page.mouse.move(10, 10)
    await frames(page)
    expect(await page.locator('[data-floatprompt="grips"][data-preview]').count()).toBe(0)
    expect(await page.locator('[data-floatprompt="pick-selection"]:not([hidden])').count()).toBe(0)

    // Resetting the nested Padding group makes the promoted element clean: its chevron swaps to x, and clicking removes it.
    await promoted.getByRole("button", { name: "Reset Padding" }).click()
    await frames(page)
    const cleanState = await promoted.evaluate((el) => ({
      clean: el.hasAttribute("data-clean"),
      chevDisplay: getComputedStyle(el.querySelector(":scope > .floatprompt-headrow .floatprompt-chev")!).display,
      closeDisplay: getComputedStyle(el.querySelector(":scope > .floatprompt-headrow .floatprompt-promoted-close")!).display,
    }))
    expect(cleanState).toEqual({ clean: true, chevDisplay: "none", closeDisplay: "grid" })
    await promoted.locator(":scope > .floatprompt-headrow .floatprompt-head").click()
    await frames(page)
    expect(await page.locator('[data-floatprompt] .floatprompt-band[data-promoted]').count()).toBe(0)
  })
})

test("single-side margin past 120px keeps its canvas band and never clamps to 64px when promoted or re-picked", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
      const style = document.createElement("style")
      style.textContent = `
        .m091330-wrap { width: 480px; margin: 24px 0 0 24px; }
        .m091330-h1 { display: block; margin: 0 0 18px 0; padding: 0; font-size: 32px; line-height: 1.1; }
        .m091330-center { display: block; width: 160px; height: 40px; margin: 0 auto; background: #eee; }
      `
      document.head.append(style)
      const wrap = document.createElement("div")
      wrap.className = "m091330-wrap"
      wrap.innerHTML = `<h1 class="m091330-h1">Margin heading</h1><div class="m091330-center">Centered</div>`
      document.body.prepend(wrap)
    })
    await drawPicker(page)

    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)

    // True symmetric `margin: 0 auto` (> 120px on both left and right equally) still suppresses centering bands.
    const centeredBox = await boxOf(page, ".m091330-center", 0)
    await page.mouse.move(centeredBox.x + 20, centeredBox.y + 20)
    await frames(page)
    const centeredBands = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-floatprompt="grips"] .floatprompt-grip')].map((b) => b.dataset.id),
    )
    expect(centeredBands).not.toContain("margin-left")
    expect(centeredBands).not.toContain("margin-right")

    // Hover h1, grab its right margin band, and drag it past 120px (leftward to grow margin-right).
    const h1Box = await boxOf(page, ".m091330-h1", 0)
    await page.mouse.move(h1Box.x + 40, h1Box.y + 16)
    await frames(page)
    const rightBand = page.locator('[data-floatprompt="grips"] .floatprompt-grip[data-id="margin-right"]')
    await expect(rightBand).toBeVisible()
    const rb = await rightBand.boundingBox()
    expect(rb).not.toBeNull()
    const startX = rb!.x + rb!.width / 2
    const startY = rb!.y + rb!.height / 2
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await page.mouse.move(startX - 200, startY, { steps: 10 })
    await frames(page)

    // Mid-drag past 120px: the blue margin-right band is STILL visible and reflects the real value.
    const midDrag = await page.evaluate(() => {
      const band = document.querySelector<HTMLElement>('[data-floatprompt="grips"] .floatprompt-grip[data-id="margin-right"]')
      const computed = Math.round(parseFloat(getComputedStyle(document.querySelector(".m091330-h1")!).marginRight) || 0)
      return { present: Boolean(band), text: band?.querySelector(".floatprompt-gripvalue")?.textContent, computed }
    })
    expect(midDrag.present).toBe(true)
    expect(midDrag.computed).toBeGreaterThan(150)
    expect(Number(midDrag.text)).toBe(midDrag.computed)

    await page.mouse.up()
    await frames(page)
    const targetVal = midDrag.computed

    // Live panel Right slider reads the real > 120px value (not clamped to 64).
    const liveSlider = page.locator('[data-floatprompt] floatprompt-slider[data-id="margin-right"]')
    await expect(liveSlider.locator("floatprompt-slider-value")).toHaveText(String(targetVal))

    // Turn Target OFF so h1 is promoted to the top of the declared panel, then expand it.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const promoted = page.locator('[data-floatprompt] .floatprompt-band[data-promoted]').first()
    await promoted.locator(":scope > .floatprompt-headrow .floatprompt-head").click()
    await frames(page)

    const promotedRight = promoted.locator('floatprompt-slider[data-id$="::margin-right"]')
    await expect(promotedRight.locator("floatprompt-slider-value")).toHaveText(String(targetVal))
    expect(Number(await promotedRight.getAttribute("max"))).toBeGreaterThan(targetVal)

    // Hovering the promoted Right slider lights the live canvas margin-right band at the exact value.
    await promotedRight.hover()
    await frames(page)
    const previewBand = await page.evaluate(() => {
      const band = document.querySelector<HTMLElement>('[data-floatprompt="grips"][data-preview] .floatprompt-grip[data-id="margin-right"][data-active]')
      return band ? band.querySelector(".floatprompt-gripvalue")?.textContent : null
    })
    expect(previewBand).toBe(String(targetVal))

    // Turn Target back ON and re-pick h1: the > 120px value is preserved, never dropped or clamped to 64.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const h1Again = await boxOf(page, ".m091330-h1", 0)
    await page.mouse.click(h1Again.x + 20, h1Again.y + 16)
    await frames(page)
    await expect(page.locator('[data-floatprompt] floatprompt-slider[data-id="margin-right"] floatprompt-slider-value')).toHaveText(String(targetVal))
  })
})

test("promoted spacing sliders (All, X/Y, and Each side) obey Increments lock in both Global and Per element scope", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
    })
    await drawPicker(page)

    // Pick card 0, nudge Padding All once so it promotes, then turn Target off.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 30)
    await frames(page)
    const pickedAll = page.locator('[data-floatprompt] floatprompt-slider[data-id="padding"] input[role="slider"]')
    await pickedAll.focus()
    await page.keyboard.press("ArrowRight")
    await frames(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)

    // Expand the promoted section: default Increments is Lock=on, Step=4, Scope=global.
    const promoted = page.locator('[data-floatprompt] .floatprompt-band[data-promoted]').first()
    await promoted.locator(":scope > .floatprompt-headrow .floatprompt-head").click()
    await frames(page)

    // Keyboard step on promoted All slider must jump by 4px (28 -> 32), not 1px.
    const promAll = promoted.locator('floatprompt-slider[data-id$="::padding"]')
    const startVal = Number(await promAll.locator("floatprompt-slider-value").textContent())
    expect(startVal % 4).toBe(0)
    await promAll.locator('input[role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    await frames(page)
    expect(Number(await promAll.locator("floatprompt-slider-value").textContent())).toBe(startVal + 4)

    // Dragging promoted All slider must land on a multiple of 4px.
    const box = (await promAll.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.53, box.y + box.height / 2, { steps: 6 })
    await page.mouse.up()
    await frames(page)
    const afterDragAll = Number(await promAll.locator("floatprompt-slider-value").textContent())
    expect(afterDragAll % 4).toBe(0)

    // Switch promoted Padding to X/Y axes: both keyboard and drag on X must step by 4px.
    await promoted.getByRole("radio", { name: "Padding: horizontal and vertical" }).click()
    await frames(page)
    const promX = promoted.locator('floatprompt-slider[data-axis="x"]')
    const xBefore = Number(await promX.locator("floatprompt-slider-value").textContent())
    await promX.locator('input[role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    await frames(page)
    expect(Number(await promX.locator("floatprompt-slider-value").textContent())).toBe(xBefore + 4)

    const xBox = (await promX.boundingBox())!
    await page.mouse.move(xBox.x + xBox.width * 0.4, xBox.y + xBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(xBox.x + xBox.width * 0.61, xBox.y + xBox.height / 2, { steps: 6 })
    await page.mouse.up()
    await frames(page)
    expect(Number(await promX.locator("floatprompt-slider-value").textContent()) % 4).toBe(0)

    // Switch Settings -> Increments -> Scope to "Per element": promoted element STILL obeys 4px lock!
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    await page.locator('[data-settings-inline] [data-id="floatprompt-snap-scope"]').getByRole("radio", { name: "Per element" }).click()
    await frames(page)
    const xPerElBefore = Number(await promX.locator("floatprompt-slider-value").textContent())
    await promX.locator('input[role="slider"]').focus()
    await page.keyboard.press("ArrowRight")
    await frames(page)
    expect(Number(await promX.locator("floatprompt-slider-value").textContent())).toBe(xPerElBefore + 4)
  })
})

test("Grid -> X-Ray and Shift+O draw wireframe outlines, dotted boxes around rounded elements, and preserve real style reads when picking", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
    })
    await drawPicker(page)

    // Open Grid section and flip X-Ray ON.
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    const xraySwitch = page.locator('[data-floatprompt] [data-id="floatprompt-grid-xray"]')
    await expect(xraySwitch).toBeVisible()
    await xraySwitch.click()
    await frames(page)

    const on = await page.evaluate(() => ({
      attr: document.documentElement.hasAttribute("data-floatprompt-xray"),
      color: document.documentElement.style.getPropertyValue("--fp-live-xray-color"),
      dottedBoxes: document.querySelectorAll('[data-floatprompt="grid-overlay"] .floatprompt-xray-box').length,
    }))
    expect(on.attr).toBe(true)
    expect(on.color.length).toBeGreaterThan(0)
    expect(on.dottedBoxes).toBeGreaterThan(0)

    // Switching Grid Color to Blue updates X-Ray's wireframe color live.
    const pinkColor = on.color
    await page.locator('[data-floatprompt] [data-grid-swatch="blue"]').click()
    await frames(page)
    const blueColor = await page.evaluate(() => document.documentElement.style.getPropertyValue("--fp-live-xray-color"))
    expect(blueColor).not.toBe(pinkColor)

    // Picking a card while X-Ray is on still reads its real authored styles (withoutAll lifts X-Ray).
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const card = await boxOf(page, ".card", 0)
    await page.mouse.click(card.x + 20, card.y + 20)
    await frames(page)
    expect(await page.evaluate(() => document.documentElement.hasAttribute("data-floatprompt-xray"))).toBe(true)

    // Toggling header Grid button OFF removes X-Ray along with all other Grid overlays.
    const gridToggleBtn = page.locator('[data-floatprompt] [data-foot="grid"] button')
    await gridToggleBtn.click()
    await frames(page)
    const gridOff = await page.evaluate(() => ({
      attr: document.documentElement.hasAttribute("data-floatprompt-xray"),
      dottedBoxes: document.querySelectorAll('[data-floatprompt="grid-overlay"] .floatprompt-xray-box').length,
      overlayPresent: Boolean(document.querySelector('[data-floatprompt="grid-overlay"]')),
    }))
    expect(gridOff).toEqual({ attr: false, dottedBoxes: 0, overlayPresent: false })

    // Toggling header Grid button back ON restores X-Ray (same lifecycle as Rulers).
    await gridToggleBtn.click()
    await frames(page)
    const gridBackOn = await page.evaluate(() => ({
      attr: document.documentElement.hasAttribute("data-floatprompt-xray"),
      dottedBoxes: document.querySelectorAll('[data-floatprompt="grid-overlay"] .floatprompt-xray-box').length,
    }))
    expect(gridBackOn.attr).toBe(true)
    expect(gridBackOn.dottedBoxes).toBeGreaterThan(0)

    // Shift+O toggles X-Ray OFF cleanly and removes dotted boxes.
    await page.keyboard.press("Shift+O")
    await frames(page)
    const off = await page.evaluate(() => ({
      attr: document.documentElement.hasAttribute("data-floatprompt-xray"),
      dottedBoxes: document.querySelectorAll('[data-floatprompt="grid-overlay"] .floatprompt-xray-box').length,
    }))
    expect(off).toEqual({ attr: false, dottedBoxes: 0 })
  })
})

test("hovering and picking an element with inline var() shorthand padding preserves its style attribute", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      const style = document.createElement("style")
      style.textContent = ":root { --var-pad-card: 24px; }"
      document.head.append(style)
      const box = document.createElement("article")
      box.id = "var-pad-card"
      box.setAttribute("style", "padding: var(--var-pad-card); background: #f8fafc;")
      box.innerHTML = "<h2 style='margin:0'>Card</h2>"
      document.body.prepend(box)
    })
    await drawPicker(page)
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    const box = await boxOf(page, "#var-pad-card")
    await page.mouse.move(box.x + 6, box.y + 6)
    await frames(page)
    await page.mouse.click(box.x + 6, box.y + 6)
    await frames(page)
    const after = await page.evaluate(() => ({
      picked: document.querySelector("[data-floatprompt] [data-element] > .floatprompt-headrow .floatprompt-headname")?.textContent?.trim(),
      pad: getComputedStyle(document.querySelector("#var-pad-card")!).paddingTop,
      inline: document.querySelector("#var-pad-card")!.getAttribute("style"),
    }))
    expect(after.picked).toBe("article#var-pad-card")
    expect(after.pad).toBe("24px")
    expect(after.inline).toBe("padding: var(--var-pad-card); background: #f8fafc;")
  })
})

