// Browser tests for nested per-group versions and automatic per-panel version scoping in SharedHost.

import { expect, test } from "@playwright/test"
import { frames, withLocal } from "./local.ts"

const PAGE = "/test/browser/card-page.html?float"

interface TestPanelHandle {
  values: Record<string, unknown>
  setValue: (id: string, value: unknown) => boolean
}

interface TestWindow {
  FloatPrompt: {
    floatPrompt: (name: string, declaration: unknown) => TestPanelHandle
  }
  __ctrl: TestPanelHandle
  __mag: TestPanelHandle
  __paper: TestPanelHandle
}

const STUDIO_DECL = {
  header: true,
  groups: [
    {
      label: "Magazine",
      open: true,
      versions: true,
      controls: {
        tilt: { type: "slider", label: "Tilt", value: 12, min: 0, max: 45, unit: "deg" },
      },
    },
    {
      label: "Paper",
      open: true,
      versions: true,
      presets: {
        Crisp: { damping: 0.4, kick: 0.14 },
        Heavy: { damping: 0.85, kick: 0.06 },
      },
      controls: {
        turn: {
          type: "group",
          label: "Turn",
          open: true,
          controls: {
            damping: { type: "slider", label: "Damping", value: 0.4, min: 0, max: 1, step: 0.05 },
            kick: { type: "slider", label: "Turn kick", value: 0.14, min: 0, max: 0.5, step: 0.02 },
          },
        },
      },
    },
  ],
  foot: { count: 0 },
}

test("per-group versions snapshot, switch, and persist independently inside one panel", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate((decl) => {
      const w = window as unknown as TestWindow
      w.__ctrl = w.FloatPrompt.floatPrompt("Studio", decl)
    }, STUDIO_DECL)
    await frames(page)

    const magVersions = page.locator('[data-versions-scope="magazine"]')
    const paperVersions = page.locator('[data-versions-scope="paper"]')
    await expect(magVersions).toBeVisible()
    await expect(paperVersions).toBeVisible()

    // Root Versions band stays hidden by default when only groups declare versions.
    await expect(page.locator(".floatprompt-surface > [data-versions-section]")).toBeHidden()

    // Change Magazine tilt to 30 and save Version 2 in Magazine only.
    await page.evaluate(() => {
      ;(window as unknown as TestWindow).__ctrl.setValue("tilt", 30)
    })
    await magVersions.locator("[data-version-add] button").click()
    await expect(magVersions.locator(".floatprompt-verrow")).toHaveCount(2)

    // Switch Paper to "Heavy" preset; Magazine tilt must remain 30.
    await paperVersions.locator(".floatprompt-verpick", { hasText: "Heavy" }).click()
    const afterPaper = await page.evaluate(() => (window as unknown as TestWindow).__ctrl.values)
    expect(afterPaper.damping).toBe(0.85)
    expect(afterPaper.kick).toBe(0.06)
    expect(afterPaper.tilt).toBe(30)

    // Switch Magazine back to Version 1; Paper must remain on Heavy (0.85 / 0.06).
    await magVersions.locator(".floatprompt-verpick", { hasText: "Version 1" }).click()
    const afterMag = await page.evaluate(() => (window as unknown as TestWindow).__ctrl.values)
    expect(afterMag.tilt).toBe(12)
    expect(afterMag.damping).toBe(0.85)
    expect(afterMag.kick).toBe(0.06)

    // Verify independent localStorage persistence across reload.
    await page.reload()
    await page.evaluate((decl) => {
      const w = window as unknown as TestWindow
      w.__ctrl = w.FloatPrompt.floatPrompt("Studio", decl)
    }, STUDIO_DECL)
    await frames(page)
    await expect(page.locator('[data-versions-scope="magazine"] .floatprompt-verrow')).toHaveCount(2)
    await expect(page.locator('[data-versions-scope="paper"] .floatprompt-verrow')).toHaveCount(3)
  })
})

test("SharedHost scopes versions per panel when two floating panels merge (with colliding control IDs)", async () => {
  await withLocal(async (open) => {
    const page = await open(PAGE)
    await page.evaluate(() => {
      const w = window as unknown as TestWindow
      w.__mag = w.FloatPrompt.floatPrompt("Magazine", {
        header: true,
        versions: true,
        presets: {
          Flat: { damping: 0.2 },
          Steep: { damping: 0.9 },
        },
        controls: {
          damping: { type: "slider", label: "Damping", value: 0.2, min: 0, max: 1, step: 0.05 },
        },
      })
      w.__paper = w.FloatPrompt.floatPrompt("Paper", {
        header: true,
        versions: true,
        presets: {
          Light: { damping: 0.3, curl: 10 },
          Heavy: { damping: 0.8, curl: 40 },
        },
        groups: [
          {
            label: "Turn",
            open: true,
            controls: {
              damping: { type: "slider", label: "Damping", value: 0.3, min: 0, max: 1, step: 0.05 },
            },
          },
          {
            label: "Shape",
            open: true,
            controls: {
              curl: { type: "slider", label: "Curl", value: 10, min: 0, max: 60, unit: "px" },
            },
          },
        ],
      })
    })
    await frames(page)

    // Both Magazine and Paper keep their own scoped Versions section inside the single merged host.
    const magVersions = page.locator('[data-versions-scope="magazine"]')
    const paperVersions = page.locator('[data-versions-scope="paper"]')
    await expect(magVersions).toBeVisible()
    await expect(paperVersions).toBeVisible()

    // Switch Magazine to Steep (0.9) and Paper to Heavy (0.8 / 40) independently.
    await magVersions.locator(".floatprompt-verpick", { hasText: "Steep" }).click()
    await paperVersions.locator(".floatprompt-verpick", { hasText: "Heavy" }).click()

    const state = await page.evaluate(() => {
      const w = window as unknown as TestWindow
      return { mag: w.__mag.values, paper: w.__paper.values }
    })
    expect(state.mag.damping).toBe(0.9)
    expect(state.paper.damping).toBe(0.8)
    expect(state.paper.curl).toBe(40)

    // Switch Paper back to Light; Magazine must stay at Steep (0.9).
    await paperVersions.locator(".floatprompt-verpick", { hasText: "Light" }).click()
    const after = await page.evaluate(() => {
      const w = window as unknown as TestWindow
      return { mag: w.__mag.values, paper: w.__paper.values }
    })
    expect(after.mag.damping).toBe(0.9)
    expect(after.paper.damping).toBe(0.3)
    expect(after.paper.curl).toBe(10)
  })
})
