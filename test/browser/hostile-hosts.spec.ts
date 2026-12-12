// Hostile-host browser regression tests: Radix/shadcn modal lockdowns, DaisyUI [data-theme="dark"] collisions,
// Tailwind v4 oklch() dark-mode contrast, transformed/zoomed body, open Shadow DOM picking and hotkeys,
// collapsed-panel hotkey safety, 375x667 touch picking, non-destructive undocking, and SPA pushState route changes.

import { expect, test, type Page } from "@playwright/test"
import { frames, ORIGIN, withLocal } from "./local.ts"

const PAGE = "/test/browser/card-page.html?float"

interface TestPanelHandle {
  element: HTMLElement
  launcher?: HTMLElement
  values: Record<string, unknown>
  setValue: (id: string, value: unknown) => boolean
  setOpen: (open: boolean) => void
  floatData: () => { address: string; values: Array<{ id: string; page: unknown; changed: boolean }> }
}

interface TestWindow {
  FloatPrompt: {
    floatPrompt: (name: string, declaration: unknown) => TestPanelHandle
  }
  panel: TestPanelHandle
}

async function mountPanel(page: Page, declaration: Record<string, unknown>, corner = "top-right"): Promise<void> {
  await page.evaluate(
    ({ decl, cornerWord }) => {
      localStorage.setItem("floatprompt:indicator-corner", cornerWord)
      const w = window as unknown as TestWindow
      w.panel = w.FloatPrompt.floatPrompt("hostile-test", decl)
    },
    { decl: declaration, cornerWord: corner },
  )
  await frames(page)
}

test("1. Radix/shadcn Dialog lockdown: launcher stays clickable, slider changes, and type-in keeps focus", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await mountPanel(page, {
      panel: "Card",
      header: true,
      controls: { radius: [12, 0, 100] },
      foot: { count: 0 },
    })

    // Simulate Radix/shadcn modal dialog: body pointer-events: none !important, inert siblings, document focusin trap.
    await page.evaluate(() => {
      document.body.style.setProperty("pointer-events", "none", "important")
      for (const child of [...document.body.children]) {
        ;(child as HTMLElement).inert = true
      }
      const dialog = document.createElement("div")
      dialog.setAttribute("role", "dialog")
      dialog.style.cssText = "position:fixed;left:16px;top:16px;pointer-events:auto;padding:12px;background:#fff;"
      const btn = document.createElement("button")
      btn.id = "dlg-btn"
      btn.type = "button"
      btn.textContent = "Close"
      dialog.append(btn)
      document.body.append(dialog)
      btn.focus()

      document.addEventListener("focusin", (e) => {
        const target = e.target as Element | null
        if (!target || !target.closest('[role="dialog"]')) {
          document.getElementById("dlg-btn")?.focus()
        }
      })
    })
    await frames(page)

    // Floating launcher mounts on documentElement, outside document.body lockdown.
    const mountedOnHtml = await page.evaluate(() => {
      const launcher = document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')
      return launcher?.parentElement === document.documentElement
    })
    expect(mountedOnHtml).toBe(true)

    // Clicking the slider track changes its value despite body pointer-events: none !important.
    const control = page.locator('[data-floatprompt] floatprompt-slider[data-id="radius"] floatprompt-slider-control')
    const box = await control.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.click(box!.x + box!.width * 0.75, box!.y + box!.height / 2)
    await frames(page)
    const afterClick = await page.evaluate(() => Number((window as unknown as TestWindow).panel.values.radius))
    expect(afterClick).toBeGreaterThan(12)

    // Double-clicking the slider value opens .floatprompt-typein and keeps focus instead of losing it to #dlg-btn.
    const valueBox = page.locator('[data-floatprompt] floatprompt-slider[data-id="radius"] .floatprompt-value')
    await valueBox.dblclick()
    await frames(page)

    const typein = page.locator("[data-floatprompt] .floatprompt-typein")
    await expect(typein).toBeVisible()
    const activeInfo = await page.evaluate(() => ({
      isTypein: document.activeElement?.classList.contains("floatprompt-typein") ?? false,
      activeId: document.activeElement?.id ?? "",
    }))
    expect(activeInfo).toEqual({ isTypein: true, activeId: "" })

    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("48")
    await page.keyboard.press("Enter")
    await frames(page)

    const afterType = await page.evaluate(() => Number((window as unknown as TestWindow).panel.values.radius))
    expect(afterType).toBe(48)
  })
})

