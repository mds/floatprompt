// A real headless browser (one shared instance per worker process, never a headed or real Chrome) with the repo served
// on local addresses through Playwright's routing, for the browser tests: ?float, declareFrom, late targets and hot
// reload, and hostile host pages. Every context is closed in a finally, and every page's errors fail the test.

import { readFileSync } from "node:fs"
import { extname } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium, expect, firefox, test, webkit, type Browser, type BrowserContext, type BrowserType, type Page } from "@playwright/test"

/** The repo's root: docs/, packages/ and the rest, served as they are. */
export const REPO = fileURLToPath(new URL("../../", import.meta.url))
export const ORIGIN = "http://localhost:4796"

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
}

/** Extra pages a test serves on any address, keyed by their whole address. */
export type Pages = Record<string, { body: string; type?: string }>

const BROWSER_TYPES: Record<"chromium" | "firefox" | "webkit", BrowserType> = {
  chromium,
  firefox,
  webkit,
}

let sharedBrowser: Promise<Browser> | undefined
let sharedBrowserName: "chromium" | "firefox" | "webkit" | undefined
let exitHookRegistered = false

function activeBrowserName(): "chromium" | "firefox" | "webkit" {
  try {
    const name = test.info().project.use.browserName
    if (name === "firefox" || name === "webkit" || name === "chromium") return name
  } catch {
    // Called outside a Playwright test hook; default to Chromium.
  }
  return "chromium"
}

function registerExitCleanup(): void {
  if (exitHookRegistered) return
  exitHookRegistered = true
  process.once("beforeExit", () => {
    const pending = sharedBrowser
    sharedBrowser = undefined
    sharedBrowserName = undefined
    if (!pending) return
    void pending
      .then((browser) => (browser.isConnected() ? browser.close() : undefined))
      .catch(() => undefined)
  })
}

async function getSharedBrowser(): Promise<Browser> {
  const name = activeBrowserName()
  if (sharedBrowser && sharedBrowserName === name) {
    try {
      const existing = await sharedBrowser
      if (existing.isConnected()) return existing
    } catch {
      // Previous launch failed or disconnected; fall through to launch a fresh instance.
    }
    sharedBrowser = undefined
    sharedBrowserName = undefined
  } else if (sharedBrowser && sharedBrowserName !== name) {
    const previous = sharedBrowser
    sharedBrowser = undefined
    sharedBrowserName = undefined
    void previous
      .then((browser) => (browser.isConnected() ? browser.close() : undefined))
      .catch(() => undefined)
  }

  registerExitCleanup()
  const pending = BROWSER_TYPES[name].launch({ headless: true })
  sharedBrowser = pending
  sharedBrowserName = name
  try {
    const browser = await pending
    browser.once("disconnected", () => {
      if (sharedBrowser === pending) {
        sharedBrowser = undefined
        sharedBrowserName = undefined
      }
    })
    return browser
  } catch (err) {
    if (sharedBrowser === pending) {
      sharedBrowser = undefined
      sharedBrowserName = undefined
    }
    throw err
  }
}

/**
 * Opens pages in a fresh BrowserContext on this worker's shared browser. Any address under ORIGIN (and any address in
 * `pages`) is answered: `pages` first, then the repo's own files. `open(path)` takes a path under ORIGIN or a whole
 * address.
 */
export async function withLocal<T>(fn: (open: (address: string) => Promise<Page>, context: () => BrowserContext) => Promise<T>, pages: Pages = {}): Promise<T> {
  let ctx: BrowserContext | undefined
  const errors: string[] = []
  try {
    const browser = await getSharedBrowser()
    ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } })
    await ctx.routeWebSocket(/127\.0\.0\.1:47653/, (ws) => {
      void ws.close()
    })
    await ctx.route("**/*", (route) => {
      const url = new URL(route.request().url())
      const key = `${url.origin}${url.pathname}`
      const page = pages[key]
      if (page) return route.fulfill({ body: page.body, contentType: page.type ?? "text/html" })
      if (url.origin !== ORIGIN) return route.fulfill({ status: 404, body: "" })
      const path = `${REPO}${decodeURIComponent(url.pathname).slice(1)}`
      try {
        return route.fulfill({ body: readFileSync(path), contentType: TYPES[extname(path)] ?? "application/octet-stream" })
      } catch {
        return route.fulfill({ status: 404, body: "" })
      }
    })
    const open = async (address: string) => {
      const page = await ctx!.newPage()
      page.on("pageerror", (e) => errors.push(e.message))
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text())
      })
      await page.emulateMedia({ reducedMotion: "reduce" })
      await page.goto(address.startsWith("http") ? address : `${ORIGIN}${address}`)
      return page
    }
    const result = await fn(open, () => ctx!)
    expect(errors).toEqual([])
    return result
  } finally {
    await ctx?.close()
  }
}

/** Exercise both sides of the Mac app integration regardless of the machine running Playwright. */
export function emulatePlatform(target: BrowserContext | Page, platform: "macOS" | "Linux") {
  return target.addInitScript((platform) => {
    const props: PropertyDescriptorMap = {
      platform: { configurable: true, value: platform === "macOS" ? "MacIntel" : "Linux x86_64" },
      userAgent: {
        configurable: true,
        value:
          platform === "macOS"
            ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
            : "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
      },
    }
    if ("userAgentData" in navigator) {
      props.userAgentData = { configurable: true, value: { platform } }
    }
    Object.defineProperties(navigator, props)
  }, platform)
}

/** Two frames, so the page watcher's one look has happened. */
export const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
