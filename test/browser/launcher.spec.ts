// The floating launcher in a real headless browser: the ghost opens and closes the panel through UI SDK's popover;
// closed, it renders as a 28px chip in its corner; it moves between corners by dragging and Alt+Arrow and remembers its corner.
// FloatPrompt's page client does. Every browser is the headless shell, closed in a finally.

import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { chromium, expect, test, type Browser, type Page } from "@playwright/test"
import { emulatePlatform } from "./local.ts"

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const fixture = (file: string) => JSON.parse(readFileSync(at(`../fixtures/lab/${file}`), "utf8")) as Record<string, unknown>
const CONNECTED = fixture("simple-1-connected.json")
const NOT_ANSWERING = fixture("simple-3-not-answering-get-the-app.json")
const KEY = "floatprompt:indicator-corner"
const VIEW = { width: 1000, height: 800 }
const INSET = 16
/** The closed chip's box at the open panel's corner, and its ground: a 28px circle in it, 32px under the pointer. */
const CHIP = 32
const GROUND = 28

type Corner = "tl" | "tr" | "br" | "bl"
interface Box {
  x: number
  y: number
  w: number
  h: number
}
const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
/** The pointer off the closed chip, so it's at rest, not grown under the pointer (header.md, "The ghost"). */
const away = async (page: Page) => {
  await page.mouse.move(VIEW.width * 0.9, VIEW.height * 0.5)
  await page.waitForTimeout(300)
}

/** Opens test/browser/page.html in the headless shell, with or without motion, runs fn, and always closes it. */
async function withPage<T>(fn: (page: Page, errors: string[]) => Promise<T>, { motion = true, theme = "dark" as "dark" | "light" } = {}): Promise<T> {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: VIEW, colorScheme: theme })
    await emulatePlatform(page, "macOS")
    const errors: string[] = []
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text())
    })
    page.on("pageerror", (e) => errors.push(e.message))
    await page.emulateMedia({ reducedMotion: motion ? "no-preference" : "reduce", colorScheme: theme })
    await page.goto(`file://${at("page.html")}`)
    await page.addScriptTag({ path: at("measure.js") })
    return await fn(page, errors)
  } finally {
    await browser?.close()
  }
}

/** Draws a launcher panel, starting in `corner` (stored, as the page client would have left it) or with nothing stored. */
async function draw(page: Page, declaration: unknown, corner?: string, theme = "dark", more: Record<string, unknown> = {}): Promise<void> {
  await page.evaluate(
    async ({ declaration, corner, key, theme, more }) => {
      for (const old of document.querySelectorAll("[data-floatprompt]")) old.remove()
      if (corner) localStorage.setItem(key, corner)
      else localStorage.removeItem(key)
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }; panel?: unknown }
      localStorage.removeItem("floatprompt:launcher-place")
      localStorage.removeItem("floatprompt:open")
      localStorage.removeItem("floatprompt:groups")
      w.panel = w.FloatPrompt.floatPrompt("launcher", declaration, { theme, ...more })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    },
    { declaration, corner, key: KEY, theme, more },
  )
  // Its first show is at once (data-instant); every move after that is what a person sees.
  await page.waitForFunction(() => !document.querySelector("[data-instant]"))
}

/** Where everything is: the launcher, the chip, the ghost button, the ghost's svg, the panel and the dot. */
async function where(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { panel: { element: HTMLElement; launcher: HTMLElement; open: boolean; corner: string } }
    const L = w.panel.launcher
    const r = (el: Element | null | undefined) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      return { x: b.x, y: b.y, w: b.width, h: b.height }
    }
    const ghost = L.querySelector<HTMLElement>(".floatprompt-ghost")
    const chip = L.querySelector<HTMLElement>(".floatprompt-chip")
    const dot = L.querySelector<HTMLElement>(".floatprompt-chipdot")
    return {
      // The window corner its ghost is in (the panel never turns: its ghost stays at its top left).
      corner: w.panel.corner,
      // How far it's carried from the top-left inset.
      translate: getComputedStyle(L).translate,
      open: w.panel.open,
      expanded: ghost?.getAttribute("aria-expanded"),
      hidden: w.panel.element.hidden,
      stored: localStorage.getItem("floatprompt:indicator-corner"),
      chip: r(chip),
      // Its ground: the circle drawn inside the chip's box (header.md, "The ghost").
      ground: (() => {
        const b = r(chip)
        const g = chip && getComputedStyle(chip, "::before")
        return b && g && { x: b.x + (parseFloat(g.left) || 0), y: b.y + (parseFloat(g.top) || 0), w: parseFloat(g.width) || 0, h: parseFloat(g.height) || 0 }
      })(),
      chipGround: chip ? getComputedStyle(chip, "::before").backgroundColor : "",
      ghost: r(ghost),
      svg: r(L.querySelector(".floatprompt-ghostmark svg")),
      surface: r(w.panel.element.querySelector(".floatprompt-surface")),
      dot: r(dot),
      dotShown: dot ? Number(getComputedStyle(dot).opacity) : 0,
      focused: document.activeElement === ghost,
      running: document.getAnimations().filter((a) => a.playState === "running").length,
    }
  })
}

/** Whether the box that moves (closed, the chip; open, the whole panel) sits in a window corner, 16px in. */
const inCorner = (page: Page, corner: Corner) =>
  page.evaluate(
    ({ corner, inset }) => {
      const el = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
      const b = (el.hasAttribute("data-collapsed") ? (el.querySelector(".floatprompt-chip") as HTMLElement) : el).getBoundingClientRect()
      const x = corner.endsWith("l") ? b.left - inset : innerWidth - inset - b.right
      const y = corner.startsWith("t") ? b.top - inset : innerHeight - inset - b.bottom
      return Math.abs(x) < 0.5 && Math.abs(y) < 0.5
    },
    { corner, inset: INSET },
  )

/** The chip's box in a corner of the viewport, 16px in (the page client's INSET). */
const chipAt = (corner: Corner): Box => ({
  x: corner.endsWith("l") ? INSET : VIEW.width - INSET - CHIP,
  y: corner.startsWith("t") ? INSET : VIEW.height - INSET - CHIP,
  w: CHIP,
  h: CHIP,
})
const WORDS: Record<Corner, string> = { tl: "top-left", tr: "top-right", br: "bottom-right", bl: "bottom-left" }

const settle = (page: Page) => page.waitForFunction(() => !document.querySelector("[data-settling]") && document.getAnimations().every((a) => a.playState !== "running"))

test("the ghost opens and closes it through UI SDK's popover: aria-expanded, closing 160ms, opening 220ms, UI SDK waits for the clip", async () => {
  await withPage(async (page, errors) => {
    await draw(page, CONNECTED, "top-left")
    const timing = await page.evaluate(async () => {
      const w = window as unknown as { panel: { launcher: HTMLElement; element: HTMLElement } }
      const root = w.panel.element
      const popover = w.panel.launcher.querySelector("floatprompt-popover") as HTMLElement
      const ghost = w.panel.launcher.querySelector<HTMLButtonElement>(".floatprompt-ghost")
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      // The clip is the panel root's own transition: how long it runs, when it finishes, and when UI SDK says it's done.
      const run = async () => {
        const done = new Promise<{ at: number; hidden: boolean }>((r) =>
          popover.addEventListener("openchangecomplete", () => r({ at: performance.now(), hidden: root.hidden === true }), { once: true }),
        )
        ghost?.click()
        const expanded = ghost?.getAttribute("aria-expanded")
        const find = () => root.getAnimations().find((a) => (a as CSSTransition).transitionProperty === "clip-path")
        // A close starts its clip at once; an open starts it after UI SDK's first frame at the chip.
        let clip = find()
        await frames()
        clip ??= find()
        // Under load a clip can be replaced by the one that follows it (its finished rejects as aborted): the one that
        // replaced it is the one to wait for.
        const finished = clip?.finished.then(
          () => performance.now(),
          () => find()?.finished.then(() => performance.now()),
        )
        const shownMeanwhile = !root.hidden
        const duration = getComputedStyle(root).transitionDuration
        const ghostDuration = getComputedStyle(ghost as HTMLElement).transitionDuration
        const curve = getComputedStyle(root).transitionTimingFunction
        const complete = await done
        const clipEnded = await finished
        return {
          expanded,
          shownMeanwhile,
          duration,
          ghostDuration,
          curve,
          clipMs: Number(clip?.effect?.getTiming().duration ?? 0),
          completeAfterClip: clipEnded !== undefined && complete.at >= clipEnded - 5,
          hiddenAtComplete: complete.hidden,
        }
      }
      const start = ghost?.getAttribute("aria-expanded")
      const close = await run()
      const open = await run()
      return { start, close, open }
    })
    console.log(`launcher timing: ${JSON.stringify(timing)}`)
    expect(timing.start).toBe("true")
    expect(timing.close.expanded).toBe("false")
    expect(timing.close.shownMeanwhile, "UI SDK keeps the panel shown while its clip runs").toBe(true)
    expect(timing.close.duration).toBe("0.16s")
    expect(timing.close.ghostDuration).toContain("0.16s")
    expect(timing.close.clipMs, "the close is the clip, 160ms").toBe(160)
    expect(timing.close.completeAfterClip, "UI SDK waits for the clip").toBe(true)
    expect(timing.close.hiddenAtComplete, "then hides the panel").toBe(true)
    expect(timing.open.expanded).toBe("true")
    expect(timing.open.duration).toBe("0.22s")
    expect(timing.open.ghostDuration).toContain("0.22s")
    expect(timing.open.clipMs, "the open is the clip, 220ms").toBe(220)
    expect(timing.open.completeAfterClip).toBe(true)
    expect(timing.open.hiddenAtComplete).toBe(false)
    for (const t of [timing.close, timing.open]) expect(t.curve).toBe("cubic-bezier(0.23, 1, 0.32, 1)")
    // The controller goes through the same popover.
    await page.evaluate(() => (window as unknown as { panel: { setOpen: (o: boolean) => void } }).panel.setOpen(false))
    await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "false")
    await page.evaluate(() => (window as unknown as { panel: { setOpen: (o: boolean) => void } }).panel.setOpen(true))
    await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "true")
    expect(errors).toEqual([])
  })
})