test('2. DaisyUI [data-theme="dark"] collision: fullscreen overlays stay transparent', async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.addStyleTag({
      content: '[data-theme="dark"] { background-color: rgb(17, 17, 17); color: rgb(255, 255, 255); }',
    })
    await mountPanel(page, { panel: "Page", header: true, pick: true, foot: { count: 0 } })

    // Enable Target mode and check grips overlay stays transparent.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const gripsBg = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-floatprompt="grips"]')
      return el ? getComputedStyle(el).backgroundColor : null
    })
    expect(gripsBg).toBe("rgba(0, 0, 0, 0)")

    // Enable Comment mode and check comments overlay stays transparent.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="comment"] button').click()
    await frames(page)
    const commentsBg = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-floatprompt="comments"]')
      return el ? getComputedStyle(el).backgroundColor : null
    })
    expect(commentsBg).toBe("rgba(0, 0, 0, 0)")

    // Enable Grid and switch to Columns mode; check grid-overlay stays transparent.
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await frames(page)
    await page.locator('[data-floatprompt] [data-id="floatprompt-grid-type"] [value="columns"]').click()
    await frames(page)
    const gridOverlay = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-floatprompt="grid-overlay"]')
      return el ? { hidden: el.hidden, bg: getComputedStyle(el).backgroundColor, mode: el.dataset.gridMode } : null
    })
    expect(gridOverlay).not.toBeNull()
    expect(gridOverlay!.hidden).toBe(false)
    expect(gridOverlay!.bg).toBe("rgba(0, 0, 0, 0)")
  })
})

test("3. Tailwind v4 oklch() dark-mode contrast computes high passing ratio instead of 1.00 FAIL", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.addStyleTag({
      content: ".card { background-color: oklch(0.18 0.02 260); color: #ffffff; }",
    })
    await mountPanel(page, { panel: "Page", header: true, pick: true, foot: { count: 0 } })

    // Pick the dark oklch() card.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const cardBox = await page.locator(".card").first().boundingBox()
    expect(cardBox).not.toBeNull()
    await page.mouse.click(cardBox!.x + 40, cardBox!.y + 30)
    await frames(page)

    // Ensure Typography group is open, then open the Typography Color picker.
    await page.evaluate(() => {
      const wells = [...document.querySelectorAll<HTMLElement & { api?: { setOpen?: (open: boolean) => void } }>("[data-floatprompt] .floatprompt-well")]
      const typo = wells.find((w) => w.querySelector(".floatprompt-headname")?.textContent?.trim() === "Typography")
      typo?.api?.setOpen?.(true)
    })
    await frames(page)

    const colorPicker = page.locator('[data-floatprompt] floatprompt-color-picker[data-id="color"]')
    await colorPicker.locator("xpath=ancestor::floatprompt-popover[1]").locator(".floatprompt-colorfield").click()
    await frames(page)
    await expect(colorPicker).toBeVisible()

    const contrast = await colorPicker.evaluate((el) => ({
      ratioText: el.querySelector("[data-cp-ratio-text]")?.textContent ?? "",
      ratio: parseFloat(el.querySelector("[data-cp-ratio-text]")?.textContent ?? "0"),
      pass: el.querySelector("[data-cp-fix]")?.hasAttribute("data-pass") ?? false,
      fail: el.querySelector("[data-cp-fix]")?.hasAttribute("data-fail") ?? false,
    }))
    expect(contrast.ratio).toBeGreaterThan(10)
    expect(contrast.pass).toBe(true)
    expect(contrast.fail).toBe(false)
  })
})

test("4. Transformed and zoomed body keeps floating launcher on documentElement inside viewport and clickable", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.addStyleTag({
      content: "body { transform: translateX(40px); zoom: 0.9; }",
    })
    await mountPanel(page, {
      panel: "Card",
      header: true,
      pick: true,
      controls: { radius: [12, 0, 100] },
      foot: { count: 0 },
    })

    const layout = await page.evaluate(() => {
      const launcher = document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')
      if (!launcher) return null
      const r = launcher.getBoundingClientRect()
      return {
        onHtml: launcher.parentElement === document.documentElement,
        onBody: launcher.parentElement === document.body,
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
        vw: window.innerWidth,
        vh: window.innerHeight,
      }
    })
    expect(layout).not.toBeNull()
    expect(layout!.onHtml).toBe(true)
    expect(layout!.onBody).toBe(false)
    expect(layout!.width).toBeGreaterThan(0)
    expect(layout!.height).toBeGreaterThan(0)
    expect(layout!.left).toBeGreaterThanOrEqual(0)
    expect(layout!.top).toBeGreaterThanOrEqual(0)
    expect(layout!.right).toBeLessThanOrEqual(layout!.vw)
    expect(layout!.bottom).toBeLessThanOrEqual(layout!.vh)

    // Clicking the Target toggle inside the launcher works cleanly.
    const targetBtn = page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button')
    await targetBtn.click()
    await frames(page)
    await expect(targetBtn).toHaveAttribute("aria-pressed", "true")
  })
})

