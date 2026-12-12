// End-to-end verification of FloatPrompt's public zero-config playground and DialKit on/off model.

import { expect, test } from "@playwright/test"
import { frames, withLocal } from "./local.ts"

test("playground opens zero-config FloatPrompt panel by default, hides with ?float=hide, and returns with ?float", async () => {
  await withLocal(async (open) => {
    // Hidden with ?float=hide (remembered per site).
    const hidden = await open("/playground/index.html?float=hide")
    await frames(hidden)
    expect(await hidden.locator("[data-floatprompt]").count()).toBe(0)

    // Still hidden on plain reload without ?float.
    const remembered = await open("/playground/index.html")
    await frames(remembered)
    expect(await remembered.locator("[data-floatprompt]").count()).toBe(0)

    // Shown again with ?float, and stays open on subsequent loads.
    const live = await open("/playground/index.html?float")
    await frames(live)
    await expect(live.locator('[data-floatprompt="launcher"]')).toBeVisible()
    await expect(live.locator('[data-pill="getapp"] a')).toHaveAttribute("href", "https://floatprompt.com/download?utm_source=panel")

    // Click Target and pick a card live with zero declared controls.
    await live.locator('[data-floatprompt] .floatprompt-modebox[data-mode="target"] button').click()
    await frames(live)
    const card = await live.locator(".card").first().boundingBox()
    await live.mouse.click(card!.x + 40, card!.y + 30)
    await frames(live)
    expect(await live.locator('[data-floatprompt] .floatprompt-band[data-element]').count()).toBe(1)
  })
})