test("nothing but the ghost closes it: not Escape, not an outside click, not Tab out of it", async () => {
  await withPage(async (page) => {
    await page.evaluate(() => {
      const before = document.createElement("button")
      before.id = "page-button"
      before.textContent = "A page button"
      document.body.prepend(before)
    })
    await draw(page, CONNECTED, "top-right")
    const open = async () => (await where(page)).expanded === "true" && !(await where(page)).hidden
    // Escape with focus in the panel, and on the ghost.
    await page.locator(".floatprompt-mode").first().focus()
    await page.keyboard.press("Escape")
    await page.waitForTimeout(250)
    expect(await open(), "Escape inside").toBe(true)
    await page.locator(".floatprompt-ghost").focus()
    await page.keyboard.press("Escape")
    await page.waitForTimeout(250)
    expect(await open(), "Escape on the ghost").toBe(true)
    // An outside click, on the page and on a page button.
    await page.mouse.click(300, 500)
    await page.waitForTimeout(250)
    expect(await open(), "outside click").toBe(true)
    await page.locator("#page-button").click()
    await page.waitForTimeout(250)
    expect(await open(), "click on a page button").toBe(true)
    // Tab out: focus goes past the panel's last control and leaves it.
    await page.locator(".floatprompt-ghost").focus()
    let left = false
    for (let i = 0; i < 30 && !left; i++) {
      await page.keyboard.press("Tab")
      left = await page.evaluate(() => {
        const w = window as unknown as { panel: { launcher: HTMLElement } }
        return !w.panel.launcher.contains(document.activeElement)
      })
    }
    expect(left, "focus left the panel").toBe(true)
    await page.waitForTimeout(250)
    expect(await open(), "Tab out").toBe(true)
    // The ghost still closes it.
    await page.locator(".floatprompt-ghost").click()
    await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "false")
  })
})

test("closed, it's the 28px chip at the panel's top left, the ghost in its middle, and no dot", async () => {
  await withPage(
    async (page) => {
      const results: Record<string, unknown> = {}
      for (const corner of ["tl"] as Corner[]) {
        await draw(page, CONNECTED, WORDS[corner])
        await page.locator(".floatprompt-ghost").click()
        await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "false")
        await away(page)
        const w = await where(page)
        const want = chipAt(corner)
        const ghost = center(w.ghost as Box)
        const svg = w.svg as Box
        // From the chip's own corner: its middle is 14px in from both of the corner's edges.
        const fromEdgeX = corner.endsWith("l") ? ghost.x - want.x : want.x + CHIP - ghost.x
        const fromEdgeY = corner.startsWith("t") ? ghost.y - want.y : want.y + CHIP - ghost.y
        results[corner] = { chip: w.chip, fromEdgeX, fromEdgeY, svg: [svg.w, svg.h] }
        expect(w.hidden, `${corner}: the panel is hidden`).toBe(true)
        for (const k of ["x", "y", "w", "h"] as const) expect((w.chip as Box)[k], `${corner}: chip ${k}`).toBeCloseTo(want[k], 1)
        expect(fromEdgeX, `${corner}: ghost from its corner's side`).toBeCloseTo(CHIP / 2, 1)
        expect(fromEdgeY, `${corner}: ghost from its corner's edge`).toBeCloseTo(CHIP / 2, 1)
        // At rest its ground is 28px, centered in the box, around the ghost.
        const ground = w.ground as Box
        expect([ground.w, ground.h, ground.x - want.x, ground.y - want.y], `${corner}: the ground at rest`).toEqual([GROUND, GROUND, 2, 2])
        expect(w.chipGround, `${corner}: the chip draws its own ground`).not.toBe("rgba(0, 0, 0, 0)")
        // No dot on the ghost: connection state is reflected by the ghost itself (still or animated).
        expect(w.dot, `${corner}: no dot, connected`).toBeNull()
        expect(svg.w).toBeCloseTo(15, 1)
        expect(svg.h).toBeCloseTo(15, 1)
      }
      console.log(`chip: ${JSON.stringify(results)}`)
      // Not answering: no dot either.
      await draw(page, NOT_ANSWERING, "bottom-left")
      await page.locator(".floatprompt-ghost").click()
      await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "false")
      expect((await where(page)).dot).toBeNull()
    },
    { motion: false },
  )
})

test("the ghost slides from its place in the header to the chip's middle at the same size", async () => {
  await withPage(async (page) => {
    const results: Record<string, unknown> = {}
    for (const corner of ["tl"] as Corner[]) {
      await draw(page, CONNECTED, WORDS[corner])
      const open = await where(page)
      const spot = await page.evaluate(() => {
        const b = (window as unknown as { panel: { element: HTMLElement } }).panel.element.querySelector(".floatprompt-ghostspot")?.getBoundingClientRect()
        return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null
      })
      // A tenth into the close's slide (held there through the Animation API, so the frame rate can't decide; the curve
      // is past half its travel by then), the ghost is between its two places and keeps its size.
      const half = await page.evaluate(() => {
        const g = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher.querySelector<HTMLElement>(".floatprompt-ghost")
        g?.click()
        const slide = g?.getAnimations().find((a) => (a as CSSTransition).transitionProperty === "transform")
        if (!slide) return null
        slide.pause()
        slide.currentTime = Number(slide.effect?.getTiming().duration ?? 0) / 10
        return Number(slide.effect?.getTiming().duration ?? 0)
      })
      const mid = await where(page)
      await page.evaluate(() =>
        (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
          .querySelector<HTMLElement>(".floatprompt-ghost")
          ?.getAnimations()
          .forEach((a) => a.play()),
      )
      expect(half, `${corner}: the close slides the ghost for 160ms`).toBe(160)
      await settle(page)
      const closed = await where(page)
      const a = center(open.ghost as Box)
      const b = center(closed.ghost as Box)
      const m = center(mid.ghost as Box)
      const s = center(spot as Box)
      results[corner] = { open: a, spot: s, closed: b, mid: m, sizes: [open.svg?.w, mid.svg?.w, closed.svg?.w] }
      expect(a.x, `${corner}: open, on its place in the header`).toBeCloseTo(s.x, 1)
      expect(a.y, `${corner}: open, on its place in the header`).toBeCloseTo(s.y, 1)
      const chip = center(chipAt(corner))
      expect(b.x, `${corner}: closed, the chip's middle`).toBeCloseTo(chip.x, 1)
      expect(b.y, `${corner}: closed, the chip's middle`).toBeCloseTo(chip.y, 1)
      // Strictly between: it slides, it doesn't jump.
      const between = (v: number, p: number, q: number) => v > Math.min(p, q) + 0.5 && v < Math.max(p, q) - 0.5
      expect(between(m.x, a.x, b.x) && between(m.y, a.y, b.y), `${corner}: a tenth in, between the two`).toBe(true)
      for (const size of [open.svg, mid.svg, closed.svg]) {
        expect(size?.w, `${corner}: the ghost never scales`).toBeCloseTo(15, 1)
        expect(size?.h).toBeCloseTo(15, 1)
      }
    }
    console.log(`slide: ${JSON.stringify(results)}`)
  })
})

test("a press that doesn't pass the drag threshold is a click: it opens and closes, and is never dragged", async () => {
  await withPage(async (page) => {
    await draw(page, CONNECTED, "bottom-right")
    const before = await where(page)
    for (const expanded of ["false", "true"]) {
      const g = center((await where(page)).ghost as Box)
      await page.mouse.move(g.x, g.y)
      await page.mouse.down()
      await page.mouse.move(g.x + 2, g.y + 2, { steps: 2 })
      await page.mouse.up()
      await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", expanded)
      await settle(page)
      const w = await where(page)
      expect(w.corner).toBe("br")
      if (expanded === "false") {
        // In the corner, it closes into the corner with the chip on the viewport inset.
        const chip = w.chip as Box
        expect(VIEW.width - INSET - (chip.x + chip.w)).toBeCloseTo(0, 0)
        expect(VIEW.height - INSET - (chip.y + chip.h)).toBeCloseTo(0, 0)
      } else expect(w.translate, "open again, it's where it was").toBe(before.translate)
    }
    expect((await where(page)).stored, "nothing new stored").toBe("bottom-right")
  })
})

test("Escape during a drag puts it back where it was, open or closed as it was", async () => {
  await withPage(async (page) => {
    await draw(page, CONNECTED, "top-left")
    const before = await where(page)
    const g = center(before.ghost as Box)
    await page.mouse.move(g.x, g.y)
    await page.mouse.down()
    await page.mouse.move(VIEW.width * 0.8, VIEW.height * 0.8, { steps: 12 })
    await page.keyboard.press("Escape")
    await page.mouse.up()
    await settle(page)
    const w = await where(page)
    expect(w.corner).toBe("tl")
    expect(w.stored).toBe("top-left")
    expect(w.expanded).toBe("true")
    expect(w.translate, "back where it was").toBe(before.translate)
  })
})

test("Alt and an arrow key on the focused ghost moves it to the corner that way, and focus stays on the ghost", async () => {
  await withPage(async (page) => {
    await draw(page, CONNECTED)
    await page.locator(".floatprompt-ghost").focus()
    const steps: Array<[string, Corner]> = [
      ["Alt+ArrowUp", "tl"],
      ["Alt+ArrowRight", "tr"],
      ["Alt+ArrowDown", "br"],
      ["Alt+ArrowLeft", "bl"],
      ["Alt+ArrowLeft", "bl"],
    ]
    for (const [key, corner] of steps) {
      await page.keyboard.press(key)
      await settle(page)
      const w = await where(page)
      expect(w.corner, key).toBe(corner)
      expect(w.stored).toBe(WORDS[corner])
      expect(w.focused, `${key}: focus stays on the ghost`).toBe(true)
      expect(w.expanded, `${key}: open still`).toBe("true")
      expect(await inCorner(page, corner), `${key}: in the ${corner} corner`).toBe(true)
    }
    // Each move is said aloud through UI SDK's announcer (its live region), not left silent.
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll("[aria-live]")].map((r) => r.textContent ?? "").join(" "))).toContain("FloatPrompt moved to the bottom left corner")
    // An arrow alone does nothing to the corner.
    await page.keyboard.press("ArrowUp")
    expect((await where(page)).corner).toBe("bl")
    // The controller moves it the same way.
    const moved = await page.evaluate(() => {
      const w = window as unknown as { panel: { setCorner: (c: string) => boolean; corner: string } }
      return [w.panel.setCorner("tr"), w.panel.corner, w.panel.setCorner("tr"), w.panel.setCorner("middle")]
    })
    expect(moved).toEqual([true, "tr", false, false])
    await settle(page)
    expect(await inCorner(page, "tr")).toBe(true)
  })
})

