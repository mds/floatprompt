// Single-row footer & Settings flyout/inline dock:
// - At 0 changes: shows Settings toggle (in both Flyout and Inline modes), "Matches code", and always-visible 24px primary Copy (Reset hidden).
// - At N > 0 changes: shows "N changed", Reset icon button (with tooltip), and 24px primary Copy.
// - Settings Position toggles live between Flyout (beside the panel) and Inline (pinned bottom dock above the footbar with top-right x), and persists.

import { expect, test, type Page } from "@playwright/test"
import { withLocal } from "./local.ts"

const DECLARATION = {
  panel: "Page",
  header: true,
  pick: true,
  groups: [
    {
      label: "Layout",
      open: true,
      controls: {
        padding: { type: "slider", label: "Padding", min: 0, max: 96, value: 24, unit: "px" },
        gap: { type: "slider", label: "Gap", min: 0, max: 64, value: 16, unit: "px" },
      },
    },
  ],
  foot: { count: 0 },
}

const draw = (page: Page, clearStorage = true) =>
  page.evaluate(
    async ({ declaration, clearStorage }) => {
      for (const old of document.querySelectorAll("[data-floatprompt]")) old.remove()
      if (clearStorage) localStorage.clear()
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => { setValue: (id: string, v: unknown) => boolean } }
        panel?: { setValue: (id: string, v: unknown) => boolean }
      }
      w.panel = w.FloatPrompt.floatPrompt("foot", declaration, { theme: "dark" })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    },
    { declaration: DECLARATION, clearStorage },
  )

const footState = (page: Page) =>
  page.evaluate(() => {
    const shown = (sel: string) => {
      const el = document.querySelector<HTMLElement>(`[data-kind="foot"] ${sel}`)
      return Boolean(el && el.getClientRects().length && !el.closest("[hidden]"))
    }
    const flyout = document.querySelector<HTMLElement>('[data-floatprompt="settings-flyout"]')
    const inline = document.querySelector<HTMLElement>("[data-floatprompt] [data-settings-inline]")
    const copyBtn = document.querySelector<HTMLElement>('[data-kind="foot"] [data-foot="copy"] button')
    return {
      settings: shown('[data-foot="settings"]'),
      settingsPressed: document.querySelector('[data-foot="settings"] button')?.getAttribute("aria-pressed"),
      count: document.querySelector('[data-kind="foot"] .floatprompt-count')?.textContent ?? "",
      countShown: shown(".floatprompt-count"),
      reset: shown('[data-foot="reset"]'),
      copy: shown('[data-foot="copy"]'),
      copyHeight: copyBtn ? Math.round(copyBtn.getBoundingClientRect().height) : 0,
      copyPrimary: Boolean(copyBtn?.hasAttribute("data-primary")),
      setDefault: shown('[data-foot="default"]'),
      flyoutOpen: Boolean(flyout && !flyout.hidden),
      inlineOpen: Boolean(inline && !inline.hidden),
      inlineInFoot: Boolean(inline?.closest('[data-kind="foot"]')),
      otherBandsShown: [...document.querySelectorAll<HTMLElement>("[data-floatprompt] .floatprompt-surface > .floatprompt-band")]
        .filter((b) => !["header", "foot", "settings"].includes(b.dataset.kind ?? "") && !b.hidden).length,
    }
  })

