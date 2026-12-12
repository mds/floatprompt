// Browser tests for automatic multi-panel aggregation and the spring/easing curve control.

import { expect, test } from "@playwright/test"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import { createServer } from "node:http"
import { readFileSync } from "node:fs"

const dir = dirname(fileURLToPath(import.meta.url))
const rootDir = join(dir, "..", "..")

const HARNESS = `<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0; padding: 32px; background: #141414; color: #fff; font-family: system-ui, sans-serif; }
.card { width: 120px; height: 80px; border-radius: 12px; transition-property: transform; transition-timing-function: ease; }
</style></head><body><div class="card">Card</div><script src="/dist/floatprompt.global.js" data-floatprompt-always></script></body></html>`

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  const server = createServer((req, res) => {
    if (req.url === "/dist/floatprompt.global.js") {
      res.writeHead(200, { "content-type": "application/javascript" })
      res.end(readFileSync(join(rootDir, "dist/floatprompt.global.js")))
      return
    }
    res.writeHead(200, { "content-type": "text/html" })
    res.end(HARNESS)
  })
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r))
  const addr = server.address() as { port: number }
  try {
    await fn(`http://127.0.0.1:${addr.port}`)
  } finally {
    await new Promise<void>((r) => server.close(() => r()))
  }
}

test("automatic multi-panel aggregation shares one chrome, isolates colliding ids, preserves edits, and unmounts cleanly", async ({ page }) => {
  await withServer(async (url) => {
    await page.goto(url)
    const out = await page.evaluate(async () => {
      const FP = (window as unknown as {
        FloatPrompt: {
          floatPrompt: (
            name: string,
            decl: Record<string, unknown>,
            opts?: Record<string, unknown>,
          ) => {
            values: Record<string, unknown>
            setValue: (id: string, value: unknown) => boolean
            resetValues: () => void
            subscribe: (fn: (c: { id: string; value: unknown }) => void) => () => void
            floatData: () => { values: Array<{ id: string; page: unknown; changed: boolean }> }
            destroy: () => void
          }
        }
      }).FloatPrompt

      const heroEvents: Array<{ id: string; value: unknown }> = []
      const cardEvents: Array<{ id: string; value: unknown }> = []
      const actionLog: string[] = []

      const hero = FP.floatPrompt(
        "Hero",
        {
          panel: "Hero",
          header: true,
          controls: {
            radius: [12, 0, 48],
            replay: { type: "action", label: "Replay hero" },
          },
        },
        { theme: "dark", floatprompt: false, onAction: (id: string) => actionLog.push(`hero:${id}`) },
      )
      hero.subscribe((c) => heroEvents.push({ id: c.id, value: c.value }))
      hero.setValue("radius", 20)

      // Mount a second floating panel with a colliding `radius` id!
      const card = FP.floatPrompt(
        "Card",
        {
          panel: "Card",
          header: true,
          controls: {
            radius: [8, 0, 32],
            gap: [16, 0, 48],
            seed: { type: "action", label: "Seed card" },
          },
        },
        { theme: "dark", floatprompt: false, onAction: (id: string) => actionLog.push(`card:${id}`) },
      )
      card.subscribe((c) => cardEvents.push({ id: c.id, value: c.value }))

      const sharedCount = document.querySelectorAll("floatprompt-move").length
      const heroKeptAfterSecondMount = hero.values.radius
      const cardInitialRadius = card.values.radius

      // Update Card's colliding `radius` without touching Hero's `radius`.
      card.setValue("radius", 24)
      const heroAfterCardEdit = hero.values.radius
      const cardAfterCardEdit = card.values.radius

      // Click each action button in the shared panel after UI SDK upgrades and verify routing to the owning callback.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const buttons = [...document.querySelectorAll<HTMLButtonElement>(".floatprompt-button")]
      for (const b of buttons) b.click()

      const combinedChanged = hero.floatData().values.filter((v) => v.changed).length

      // Standalone panel stays separate when opted out.
      const solo = FP.floatPrompt("Solo", { panel: "Solo", header: true, controls: { pad: [8, 0, 32] } }, { standalone: true, floatprompt: false })
      const withSoloCount = document.querySelectorAll("floatprompt-move").length
      solo.destroy()

      // Destroying Card shrinks back to Hero while preserving Hero's live value.
      card.destroy()
      const afterCardDestroyCount = document.querySelectorAll("floatprompt-move").length
      const heroAfterCardDestroy = hero.values.radius

      // Destroying Hero removes the shared panel completely.
      hero.destroy()
      const afterAllDestroyCount = document.querySelectorAll("floatprompt-move").length

      return {
        sharedCount,
        heroKeptAfterSecondMount,
        cardInitialRadius,
        heroAfterCardEdit,
        cardAfterCardEdit,
        heroEvents,
        cardEvents,
        actionLog,
        combinedChanged,
        withSoloCount,
        afterCardDestroyCount,
        heroAfterCardDestroy,
        afterAllDestroyCount,
      }
    })

    expect(out.sharedCount).toBe(1)
    expect(out.heroKeptAfterSecondMount).toBe(20)
    expect(out.cardInitialRadius).toBe(8)
    expect(out.heroAfterCardEdit).toBe(20)
    expect(out.cardAfterCardEdit).toBe(24)
    expect(out.heroEvents.every((e) => e.id === "radius")).toBe(true)
    expect(out.cardEvents).toEqual([{ id: "radius", value: 24 }])
    expect(out.actionLog).toEqual(["hero:replay", "card:seed"])
    expect(out.combinedChanged).toBe(2)
    expect(out.withSoloCount).toBe(2)
    expect(out.afterCardDestroyCount).toBe(1)
    expect(out.heroAfterCardDestroy).toBe(20)
    expect(out.afterAllDestroyCount).toBe(0)
  })
})