test("reduced motion snaps: opening, closing and settling run no transitions", async () => {
  await withPage(
    async (page) => {
      await draw(page, CONNECTED, "top-left")
      await page.locator(".floatprompt-ghost").click()
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      const closed = await where(page)
      expect(closed.running, "closing").toBe(0)
      expect(closed.hidden, "hidden at once").toBe(true)
      await page.locator(".floatprompt-ghost").click()
      const opened = await where(page)
      expect(opened.running, "opening").toBe(0)
      const g = center(opened.ghost as Box)
      await page.mouse.move(g.x, g.y)
      await page.mouse.down()
      // Drag into the bottom-right corner snap zone without pushing 40px past the wall (which docks).
      await page.mouse.move(VIEW.width - INSET - 240, VIEW.height - INSET - 160, { steps: 8 })
      await page.mouse.up()
      const settled = await where(page)
      expect(settled.running, "settling").toBe(0)
      expect(settled.corner).toBe("br")
      expect(await inCorner(page, "br")).toBe(true)
      await page.keyboard.press("Alt+ArrowUp")
      expect((await where(page)).running, "a keyboard move").toBe(0)
    },
    { motion: false },
  )
})

test("the real ghost: an svg drawn by ghost-live in the header and the chip, 15 by 15, in the ghost color", async () => {
  for (const theme of ["dark", "light"] as const) {
    await withPage(
      async (page, errors) => {
        await draw(page, CONNECTED, "top-left", theme)
        const read = () =>
          page.evaluate(() => {
            const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
            const svg = L.querySelector(".floatprompt-ghostmark .ghost-live svg")
            const body = svg?.querySelector("path.gb")
            const b = svg?.getBoundingClientRect()
            const probe = document.createElement("i")
            probe.style.color = "var(--fp-ghost)"
            L.append(probe)
            const ghostColor = getComputedStyle(probe).color
            probe.remove()
            return {
              svgs: L.querySelectorAll(".floatprompt-ghostmark svg").length,
              drawn: Boolean(body?.getAttribute("d")?.startsWith("M12 3.5")),
              mask: svg?.querySelector("mask")?.id ?? "",
              box: { w: b?.width ?? 0, h: b?.height ?? 0 },
              fill: body ? getComputedStyle(body).fill : "",
              ghostColor,
            }
          })
        const open = await read()
        await page.locator(".floatprompt-ghost").click()
        await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "false")
        await page.mouse.move(VIEW.width / 2, VIEW.height / 2)
        // The ghost's color eases back from its hover color once the pointer leaves: read it where it rests.
        await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))))
        const closed = await read()
        console.log(`ghost ${theme}: open ${JSON.stringify(open)}, closed ${JSON.stringify(closed)}`)
        for (const g of [open, closed]) {
          expect(g.svgs).toBe(1)
          expect(g.drawn, "ghost-live's own body path").toBe(true)
          expect(g.mask).toMatch(/^gl-floatprompt-\d+$/)
          expect(g.box.w).toBeCloseTo(15, 1)
          expect(g.box.h).toBeCloseTo(15, 1)
          expect(g.fill, "colored by --fp-ghost").toBe(g.ghostColor)
        }
        expect(errors).toEqual([])
      },
      { theme },
    )
  }
})

test("loaded twice, it still draws one ghost per spot, registers each part once, and stops its ghost when destroyed", async () => {
  await withPage(async (page, errors) => {
    // The second copy is the browser build again, told to draw without ?float like the test page's own tag.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const script = document.createElement("script")
          script.src = "../../dist/floatprompt.global.js"
          script.setAttribute("data-floatprompt-always", "")
          script.onload = () => resolve()
          script.onerror = () => reject(new Error("The second copy didn't load."))
          document.body.append(script)
        }),
    )
    await draw(page, CONNECTED, "top-left")
    const result = await page.evaluate(async () => {
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { launcher: HTMLElement; destroy: () => void } }; panel: { launcher: HTMLElement; destroy: () => void } }
      const second = w.FloatPrompt.floatPrompt("second", { header: true, status: "connected" }, { standalone: true })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const ids = [...document.querySelectorAll(".ghost-live mask")].map((m) => m.id)
      const counts = [w.panel.launcher, second.launcher].map((l) => l.querySelectorAll(".floatprompt-ghostmark svg").length)
      const frames = (n: number) => new Promise<void>((r) => {
        const step = (k: number) => (k ? requestAnimationFrame(() => step(k - 1)) : r())
        step(n)
      })
      // The ghost holds still while FloatPrompt only answers, moves every frame while it records (ghost.ts),
      // eases gently back to rest without replacing its SVG when recording ends, and stops immediately on destroy.
      const still0 = w.panel.launcher.querySelector(".ghost-live path.gb")?.getAttribute("d")
      await frames(3)
      const still = w.panel.launcher.querySelector(".ghost-live path.gb")?.getAttribute("d") === still0
      const setStatus = (s: string) => (w.panel as unknown as { setStatus: (s: string) => void }).setStatus(s)
      setStatus("recording")
      const body = w.panel.launcher.querySelector(".ghost-live path.gb")
      const d0 = body?.getAttribute("d")
      await frames(10)
      const moving = still && body?.getAttribute("d") !== d0
      setStatus("connected")
      const sameNode = w.panel.launcher.querySelector(".ghost-live path.gb") === body
      const dStop0 = body?.getAttribute("d")
      await frames(4)
      const easingOut = sameNode && body?.getAttribute("d") !== dStop0 && body?.getAttribute("d") !== still0
      setStatus("recording")
      await frames(3)
      second.destroy()
      w.panel.destroy()
      // Destroy cancels rAF immediately; nothing draws after it.
      await frames(2)
      const d1 = body?.getAttribute("d")
      await frames(5)
      const stopped = body?.getAttribute("d") === d1
      const gone = document.querySelectorAll("floatprompt-move").length
      return { ids, counts, gone, unique: new Set(ids).size === ids.length, moving, easingOut, stopped, defined: Boolean(customElements.get("floatprompt-move")) }
    })
    console.log(`twice: ${JSON.stringify(result)}`)
    expect(result.counts).toEqual([1, 1])
    expect(result.unique).toBe(true)
    expect(result.gone).toBe(0)
    expect(result.moving, "the ghost moves").toBe(true)
    expect(result.easingOut, "stopping recording eases the ghost gently down instead of snapping").toBe(true)
    expect(result.stopped, "and stops when its panel goes").toBe(true)
    expect(result.defined).toBe(true)
    expect(errors, "no part registered twice").toEqual([])
  })
})

test("UI SDK's agent bridge sees the launcher, named: an agent can move it and open or close it", async () => {
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: VIEW })
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    await page.goto(`file://${at("agent-page.html")}`)
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
    const result = await page.evaluate(async (declaration) => {
      const w = window as unknown as {
        FloatPrompt: { floatPrompt: (n: string, d: unknown, o?: unknown) => { corner: string; open: boolean } }
        createAgent: () => { snapshot: () => Array<{ component: string; label?: string; actions: string[] }>; act: (a: unknown) => Promise<{ ok: boolean }> }
      }
      localStorage.removeItem("floatprompt:indicator-corner")
      const agent = w.createAgent()
      const panel = w.FloatPrompt.floatPrompt("agent", declaration)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const snapshot = agent.snapshot().map((c) => ({ component: c.component, label: c.label, actions: c.actions }))
      const moved = await agent.act({ steps: [{ ref: "FloatPrompt", action: "setCorner", args: ["tr"] }] })
      const closed = await agent.act({ steps: [{ ref: "FloatPrompt: Connected", action: "setOpen", args: [false] }] })
      return { snapshot, moved: moved.ok, closed: closed.ok, corner: panel.corner, open: panel.open, stored: localStorage.getItem("floatprompt:indicator-corner") }
    }, CONNECTED)
    console.log(`agent launcher: ${JSON.stringify(result)}`)
    // The snapshot lists closed sections as one summary entry, which is no component.
    expect(result.snapshot.filter((c) => !c.label && c.component !== "closed")).toEqual([])
    expect(result.snapshot).toContainEqual({ component: "floatprompt-move", label: "FloatPrompt", actions: ["setCorner"] })
    expect(result.snapshot.some((c) => c.component === "popover" && c.label === "FloatPrompt: Connected")).toBe(true)
    expect(result).toMatchObject({ moved: true, closed: true, corner: "tr", open: false, stored: "top-right" })
    expect(errors).toEqual([])
  } finally {
    await browser?.close()
  }
})

// Free mode (default): ghost stays top-left, whole header is draggable, and corners snap within the outermost 1/8 zone.
const FREE = {}

async function dragFrom(page: Page, at: { x: number; y: number }, to: { x: number; y: number }, between?: (page: Page) => Promise<void>, steps = 12) {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await between?.(page)
  // Held still a moment before letting go, as a person placing it does: a release while moving fast is a throw.
  await page.waitForTimeout(150)
  await page.mouse.up()
  await settle(page)
}
const dragGhost = async (page: Page, to: { x: number; y: number }, between?: (page: Page) => Promise<void>) =>
  dragFrom(page, center((await where(page)).ghost as Box), to, between)

const launcherBox = (page: Page) =>
  page.evaluate(() => {
    // Closed, the launcher is its chip; open, the whole panel.
    const el = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
    const b = (el.hasAttribute("data-collapsed") ? (el.querySelector(".floatprompt-chip") as HTMLElement) : el).getBoundingClientRect()
    return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }
  })