test("minimal footer keeps Matches code + Copy at zero, shows count + Reset + Copy when changed, and switches Settings Flyout/Inline", async () => {
  await withLocal(async (open) => {
    const page = await open("/test/browser/page.html")
    await page.setViewportSize({ width: 1000, height: 800 })
    await draw(page)

    // 1. Clean state (0 changes): Settings toggle, "Matches code", and always-visible 24px Copy; Reset hidden.
    expect(await footState(page)).toEqual({
      settings: true,
      settingsPressed: "false",
      count: "Matches code",
      countShown: true,
      reset: false,
      copy: true,
      copyHeight: 22,
      copyPrimary: true,
      setDefault: false,
      flyoutOpen: false,
      inlineOpen: false,
      inlineInFoot: true,
      otherBandsShown: 1,
    })

    // 2. Make 1 change: "1 changed", Reset icon, and 24px primary Copy appear on the right in order.
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("padding", 40))
    expect(await footState(page)).toMatchObject({
      settings: true,
      count: "1 changed",
      countShown: true,
      reset: true,
      copy: true,
      copyHeight: 22,
      copyPrimary: true,
    })
    const order = await page.evaluate(() => {
      const box = (sel: string) => document.querySelector<HTMLElement>(`[data-kind="foot"] ${sel}`)!.getBoundingClientRect().left
      return {
        settings: box('[data-foot="settings"]'),
        count: box(".floatprompt-count"),
        reset: box('[data-foot="reset"]'),
        copy: box('[data-foot="copy"]'),
      }
    })
    expect(order.settings).toBeLessThan(order.count)
    expect(order.count).toBeLessThan(order.reset)
    expect(order.reset).toBeLessThan(order.copy)

    // 3. Reset returns to "Matches code" + Copy with Reset hidden again.
    await page.getByRole("button", { name: "Reset", exact: true }).click()
    expect(await footState(page)).toMatchObject({ settings: true, count: "Matches code", countShown: true, reset: false, copy: true })

    // 4. Settings always opens inline pinned inside the sticky foot even if legacy "flyout" was cached in localStorage.
    await page.evaluate(() => localStorage.setItem("floatprompt:settings-position", "flyout"))
    await draw(page, false)
    const settingsBtn = page.locator('[data-foot="settings"] button')
    await settingsBtn.click()
    expect(await footState(page)).toMatchObject({
      settings: true,
      settingsPressed: "true",
      flyoutOpen: false,
      inlineOpen: true,
      inlineInFoot: true,
      otherBandsShown: 1,
    })

    // Verify inline Settings sits directly above the footbar inside the sticky footer dock, with a top-right x close
    // button, and Appearance + Increments start expanded by default.
    const inlineGeom = await page.evaluate(() => {
      const foot = document.querySelector<HTMLElement>('[data-kind="foot"]')!
      const inlineEl = foot.querySelector<HTMLElement>("[data-settings-inline]")!
      const inline = inlineEl.getBoundingClientRect()
      const bar = foot.querySelector<HTMLElement>(".floatprompt-footbar")!.getBoundingClientRect()
      const headBtn = inlineEl.querySelector<HTMLElement>(":scope > .floatprompt-headrow .floatprompt-head")
      const wellOpen = (name: string) =>
        [...inlineEl.querySelectorAll<HTMLElement>("floatprompt-collapsible.floatprompt-well")]
          .find((el) => el.querySelector(".floatprompt-headname")?.textContent?.trim() === name)
          ?.hasAttribute("data-open") ?? false
      return {
        sticky: getComputedStyle(foot).position,
        aboveBar: inline.bottom <= bar.top,
        tightGap: Math.round(bar.top - inline.bottom),
        isCollapsible: inlineEl.tagName.toLowerCase() === "floatprompt-collapsible",
        hasChevron: Boolean(headBtn?.querySelector(".floatprompt-chev")),
        hasCloseButton: Boolean(inlineEl.querySelector("[data-close-settings]")),
        appearanceOpen: wellOpen("Appearance"),
        incrementsOpen: wellOpen("Increments"),
      }
    })
    expect(inlineGeom.sticky).toBe("sticky")
    expect(inlineGeom.aboveBar).toBe(true)
    expect(inlineGeom.tightGap).toBeGreaterThanOrEqual(4)
    expect(inlineGeom.tightGap).toBeLessThanOrEqual(16)
    expect(inlineGeom.isCollapsible).toBe(false)
    expect(inlineGeom.hasChevron).toBe(false)
    expect(inlineGeom.hasCloseButton).toBe(true)
    expect(inlineGeom.appearanceOpen).toBe(true)
    expect(inlineGeom.incrementsOpen).toBe(true)

    // Reload keeps Inline open with the footer icon pressed, and Mode works!
    await draw(page, false)
    expect(await footState(page)).toMatchObject({
      settings: true,
      settingsPressed: "true",
      flyoutOpen: false,
      inlineOpen: true,
      inlineInFoot: true,
    })
    await page.locator('[data-settings-inline] [data-id="floatprompt-theme"] floatprompt-segmented-control-item[aria-label="Light"]').click()
    expect(await page.evaluate(() => document.querySelector<HTMLElement>("[data-floatprompt][data-header]")?.dataset.theme)).toBe("light")

    // Closing inline Settings via toggle, x button, or Escape hides it; reopening only comes from the bottom-left toggle.
    await settingsBtn.click()
    expect(await footState(page)).toMatchObject({ settings: true, settingsPressed: "false", inlineOpen: false })
    await draw(page, false)
    expect(await footState(page)).toMatchObject({ settings: true, settingsPressed: "false", inlineOpen: false })
    await settingsBtn.click()
    expect(await footState(page)).toMatchObject({ settings: true, settingsPressed: "true", inlineOpen: true })
    await page.locator("[data-settings-inline] [data-close-settings]").click()
    expect(await footState(page)).toMatchObject({ settings: true, settingsPressed: "false", inlineOpen: false })
    await settingsBtn.click()
    expect(await footState(page)).toMatchObject({ settings: true, settingsPressed: "true", inlineOpen: true })
    await page.keyboard.press("Escape")
    expect(await footState(page)).toMatchObject({ settings: true, settingsPressed: "false", inlineOpen: false })
  })
})

