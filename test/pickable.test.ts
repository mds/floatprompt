// Pickable panels (bind.ts, PICKABLE): a panel drawn as a sample on the page has parts that Pick Mode picks and binding
// reaches, as the page's own elements are. Every other panel's parts stay FloatPrompt's own.

import { describe, expect, it } from "vitest"
import { isOwn } from "../src/panel/bind.ts"

/** An element whose closest() answers from the selectors its ancestors match. */
const el = (...matches: string[]) =>
  ({ closest: (selector: string) => (selector.split(",").some((s) => matches.some((m) => s.trim().includes(m))) ? {} : null) }) as unknown as Element

describe("isOwn", () => {
  it("keeps a panel's parts its own", () => {
    expect(isOwn(el("[data-floatprompt]"))).toBe(true)
  })
  it("leaves a pickable panel's parts to the page", () => {
    expect(isOwn(el("[data-floatprompt]", "[data-floatprompt-pickable]"))).toBe(false)
  })
  it("leaves the page's elements to the page", () => {
    expect(isOwn(el())).toBe(false)
  })
})
