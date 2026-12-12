// A page's own styles never reach the panel (floatprompt.css, "The page's own styles never reach the panel's structure").
// The same panel is drawn on a plain page and on one with aggressive global element CSS (such as `section + section`
// margins), verifying every part lands in the exact same position.

import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expect, test, type Page } from "@playwright/test"
import { withLocal } from "./local.ts"

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const DECLARATION = JSON.parse(readFileSync(at("../fixtures/lab/every-1-a-full-panel.json"), "utf8")) as Record<string, unknown>
const HOSTILE = `
  body { text-align: center; letter-spacing: .1em; text-transform: uppercase; font: 20px/2 Georgia, serif; }
  section + section { margin-top: 96px; }
  section, div, span, p, label, a, i, small { margin: 10px; padding: 6px; border: 2px solid red; background: yellow; }
  a { color: red; text-decoration: underline; }
  h1, h2, h3, p { font-size: 30px; }
`

async function layout(page: Page, hostile: boolean) {
  return page.evaluate(
    ({ declaration, hostile, css }) => {
      for (const old of document.querySelectorAll("[data-floatprompt]")) old.remove()
      document.getElementById("hostile")?.remove()
      if (hostile) document.head.append(Object.assign(document.createElement("style"), { id: "hostile", textContent: css }))
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => { element: HTMLElement; destroy: () => void } } }
      const panel = w.FloatPrompt.floatPrompt("styles", declaration, { theme: "dark" })
      const root = panel.element.getBoundingClientRect()
      const parts = [...panel.element.querySelectorAll<HTMLElement>(".floatprompt-band, .floatprompt-row, .floatprompt-label, .floatprompt-field")].map((el) => {
        const b = el.getBoundingClientRect()
        const cs = getComputedStyle(el)
        return [Math.round(b.x - root.x), Math.round(b.y - root.y), Math.round(b.width), Math.round(b.height), cs.textAlign, cs.textTransform, cs.letterSpacing].join(" ")
      })
      panel.destroy()
      return parts
    },
    { declaration: DECLARATION, hostile, css: HOSTILE },
  )
}

test("a page's styles on plain elements never move or restyle the panel", async () => {
  await withLocal(async (open) => {
    const page = await open("/test/browser/page.html")
    await page.setViewportSize({ width: 1000, height: 1400 })
    const plain = await layout(page, false)
    const hostile = await layout(page, true)
    expect(plain.length).toBeGreaterThan(20)
    expect(hostile).toEqual(plain)
  })
})