test("panel remembers expanded/collapsed groups and collapsed ghost chip state across page reloads", async () => {
  await withLocal(async (open) => {
    const page = await open("/test/browser/page.html")
    await page.setViewportSize({ width: 1000, height: 800 })
    await draw(page, true)

    // Initial: Grid folded, Layout open, panel open.
    const readState = () =>
      page.evaluate(() => ({
        panelOpen: !document.querySelector('[data-floatprompt="launcher"]')?.hasAttribute("data-collapsed"),
        gridOpen: document.querySelector("[data-floatprompt] [data-grid-section]")?.hasAttribute("data-open"),
        layoutOpen: [...document.querySelectorAll("[data-floatprompt] .floatprompt-group")]
          .find((g) => g.querySelector(".floatprompt-headname")?.textContent?.trim() === "Layout")
          ?.hasAttribute("data-open"),
      }))
    expect(await readState()).toEqual({ panelOpen: true, gridOpen: false, layoutOpen: true })

    // Open Grid via the foot toggle and collapse Layout.
    await page.locator('[data-floatprompt] [data-foot="grid"] button').click()
    await page.locator("[data-floatprompt] .floatprompt-group .floatprompt-head", { hasText: /^Layout$/ }).click()
    expect(await readState()).toEqual({ panelOpen: true, gridOpen: true, layoutOpen: false })

    // Reload page and re-draw without clearing storage -> Grid stays open, Layout stays folded!
    await page.reload()
    await draw(page, false)
    expect(await readState()).toEqual({ panelOpen: true, gridOpen: true, layoutOpen: false })

    // Collapse the main FloatPrompt into its ghost chip, reload -> reloads already collapsed into its chip!
    await page.locator(".floatprompt-ghost").click()
    await page.waitForTimeout(350)
    expect((await readState()).panelOpen).toBe(false)
    await page.reload()
    await draw(page, false)
    expect(await readState()).toEqual({ panelOpen: false, gridOpen: true, layoutOpen: false })

    // Click ghost chip to reopen -> panel opens with Grid still open and Layout still folded.
    await page.locator(".floatprompt-ghost").click()
    await page.waitForTimeout(350)
    expect(await readState()).toEqual({ panelOpen: true, gridOpen: true, layoutOpen: false })
  })
})