test("spring control expands inline, converts Time/Physics/Cubic modes, writes CSS timing, and resets on dblclick", async ({ page }) => {
  await withServer(async (url) => {
    await page.goto(url)
    const out = await page.evaluate(async () => {
      const FP = (window as unknown as {
        FloatPrompt: {
          floatPrompt: (
            name: string,
            decl: Record<string, unknown>,
            opts?: Record<string, unknown>,
          ) => {
            values: Record<string, unknown>
            floatData: () => { values: Array<{ id: string; page: unknown; css?: string; changed: boolean }> }
            destroy: () => void
          }
        }
      }).FloatPrompt

      const panel = FP.floatPrompt(
        "Motion",
        {
          panel: "Motion",
          header: true,
          groups: [
            {
              label: "Motion",
              open: true,
              controls: {
                spring: {
                  type: "spring",
                  label: "Spring",
                  visualDuration: 0.3,
                  bounce: 0.2,
                  target: ".card",
                  property: "transition-timing-function",
                },
              },
            },
          ],
          foot: { count: 0 },
        },
        { theme: "dark", floatprompt: false },
      )
      await new Promise((r) => requestAnimationFrame(r))

      const trig = document.querySelector<HTMLButtonElement>(".floatprompt-springtrig")!
      const body = document.querySelector<HTMLElement>(".floatprompt-springbody")!
      const initiallyHidden = body.hidden
      const initialRowHeight = Math.round(document.querySelector(".floatprompt-springrow")!.getBoundingClientRect().height)

      // Expand inline editor.
      trig.click()
      const openedVisible = !body.hidden

      // Switch to Physics mode -> preserves spring via closed-form stiffness/damping.
      document.querySelector<HTMLButtonElement>('.floatprompt-springmode[data-mode="physics"]')!.click()
      const physValue = panel.values.spring
      const physCss = (document.querySelector(".card") as HTMLElement).style.transitionTimingFunction

      // Switch to Cubic mode -> exposes handles + 4 coordinate inputs + writes cubic-bezier(...).
      document.querySelector<HTMLButtonElement>('.floatprompt-springmode[data-mode="cubic"]')!.click()
      const cubicValue = panel.values.spring
      const cubicCss = (document.querySelector(".card") as HTMLElement).style.transitionTimingFunction
      const coordCount = document.querySelectorAll(".floatprompt-springcoord").length
      const cubicFloatData = panel.floatData().values.find((v) => v.id === "spring")

      // Edit X1 coordinate input and verify live update.
      const x1 = document.querySelector<HTMLInputElement>(".floatprompt-springcoord")!
      x1.value = "0.4"
      x1.dispatchEvent(new Event("change", { bubbles: true }))
      const editedCurve = (panel.values.spring as { curve: number[] }).curve

      // Double-click graph to reset back to code default.
      document.querySelector(".floatprompt-springsvg")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))
      const resetValue = panel.values.spring

      panel.destroy()
      return {
        initiallyHidden,
        initialRowHeight,
        openedVisible,
        physValue,
        physCss,
        cubicValue,
        cubicCss,
        coordCount,
        cubicFloatDataCss: cubicFloatData?.css,
        editedCurve,
        resetValue,
      }
    })

    expect(out.initiallyHidden).toBe(true)
    expect(out.initialRowHeight).toBe(22)
    expect(out.openedVisible).toBe(true)
    expect(out.physValue).toMatchObject({ type: "spring", mass: 1 })
    expect(out.physCss.startsWith("linear(")).toBe(true)
    expect(out.cubicValue).toEqual({ type: "cubic", duration: 0.3, curve: [0.22, 1, 0.36, 1] })
    expect(out.cubicCss).toBe("cubic-bezier(0.22, 1, 0.36, 1)")
    expect(out.coordCount).toBe(4)
    expect(out.cubicFloatDataCss).toBe("cubic-bezier(0.22, 1, 0.36, 1)")
    expect(out.editedCurve[0]).toBe(0.4)
    expect(out.resetValue).toEqual({ type: "spring", visualDuration: 0.3, bounce: 0.2 })
  })
})