test("free: the whole header drags it, and it never turns: its ghost stays at its top left", async () => {
  await withPage(async (page, errors) => {
    await draw(page, CONNECTED, undefined, "dark", FREE)
    const before = await launcherBox(page)
    // Press on the header's empty middle, not the ghost.
    const header = await page.evaluate(() => {
      const b = document.querySelector(".floatprompt-header")!.getBoundingClientRect()
      return { x: b.left + b.width * 0.45, y: b.top + b.height / 2 }
    })
    const room = VIEW.height - INSET - before.bottom
    await dragFrom(page, header, { x: header.x + 500, y: header.y + 120 })
    await page.waitForTimeout(500)
    const after = await launcherBox(page)
    expect(after.left - before.left).toBeCloseTo(500, 0)
    // As far down as it fits: its foot stays inside the window (a panel with room to scroll gets shorter, below).
    expect(after.top - before.top).toBeGreaterThanOrEqual(Math.min(120, room) - 1)
    expect(after.bottom).toBeLessThanOrEqual(VIEW.height - INSET + 0.5)
    const w = await where(page)
    const ghost = center(w.ghost as Box)
    expect(ghost.x - after.left).toBeLessThan(40)
    expect(ghost.y - after.top).toBeLessThan(40)
    // The page client keeps the window corner its ghost is in.
    expect(w.stored).toBe(`${ghost.y < VIEW.height / 2 ? "top" : "bottom"}-${ghost.x < VIEW.width / 2 ? "left" : "right"}`)
    expect(errors).toEqual([])
  })
})

test("under the pointer the closed ghost goes to its open spot in a 36px circle, so opening and closing never move it", async () => {
  await withPage(async (page) => {
    for (const corner of ["tl", "br"] as Corner[]) {
      await draw(page, CONNECTED, WORDS[corner])
      // Where the ghost sits open: its spot in the header.
      const open = center((await where(page)).ghost as Box)
      await page.locator(".floatprompt-ghost").click()
      await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "false")
      await away(page)
      const rest = await where(page)
      // Hovered: the ghost shifts to its open header spot and its ground expands into a 36px circle around it.
      await page.locator(".floatprompt-ghost").hover()
      await page.waitForTimeout(500)
      const w = await where(page)
      expect(w.chip, `${corner}: the box stays`).toEqual(rest.chip)
      const g = center(w.ghost as Box)
      if (corner === "tl") expect(g, `${corner}: at its open spot`).toEqual(open)
      const ground = w.ground as Box
      expect([ground.w, ground.h], `${corner}: a 36px circle`).toEqual([36, 36])
      expect(center(ground), `${corner}: around the ghost`).toEqual(g)
      // Only at the top left does the open panel's ghost sit where the chip is; elsewhere the pointer stays behind.
      if (corner !== "tl") continue
      // Opening and closing with the pointer on it keeps the ghost completely still; closed, its ground stays the hovered circle.
      const track = (ms: number) =>
        page.evaluate(
          (ms) =>
            new Promise<{ at: string[]; sizes: number[] }>((done) => {
              const launcher = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
              const at: string[] = []
              const sizes: number[] = []
              const t0 = performance.now()
              const tick = () => {
                const m = launcher.querySelector(".floatprompt-ghost")!.getBoundingClientRect()
                at.push(`${Math.round(m.x + m.width / 2)},${Math.round(m.y + m.height / 2)}`)
                if (launcher.hasAttribute("data-chip")) sizes.push(parseFloat(getComputedStyle(launcher.querySelector(".floatprompt-chip")!, "::before").width))
                if (performance.now() - t0 < ms) requestAnimationFrame(tick)
                else done({ at, sizes })
              }
              launcher.querySelector<HTMLElement>(".floatprompt-ghost")!.click()
              requestAnimationFrame(tick)
            }),
          ms,
        )
      const opening = await track(450)
      expect(new Set(opening.at), `${corner}: still as it opens`).toEqual(new Set([`${Math.round(g.x)},${Math.round(g.y)}`]))
      const closing = await track(600)
      expect(new Set(closing.at), `${corner}: still as it closes`).toEqual(new Set([`${Math.round(g.x)},${Math.round(g.y)}`]))
      expect(new Set(closing.sizes), `${corner}: closed to the hovered circle`).toEqual(new Set([36]))
      await away(page)
      const back = await where(page)
      expect((back.ground as Box).w, `${corner}: back to rest`).toBeCloseTo(GROUND, 0)
      expect(center(back.ghost as Box).x, `${corner}: the ghost home x`).toBeCloseTo(center(rest.ghost as Box).x, 0)
      expect(center(back.ghost as Box).y, `${corner}: the ghost home y`).toBeCloseTo(center(rest.ghost as Box).y, 0)
    }
  })
})

test("free: let go anywhere, it stays there, inside the window, and comes back there next time", async () => {
  await withPage(async (page, errors) => {
    await draw(page, CONNECTED, undefined, "dark", FREE)
    await page.locator(".floatprompt-ghost").click()
    await settle(page)
    const spot = { x: VIEW.width * 0.4, y: VIEW.height * 0.45 }
    await dragGhost(page, spot)
    await away(page)
    const g = center((await where(page)).ghost as Box)
    expect(g.x).toBeCloseTo(spot.x, 0)
    expect(g.y).toBeCloseTo(spot.y, 0)
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("floatprompt:launcher-place") ?? "null"))
    expect(kept).not.toBeNull()
    // Drawn again on the page, without clearing what's kept: back where it was let go, kept inside the window.
    await page.evaluate(async ({ declaration }) => {
      const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }; panel: { destroy: () => void } }
      w.panel.destroy()
      w.panel = w.FloatPrompt.floatPrompt("launcher", declaration, { theme: "dark" }) as { destroy: () => void }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    }, { declaration: CONNECTED })
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))
    const box = await launcherBox(page)
    expect(box.left).toBeGreaterThan(INSET + 50)
    expect(box.left >= INSET - 0.5 && box.top >= INSET - 0.5 && box.right <= VIEW.width - INSET + 0.5 && box.bottom <= VIEW.height - INSET + 0.5).toBe(true)
    expect(errors).toEqual([])
  })
})

test("free: let go with a corner of it within an eighth of a window corner, it snaps into that corner", async () => {
  await withPage(async (page, errors) => {
    await draw(page, CONNECTED, undefined, "dark", FREE)
    await page.locator(".floatprompt-ghost").click()
    await settle(page)
    await dragGhost(page, { x: VIEW.width * 0.95, y: VIEW.height * 0.94 })
    const box = await launcherBox(page)
    expect(box.right).toBeCloseTo(VIEW.width - INSET, 0)
    expect(box.bottom).toBeCloseTo(VIEW.height - INSET, 0)
    expect((await where(page)).stored).toBe(WORDS.br)
    expect(errors).toEqual([])
  })
})

test("free: an open panel dragged toward an edge stays inside the window, and pushed past 40px docks full-height", async () => {
  await withPage(async (page, errors) => {
    await draw(page, CONNECTED, "top-left", "dark", FREE)
    // Gentle push (< 40px past wall) springs back inside the window inset.
    await dragGhost(page, { x: VIEW.width - INSET - 230, y: VIEW.height - INSET - 120 })
    const box = await launcherBox(page)
    expect(box.left).toBeGreaterThanOrEqual(INSET - 0.5)
    expect(box.top).toBeGreaterThanOrEqual(INSET - 0.5)
    expect(box.right).toBeLessThanOrEqual(VIEW.width - INSET + 0.5)
    expect(box.bottom).toBeLessThanOrEqual(VIEW.height - INSET + 0.5)
    // Pushing >= 40px past the right wall docks as a full-height right column.
    await dragGhost(page, { x: VIEW.width - 10, y: VIEW.height * 0.5 })
    await page.waitForTimeout(450)
    const docked = await launcherBox(page)
    expect(docked.top).toBeCloseTo(0, 0)
    expect(docked.bottom).toBeCloseTo(VIEW.height, 0)
    expect(docked.right).toBeCloseTo(VIEW.width, 0)
    expect(errors).toEqual([])
  })
})

test("free: the closed chip thrown flies on, bounces, and settles into a corner", async () => {
  await withPage(async (page, errors) => {
    await draw(page, CONNECTED, undefined, "dark", FREE)
    await page.locator(".floatprompt-ghost").click()
    await settle(page)
    const g = center((await where(page)).ghost as Box)
    const start = { x: VIEW.width * 0.4, y: VIEW.height * 0.5 }
    await dragFrom(page, g, start)
    // A quick flick toward the top right: a few big steps, let go while moving.
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    for (let i = 1; i <= 4; i++) await page.mouse.move(start.x + i * 40, start.y - i * 25)
    await page.mouse.up()
    await page.waitForFunction(() => {
      const el = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
      return !el.hasAttribute("data-settling") && !el.hasAttribute("data-dragging")
    })
    await page.waitForTimeout(1500)
    await settle(page)
    const box = await launcherBox(page)
    const atCorner = [box.left, VIEW.width - box.right].some((d) => Math.abs(d - INSET) < 1) && [box.top, VIEW.height - box.bottom].some((d) => Math.abs(d - INSET) < 1)
    expect(atCorner, JSON.stringify(box)).toBe(true)
    expect(errors).toEqual([])
  })
})

