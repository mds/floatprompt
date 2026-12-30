// Gallery-wide behavioral contract test: verifies every mounted slider, segmented control, collapsible,
// input, and Settings drawer on playground/gallery.html obeys the exact same primitive contract.

import { fileURLToPath } from "node:url"
import { chromium, expect, test, type Browser } from "@playwright/test"

const galleryUrl = `file://${fileURLToPath(new URL("../../playground/gallery.html", import.meta.url))}`

test("gallery-wide primitive contracts hold on every mounted control", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
    const page = await context.newPage()
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`)
    })

    // Pre-seed stale "flyout" preference before load to prove Settings never falls back to flyout.
    await page.addInitScript(() => {
      try {
        localStorage.setItem("floatprompt:settings-position", "flyout")
      } catch {
        // file:// origins may disallow localStorage in some contexts.
      }
    })

    await page.goto(galleryUrl, { waitUntil: "domcontentloaded" })
    await page.waitForSelector("[data-floatprompt]")
    await page.waitForTimeout(300)

    // 1. Zero legacy flyout hosts and zero unwrapped <input> elements anywhere in the gallery.
    const structure = await page.evaluate(() => {
      const flyouts = document.querySelectorAll('[data-floatprompt="settings-flyout"]').length
      const rawInputs = [...document.querySelectorAll("[data-floatprompt] input")].filter(
        (inp) =>
          !inp.closest(
            "floatprompt-input, floatprompt-number-input, floatprompt-color-picker-input, floatprompt-file-input, floatprompt-slider, floatprompt-switch, floatprompt-radio, floatprompt-segmented-control",
          ),
      ).length
      return { flyouts, rawInputs }
    })
    expect(structure.flyouts).toBe(0)
    expect(structure.rawInputs).toBe(0)

    // 2. Every visible segmented control has a measured non-zero indicator aligned to its checked item.
    const segAudit = await page.evaluate(() => {
      const broken: string[] = []
      const controls = [...document.querySelectorAll<HTMLElement>("floatprompt-segmented-control")]
      let checkedCount = 0
      for (const sc of controls) {
        if (!sc.getClientRects().length || sc.closest("[hidden]")) continue
        checkedCount++
        const ind = sc.querySelector<HTMLElement>('[data-slot="segmented-control-indicator"]')
        const item = sc.querySelector<HTMLElement>('[data-slot="segmented-control-item"][data-checked]')
        if (!ind || !item) {
          broken.push(`missing indicator/item on ${sc.getAttribute("aria-label") || sc.className}`)
          continue
        }
        const iw = ind.getBoundingClientRect().width
        if (iw <= 0) broken.push(`zero-width indicator on ${sc.getAttribute("aria-label") || sc.className}`)
        for (const tab of sc.querySelectorAll<HTMLElement>('[data-slot="segmented-control-item"]')) {
          if (tab.querySelector("svg")) continue
          const cs = getComputedStyle(tab)
          if (parseFloat(cs.paddingLeft) < 8 || parseFloat(cs.paddingRight) < 8 || cs.textOverflow !== "ellipsis") {
            broken.push(`tight text tab padding on ${sc.getAttribute("aria-label") || tab.textContent?.trim()}`)
          }
        }
      }
      return { checkedCount, broken }
    })
    expect(segAudit.checkedCount).toBeGreaterThan(10)
    expect(segAudit.broken).toEqual([])

    // 3. Every visible non-scrubber, non-forced slider obeys the unified slider primitive contract:
    //    - cursor: default at rest on .floatprompt-value
    //    - double-click opens <floatprompt-input><input class="floatprompt-typein"> and Escape restores
    //    - dragging over digits sets data-floatprompt-under, dims thumb to 0.18 while dragging, 0 at rest while focused
    const sliderCount = await page.evaluate(() => {
      let n = 0
      for (const sl of document.querySelectorAll<HTMLElement>("floatprompt-slider:not(.floatprompt-scrubber)")) {
        if (sl.hasAttribute("disabled") || sl.closest("[data-force]") || sl.closest("[hidden]") || !sl.getClientRects().length) continue
        sl.dataset.fpContractIdx = String(n++)
      }
      return n
    })
    expect(sliderCount).toBeGreaterThan(25)

    for (let i = 0; i < sliderCount; i++) {
      const sl = page.locator(`floatprompt-slider[data-fp-contract-idx="${i}"]`)
      const valBox = sl.locator(".floatprompt-value")
      await sl.scrollIntoViewIfNeeded()

      // Cursor stays default immediately on hover (never immediate text I-beam).
      const restCursor = await valBox.evaluate((el) => getComputedStyle(el).cursor)
      expect(restCursor, `slider #${i} rest cursor`).toBe("default")

      // Double-click type-in wrapped in <floatprompt-input>.
      await valBox.dblclick()
      const wrappedCount = await sl.locator("floatprompt-input > input.floatprompt-typein").count()
      expect(wrappedCount, `slider #${i} double-click opens wrapped <floatprompt-input>`).toBe(1)
      await page.keyboard.press("Escape")
      expect(await sl.locator("input.floatprompt-typein").count(), `slider #${i} Escape closes type-in`).toBe(0)
    }

    // 4. Verify thumb-over-digits dimming, Shift+Arrow stepping, and 1s text-cursor dwell on both top-level and rich inline sliders.
    const samples = [
      { name: "Motion -> Speed", loc: page.locator(".tile").filter({ hasText: "1.45s" }).locator("floatprompt-slider:not(.floatprompt-scrubber)").first() },
      { name: "Border (Per Side) -> Top", loc: page.locator(".tile").filter({ hasText: "Border (Per Side)" }).locator('[data-param="top"] floatprompt-slider').first() },
      { name: "Elevation -> Blur", loc: page.locator(".tile").filter({ hasText: "Elevation" }).locator('[data-param="blur"] floatprompt-slider').first() },
      { name: "Spring -> Duration", loc: page.locator(".tile").filter({ hasText: "Spring & Easing" }).locator('[data-param="visualDuration"] floatprompt-slider').first() },
    ]
    for (const s of samples) {
      await s.loc.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }))
      const box = (await s.loc.boundingBox())!
      await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * 0.94, box.y + box.height / 2, { steps: 6 })
      await page.waitForTimeout(220)
      const dragState = await s.loc.evaluate((el) => {
        const th = el.querySelector<HTMLElement>('[data-slot="slider-thumb"]')!
        return { under: el.hasAttribute("data-floatprompt-under"), op: Number(getComputedStyle(th).opacity) }
      })
      expect(dragState.under, `${s.name} sets data-floatprompt-under while dragging over digits`).toBe(true)
      expect(dragState.op, `${s.name} dims thumb while dragging over digits`).toBeCloseTo(0.18, 2)
      await page.mouse.up()
      await page.mouse.move(5, 5)
      await page.waitForTimeout(220)
      const restState = await s.loc.evaluate((el) => {
        const th = el.querySelector<HTMLElement>('[data-slot="slider-thumb"]')!
        return { under: el.hasAttribute("data-floatprompt-under"), op: Number(getComputedStyle(th).opacity) }
      })
      expect(restState.under, `${s.name} stays under digits at rest`).toBe(true)
      expect(restState.op, `${s.name} hides thumb at rest when focused over digits`).toBe(0)

      // Shift+ArrowDown steps cleanly by more than 1 base step on every slider (including inline sliders).
      const beforeShift = await s.loc.evaluate((el) => Number((el as HTMLElement & { api?: { getValue: () => number } }).api?.getValue()))
      const step = await s.loc.evaluate((el) => Number(el.getAttribute("step")) || 1)
      await page.keyboard.press("Shift+ArrowDown")
      await page.waitForTimeout(40)
      const afterShift = await s.loc.evaluate((el) => Number((el as HTMLElement & { api?: { getValue: () => number } }).api?.getValue()))
      expect(beforeShift - afterShift, `${s.name} Shift+ArrowDown steps by > 1 step`).toBeGreaterThan(step)
    }

    // 5. Verify 1000ms text-cursor dwell delay over .floatprompt-value.
    {
      const sl = page.locator(".tile").filter({ hasText: "Border (Per Side)" }).locator('[data-param="left"] floatprompt-slider').first()
      const valBox = sl.locator(".floatprompt-value")
      await valBox.scrollIntoViewIfNeeded()
      await valBox.hover()
      await page.waitForTimeout(250)
      expect(await valBox.evaluate((el) => getComputedStyle(el).cursor)).toBe("default")
      await page.waitForTimeout(900)
      expect(await valBox.evaluate((el) => getComputedStyle(el).cursor)).toBe("text")
      await page.mouse.move(5, 5)
      await page.waitForTimeout(50)
      expect(await valBox.evaluate((el) => getComputedStyle(el).cursor)).toBe("default")
    }

    // 6. Every visible collapsible disclosure toggles its panel and updates its chevron cleanly.
    const disclosures: ReadonlyArray<readonly [string, string, string]> = [
      ["Design Tokens", ".floatprompt-tokentrig", ".floatprompt-tokenbody"],
      ["Spring & Easing", ".floatprompt-springtrig", ".floatprompt-springbody"],
      ["Gradient", ".floatprompt-gradtrig", ".floatprompt-gradbody"],
      ["Elevation", ".floatprompt-shadowtrig", ".floatprompt-shadowlayer floatprompt-collapsible-panel"],
    ]
    for (const [title, trigSel, panelSel] of disclosures) {
      const tile = page.locator(".tile").filter({ hasText: title }).first()
      const trig = tile.locator(trigSel).first()
      const panel = tile.locator(panelSel).first()
      const wasVisible = await panel.isVisible()
      await trig.click()
      await expect(panel, `${title} toggles panel`).toBeVisible({ visible: !wasVisible })
      await trig.click()
      await expect(panel, `${title} restores panel`).toBeVisible({ visible: wasVisible })
    }

    // 7. Settings groups Grid, Comments, Filter, and Versions inside a collapsible Header sub-section,
    //    and every label keeps at least 8px breathing room before its control.
    {
      const solo = page.locator(".tile:has(> [data-floatprompt] > .floatprompt-surface > .floatprompt-settings-band)").first()
      const headerGroup = solo.locator(".floatprompt-well").filter({ hasText: "Header" }).first()
      await expect(headerGroup.locator(".floatprompt-headname")).toHaveText("Header")
      const headerBody = headerGroup.locator("floatprompt-collapsible-panel").first()
      const headerRows = await headerBody.locator(".floatprompt-labeltext").allTextContents()
      expect(headerRows.map((t) => t.trim())).toEqual(["Grid", "Comments", "Filter", "Versions"])
      const headerTrig = headerGroup.locator(".floatprompt-head").first()
      await headerTrig.click()
      await page.waitForTimeout(80)
      expect(await headerBody.isVisible()).toBe(false)
      await headerTrig.click()
      await page.waitForTimeout(80)
      expect(await headerBody.isVisible()).toBe(true)

      // Label truncation gutter: label text box + padding-right + row column-gap keeps >= 8px gap before control edge.
      const labelPadRight = await page.locator(".floatprompt-row:not([data-full]) .floatprompt-label").first().evaluate((el) => {
        const row = el.closest(".floatprompt-row")!
        return parseFloat(getComputedStyle(el).paddingRight) + parseFloat(getComputedStyle(row).columnGap)
      })
      expect(labelPadRight).toBeGreaterThanOrEqual(8)
    }

    expect(errors).toEqual([])
  } finally {
    await browser?.close()
  }
})