test("runtime auto-healing renders 3-option text tabs as choice and isolates broken controls without bricking the panel", async ({ page }) => {
  await withServer(async (url) => {
    await page.goto(url)
    const out = await page.evaluate(() => {
      const FP = (window as unknown as {
        FloatPrompt: {
          floatPrompt: (
            name: string,
            decl: Record<string, unknown>,
            opts?: Record<string, unknown>,
          ) => {
            values: Record<string, unknown>
            problems: string[]
            setValue: (id: string, value: unknown) => boolean
            destroy: () => void
          }
        }
      }).FloatPrompt

      const brokenDecl = {
        panel: "Heal",
        header: true,
        groups: [
          {
            label: "Font",
            open: true,
            controls: {
              fpScale: { type: "tabs", label: "Scale", options: ["Compact", "Default", "Large"], value: "Default" },
              blur: { type: "slider", label: "Blur", value: 12 },
              bogus: { type: "nonsense", label: "Broken row", value: 1 },
            },
          },
        ],
      }

      let strictThrew = false
      try {
        FP.floatPrompt("strict-check", brokenDecl, { strict: true, floatprompt: false })
      } catch {
        strictThrew = true
      }

      const panel = FP.floatPrompt("heal-demo", brokenDecl, { theme: "dark", floatprompt: false })
      const bricked = (document.body.textContent ?? "").includes("couldn't be drawn")
      const scaleInitial = panel.values.fpScale
      const blurInitial = panel.values.blur
      panel.setValue("fpScale", "Large")
      const scaleAfter = panel.values.fpScale
      const notices = [...document.querySelectorAll(".floatprompt-notice")].map((n) => n.textContent ?? "")
      const problems = [...panel.problems]
      panel.destroy()
      return { strictThrew, bricked, scaleInitial, blurInitial, scaleAfter, notices, problems }
    })

    expect(out.strictThrew).toBe(true)
    expect(out.bricked).toBe(false)
    expect(out.problems).toEqual([])
    expect(out.scaleInitial).toBe("Default")
    expect(out.blurInitial).toBe(12)
    expect(out.scaleAfter).toBe("Large")
    expect(out.notices.some((t) => t.includes('Skipped "Broken row"'))).toBe(true)
  })
})