// Opening and closing preserve the chip's origin (move.ts): a panel opened from a chip low on the screen grows up out
// of it without overflowing the viewport; closed with no drag in between, it collapses back to that spot. Dragged down,
// a tall panel shortens to keep its footer inside the viewport.
const FULL = { ...fixture("every-1-a-full-panel.json"), header: true, status: "connected" }
/** Its glide or clip over: the move part at rest, and the open or close's 220ms past (a spinner in it never stops). */
const still = async (page: Page) => {
  await page.waitForFunction(() => !document.querySelector("[data-settling]"))
  await page.waitForTimeout(350)
}
test("free: it opens up out of a low chip, closes back to it, and a tall panel dragged down gets shorter", async () => {
  await withPage(async (page, errors) => {
    await draw(page, FULL, "top-left", "dark", FREE)
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    await dragGhost(page, { x: 120, y: VIEW.height - 60 })
    await still(page)
    const chip = await launcherBox(page)
    // Open: the panel's foot never passes the window's, and it ends whole inside it.
    await page.evaluate(() => {
      const w = window as unknown as { __low: number[]; panel: { launcher: HTMLElement } }
      w.__low = []
      const t0 = performance.now()
      const tick = () => {
        const content = w.panel.launcher.querySelector<HTMLElement>("[data-floatprompt][data-header]")
        if (content && !content.hidden) w.__low.push(content.getBoundingClientRect().bottom)
        if (performance.now() - t0 < 500) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    await page.waitForTimeout(550)
    const lows = await page.evaluate(() => (window as unknown as { __low: number[] }).__low)
    expect(Math.max(...lows)).toBeLessThanOrEqual(VIEW.height - INSET + 0.5)
    const open = await launcherBox(page)
    expect(open.top).toBeLessThan(chip.top)
    // Closed with no move: back on the chip's spot.
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    const back = await launcherBox(page)
    expect(back.left).toBeCloseTo(chip.left, 0)
    expect(back.top).toBeCloseTo(chip.top, 0)
    // Opened again and dragged down by its header: shorter, footer inside the viewport; closed while tucked into the
    // bottom-left corner, the chip closes into that corner.
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    const tall = await launcherBox(page)
    const header = await page.evaluate(() => {
      const b = document.querySelector(".floatprompt-header")!.getBoundingClientRect()
      return { x: b.left + b.width * 0.45, y: b.top + b.height / 2 }
    })
    await dragFrom(page, header, { x: header.x, y: header.y + 200 })
    await still(page)
    const short = await launcherBox(page)
    expect(short.top - tall.top).toBeCloseTo(200, 0)
    expect(short.bottom).toBeLessThanOrEqual(VIEW.height - INSET + 0.5)
    expect(short.bottom - short.top).toBeLessThan(tall.bottom - tall.top - 150)
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    const closed = await launcherBox(page)
    expect(closed.left).toBeCloseTo(short.left, 0)
    expect(closed.bottom).toBeCloseTo(VIEW.height - INSET, 0)
    expect(errors).toEqual([])
  })
})

test("free: opened from a chip at the window's right edge, it grows left, never past the edge", async () => {
  await withPage(async (page, errors) => {
    await draw(page, FULL, "top-left", "dark", FREE)
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    await dragGhost(page, { x: VIEW.width - 40, y: 120 })
    await still(page)
    await page.evaluate(() => {
      const w = window as unknown as { __right: number[]; panel: { launcher: HTMLElement } }
      w.__right = []
      const t0 = performance.now()
      const tick = () => {
        const content = w.panel.launcher.querySelector<HTMLElement>("[data-floatprompt][data-header]")
        const r = content?.getBoundingClientRect()
        if (r?.width) w.__right.push(r.right)
        if (performance.now() - t0 < 500) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    await page.waitForTimeout(300)
    const rights = await page.evaluate(() => (window as unknown as { __right: number[] }).__right)
    expect(rights.length).toBeGreaterThan(3)
    expect(Math.max(...rights)).toBeLessThanOrEqual(VIEW.width - INSET + 0.5)
    expect(errors).toEqual([])
  })
})

// Sizing the open panel (move.ts): dragged past the viewport bottom it keeps the shorter height; edges resize width and
// height per origin; double-clicking an edge resets to dynamic sizing.
test("free: a tall panel keeps a shorter height, and its edges size it, kept, a double click putting one back", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => localStorage.removeItem("floatprompt:launcher-size"))
    await draw(page, FULL, "top-left", "dark", FREE)
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))
    await still(page)
    const tall = await launcherBox(page)
    const header = async () =>
      page.evaluate(() => {
        const b = document.querySelector(".floatprompt-header")!.getBoundingClientRect()
        return { x: b.left + b.width * 0.45, y: b.top + b.height / 2 }
      })
    let h = await header()
    await dragFrom(page, h, { x: h.x + 200, y: h.y + 360 })
    await still(page)
    const short = await launcherBox(page)
    expect(short.bottom - short.top).toBeLessThan(tall.bottom - tall.top - 250)
    h = await header()
    await dragFrom(page, h, { x: h.x, y: h.y - 150 })
    await still(page)
    const up = await launcherBox(page)
    // Dragged back up, it keeps its shorter height: its foot leaves the window's.
    expect(up.bottom - up.top).toBeCloseTo(short.bottom - short.top, 0)
    expect(up.bottom).toBeLessThan(VIEW.height - INSET - 100)
    const edge = (side: string) =>
      page.evaluate((side) => {
        const el = document.querySelector<HTMLElement>(`[data-resize="${side}"]`)!
        const b = el.getBoundingClientRect()
        return { x: b.left + b.width / 2, y: b.top + b.height / 2, cursor: getComputedStyle(el).cursor }
      }, side)
    const s = await edge("s")
    expect(s.cursor).toBe("ns-resize")
    await dragFrom(page, s, { x: s.x, y: s.y + 80 })
    await still(page)
    const taller = await launcherBox(page)
    expect(taller.bottom - taller.top).toBeCloseTo(up.bottom - up.top + 80, 0)
    const e = await edge("e")
    expect(e.cursor).toBe("ew-resize")
    await dragFrom(page, e, { x: e.x + 60, y: e.y })
    await still(page)
    const wide = await launcherBox(page)
    expect(wide.right - wide.left).toBeCloseTo(taller.right - taller.left + 60, 0)
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("floatprompt:launcher-size") ?? "null"))
    expect(kept).toMatchObject({ width: Math.round(wide.right - wide.left), height: Math.round(taller.bottom - taller.top) })
    const e2 = await edge("e")
    await page.mouse.dblclick(e2.x, e2.y)
    await still(page)
    const back = await launcherBox(page)
    expect(back.right - back.left).toBeCloseTo(tall.right - tall.left, 0)
    expect(errors).toEqual([])
  })
})

test("free: dragging a corner sizes width and height together, double-click resets both, and Copy stays clear", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => localStorage.removeItem("floatprompt:launcher-size"))
    await draw(page, { ...CONNECTED, foot: { count: 0 } }, "top-left", "dark", FREE)
    await still(page)
    const start = await launcherBox(page)
    // Confirm the se corner hitbox sits outside the Copy button.
    const overlap = await page.evaluate(() => {
      const se = document.querySelector<HTMLElement>('[data-resize="se"]')!.getBoundingClientRect()
      const copy = document.querySelector<HTMLElement>(".floatprompt-footcopy")!.getBoundingClientRect()
      return !(se.left >= copy.right - 0.5 || se.top >= copy.bottom - 0.5)
    })
    expect(overlap).toBe(false)
    const corner = (side: string) =>
      page.evaluate((side) => {
        const el = document.querySelector<HTMLElement>(`[data-resize="${side}"]`)!
        const b = el.getBoundingClientRect()
        return { x: b.left + b.width / 2, y: b.top + b.height / 2, cursor: getComputedStyle(el).cursor }
      }, side)
    const se = await corner("se")
    expect(se.cursor).toBe("nwse-resize")
    expect((await corner("ne")).cursor).toBe("nesw-resize")
    expect((await corner("sw")).cursor).toBe("nesw-resize")
    expect((await corner("nw")).cursor).toBe("nwse-resize")
    await dragFrom(page, se, { x: se.x + 60, y: se.y + 80 })
    await still(page)
    const grown = await launcherBox(page)
    expect(grown.right - grown.left).toBeCloseTo(start.right - start.left + 60, 0)
    expect(grown.bottom - grown.top).toBeCloseTo(start.bottom - start.top + 80, 0)
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("floatprompt:launcher-size") ?? "null"))
    expect(kept).toMatchObject({ width: Math.round(grown.right - grown.left), height: Math.round(grown.bottom - grown.top), sized: true })
    // Double-clicking a corner restores both natural width and natural height.
    const se2 = await corner("se")
    await page.mouse.dblclick(se2.x, se2.y)
    await still(page)
    const reset = await launcherBox(page)
    expect(reset.right - reset.left).toBeCloseTo(start.right - start.left, 0)
    expect(reset.bottom - reset.top).toBeCloseTo(start.bottom - start.top, 0)
    // Dragging nw moves top-left while keeping bottom-right anchored.
    await dragFrom(page, { x: reset.left + 80, y: reset.top + 14 }, { x: reset.left + 200, y: reset.top + 120 })
    await still(page)
    const moved = await launcherBox(page)
    const nw = await corner("nw")
    await dragFrom(page, nw, { x: nw.x - 50, y: nw.y - 60 })
    await still(page)
    const nwGrown = await launcherBox(page)
    expect(nwGrown.right).toBeCloseTo(moved.right, 0)
    expect(nwGrown.bottom).toBeCloseTo(moved.bottom, 0)
    expect(nwGrown.right - nwGrown.left).toBeCloseTo(moved.right - moved.left + 50, 0)
    expect(nwGrown.bottom - nwGrown.top).toBeCloseTo(moved.bottom - moved.top + 60, 0)
    expect(errors).toEqual([])
  })
})

test("tucked into a corner while open, it closes into that corner: the chip in the corner, not where its ghost was", async () => {
  await withPage(
    async (page) => {
      for (const corner of ["tr", "br"] as const) {
        await draw(page, CONNECTED, "top-left")
        // Moved while open (not opened from there): into the corner, its edges on the window's inset.
        await page.evaluate((c) => (window as unknown as { panel: { setCorner: (c: string) => boolean } }).panel.setCorner(c), corner)
        await page.waitForTimeout(400)
        await page.locator(".floatprompt-ghost").click()
        await expect(page.locator(".floatprompt-ghost")).toHaveAttribute("aria-expanded", "false")
        await away(page)
        const chip = (await where(page)).chip as Box
        // The chip's outer edges align with the viewport inset at that corner.
        expect(VIEW.width - INSET - (chip.x + chip.w), `${corner}: chip on the right inset`).toBeCloseTo(0, 0)
        if (corner === "br") expect(VIEW.height - INSET - (chip.y + chip.h), "br: chip on the bottom inset").toBeCloseTo(0, 0)
        else expect(chip.y - INSET, "tr: chip on the top inset").toBeCloseTo(0, 0)
      }
    },
    { motion: false },
  )
})