test("5. Open Shadow DOM picking targets inner #s-btn and protects focused #s-input from hotkeys", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      const host = document.createElement("div")
      host.id = "shadow-host"
      host.style.cssText = "margin-top:24px;display:inline-block;"
      const shadow = host.attachShadow({ mode: "open" })
      shadow.innerHTML = `
        <style>
          #s-btn { padding: 12px 20px; background: #222; color: #fff; border: 0; border-radius: 6px; }
          #s-input { margin-left: 12px; padding: 6px 10px; }
        </style>
        <button id="s-btn" type="button">Shadow</button>
        <input id="s-input" value="hello" />
      `
      document.body.append(host)
    })

    // Part A: Verify Target picking pierces open ShadowRoot and delivers button#s-btn (not div#shadow-host).
    await page.evaluate(() => {
      localStorage.setItem("floatprompt:indicator-corner", "top-right")
      const w = window as unknown as {
        FloatPrompt: {
          renderPanel: (
            target: HTMLElement,
            declaration: unknown,
            store?: unknown,
            options?: { onPick?: (el: Element) => void },
          ) => { destroy: () => void }
        }
        pickedShadowNode: Element | null
        shadowView: { destroy: () => void }
      }
      w.pickedShadowNode = null
      const mount = document.documentElement.appendChild(document.createElement("div"))
      w.shadowView = w.FloatPrompt.renderPanel(
        mount,
        { panel: "Shadow Pick", header: true, pick: true, foot: { count: 0 } },
        undefined,
        { onPick: (el) => { w.pickedShadowNode = el } },
      )
    })
    await frames(page)

    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const btnCenter = await page.evaluate(() => {
      const btn = document.getElementById("shadow-host")?.shadowRoot?.getElementById("s-btn")
      if (!btn) return null
      const r = btn.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    expect(btnCenter).not.toBeNull()

    // Hover #s-btn first to verify the live pick outline names button#s-btn, then click to pick it.
    await page.mouse.move(btnCenter!.x, btnCenter!.y)
    await frames(page)
    const hoverTag = await page.locator('[data-floatprompt="pick-outline"] .floatprompt-picktag').textContent()
    expect(hoverTag?.trim()).toBe("button#s-btn")

    await page.mouse.click(btnCenter!.x, btnCenter!.y)
    await frames(page)
    const pickedInfo = await page.evaluate(() => {
      const w = window as unknown as { pickedShadowNode: Element | null; shadowView: { destroy: () => void } }
      const sBtn = document.getElementById("shadow-host")?.shadowRoot?.getElementById("s-btn")
      const info = {
        isExactShadowBtn: w.pickedShadowNode === sBtn,
        tag: w.pickedShadowNode?.localName ?? null,
        id: w.pickedShadowNode?.id ?? null,
      }
      w.shadowView.destroy()
      return info
    })
    expect(pickedInfo).toEqual({ isExactShadowBtn: true, tag: "button", id: "s-btn" })

    // Part B: With a live floating panel holding a picked element and an undoable edit, focusing #s-input
    // inside the ShadowRoot must protect against Backspace (hide), ControlOrMeta+z (undo), and Shift+O (X-Ray).
    await mountPanel(page, { panel: "Page", header: true, pick: true, foot: { count: 0 } })
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const buyBox = await page.locator(".card .buy").first().boundingBox()
    expect(buyBox).not.toBeNull()
    await page.mouse.click(buyBox!.x + buyBox!.width / 2, buyBox!.y + buyBox!.height / 2)
    await frames(page)

    const edited = await page.evaluate(() => (window as unknown as TestWindow).panel.setValue("padding-top", 30))
    expect(edited).toBe(true)
    await frames(page)
    const beforeKeysPad = await page.evaluate(() => getComputedStyle(document.querySelector(".card .buy")!).paddingTop)
    expect(beforeKeysPad).toBe("30px")

    // Focus #s-input inside the open ShadowRoot and press Backspace, ControlOrMeta+z, and Shift+O.
    await page.evaluate(() => {
      const input = document.getElementById("shadow-host")!.shadowRoot!.getElementById("s-input") as HTMLInputElement
      input.focus()
      input.setSelectionRange(input.value.length, input.value.length)
    })
    // Check undo before editing the field. Native undo in Firefox would otherwise restore the deleted letter.
    await page.keyboard.press("ControlOrMeta+z")
    await page.keyboard.press("Backspace")
    await page.keyboard.press("Shift+O")
    await frames(page)

    const afterKeys = await page.evaluate(() => {
      const shadow = document.getElementById("shadow-host")!.shadowRoot!
      const sBtn = shadow.getElementById("s-btn")!
      const sInput = shadow.getElementById("s-input") as HTMLInputElement
      const pickedBuy = document.querySelector<HTMLElement>(".card .buy")!
      return {
        sBtnDisplay: getComputedStyle(sBtn).display,
        pickedDisplay: getComputedStyle(pickedBuy).display,
        pickedPaddingTop: getComputedStyle(pickedBuy).paddingTop,
        inputValue: sInput.value,
        xray: document.documentElement.hasAttribute("data-floatprompt-xray"),
      }
    })
    expect(afterKeys.sBtnDisplay).not.toBe("none")
    expect(afterKeys.pickedDisplay).not.toBe("none")
    expect(afterKeys.pickedPaddingTop).toBe("30px")
    // Backspace deleted "o" and Shift+O typed "O" inside the shadow input instead of firing panel hotkeys.
    expect(afterKeys.inputValue).toBe("hellO")
    expect(afterKeys.xray).toBe(false)
  })
})