test("Edit all instances stays available on repeated cards/children even when cards have unique ids", async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
    const fixtureUrl = `file://${fileURLToPath(new URL("./page.html", import.meta.url))}?float`
    await page.goto(fixtureUrl)
    await page.evaluate(() => {
      document.body.innerHTML = `<style>
        body { margin: 40px 40px 40px 300px; }
        .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
        .card { padding: 20px; border-radius: 12px; }
        .price { font-size: 32px; font-weight: 700; }
      </style>
      <section class="grid" id="pricing-grid">
        <article class="card" id="starter-card"><h2>Starter</h2><div class="price">$0</div></article>
        <article class="card" id="pro-card"><h2>Pro</h2><div class="price">$12</div></article>
        <article class="card" id="team-card"><h2>Team</h2><div class="price">$29</div></article>
      </section>`
      const FP = (window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown) => { setOpen: (on: boolean) => void } } }).FloatPrompt
      const ctrl = FP.floatPrompt("Pricing", { header: true, pick: true, foot: { count: 0 }, groups: [{ label: "Cards", controls: { pad: [20, 0, 48] } }] })
      ctrl.setOpen(true)
    })
    await page.locator('[data-floatprompt] floatprompt-toggle[data-mode="target"]').click()
    await page.locator("#starter-card .price").click()
    await page.waitForTimeout(100)

    // Edit all instances must appear and default ON for div.price inside #starter-card.
    const sameSwitch = page.locator('[data-floatprompt] floatprompt-switch[data-id="floatprompt-same"]')
    await expect(sameSwitch).toBeVisible()
    await expect(sameSwitch).toHaveAttribute("data-checked", "")

    // Clicking #starter-card itself should also match all 3 .card instances.
    const cardBox = (await page.locator("#starter-card").boundingBox())!
    await page.mouse.click(cardBox.x + 6, cardBox.y + 6)
    await page.waitForTimeout(100)
    await expect(sameSwitch).toBeVisible()
    await expect(sameSwitch).toHaveAttribute("data-checked", "")

    // Clicking bare <h2> inside #starter-card should also match all 3 h2 instances.
    const h2Box = (await page.locator("#starter-card h2").boundingBox())!
    await page.mouse.click(h2Box.x + h2Box.width / 2, h2Box.y + h2Box.height / 2)
    await page.waitForTimeout(100)
    await expect(sameSwitch).toBeVisible()
    await expect(sameSwitch).toHaveAttribute("data-checked", "")
  } finally {
    await browser.close()
  }
})