test("opening and closing from tr, bl and br glide smoothly in lockstep with the clip, with no jump at either end", async () => {
  await withPage(async (page, errors) => {
    const sample = async (action: () => Promise<void>) => {
      await page.evaluate(() => {
        const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
        const G = L.querySelector(".floatprompt-ghost")!
        const C = L.querySelector("[data-floatprompt][data-header]")!
        const frames: Array<{ gx: number; gy: number; gStart: number | null; cStart: number | null; chip: boolean; clip: string }> = []
        ;(window as unknown as { __glide: typeof frames }).__glide = frames
        const t0 = performance.now()
        const snap = () => {
          const gr = G.getBoundingClientRect()
          const gAnim = G.getAnimations().find((a) => (a as CSSTransition).transitionProperty === "transform")
          const cAnim = C.getAnimations().find((a) => (a as CSSTransition).transitionProperty === "clip-path")
          frames.push({
            gx: gr.x + gr.width / 2,
            gy: gr.y + gr.height / 2,
            gStart: gAnim ? Number(gAnim.startTime) : null,
            cStart: cAnim ? Number(cAnim.startTime) : null,
            chip: L.hasAttribute("data-chip"),
            clip: getComputedStyle(C).clipPath,
          })
        }
        snap()
        const tick = () => {
          snap()
          if (performance.now() - t0 < 320) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      await action()
      await page.waitForTimeout(380)
      return page.evaluate(() => (window as unknown as { __glide: Array<{ gx: number; gy: number; gStart: number | null; cStart: number | null; chip: boolean; clip: string }> }).__glide)
    }

    const assertSmooth = (label: string, frames: Array<{ gx: number; gy: number; gStart: number | null; cStart: number | null; chip: boolean }>) => {
      const first = frames[0]!
      const last = frames[frames.length - 1]!
      const dx = last.gx - first.gx
      const dy = last.gy - first.gy
      expect(Math.hypot(dx, dy), `${label}: ghost actually travels between header and corner chip`).toBeGreaterThan(50)
      let maxRevX = 0
      let maxRevY = 0
      let maxStartDiff = 0
      let midFrames = 0
      for (let i = 1; i < frames.length; i++) {
        const prev = frames[i - 1]!
        const cur = frames[i]!
        const sx = cur.gx - prev.gx
        const sy = cur.gy - prev.gy
        if (Math.abs(dx) > 5 && Math.sign(sx) === -Math.sign(dx)) maxRevX = Math.max(maxRevX, Math.abs(sx))
        if (Math.abs(dy) > 5 && Math.sign(sy) === -Math.sign(dy)) maxRevY = Math.max(maxRevY, Math.abs(sy))
        if (cur.gStart !== null && cur.cStart !== null) maxStartDiff = Math.max(maxStartDiff, Math.abs(cur.gStart - cur.cStart))
        const progress = Math.hypot(cur.gx - first.gx, cur.gy - first.gy) / Math.hypot(dx, dy)
        if (progress > 0.1 && progress < 0.9) midFrames++
      }
      const handoff = frames.findIndex((f, i) => i > 0 && f.chip && !frames[i - 1]!.chip)
      const handoffJump = handoff > 0 ? Math.hypot(frames[handoff]!.gx - frames[handoff - 1]!.gx, frames[handoff]!.gy - frames[handoff - 1]!.gy) : 0
      expect(midFrames, `${label}: intermediate glide frames (not a frame-0 teleport)`).toBeGreaterThan(0)
      expect(maxRevX, `${label}: monotonic X`).toBeLessThan(1.5)
      expect(maxRevY, `${label}: monotonic Y`).toBeLessThan(1.5)
      expect(maxStartDiff, `${label}: ghost transform and panel clip-path launch together`).toBeLessThanOrEqual(2)
      expect(handoffJump, `${label}: zero jump at closed chip handoff`).toBeLessThan(2)
    }

    await draw(page, FULL, "top-left", "dark", FREE)
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))

    for (const corner of ["tr", "bl", "br"] as const) {
      const closed = await page.evaluate(() => (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher.hasAttribute("data-collapsed"))
      if (closed) {
        await page.locator(".floatprompt-ghost").click()
        await still(page)
      }
      await page.evaluate((c) => (window as unknown as { panel: { setCorner: (c: string) => boolean } }).panel.setCorner(c), corner)
      await still(page)

      // 1) Close from tucked open panel (origin unset, including full-height tr/bl)
      const g1 = center((await where(page)).ghost as Box)
      await page.mouse.move(g1.x, g1.y)
      const tuckedClose = await sample(() => page.mouse.click(g1.x, g1.y))
      assertSmooth(`${corner}: tucked close`, tuckedClose)
      const chipAfterClose = (await where(page)).chip as Box
      if (corner.endsWith("r")) expect(VIEW.width - INSET - (chipAfterClose.x + chipAfterClose.w), `${corner}: landed on right inset`).toBeCloseTo(0, 0)
      else expect(chipAfterClose.x - INSET, `${corner}: landed on left inset`).toBeCloseTo(0, 0)
      if (corner.startsWith("b")) expect(VIEW.height - INSET - (chipAfterClose.y + chipAfterClose.h), `${corner}: landed on bottom inset`).toBeCloseTo(0, 0)
      else expect(chipAfterClose.y - INSET, `${corner}: landed on top inset`).toBeCloseTo(0, 0)

      // 2) Hover the closed chip, then open
      const g2 = center((await where(page)).ghost as Box)
      await page.mouse.move(g2.x, g2.y)
      await page.waitForTimeout(350)
      const hoveredOpen = await sample(() => page.mouse.click(g2.x, g2.y))
      assertSmooth(`${corner}: hovered open`, hoveredOpen)

      // 3) Close back to origin
      const g3 = center((await where(page)).ghost as Box)
      await page.mouse.move(g3.x, g3.y)
      const originClose = await sample(() => page.mouse.click(g3.x, g3.y))
      assertSmooth(`${corner}: origin close`, originClose)
    }
    expect(errors).toEqual([])
  })
})

test("hostile page CSS (* letter-spacing/text-transform, loud button/input/section rules) never leaks into the panel", async () => {
  await withPage(async (page, errors) => {
    await page.addStyleTag({
      content: `
        html { font-size: 22px; }
        * { letter-spacing: 0.14em; text-transform: uppercase; }
        section + section { margin-top: 96px; }
        div, span, label, a { line-height: 2.5; color: magenta; }
        button { padding: 14px 24px; border: 4px solid lime; background: red; font-size: 20px; border-radius: 99px; color: yellow; }
        input, textarea { border: 4px solid orange; padding: 12px; font-size: 18px; background: yellow; color: blue; }
      `,
    })
    await draw(page, FULL, "top-left", "dark", FREE)
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("bp-large", 1200))
    const check = await page.evaluate(() => {
      const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
      const surface = L.querySelector<HTMLElement>(".floatprompt-surface")!
      const visible = (sel: string) => [...L.querySelectorAll<HTMLElement>(sel)].find((el) => !el.closest("[hidden]"))!
      const btn = visible(".floatprompt-footcopy")
      const inp = visible("floatprompt-input input")
      const ghost = visible(".floatprompt-ghost")
      const row = visible(".floatprompt-row")
      const read = (el: HTMLElement) => {
        const cs = getComputedStyle(el)
        return { h: Math.round(el.getBoundingClientRect().height), bw: cs.borderTopWidth, fs: cs.fontSize, ls: cs.letterSpacing, tt: cs.textTransform }
      }
      return {
        width: Math.round(surface.getBoundingClientRect().width),
        rowH: Math.round(row.getBoundingClientRect().height),
        btn: read(btn),
        inp: read(inp),
        ghost: read(ghost),
      }
    })
    expect(check.width).toBe(236)
    expect(check.rowH).toBe(22)
    expect(check.btn).toMatchObject({ h: 22, bw: "0px", fs: "11px", ls: "normal", tt: "none" })
    expect(check.inp).toMatchObject({ h: 22, bw: "0px", fs: "11px", ls: "normal", tt: "none" })
    expect(check.ghost).toMatchObject({ h: 22, bw: "0px", fs: "11px", ls: "normal", tt: "none" })
    expect(errors).toEqual([])
  })
})

test("dragging the bottom edge past short content stretches the panel down to the inset with space above Values, and double-click resets", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => localStorage.removeItem("floatprompt:launcher-size"))
    const SHORT = {
      panel: "Short",
      header: true,
      status: "connected",
      groups: [
        { label: "Layout", open: false, controls: { cols: { type: "number", label: "Columns", value: 3, min: 1, max: 6 } } },
        { label: "Spacing", open: false, controls: { gap: { type: "slider", label: "Gap", value: 16, min: 0, max: 64, unit: "px" } } },
      ],
      foot: { count: 0 },
    }
    await draw(page, SHORT, "top-left", "dark", FREE)
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))
    await still(page)
    const before = await launcherBox(page)
    expect(before.bottom).toBeLessThan(VIEW.height - 200)

    const south = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-resize="s"]')!
      const b = el.getBoundingClientRect()
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
    })
    await dragFrom(page, south, { x: south.x, y: VIEW.height - INSET + 10 })
    await still(page)

    const stretched = await page.evaluate(() => {
      const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
      const box = L.getBoundingClientRect()
      const foot = L.querySelector<HTMLElement>('[data-kind="foot"]')!.getBoundingClientRect()
      const groups = [...L.querySelectorAll<HTMLElement>('.floatprompt-band[data-kind="group"]')]
      const lastGroup = groups.at(-1)!.getBoundingClientRect()
      return {
        bottom: box.bottom,
        height: box.height,
        footBottom: foot.bottom,
        spaceAboveValues: foot.top - lastGroup.bottom,
      }
    })
    expect(stretched.bottom).toBeCloseTo(VIEW.height - INSET, 0)
    expect(stretched.height).toBeGreaterThan(before.bottom - before.top + 150)
    expect(stretched.footBottom).toBeCloseTo(stretched.bottom, 0)
    expect(stretched.spaceAboveValues).toBeGreaterThan(150)

    // Dragging the header of a stretched panel across or slightly down against the viewport bottom smoothly compresses it
    // without snapping back to its collapsed content height.
    const bar = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>(".floatprompt-header")!
      const b = el.getBoundingClientRect()
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
    })
    await dragFrom(page, bar, { x: bar.x + 120, y: bar.y + 60 })
    await still(page)
    const afterDrag = await page.evaluate(() => {
      const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
      const box = L.getBoundingClientRect()
      return { height: box.height, sized: L.hasAttribute("data-sized-height") }
    })
    expect(afterDrag.sized).toBe(true)
    expect(afterDrag.height).toBeCloseTo(stretched.height - 60, -1)

    // Double-click the bottom edge puts its natural dynamic height back.
    const south2 = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-resize="s"]')!
      const b = el.getBoundingClientRect()
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
    })
    await page.mouse.dblclick(south2.x, south2.y)
    await still(page)
    const reset = await launcherBox(page)
    expect(reset.bottom - reset.top).toBeCloseTo(before.bottom - before.top, 0)
    expect(errors).toEqual([])
  })
})