test("6. Collapsed-panel hotkey safety: Escape, Undo, and Shift+O pass through to host page", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await mountPanel(page, {
      panel: "Card",
      header: true,
      pick: true,
      controls: { radius: [12, 0, 100] },
      foot: { count: 0 },
    })

    // Record an edit so Undo would have work if mistakenly active while collapsed.
    await page.evaluate(() => (window as unknown as TestWindow).panel.setValue("radius", 40))
    await frames(page)

    // Open inline Settings, then collapse the panel to its ghost chip.
    await page.locator('[data-floatprompt] [data-foot="settings"] button').click()
    await frames(page)
    await expect(page.locator("[data-floatprompt] [data-settings-inline]")).toBeVisible()

    await page.locator('[data-floatprompt="launcher"] .floatprompt-ghost').click()
    await frames(page)
    const collapsed = await page.evaluate(() => document.querySelector('[data-floatprompt="launcher"]')?.hasAttribute("data-collapsed") ?? false)
    expect(collapsed).toBe(true)

    // Listen on window for Escape, ControlOrMeta+z, and Shift+O.
    await page.evaluate(() => {
      const w = window as unknown as {
        heardKeys: Array<{ key: string; defaultPrevented: boolean }>
      }
      w.heardKeys = []
      ;(document.activeElement as HTMLElement | null)?.blur?.()
      window.addEventListener("keydown", (e) => {
        w.heardKeys.push({ key: e.key, defaultPrevented: e.defaultPrevented })
      })
    })

    await page.keyboard.press("Escape")
    await page.keyboard.press("ControlOrMeta+z")
    await page.keyboard.press("Shift+O")
    await frames(page)

    const result = await page.evaluate(() => {
      const w = window as unknown as TestWindow & {
        heardKeys: Array<{ key: string; defaultPrevented: boolean }>
      }
      return {
        keys: w.heardKeys,
        xray: document.documentElement.hasAttribute("data-floatprompt-xray"),
        radius: Number(w.panel.values.radius),
      }
    })
    const keysLower = result.keys.map((k) => k.key.toLowerCase())
    expect(keysLower).toContain("escape")
    expect(keysLower).toContain("z")
    expect(keysLower).toContain("o")
    for (const entry of result.keys) {
      if (["escape", "z", "o"].includes(entry.key.toLowerCase())) {
        expect(entry.defaultPrevented).toBe(false)
      }
    }
    expect(result.xray).toBe(false)
    expect(result.radius).toBe(40)
  })
})

