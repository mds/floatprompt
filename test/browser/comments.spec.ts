import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"

const fixture = fileURLToPath(new URL("./page.html", import.meta.url))
async function mount(page: Page) {
  await page.evaluate(() => {
    const main = document.createElement("main")
    main.innerHTML = '<button id="price" style="width:140px;height:60px">Price</button><a id="buy" href="#bought" style="display:inline-block;padding:22px">Buy</a>'
    document.body.prepend(main)
    type Host = { FloatPrompt: { floatPrompt(name: string, declaration: unknown): { setValue(id: string, value: number): boolean; setOpen(on: boolean): void } }; panel?: unknown }
    const w = window as unknown as Host
    w.panel = w.FloatPrompt.floatPrompt("Review", { header: true, pick: true, controls: { gap: { type: "slider", min: 0, max: 64, value: 16, label: "Gap" } }, foot: { count: 0 } })
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { document.body.dataset.copied = text } } })
  })
}
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(8_000)
  page.on("pageerror", (error) => { throw error })
  await page.goto("file://" + fixture)
  await mount(page)
})
const toggle = (page: Page) => page.getByRole("button", { name: "Comment", exact: true })
const field = (page: Page) => page.getByRole("textbox", { name: "Comment", exact: true })
const pins = (page: Page) => page.locator(".floatprompt-comment-pin")
const copy = async (page: Page) => {
  await page.locator('[data-foot="copy"] button').click()
  const raw = await page.locator("body").getAttribute("data-copied")
  return JSON.parse(raw!.slice(raw!.indexOf("{")))
}