test("free: a chip parked in the middle-right opens and closes in place with an unclipped 36px circle, and a collapsed bottom reload expands upward", async () => {
  await withPage(async (page, errors) => {
    await draw(page, CONNECTED, "top-left", "dark", FREE)
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    // Park in the right half (data-corner="tr") where the panel still fits right below/beside the chip.
    await dragGhost(page, { x: VIEW.width * 0.62, y: VIEW.height * 0.35 })
    await still(page)
    await page.locator(".floatprompt-ghost").hover()
    await page.waitForTimeout(350)
    const hover = await page.evaluate(() => {
      const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
      const C = L.querySelector<HTMLElement>("[data-floatprompt][data-header]")!
      return {
        corner: L.getAttribute("data-corner"),
        inPlace: L.hasAttribute("data-in-place"),
        clip: getComputedStyle(C).clipPath,
      }
    })
    expect(hover.corner).toBe("tr")
    expect(hover.inPlace).toBe(true)
    // No negative inset values that get flat-clipped by the panel's border box (top 1px at 22px row, left 0px, round 18px).
    expect(hover.clip).toMatch(/^inset\(1px .* 0px round 18px\)$/)
    expect(hover.clip).not.toMatch(/-\d/)
    const hoveredGhost = center((await where(page)).ghost as Box)
    // Opening and closing keep the ghost still right at the open header spot.
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    expect(center((await where(page)).ghost as Box)).toEqual(hoveredGhost)
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    expect(center((await where(page)).ghost as Box)).toEqual(hoveredGhost)

    // Starting collapsed near the bottom edge still measures the panel's natural height so the very first open expands
    // upward instead of squashing against the bottom inset.
    await page.evaluate(
      async ({ declaration }) => {
        const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => unknown }; panel: { destroy: () => void } }
        w.panel.destroy()
        localStorage.setItem("floatprompt:open", "0")
        localStorage.setItem("floatprompt:launcher-place", JSON.stringify({ x: 560, y: innerHeight - 48 }))
        localStorage.removeItem("floatprompt:launcher-size")
        w.panel = w.FloatPrompt.floatPrompt("launcher", declaration, { theme: "dark" }) as { destroy: () => void }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      },
      { declaration: FULL },
    )
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))
    await page.locator(".floatprompt-ghost").click()
    await still(page)
    const opened = await launcherBox(page)
    expect(opened.bottom - opened.top).toBeGreaterThan(400)
    expect(opened.bottom).toBeLessThanOrEqual(VIEW.height - INSET + 0.5)

    // Pinned corners (top-right and bottom-right) stay stuck to the right and bottom edges when the browser shrinks
    // and grows back again, instead of staying stranded in the middle.
    await page.setViewportSize({ width: 1200, height: 800 })
    await page.evaluate(
      async ({ declaration }) => {
        const w = window as unknown as { FloatPrompt: { floatPrompt: (n: string, d: unknown, o: unknown) => { setCorner: (c: string) => void; destroy: () => void } }; panel: { destroy: () => void } }
        w.panel.destroy()
        localStorage.clear()
        w.panel = w.FloatPrompt.floatPrompt("launcher", declaration, { theme: "dark" })
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      },
      { declaration: FULL },
    )
    await page.waitForFunction(() => !document.querySelector("[data-instant]"))

    // 1. Top-right: shrink width to 800, then widen back to 1300 -> right edge stays flush at viewport - INSET.
    await page.evaluate(() => (window as unknown as { panel: { setCorner: (c: string) => void } }).panel.setCorner("tr"))
    await still(page)
    await page.setViewportSize({ width: 800, height: 800 })
    await still(page)
    let box = await launcherBox(page)
    expect(Math.abs(box.right - (800 - INSET))).toBeLessThanOrEqual(2)
    await page.setViewportSize({ width: 1300, height: 800 })
    await still(page)
    box = await launcherBox(page)
    expect(Math.abs(box.right - (1300 - INSET))).toBeLessThanOrEqual(2)
    expect(Math.abs(box.top - INSET)).toBeLessThanOrEqual(2)

    // 2. Bottom-right: shrink both width and height, then grow back -> stays flush at bottom-right corner.
    await page.evaluate(() => (window as unknown as { panel: { setCorner: (c: string) => void } }).panel.setCorner("br"))
    await still(page)
    await page.setViewportSize({ width: 820, height: 640 })
    await still(page)
    box = await launcherBox(page)
    expect(Math.abs(box.right - (820 - INSET))).toBeLessThanOrEqual(2)
    await page.setViewportSize({ width: 1300, height: 920 })
    await still(page)
    box = await launcherBox(page)
    expect(Math.abs(box.right - (1300 - INSET))).toBeLessThanOrEqual(2)
    expect(Math.abs(box.bottom - (920 - INSET))).toBeLessThanOrEqual(2)

    await page.setViewportSize(VIEW)
    expect(errors).toEqual([])
  })
})

test("dragging narrower clamps at 200px with 50/50 spine, ellipsis tabs, compact numeric dirty footer, and hover-expanding Get the app", async () => {
  await withPage(async (page, errors) => {
    await page.evaluate(() => localStorage.removeItem("floatprompt:launcher-size"))
    const NARROW_DECL = {
      header: true,
      status: "off",
      pick: true,
      groups: [
        {
          label: "Controls",
          open: true,
          controls: [
            {
              type: "tabs",
              id: "mode",
              label: "Animation",
              value: "record",
              options: [
                { value: "record", label: "Record" },
                { value: "pencil", label: "Pencil" },
              ],
            },
            {
              type: "tabs",
              id: "scope",
              label: "Scope",
              value: "element",
              options: [
                { value: "element", label: "Element" },
                { value: "global", label: "Global" },
              ],
            },
            { type: "slider", id: "size", label: "Font size", value: 16, min: 8, max: 48, unit: "px" },
          ],
        },
      ],
      foot: { count: 0 },
    }
    await draw(page, NARROW_DECL, "top-left", "dark", FREE)
    await page.evaluate(() => (window as unknown as { panel: { setValue: (id: string, v: unknown) => boolean } }).panel.setValue("size", 24))
    await still(page)

    const before = await page.evaluate(() => {
      const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
      const surface = L.querySelector<HTMLElement>(".floatprompt-surface")!
      const row = L.querySelector<HTMLElement>('[data-kind="group"]:not([data-grid-section]) .floatprompt-row:has([data-slot="segmented-control"])')!
      const label = row.querySelector<HTMLElement>(".floatprompt-label")!
      const word = L.querySelector<HTMLElement>(".floatprompt-count-word")!
      return {
        width: Math.round(surface.getBoundingClientRect().width),
        narrow: L.hasAttribute("data-narrow"),
        labelW: Math.round(label.getBoundingClientRect().width),
        wordDisplay: getComputedStyle(word).display,
      }
    })
    expect(before).toEqual({ width: 236, narrow: false, labelW: 96, wordDisplay: "inline" })

    // Drag the east edge far inward: clamps cleanly at 200px and flips data-narrow on.
    const east = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-resize="e"]')!
      const b = el.getBoundingClientRect()
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
    })
    await dragFrom(page, east, { x: east.x - 100, y: east.y })
    await still(page)

    // Add a second header mode button to exercise tight 2-icon crowding alongside Get the app at 200px.
    await page.evaluate(() => {
      const modes = document.querySelector<HTMLElement>(".floatprompt-modes")!
      const clone = modes.firstElementChild!.cloneNode(true)
      modes.prepend(clone)
    })

    const narrow = await page.evaluate(() => {
      const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
      const surface = L.querySelector<HTMLElement>(".floatprompt-surface")!
      const sBox = surface.getBoundingClientRect()
      const row = L.querySelector<HTMLElement>('[data-kind="group"]:not([data-grid-section]) .floatprompt-row:has([data-slot="segmented-control"])')!
      const label = row.querySelector<HTMLElement>(".floatprompt-label")!
      const ctrl = row.querySelector<HTMLElement>('[data-slot="segmented-control"]')!
      const tab = row.querySelector<HTMLElement>('[data-slot="segmented-control-item"]')!
      const tabCs = getComputedStyle(tab)
      const foot = L.querySelector<HTMLElement>(".floatprompt-footbar")!
      const count = L.querySelector<HTMLElement>(".floatprompt-count")!
      const countCs = getComputedStyle(count)
      const word = L.querySelector<HTMLElement>(".floatprompt-count-word")!
      const settings = L.querySelector<HTMLElement>('[data-foot="settings"]')!
      const getAppBar = L.querySelector<HTMLElement>('[data-pill="getapp"]')!
      const modes = L.querySelector<HTMLElement>(".floatprompt-modes")!
      return {
        width: Math.round(sBox.width),
        narrow: L.hasAttribute("data-narrow"),
        labelW: Math.round(label.getBoundingClientRect().width),
        ctrlW: Math.round(ctrl.getBoundingClientRect().width),
        tabDisplay: tabCs.display,
        tabEllipsis: tabCs.textOverflow,
        tabPadLeft: parseFloat(tabCs.paddingLeft),
        tabPadRight: parseFloat(tabCs.paddingRight),
        countText: count.textContent,
        wordDisplay: getComputedStyle(word).display,
        countEllipsis: countCs.textOverflow,
        settingsLeftGap: Math.round(settings.getBoundingClientRect().left - sBox.left),
        settingsRightGap: Math.round(count.getBoundingClientRect().left - settings.getBoundingClientRect().right),
        footOverflow: foot.scrollWidth > foot.clientWidth + 0.5,
        modesRight: Math.round(modes.getBoundingClientRect().right),
        surfaceRight: Math.round(sBox.right),
        getAppW: Math.round(getAppBar.getBoundingClientRect().width),
        getAppOverflow: getAppBar.scrollWidth > getAppBar.clientWidth + 0.5,
      }
    })
    expect(narrow.width).toBe(200)
    expect(narrow.narrow).toBe(true)
    expect(narrow.labelW).toBe(78)
    expect(narrow.ctrlW).toBe(90)
    expect(narrow.tabDisplay).toBe("block")
    expect(narrow.tabEllipsis).toBe("ellipsis")
    expect(narrow.tabPadLeft).toBe(3)
    expect(narrow.tabPadRight).toBe(3)
    expect(narrow.countText).toBe("1 changed")
    expect(narrow.wordDisplay).toBe("inline")
    expect(narrow.countEllipsis).toBe("ellipsis")
    expect(narrow.settingsRightGap).toBeGreaterThanOrEqual(narrow.settingsLeftGap - 1)
    expect(narrow.footOverflow).toBe(false)
    expect(narrow.modesRight).toBeLessThanOrEqual(narrow.surfaceRight)
    expect(narrow.getAppW).toBeGreaterThan(0)
    expect(narrow.getAppOverflow).toBe(false)

    // Double-clicking the side edge puts the default 236px width and full footer wording back.
    const east2 = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-resize="e"]')!
      const b = el.getBoundingClientRect()
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
    })
    await page.mouse.dblclick(east2.x, east2.y)
    await still(page)
    const reset = await page.evaluate(() => {
      const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
      const surface = L.querySelector<HTMLElement>(".floatprompt-surface")!
      const word = L.querySelector<HTMLElement>(".floatprompt-count-word")!
      return {
        width: Math.round(surface.getBoundingClientRect().width),
        narrow: L.hasAttribute("data-narrow"),
        wordDisplay: getComputedStyle(word).display,
      }
    })
    expect(reset).toEqual({ width: 236, narrow: false, wordDisplay: "inline" })
    expect(errors).toEqual([])
  })
})