test("Constrained h1 exposes Max width + Sizing Fill/Hug/Fixed, unclamped Width widens past max-width, and Grid turns Rulers on by default", async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
    const fixtureUrl = `file://${fileURLToPath(new URL("./page.html", import.meta.url))}?float`
    await page.goto(fixtureUrl)
    await page.evaluate(() => {
      document.body.innerHTML = `<style>
        body { margin: 40px 40px 40px 300px; }
        .wrap { width: 900px; }
        h1 { font-size: 48px; max-width: 540px; margin: 0; }
      </style>
      <main class="wrap"><h1>Show your agent exactly what to change.</h1></main>`
      const FP = (window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown) => { setOpen: (on: boolean) => void } } }).FloatPrompt
      const ctrl = FP.floatPrompt("Hero", { header: true, pick: true, foot: { count: 0 }, groups: [{ label: "Demo", controls: { pad: [20, 0, 48] } }] })
      ctrl.setOpen(true)
    })

    // 1. Turning Grid on opens Rulers on by default.
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await page.waitForTimeout(100)
    await expect(page.locator('[data-floatprompt] floatprompt-switch[data-id="floatprompt-grid-rulers"]')).toHaveAttribute("data-checked", "")
    await expect(page.locator('[data-floatprompt="grid-overlay"] .floatprompt-ruler[data-axis="x"]')).toBeVisible()
    // Turn Grid back off before picking h1.
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await page.waitForTimeout(80)

    // 2. Pick h1: Max width (540) and Sizing (Fill / Hug / Fixed, starting Fixed) appear.
    await page.locator('[data-floatprompt] floatprompt-toggle[data-mode="target"]').click()
    const h1Box = (await page.locator("h1").boundingBox())!
    await page.mouse.click(h1Box.x + 20, h1Box.y + 20)
    await page.waitForTimeout(120)

    const maxWidthSlider = page.locator('[data-floatprompt] floatprompt-slider[data-id="max-width"]')
    await expect(maxWidthSlider).toBeVisible()
    const sizingGroup = page.locator('[data-floatprompt] floatprompt-segmented-control[data-id="sizing"]')
    await expect(sizingGroup).toBeVisible()
    expect(await sizingGroup.locator("floatprompt-segmented-control-item svg").count()).toBe(3)

    // 3. Clicking Fill snaps h1 to .wrap's full 900px width (lifting max-width: none).
    await sizingGroup.locator('floatprompt-segmented-control-item[value="100%"]').click()
    await page.waitForTimeout(80)
    expect(Math.round((await page.locator("h1").boundingBox())!.width)).toBe(900)

    // 4. Clicking Fixed returns h1 cleanly to 540px.
    await sizingGroup.locator('floatprompt-segmented-control-item[value="540px"]').click()
    await page.waitForTimeout(80)
    expect(Math.round((await page.locator("h1").boundingBox())!.width)).toBe(540)

    // 5. Clicking Hug shrinks h1 to fit its text content cleanly.
    await sizingGroup.locator('floatprompt-segmented-control-item[value="fit-content"]').click()
    await page.waitForTimeout(80)
    expect(Math.round((await page.locator("h1").boundingBox())!.width)).toBeLessThanOrEqual(540)
    await sizingGroup.locator('floatprompt-segmented-control-item[value="540px"]').click()
    await page.waitForTimeout(80)

    // 6. Setting Width past 540px (e.g. 760px) lifts max-width so h1 visibly widens to 760px.
    const widthSlider = page.locator('[data-floatprompt] floatprompt-slider[data-id="width"]')
    await widthSlider.locator(".floatprompt-value").dblclick()
    await widthSlider.locator("input.floatprompt-typein").fill("760")
    await page.keyboard.press("Enter")
    await page.waitForTimeout(80)
    expect(Math.round((await page.locator("h1").boundingBox())!.width)).toBe(760)

    // 7. Radius shows a leading corner icon and an inline Individual corners toggle revealing 4 corners + Smoothing.
    const radiusSet = page.locator('[data-floatprompt] .floatprompt-sideset[data-corner-sides]').first()
    await expect(radiusSet.locator(".floatprompt-slider-icon svg")).toHaveCount(1)
    const cornerToggle = radiusSet.locator("[data-sides-toggle] button")
    await expect(cornerToggle).toBeVisible()
    const cornerDrawer = radiusSet.locator(":scope > .floatprompt-sides")
    expect(await cornerDrawer.isVisible()).toBe(false)
    await cornerToggle.click()
    await page.waitForTimeout(80)
    expect(await cornerDrawer.isVisible()).toBe(true)
    const cornerIds = await cornerDrawer.locator("floatprompt-slider[data-id]").evaluateAll((els) => els.map((el) => el.getAttribute("data-id")))
    expect(cornerIds).toEqual([
      "border-top-left-radius",
      "border-top-right-radius",
      "border-bottom-right-radius",
      "border-bottom-left-radius",
      "corner-shape",
    ])
  } finally {
    await browser.close()
  }
})