test("aim, type, keep the link idle, and copy the current draft and changes", async ({ page }) => {
  await toggle(page).click()
  const link = page.locator("#buy")
  await link.hover()
  await expect(page.locator("html")).toHaveCSS("cursor", "crosshair")
  await link.click()
  await expect(field(page)).toBeFocused()
  expect(page.url()).not.toContain("#bought")
  const bounds = await field(page).boundingBox()
  await page.mouse.move(420, 340)
  expect(await field(page).boundingBox()).toEqual(bounds)
  await field(page).fill("Align this price")
  await field(page).press("Shift+Enter")
  await field(page).press("End")
  await page.keyboard.insertText("on wrap.")
  const first = await copy(page)
  expect(first.schema).toBe("floatprompt-review/1")
  expect(first.panels).toEqual([])
  expect(first.comments).toMatchObject([{ text: "Align this price\non wrap.", target: { selector: "#buy" }, attached: true }])
  await expect(pins(page)).toHaveCount(1)
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true")
  await page.evaluate(() => (window as unknown as { panel: { setValue(id: string, v: number): boolean } }).panel.setValue("gap", 32))
  const mixed = await copy(page)
  expect(mixed.panels[0].values).toContainEqual(expect.objectContaining({ id: "gap", page: 32, changed: true }))
  expect(mixed.comments).toEqual(first.comments)
  await page.reload()
  await mount(page)
  await expect(pins(page)).toHaveCount(1)
  await pins(page).hover()
  await expect(page.locator(".floatprompt-comment-preview")).toContainText("on wrap.")
  await pins(page).click()
  await expect(field(page)).toBeFocused()
  await field(page).fill("Discarded edit")
  await field(page).press("Escape")
  await expect(field(page)).toHaveCount(0)
  await expect(pins(page)).toHaveAttribute("aria-label", "Comment: Align this price\non wrap.")
  await pins(page).click()
  await expect(field(page)).toBeFocused()
  await field(page).fill("Updated")
  await field(page).press("Enter")
  await expect(pins(page)).toHaveAttribute("aria-label", "Comment: Updated")
  // Escape on a brand-new comment draft discards it without saving a pin.
  await toggle(page).click()
  await page.locator("#price").click()
  await expect(field(page)).toBeFocused()
  await field(page).fill("Never saved")
  await field(page).press("Escape")
  await expect(field(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(1)
  await expect(toggle(page)).not.toBeFocused()
  await toggle(page).click()
  await link.click({ position: { x: 3, y: 4 } })
  expect(page.url()).toContain("#bought")
})

test("drag, lose a target, review and clear it without resetting values", async ({ page }) => {
  await toggle(page).click()
  await page.locator("#price").click()
  await field(page).fill("Revisit")
  await field(page).press("Enter")
  const pin = await pins(page).boundingBox()
  const buy = await page.locator("#buy").boundingBox()
  await page.mouse.move(pin!.x + pin!.width / 2, pin!.y + pin!.height / 2)
  await page.mouse.down()
  await page.mouse.move(buy!.x + 6, buy!.y + 8, { steps: 6 })
  await expect(page.locator('[data-floatprompt="comment-outline"]')).toBeVisible()
  await expect(page.locator('[data-floatprompt="comment-outline"] .floatprompt-picktag')).toHaveText("a#buy")
  await page.mouse.up()
  await expect(field(page)).toHaveCount(0)
  await expect(page.locator('[data-floatprompt="comment-outline"]')).toBeHidden()
  expect((await copy(page)).comments[0].target.selector).toBe("#buy")
  await page.locator("#buy").evaluate((el) => el.remove())
  await expect(pins(page)).toBeHidden()
  await expect(page.locator(".floatprompt-comments-list .floatprompt-headname [data-comment-count]")).toHaveText("1")
  await expect(page.locator(".floatprompt-comments-list")).toHaveAttribute("data-open", "")
  await expect(page.getByText("Target unavailable", { exact: true })).toBeVisible()
  const clearButton = page.getByRole("button", { name: "Clear all comments", exact: true })
  await expect.poll(() => clearButton.evaluate(el => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return Boolean(hit && el.contains(hit))
  })).toBe(true)
  await clearButton.click()
  expect((await copy(page)).schema).toBe("floatdata/1")
  await expect(pins(page)).toHaveCount(0)
})

test("every pin and the editor sit at their own point, however many pins came first", async ({ page }) => {
  await page.evaluate(() => {
    const board = document.createElement("div")
    board.id = "board"
    board.style.cssText = "position:fixed;left:40px;top:120px;width:300px;height:300px;background:#eee"
    document.body.append(board)
  })
  const points = [{ x: 80, y: 160 }, { x: 80, y: 240 }, { x: 80, y: 320 }]
  const editors = []
  for (const [i, point] of points.entries()) {
    if ((await toggle(page).getAttribute("aria-pressed")) !== "true") await toggle(page).click()
    await page.mouse.click(point.x, point.y)
    await expect(field(page)).toBeFocused()
    editors.push((await field(page).boundingBox())!.x)
    await field(page).fill("Note " + i)
    await field(page).press("Enter")
    await expect(pins(page)).toHaveCount(i + 1)
  }
  for (const [i, point] of points.entries()) {
    const box = (await pins(page).nth(i).boundingBox())!
    expect(Math.abs(box.x + box.width / 2 - point.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(box.y + box.height / 2 - point.y)).toBeLessThanOrEqual(1)
  }
  for (const x of editors) expect(Math.abs(x - editors[0]!)).toBeLessThanOrEqual(1)
})

test("comment and target modes take turns and closing the launcher releases page clicks", async ({ page }) => {
  await page.getByRole("button", { name: "Target", exact: true }).click()
  await toggle(page).click()
  await expect(page.getByRole("button", { name: "Target", exact: true })).toHaveAttribute("aria-pressed", "false")
  await page.locator("#price").focus()
  await page.keyboard.press("Enter")
  await expect(field(page)).toBeFocused()
  await field(page).fill("Remember this")
  await page.locator("#buy").click()
  await expect(field(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(1)
  await page.evaluate(() => (window as unknown as { panel: { setOpen(on: boolean): void } }).panel.setOpen(false))
  await page.locator("#buy").click()
  expect(page.url()).toContain("#bought")
})

test("similar instances keep their own pins across a reorder, and clearing a pin keeps its value edit", async ({ page }) => {
  const cards = async () => page.evaluate(() => {
    document.querySelector("main")!.innerHTML = '<article>Annual <button>Choose</button></article><article>Monthly <button>Choose</button></article>'
  })
  await cards()
  await toggle(page).click()
  await page.locator("article").first().getByRole("button").click()
  await field(page).fill("Use the yearly amount")
  await field(page).press("Enter")
  await page.reload()
  await mount(page)
  await cards()
  await page.locator("article").first().evaluate((el) => el.parentNode!.appendChild(el))
  const pin = pins(page)
  await expect(pin).toBeVisible()
  await expect.poll(async () => {
    const pos = await pin.boundingBox()
    const yearly = await page.getByText("Annual", { exact: false }).getByRole("button").boundingBox()
    return Math.abs(pos!.y + pos!.height / 2 - yearly!.y - yearly!.height / 2)
  }).toBeLessThan(2)
  await page.evaluate(() => (window as unknown as { panel: { setValue(id: string, v: number): boolean } }).panel.setValue("gap", 36))
  await pin.focus()
  await pin.press("Backspace")
  await expect(pin).toHaveCount(0)
  expect((await copy(page)).values).toContainEqual(expect.objectContaining({ id: "gap", page: 36 }))
})

test("the editor owns Backspace with a picked target, and manual Copy works without storage", async ({ page }) => {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException("Unavailable", "QuotaExceededError") }
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
  })
  await page.getByRole("button", { name: "Target", exact: true }).click()
  await page.locator("#price").click()
  await toggle(page).click()
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true")
  await page.locator("#buy").click()
  await field(page).fill("Fix alignment!")
  await field(page).press("Backspace")
  await page.locator('[data-foot="copy"] button').click()
  await expect(page.locator(".floatprompt-notice code")).toContainText("Fix alignment")
  await expect(page.locator("#price")).toBeVisible()
  await expect(pins(page)).toHaveCount(1)
  await toggle(page).click()
  await pins(page).click()
  await expect(field(page)).toHaveValue("Fix alignment")
})

test("edge placement keeps the editor visible and publishes only finished text", async ({ page }) => {
  await page.locator("#buy").evaluate((el) => {
    el.style.cssText = "position:fixed;bottom:0;right:0;padding:10px"
    document.addEventListener("floatcomment", (event) => {
      const { comment, point } = (event as CustomEvent).detail
      document.body.dataset.saved = JSON.stringify({ text: comment.text, point })
    })
  })
  await toggle(page).click()
  await page.locator("#buy").click()
  const box = await field(page).boundingBox()
  const viewport = page.viewportSize()!
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height)
  await field(page).fill("Use a larger target")
  await field(page).dispatchEvent("keydown", { key: "Enter", isComposing: true })
  await expect(field(page)).toBeFocused()
  expect(await page.locator("body").getAttribute("data-saved")).toBeNull()
  await page.evaluate(() => document.dispatchEvent(new Event("floatcommentflush")))
  await expect(field(page)).toHaveCount(0)
  expect(JSON.parse((await page.locator("body").getAttribute("data-saved"))!)).toMatchObject({
    text: "Use a larger target", point: { x: expect.any(Number), y: expect.any(Number) },
  })
})