test("undocking an auto-sized panel shrinks smoothly with zero height bounce or data-dock flicker on both sides", async () => {
  await withPage(async (page, errors) => {
    await draw(
      page,
      {
        panel: "Short",
        header: true,
        pick: true,
        groups: [
          { label: "Layout", open: false, controls: { a: [10, 0, 100] } },
          { label: "Settings", open: false, controls: { b: [10, 0, 100] } },
          { label: "Cards", open: false, controls: { c: [10, 0, 100] } },
        ],
        foot: { count: 0 },
      },
      undefined,
      "dark",
      FREE,
    )
    const naturalH = (await launcherBox(page)).bottom - (await launcherBox(page)).top
    for (const side of ["left", "right"] as const) {
      const h1 = await page.locator(".floatprompt-header").boundingBox()
      if (!h1) throw new Error("no header")
      await page.mouse.move(h1.x + 80, h1.y + 10)
      await page.mouse.down()
      await page.mouse.move(side === "left" ? -100 : VIEW.width + 100, h1.y + 10, { steps: 10 })
      await page.mouse.up()
      await page.waitForTimeout(550)
      const record = page.evaluate(() =>
        new Promise<Array<{ dock: string | null; h: number }>>((resolve) => {
          const L = document.querySelector<HTMLElement>('[data-floatprompt="launcher"]')!
          const rows: Array<{ dock: string | null; h: number }> = []
          const t0 = performance.now()
          const tick = () => {
            rows.push({ dock: L.getAttribute("data-dock"), h: Math.round(L.getBoundingClientRect().height * 10) / 10 })
            if (performance.now() - t0 < 500) requestAnimationFrame(tick)
            else resolve(rows)
          }
          requestAnimationFrame(tick)
        }),
      )
      const h2 = await page.locator(".floatprompt-header").boundingBox()
      if (!h2) throw new Error("no docked header")
      await page.mouse.move(h2.x + 80, h2.y + 10)
      await page.mouse.down()
      await page.mouse.move(side === "left" ? h2.x + 200 : h2.x - 200, h2.y + 240, { steps: 12 })
      await page.mouse.up()
      const frames = await record
      let dockFlips = 0
      let heightIncreases = 0
      for (let i = 1; i < frames.length; i++) {
        if (frames[i]!.dock !== frames[i - 1]!.dock) dockFlips++
        if (frames[i]!.h > frames[i - 1]!.h + 0.1) heightIncreases++
      }
      expect(dockFlips, `${side}: single clean data-dock exit`).toBe(1)
      expect(heightIncreases, `${side}: monotonic height shrink with zero bounce`).toBe(0)
      expect(frames.at(-1)?.dock).toBeNull()
      expect(frames.at(-1)?.h).toBeCloseTo(naturalH, 0)
    }
    expect(errors).toEqual([])
  })
})

test("open and close keep the header locked behind the ghost, keep stroke and shadow continuous, and never pulse after a displaced close", async () => {
  await withPage(
    async (page, errors) => {
      const STUDIO = {
        panel: "Studio",
        header: true,
        status: "connected",
        groups: [
          { label: "Hero", open: false, controls: { title: { type: "slider", label: "Size", value: 48, min: 24, max: 72, unit: "px" } } },
          { label: "Cards", open: false, controls: { gap: { type: "slider", label: "Gap", value: 20, min: 0, max: 48, unit: "px" } } },
          {
            label: "Page",
            open: true,
            controls: {
              maxW: { type: "slider", label: "Max width", value: 1040, min: 640, max: 1440 },
              bg: { type: "color", label: "Background", value: "#FFFFFF" },
              text: { type: "color", label: "Text", value: "#1A1A1A" },
              cta: { type: "switch", label: "Nav CTA", value: true },
            },
          },
        ],
        foot: { count: 0 },
      }

      const sampleFrames = async (action: () => Promise<void>) => {
        await page.evaluate(() => {
          const L = (window as unknown as { panel: { launcher: HTMLElement } }).panel.launcher
          const C = L.querySelector<HTMLElement>("[data-floatprompt][data-header]")!
          const chip = L.querySelector<HTMLElement>(".floatprompt-chip")!
          const G = L.querySelector<HTMLElement>(".floatprompt-ghost")!
          const H = L.querySelector<HTMLElement>('.floatprompt-band[data-kind="header"]')!
          const frames: Array<{
            chip: boolean
            hidden: boolean
            starting: boolean
            lbDisp: string
            lbTop: number
            lbShadow: string
            cbShadow: string
            cbWidth: number
            ghostInHeader: boolean
            gy: number
          }> = []
          ;(window as unknown as { __chrome: typeof frames }).__chrome = frames
          const t0 = performance.now()
          const snap = () => {
            const lb = getComputedStyle(L, "::before")
            const cb = getComputedStyle(chip, "::before")
            const gr = G.getBoundingClientRect()
            const hr = H.getBoundingClientRect()
            const gx = gr.x + gr.width / 2
            const gy = gr.y + gr.height / 2
            const isHidden = Boolean(C.hidden)
            const ghostInHeader = isHidden || (gx >= hr.left - 1 && gx <= hr.right + 1 && gy >= hr.top - 1 && gy <= hr.bottom + 1)
            frames.push({
              chip: L.hasAttribute("data-chip"),
              hidden: isHidden,
              starting: C.hasAttribute("data-starting-style"),
              lbDisp: lb.display,
              lbTop: parseFloat(lb.top) || 0,
              lbShadow: lb.boxShadow,
              cbShadow: cb.boxShadow,
              cbWidth: parseFloat(cb.width) || 0,
              ghostInHeader,
              gy,
            })
          }
          snap()
          const tick = () => {
            snap()
            if (performance.now() - t0 < 300) requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        })
        await action()
        await page.waitForTimeout(350)
        return page.evaluate(
          () =>
            (window as unknown as {
              __chrome: Array<{
                chip: boolean
                hidden: boolean
                starting: boolean
                lbDisp: string
                lbTop: number
                lbShadow: string
                cbShadow: string
                cbWidth: number
                ghostInHeader: boolean
                gy: number
              }>
            }).__chrome,
        )
      }

      for (const corner of ["bottom-left", "top-left", "bottom-right"] as const) {
        await draw(page, STUDIO, corner, "light", FREE)
        await still(page)

        const closeFrames = await sampleFrames(() => page.locator(".floatprompt-ghost").click())
        // Every frame must draw a 1px stroke + shadow (either via launcher::before while shown or chip::before once closed),
        // and the ghost must stay inside the solid header band on every visible frame.
        expect(
          closeFrames.every((f) => (f.chip ? f.cbShadow.includes("0px 0px 0px 1px") : f.lbDisp !== "none" && f.lbShadow.includes("0px 0px 0px 1px"))),
          `${corner} close: continuous 1px stroke and shadow`,
        ).toBe(true)
        expect(closeFrames.every((f) => f.ghostInHeader), `${corner} close: ghost stays inside solid header band`).toBe(true)
        if (corner === "bottom-left" || corner === "bottom-right") {
          const closedWidths = closeFrames.filter((f) => f.chip).map((f) => f.cbWidth)
          expect(closedWidths.length).toBeGreaterThan(0)
          expect(Math.max(...closedWidths), `${corner} close: no post-close hover pulse`).toBeCloseTo(GROUND, 0)
        }

        const openFrames = await sampleFrames(() => page.locator(".floatprompt-ghost").click())
        expect(
          openFrames.every((f) => (f.chip ? f.cbShadow.includes("0px 0px 0px 1px") : f.lbDisp !== "none" && f.lbShadow.includes("0px 0px 0px 1px"))),
          `${corner} open: continuous 1px stroke and shadow`,
        ).toBe(true)
        expect(openFrames.every((f) => f.ghostInHeader), `${corner} open: ghost stays inside solid header band`).toBe(true)
        // Starting frame of a bottom open must launch launcher::before from the bottom chip (top > 100px), not top: 0.
        if (corner === "bottom-left" || corner === "bottom-right") {
          const startFrame = openFrames.find((f) => f.starting)
          if (startFrame) expect(startFrame.lbTop, `${corner} open: shell starts at bottom chip`).toBeGreaterThan(100)
        }
      }
      expect(errors).toEqual([])
    },
    { theme: "light" },
  )
})