test("each dirty section shows a quiet reset icon beside its chevron or switch, resets only that section, and undoes with Cmd-Z", async () => {
  await withLocal(async (open) => {
    const page = await open("/test/browser/page.html")
    await page.setViewportSize({ width: 1000, height: 800 })
    const decl = {
      panel: "Card",
      header: true,
      groups: [
        {
          label: "Layout",
          controls: {
            gap: { type: "slider", label: "Gap", value: 12, min: 0, max: 48, unit: "px" },
            edge: {
              type: "group",
              label: "Card edge shadow",
              controls: {
                edgeY: { type: "slider", label: "Y", value: 2, min: 0, max: 24, unit: "px" },
                edgeBlur: { type: "slider", label: "Blur", value: 8, min: 0, max: 48, unit: "px" },
              },
            },
          },
        },
        {
          label: "Cards",
          controls: {
            shadow: {
              type: "switchgroup",
              label: "Shadow",
              value: true,
              controls: {
                shadowBlur: { type: "slider", label: "Blur", value: 24, min: 0, max: 64, unit: "px" },
              },
            },
          },
        },
        {
          label: "Typography",
          controls: {
            size: { type: "slider", label: "Size", value: 16, min: 10, max: 48, unit: "px" },
          },
        },
      ],
      foot: { count: 0 },
    }
    await page.evaluate(async (declaration) => {
      localStorage.clear()
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }; panel?: unknown }
      w.panel = w.FloatPrompt.floatPrompt("sec-reset", declaration, { theme: "light", floatprompt: false })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    }, decl)
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))

    const resetVisible = (label: string) =>
      page.evaluate((name) => {
        const btn = document.querySelector<HTMLElement>(`button[aria-label="Reset ${name}"]`)
        const wrap = btn?.closest<HTMLElement>(".floatprompt-resetwrap")
        return Boolean(wrap && !wrap.hidden)
      }, label)

    // Clean panel: no section reset icons visible, and Grid never renders one.
    for (const name of ["Layout", "Card edge shadow", "Cards", "Shadow", "Typography"]) {
      expect(await resetVisible(name), `${name} hidden while clean`).toBe(false)
    }
    expect(await page.locator('button[aria-label="Reset Grid"]').count()).toBe(0)

    // Change values in Layout, Card edge shadow, and Cards > Shadow (leave Typography untouched).
    await page.evaluate(() => {
      const p = (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel
      p.setValue("gap", 28)
      p.setValue("edgeY", 10)
      p.setValue("edgeBlur", 22)
      p.setValue("shadowBlur", 48)
    })
    for (const name of ["Layout", "Card edge shadow", "Cards", "Shadow"]) {
      expect(await resetVisible(name), `${name} shown while dirty`).toBe(true)
    }
    expect(await resetVisible("Typography"), "Typography stays clean").toBe(false)

    // Reset only Card edge shadow: resets edgeY & edgeBlur, leaves gap & shadowBlur intact, keeps well open.
    await page.locator('button[aria-label="Reset Card edge shadow"]').click()
    const afterEdge = await page.evaluate(() => {
      const p = (window as unknown as { panel: { values: Record<string, unknown> } }).panel
      const well = [...document.querySelectorAll("floatprompt-collapsible.floatprompt-well")].find(
        (el) => el.querySelector(".floatprompt-headname")?.textContent?.trim() === "Card edge shadow",
      )
      return { values: p.values, open: well?.hasAttribute("data-open") }
    })
    expect(afterEdge).toEqual({
      values: { gap: 28, edgeY: 2, edgeBlur: 8, shadow: true, shadowBlur: 48, size: 16 },
      open: true,
    })
    expect(await resetVisible("Card edge shadow")).toBe(false)
    expect(await resetVisible("Layout")).toBe(true)

    // Cmd-Z undoes the entire section reset in one step.
    await page.keyboard.press("ControlOrMeta+z")
    const afterUndo = await page.evaluate(() => (window as unknown as { panel: { values: Record<string, unknown> } }).panel.values)
    expect(afterUndo).toEqual({ gap: 28, edgeY: 10, edgeBlur: 22, shadow: true, shadowBlur: 48, size: 16 })
    expect(await resetVisible("Card edge shadow")).toBe(true)

    // Reset switchgroup Shadow directly beside its toggle.
    await page.locator('button[aria-label="Reset Shadow"]').click()
    const afterShadow = await page.evaluate(() => (window as unknown as { panel: { values: Record<string, unknown> } }).panel.values)
    expect(afterShadow.shadowBlur).toBe(24)
    expect(await resetVisible("Shadow")).toBe(false)
    expect(await resetVisible("Cards")).toBe(false)
  })
})