test("hash routes keep separate reviews and finish a draft on its original route", async ({ page }) => {
  await toggle(page).click()
  await page.locator("#price").click()
  await field(page).fill("Original route")
  await page.evaluate(() => { location.hash = "/details" })
  await expect(field(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(0)
  await page.goBack()
  await expect(pins(page)).toHaveCount(1)
  expect((await copy(page)).comments[0].text).toBe("Original route")
})

test("comment UI is pink with white text, targets elements without grips, sizes previews cleanly, and matches panel font size", async ({ page }) => {
  await page.evaluate(() => {
    const main = document.querySelector("main") as HTMLElement | null
    if (main) main.style.marginLeft = "360px"
  })
  // Entering Comment from Edit removes spacing grips, uses pink element targeting, and expands Comments with empty hint.
  await page.getByRole("button", { name: "Target", exact: true }).click()
  await expect(page.locator('[data-floatprompt="grips"]')).toHaveCount(1)
  await expect(page.locator(".floatprompt-comments-list")).toBeHidden()
  await toggle(page).click()
  await expect(page.locator('[data-floatprompt="grips"]')).toHaveCount(0)
  await expect(page.locator("html")).toHaveAttribute("data-floatprompt-commenting", "")
  await expect(page.locator(".floatprompt-comments-list")).toBeVisible()
  await expect(page.locator(".floatprompt-comments-list")).toHaveAttribute("data-open", "")
  await expect(page.locator(".floatprompt-comments-list [data-comment-empty]")).toHaveText("Click to comment…")
  await expect(page.locator(".floatprompt-comments-list [data-comment-empty]")).toBeVisible()

  const price = page.locator("#price")
  await price.hover()
  const outline = page.locator('[data-floatprompt="comment-outline"]')
  await expect(outline).toBeVisible()
  await expect(outline.locator(".floatprompt-picktag")).toHaveText("button#price")
  const outlineColors = await outline.evaluate((el) => {
    const cs = getComputedStyle(el)
    const tag = getComputedStyle(el.querySelector(".floatprompt-picktag")!)
    return { border: cs.borderTopColor, tagBg: tag.backgroundColor, tagColor: tag.color }
  })
  expect(outlineColors).toEqual({
    border: "rgb(255, 36, 189)",
    tagBg: "rgb(255, 36, 189)",
    tagColor: "rgb(255, 255, 255)",
  })

  // Open editor: pink fill, white ink, exact 11px Small panel font size.
  await price.click()
  await expect(outline).toBeHidden()
  await field(page).fill("Keep this aligned when the title wraps.")
  const editorStyle = await field(page).evaluate((el) => {
    const cs = getComputedStyle(el)
    return { bg: cs.backgroundColor, color: cs.color, fontSize: parseFloat(cs.fontSize), lineHeight: parseFloat(cs.lineHeight) }
  })
  expect(editorStyle.bg).toBe("rgb(255, 36, 189)")
  expect(editorStyle.color).toBe("rgb(255, 255, 255)")
  expect(editorStyle.fontSize).toBeCloseTo(11, 1)
  expect(editorStyle.lineHeight).toBeCloseTo(14, 1)

  // Finish and hover the saved pin: preview stays compact & wide (not a skinny vertical strip) and matches panel font.
  await field(page).press("Enter")
  await pins(page).hover()
  const preview = page.locator(".floatprompt-comment-preview")
  await expect(preview).toBeVisible()
  const previewMetrics = await preview.evaluate((el) => {
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    const layer = document.querySelector<HTMLElement>('[data-floatprompt="comments"]')!
    const pinSize = parseFloat(getComputedStyle(layer).getPropertyValue("--fp-comment-pin-size"))
    return { bg: cs.backgroundColor, color: cs.color, fontSize: parseFloat(cs.fontSize), width: r.width, height: r.height, pinSize }
  })
  expect(previewMetrics.bg).toBe("rgb(255, 36, 189)")
  expect(previewMetrics.color).toBe("rgb(255, 255, 255)")
  expect(previewMetrics.fontSize).toBeCloseTo(11, 1)
  expect(previewMetrics.width).toBeGreaterThan(150)
  expect(previewMetrics.height).toBeLessThan(48)
  expect(previewMetrics.pinSize).toBe(16)

  // Comments stays expanded after adding a comment, hides the empty hint, and re-expands if folded and re-toggled.
  await expect(page.locator(".floatprompt-comments-list [data-comment-empty]")).toBeHidden()
  await expect(page.locator(".floatprompt-comments-list")).toHaveAttribute("data-open", "")
  await toggle(page).click()
  await page.locator(".floatprompt-comments-list .floatprompt-head").click()
  await expect(page.locator(".floatprompt-comments-list")).not.toHaveAttribute("data-open", "")
  await toggle(page).click()
  await expect(page.locator(".floatprompt-comments-list")).toHaveAttribute("data-open", "")
  const stickyAndCross = await page.evaluate(() => {
    const head = document.querySelector<HTMLElement>('.floatprompt-band[data-kind="comments"] > .floatprompt-headrow')!
    const cross = document.querySelector<SVGElement>(".floatprompt-comment-del > svg")!
    return {
      position: getComputedStyle(head).position,
      crossW: parseFloat(getComputedStyle(cross).width),
    }
  })
  // Unified Lucide X across the panel (12px Small with unified non-scaling stroke).
  expect(stickyAndCross).toEqual({ position: "sticky", crossW: 12 })

  // Switching panel Size to Medium (13px) and Large (15px) scales comment font size and pin dot (16 / 18 / 20px).
  await page.locator('[data-foot="settings"] button').click()
  await page.getByRole("radio", { name: "Medium" }).click()
  await pins(page).hover()
  const med = await preview.evaluate((el) => ({
    font: parseFloat(getComputedStyle(el).fontSize),
    pinSize: parseFloat(getComputedStyle(document.querySelector('[data-floatprompt="comments"]')!).getPropertyValue("--fp-comment-pin-size")),
  }))
  expect(med.font).toBeCloseTo(13, 0)
  expect(med.pinSize).toBe(18)

  await page.getByRole("radio", { name: "Large" }).click()
  await pins(page).hover()
  const large = await preview.evaluate((el) => ({
    font: parseFloat(getComputedStyle(el).fontSize),
    pinSize: parseFloat(getComputedStyle(document.querySelector('[data-floatprompt="comments"]')!).getPropertyValue("--fp-comment-pin-size")),
    crossW: document.querySelector(".floatprompt-comment-del > svg")!.getBoundingClientRect().width,
  }))
  expect(large.font).toBeCloseTo(15, 0)
  expect(large.pinSize).toBe(20)
  expect(large.crossW).toBeCloseTo(14.18, 0)
})

test("richer copy context, text selection, area drag, hide-pins eye, cross-highlight, and click-to-edit", async ({ page }) => {
  await page.evaluate(() => {
    const hero = document.createElement("section")
    hero.id = "hero"
    hero.style.cssText = "margin:40px 24px;padding:24px;width:460px;min-height:160px;border:1px solid #ddd;"
    hero.innerHTML = '<h1 id="headline" style="margin:0 0 12px;font-size:28px;">Quiet tools for loud ideas</h1><div id="canvas" style="height:100px;background:#f5f5f5;"></div>'
    document.body.prepend(hero)
  })

  // 1. Richer Copy context: visible text snippet, bounding rect, and viewport.
  await toggle(page).click()
  await page.locator("#price").click()
  await field(page).fill("Make this taller")
  await field(page).press("Enter")
  const firstCopy = await copy(page)
  expect(firstCopy.comments[0]).toMatchObject({
    text: "Make this taller",
    target: { selector: "#price", tag: "button", text: "Price", rect: { width: 140, height: 60 } },
    viewport: { width: expect.any(Number), height: expect.any(Number) },
  })

  // 2. Text selection comment captures selectedText.
  const headBox = await page.locator("#headline").boundingBox()
  await page.mouse.move(headBox!.x + 8, headBox!.y + headBox!.height / 2)
  await page.mouse.down()
  await page.mouse.move(headBox!.x + 150, headBox!.y + headBox!.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(field(page)).toBeFocused()
  await field(page).fill("Tighten this phrasing")
  await field(page).press("Enter")
  const withText = await copy(page)
  const textComment = withText.comments.find((c: { text: string }) => c.text === "Tighten this phrasing")
  expect(textComment.selectedText).toBeTruthy()
  expect(textComment.selectedText.length).toBeGreaterThan(2)
  const textRow = page.locator(".floatprompt-comment-pick", { hasText: "Tighten this phrasing" })
  await expect(textRow).toHaveText("Tighten this phrasing")
  await expect(textRow.locator("small")).toHaveCount(0)

  // 3. Area drag creates an area comment box and exports normalized area fractions.
  const canvasBox = await page.locator("#canvas").boundingBox()
  await page.mouse.move(canvasBox!.x + 20, canvasBox!.y + 15)
  await page.mouse.down()
  await page.mouse.move(canvasBox!.x + 180, canvasBox!.y + 75, { steps: 8 })
  await expect(page.locator(".floatprompt-comment-marquee")).toBeVisible()
  await page.mouse.up()
  await expect(page.locator(".floatprompt-comment-marquee")).toBeHidden()
  await expect(field(page)).toBeFocused()
  await field(page).fill("Give this region more air")
  await field(page).press("Enter")
  await expect(page.locator(".floatprompt-comment-area:not([hidden])")).toHaveCount(1)
  const withArea = await copy(page)
  const areaComment = withArea.comments.find((c: { text: string }) => c.text === "Give this region more air")
  expect(areaComment.area.width).toBeGreaterThan(0.1)
  expect(areaComment.area.height).toBeGreaterThan(0.1)

  // Exit Comment mode so pins can be inspected freely.
  await toggle(page).click()

  // 4. Count sits right beside Comments; eye toggle hides/shows pins on the canvas.
  await expect(page.locator(".floatprompt-comments-list .floatprompt-headname [data-comment-count]")).toHaveText("3")
  const eyeBtn = page.locator('[data-comment-eye] button')
  await expect(eyeBtn).toBeVisible()
  await eyeBtn.click()
  await expect(page.locator('[data-floatprompt="comments"]')).toHaveAttribute("data-pins-hidden", "")
  await expect(pins(page).first()).toBeHidden()
  await eyeBtn.click()
  await expect(page.locator('[data-floatprompt="comments"]')).not.toHaveAttribute("data-pins-hidden", "")
  await expect(pins(page).first()).toBeVisible()

  // 5. Bidirectional cross-highlight between panel rows and page pins.
  const firstRow = page.locator(".floatprompt-comment-row").first()
  await firstRow.hover()
  await expect(pins(page).first()).toHaveAttribute("data-highlighted", "")
  await expect(page.locator(".floatprompt-comment-preview")).toContainText("Make this taller")
  await pins(page).nth(1).hover()
  await expect(page.locator(".floatprompt-comment-row").nth(1)).toHaveAttribute("data-highlighted", "")

  // 6. Single-click opens editor with no square outline on pin button; drag does not open editor.
  const pinOutline = await pins(page).first().evaluate((el) => getComputedStyle(el).outlineStyle)
  expect(pinOutline).toBe("none")
  await pins(page).first().click()
  await expect(field(page)).toBeFocused()
  await field(page).press("Escape")
  await expect(field(page)).toHaveCount(0)
})