test("7. Touch picking and 375x667 mobile viewport keep launcher in bounds and pick .card via touchstart/touchend", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.setViewportSize({ width: 375, height: 667 })
    await mountPanel(page, { panel: "Page", header: true, pick: true, foot: { count: 0 } }, "bottom-right")

    // Widen/keep open and assert launcher fits completely within 0..375.
    await page.evaluate(() => {
      const move = document.querySelector<HTMLElement & { api?: { setSize?: (s: { width: number; height: number }) => void; keepInside?: (fit?: boolean) => void } }>(
        '[data-floatprompt="launcher"]',
      )
      move?.api?.setSize?.({ width: 420, height: 0 })
      move?.api?.keepInside?.(true)
    })
    await frames(page)

    const rect = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')!
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, width: r.width }
    })
    expect(rect.left).toBeGreaterThanOrEqual(0)
    expect(rect.right).toBeLessThanOrEqual(375)

    // Enable Target mode and dispatch synthetic touchstart + touchend tap on .card.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)

    await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>(".card")!
      const r = card.getBoundingClientRect()
      const x = r.left + 40
      const y = r.top + 20
      const makeTouchEvent = (type: "touchstart" | "touchend") => {
        const point = { identifier: 1, target: card, clientX: x, clientY: y, pageX: x, pageY: y }
        try {
          const touch = new Touch(point)
          return new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            touches: type === "touchstart" ? [touch] : [],
            targetTouches: type === "touchstart" ? [touch] : [],
            changedTouches: [touch],
          })
        } catch {
          // Desktop WebKit exposes Touch but rejects construction. Supply the same touch lists on an event.
        }
        const ev = new Event(type, { bubbles: true, cancelable: true, composed: true })
        Object.defineProperty(ev, "touches", { value: type === "touchstart" ? [point] : [] })
        Object.defineProperty(ev, "changedTouches", { value: [point] })
        return ev
      }
      card.dispatchEvent(makeTouchEvent("touchstart"))
      card.dispatchEvent(makeTouchEvent("touchend"))
    })
    await frames(page)

    const pickedHeading = await page.locator("[data-floatprompt] .floatprompt-band[data-element] .floatprompt-headname").first().textContent()
    expect(pickedHeading?.trim()).toBe("div.card")
  })
})

test("8. Non-destructive undock preserves custom inline CSS variables on documentElement", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await mountPanel(page, { panel: "Page", header: true, pick: true, foot: { count: 0 } })

    // Dock to the left edge, write a custom CSS variable on documentElement, then undock.
    const preserved = await page.evaluate(async () => {
      const move = document.querySelector<HTMLElement & { api?: { setDock?: (side: "left" | "right" | null, opts?: { instant?: boolean }) => void } }>(
        '[data-floatprompt="launcher"]',
      )
      move?.api?.setDock?.("left", { instant: true })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

      document.documentElement.style.setProperty("--custom-test", "42px")

      move?.api?.setDock?.(null)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

      return document.documentElement.style.getPropertyValue("--custom-test").trim()
    })
    expect(preserved).toBe("42px")
  })
})

test("9. SPA history.pushState route change updates FloatData address and reverts .card padding", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await mountPanel(page, { panel: "Page", header: true, pick: true, foot: { count: 0 } })

    // Pick .card and edit padding on /test/browser/card-page.html?float.
    await page.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(page)
    const cardBox = await page.locator(".card").first().boundingBox()
    expect(cardBox).not.toBeNull()
    await page.mouse.click(cardBox!.x + 40, cardBox!.y + 30)
    await frames(page)

    await page.evaluate(() => {
      const w = window as unknown as TestWindow
      w.panel.setValue("padding-top", 48)
      w.panel.setValue("padding-right", 48)
      w.panel.setValue("padding-bottom", 48)
      w.panel.setValue("padding-left", 48)
    })
    await frames(page)

    const beforePush = await page.evaluate(() => {
      const w = window as unknown as TestWindow
      const card = document.querySelector<HTMLElement>(".card")!
      return {
        address: w.panel.floatData().address,
        paddingTop: getComputedStyle(card).paddingTop,
      }
    })
    expect(beforePush.address).toBe(`${ORIGIN}/test/browser/card-page.html`)
    expect(beforePush.paddingTop).toBe("48px")

    // Navigate via SPA history.pushState to a new route.
    await page.evaluate(() => {
      history.pushState({}, "", "/test/browser/other-route?float")
    })
    await frames(page)

    const afterPush = await page.evaluate(() => {
      const w = window as unknown as TestWindow
      const card = document.querySelector<HTMLElement>(".card")!
      return {
        address: w.panel.floatData().address,
        paddingTop: getComputedStyle(card).paddingTop,
      }
    })
    expect(afterPush.address).toBe(`${ORIGIN}/test/browser/other-route`)
    expect(afterPush.paddingTop).toBe("24px")
  })
})
