// Page activation gate: panels draw on local development addresses in the top frame unless hidden via ?float=hide or
// options, and inert panels still expose code defaults as in production builds.

import { describe, expect, it, vi } from "vitest"
import {
  asksForFloat,
  asksToHideFloat,
  gateOpen,
  HIDDEN_KEY,
  isLocalHost,
  isProductionEnv,
  isToolsHidden,
  mergeGate,
  pagePlace,
  PANEL_UI_CLASS,
  resolveProductionEnv,
  scriptOptions,
  setToolsHidden,
  toggleToolsHidden,
} from "../src/panel/gate.ts"
import { declarationValues } from "../src/panel/code-values.ts"
import { inertPanel } from "../src/panel/inert.ts"
import { floatPrompt as productionPanel } from "../src/panel/production.ts"
import { floatPrompt as rootPanel } from "../src/index.ts"
import { floatPrompt as autoPanel } from "../src/panel/auto.ts"
import { FloatStore } from "../src/panel/store.ts"
import { floatprompt as viteFloatprompt } from "../src/vite.ts"

const top = (href: string) => ({ href, topFrame: true })

describe("on and off (DialKit model)", () => {
  it.each([
    "http://localhost:3000/",
    "http://localhost:3000/?float",
    "http://localhost:3000/pricing?float=1",
    "http://localhost:3000/?float=card",
    "http://localhost:3000/?float=0",
    "http://localhost:3000/?a=b&float",
    "https://127.0.0.1:8443/",
    "http://127.0.0.2:3000/",
    "http://0.0.0.0:3000/",
    "http://[::1]:5173/",
    "http://shop.localhost/",
  ])("opens by default on local dev addresses: %s", (href) => expect(gateOpen(top(href))).toBe(true))

  it.each([
    ["?float=hide hides design tools", "http://localhost:3000/?float=hide"],
    ["?float=frame is the page inside the phone preview", "http://localhost:3000/?float=frame"],
    ["a public address without anyHost", "https://example.com/"],
    ["a public address even with ?float without anyHost", "https://example.com/?float"],
    ["a LAN address", "http://192.168.1.20:3000/"],
    ["a LAN address even with ?float", "http://192.168.1.20:3000/?float"],
    ["a file without anyHost", "file:///Users/me/page.html?float"],
    ["not an address", "nonsense"],
  ])("stays closed: %s", (_why, href) => expect(gateOpen(top(href))).toBe(false))

  it("stays closed when hidden is remembered per site, and stays closed in iframes unless inFrame is set", () => {
    expect(gateOpen({ href: "http://localhost:3000/", topFrame: true, hidden: true })).toBe(false)
    expect(gateOpen({ href: "http://localhost:3000/?float", topFrame: true, hidden: true })).toBe(false)
    expect(gateOpen({ href: "http://localhost:3000/?float=hide", topFrame: true, hidden: false })).toBe(true)
    expect(gateOpen({ href: "http://localhost:3000/", topFrame: false })).toBe(false)
    expect(gateOpen({ href: "http://localhost:3000/", topFrame: false }, { inFrame: true })).toBe(true)
    expect(gateOpen({ href: "http://localhost:3000/?float=frame", topFrame: false }, { inFrame: true })).toBe(false)
    expect(gateOpen({ href: "https://example.com/", topFrame: false }, { inFrame: true })).toBe(false)
    expect(gateOpen({ href: "https://example.com/", topFrame: false }, { anyHost: true, inFrame: true })).toBe(true)
  })

  it("anyHost lets panels open on any address including desktop/webview protocols, still only in the top frame", () => {
    expect(gateOpen(top("https://staging.example.com/"), { anyHost: true })).toBe(true)
    expect(gateOpen(top("https://staging.example.com/?float=hide"), { anyHost: true })).toBe(false)
    expect(gateOpen({ href: "https://staging.example.com/", topFrame: false }, { anyHost: true })).toBe(false)
    expect(gateOpen(top("file:///page.html"), { anyHost: true })).toBe(true)
    expect(gateOpen(top("tauri://localhost/"), { anyHost: true })).toBe(true)
    expect(gateOpen(top("app://./index.html"), { anyHost: true })).toBe(true)
    expect(gateOpen(top("capacitor://localhost/"), { anyHost: true })).toBe(true)
    expect(gateOpen(top("ftp://example.com/"), { anyHost: true })).toBe(false)
  })

  it("reads ?float=hide and ?float once on load into localStorage without mutating location or history", () => {
    const store = new Map<string, string>()
    let events = 0
    const makeWin = (href: string) => {
      const w: Record<string, unknown> = {
        location: { href },
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => void store.set(k, v),
          removeItem: (k: string) => void store.delete(k),
        },
        dispatchEvent: () => {
          events++
          return true
        },
      }
      w.top = w
      return w as unknown as Window
    }

    const w1 = makeWin("http://localhost:3000/?float=hide")
    expect(isToolsHidden(w1)).toBe(true)
    expect(store.get(HIDDEN_KEY)).toBe("1")
    expect(pagePlace(w1)?.hidden).toBe(true)

    // Toggling via hotkey or button works on the same ?float=hide URL without mutating location.
    expect(toggleToolsHidden(w1)).toBe(false)
    expect(store.get(HIDDEN_KEY)).toBeUndefined()
    expect(isToolsHidden(w1)).toBe(false)
    expect(events).toBe(1)

    // Hiding via button persists across a fresh load with no query param.
    setToolsHidden(w1, true)
    expect(store.get(HIDDEN_KEY)).toBe("1")
    const w2 = makeWin("http://localhost:3000/about")
    expect(isToolsHidden(w2)).toBe(true)
    expect(gateOpen(pagePlace(w2)!)).toBe(false)

    // Opening with ?float shows it again and clears localStorage.
    const w3 = makeWin("http://localhost:3000/about?float")
    expect(isToolsHidden(w3)).toBe(false)
    expect(store.get(HIDDEN_KEY)).toBeUndefined()
    expect(gateOpen(pagePlace(w3)!)).toBe(true)
  })

  it("fails closed when process is undefined and no dev signal is present", () => {
    expect(resolveProductionEnv({})).toBe(true)
    expect(resolveProductionEnv({ nodeEnv: undefined, metaEnv: undefined })).toBe(true)
    expect(resolveProductionEnv({ nodeEnv: "production" })).toBe(true)
    expect(resolveProductionEnv({ nodeEnv: "staging" })).toBe(true)
    expect(resolveProductionEnv({ metaEnv: { PROD: true } })).toBe(true)
    expect(resolveProductionEnv({ nodeEnv: "development" })).toBe(false)
    expect(resolveProductionEnv({ nodeEnv: "test" })).toBe(false)
    expect(resolveProductionEnv({ metaEnv: { DEV: true } })).toBe(false)
    expect(resolveProductionEnv({ devFlag: true })).toBe(false)
    expect(resolveProductionEnv({ productionOptIn: true })).toBe(false)
  })

  it("exposes PANEL_UI_CLASS as floatprompt-ui", () => {
    expect(PANEL_UI_CLASS).toBe("floatprompt-ui")
  })

  it("always draws whatever the address says, in any frame", () => {
    expect(gateOpen({ href: "file:///page.html", topFrame: false }, { always: true })).toBe(true)
    expect(gateOpen({ href: "tauri://localhost/", topFrame: false }, { always: true })).toBe(true)
  })

  it("reads local hosts including 0.0.0.0 and 127.x.x.x", () => {
    for (const host of ["localhost", "0.0.0.0", "127.0.0.1", "127.0.0.2", "127.10.20.30", "[::1]", "app.localhost", "a.b.localhost"]) {
      expect(isLocalHost(host)).toBe(true)
    }
    for (const host of ["localhost.com", "mylocalhost", "example.com", "10.0.0.1", "192.168.1.20", "::1"]) {
      expect(isLocalHost(host)).toBe(false)
    }
  })

  it("asksForFloat and asksToHideFloat read the query only", () => {
    expect(asksForFloat("http://x.localhost/?float")).toBe(true)
    expect(asksForFloat("http://x.localhost/?float=frame")).toBe(false)
    expect(asksForFloat("http://x.localhost/?float=hide")).toBe(false)
    expect(asksForFloat("http://x.localhost/?Float")).toBe(false)
    expect(asksToHideFloat("http://x.localhost/?float=hide")).toBe(true)
    expect(asksToHideFloat("http://x.localhost/?float")).toBe(false)
  })

  it("reads the script tag's attributes, and options given in code win one by one", () => {
    const tag = (names: string[]) => ({ hasAttribute: (n: string) => names.includes(n) }) as unknown as Element
    expect(scriptOptions(tag(["data-floatprompt-any-host"]))).toEqual({ anyHost: true })
    expect(scriptOptions(tag(["data-floatprompt-always"]))).toEqual({ always: true })
    expect(scriptOptions(tag(["data-floatprompt-in-frame"]))).toEqual({ inFrame: true })
    expect(scriptOptions(null)).toEqual({})
    expect(mergeGate({ always: true }, { always: false })).toEqual({ always: false })
    expect(mergeGate({ anyHost: true, inFrame: true }, {})).toEqual({ anyHost: true, inFrame: true })
  })

  it("vite plugin uses root-relative paths for base './' in dev and parses pathname for absolute URL bases", () => {
    const relPlugin = viteFloatprompt()
    relPlugin.configResolved({ base: "./" })
    const relMiddlewares: string[] = []
    relPlugin.configureServer({ middlewares: { use: (p) => relMiddlewares.push(p) } })
    expect(relMiddlewares).toEqual(["/@floatprompt/floatprompt.js", "/@floatprompt/panel.js"])
    const relTags = relPlugin.transformIndexHtml("<html></html>", { server: {} })
    expect(relTags).toHaveLength(1)
    expect(relTags[0]?.children).toContain('"/@floatprompt/floatprompt.js"')
    expect(relTags[0]?.children).toContain('"/@floatprompt/panel.js"')

    const urlPlugin = viteFloatprompt({ production: true })
    urlPlugin.configResolved({ base: "https://cdn.example.com/sub/" })
    const urlMiddlewares: string[] = []
    urlPlugin.configureServer({ middlewares: { use: (p) => urlMiddlewares.push(p) } })
    expect(urlMiddlewares).toEqual(["/sub/@floatprompt/floatprompt.js", "/sub/@floatprompt/panel.js"])
    const devTags = urlPlugin.transformIndexHtml("<html></html>", { server: {} })
    expect(devTags).toHaveLength(1)
    expect(devTags[0]?.children).toContain('"/sub/@floatprompt/floatprompt.js"')
    expect(devTags[0]?.children).toContain('"/sub/@floatprompt/panel.js"')
    const prodTags = urlPlugin.transformIndexHtml("<html></html>")
    expect(prodTags[1]?.children).toContain('"https://cdn.example.com/sub/floatprompt-panel.js"')
  })
})

const DECLARATION = {
  panel: "Card",
  top: [{ type: "switch", label: "Spacing grips", value: false }],
  controls: {
    radius: [24, 0, 64],
    visible: true,
    accent: "#a78bfa",
    title: "Pricing",
    padding: { type: "slider", value: 16, min: 0, max: 64, unit: "px" },
    readFromPage: { type: "slider", min: 0, max: 64, target: ".card", property: "gap" },
    shadow: { type: "group", controls: { blur: { type: "slider", value: 12, min: 0, max: 40 } } },
    folder: { _collapsed: true, scale: 1.2 },
    follows: { type: "color", follows: "Accent" },
    replay: { type: "action" },
  },
  groups: [{ label: "Layout", controls: [{ type: "choice", label: "Layout mode", options: ["Stack", "Grid", "Flow"], value: "Grid" }] }],
  rows: [{ type: "image", id: "cover", images: ["/a.png", "/b.png"], value: 1 }],
}

describe("a panel that draws nothing", () => {
  it("knows the declaration's code values, short forms and folders included, by the store's ids", () => {
    expect(declarationValues(DECLARATION)).toEqual({
      radius: 24,
      visible: true,
      accent: "#a78bfa",
      title: "Pricing",
      padding: 16,
      blur: 12,
      scale: 1.2,
      "layout-mode": "Grid",
      cover: "/b.png",
    })
  })

  it("leaves out what only the page knows, actions, colors that follow another, and the Spacing grips switch", () => {
    const values = declarationValues(DECLARATION)
    for (const id of ["readFromPage", "follows", "replay", "Spacing grips", "spacing-grips"]) expect(values).not.toHaveProperty(id)
  })

  it("hands back its values, moves them for subscribers, and touches nothing", () => {
    const panel = inertPanel("card", DECLARATION)
    expect(panel.drawn).toBe(false)
    expect(panel.element).toBeUndefined()
    expect(panel.store).toBeUndefined()
    expect(panel.values.padding).toBe(16)
    const heard: Array<[string, unknown]> = []
    const stop = panel.subscribe((c) => heard.push([c.id, c.value]))
    expect(panel.setValue("padding", 20)).toBe(true)
    expect(panel.setValue("padding", "20")).toBe(false)
    expect(panel.setValue("nothing", 1)).toBe(false)
    panel.resetValues()
    stop()
    panel.setValue("padding", 30)
    expect(heard).toEqual([
      ["padding", 20],
      ["padding", 16],
    ])
    expect(panel.floatData().values).toEqual([])
    expect(panel.open).toBe(false)
    panel.destroy()
  })

  it("is what a production build's floatPrompt() returns, and it's never enabled", () => {
    const panel = productionPanel("card", DECLARATION)
    expect(panel.drawn).toBe(false)
    expect(panel.values.radius).toBe(24)
    expect(productionPanel.enabled()).toBe(false)
  })

  it("is what floatprompt/auto returns with no page to draw on, and respects NODE_ENV=production unless bypassed", () => {
    expect(autoPanel.enabled()).toBe(false)
    const panel = autoPanel("card", DECLARATION)
    expect(panel.drawn).toBe(false)
    expect(panel.values.visible).toBe(true)

    const prevEnv = process.env.NODE_ENV
    const g = globalThis as Record<string, unknown>
    const prevProd = g.__FLOATPROMPT_PRODUCTION__
    const prevWin = g.window
    const fakeWin: Record<string, unknown> = { location: { href: "http://localhost:3000/?float" } }
    fakeWin.top = fakeWin
    try {
      g.window = fakeWin
      process.env.NODE_ENV = "production"
      delete g.__FLOATPROMPT_PRODUCTION__
      expect(autoPanel.enabled()).toBe(false)
      expect(autoPanel("card", DECLARATION).drawn).toBe(false)
      g.__FLOATPROMPT_PRODUCTION__ = true
      expect(autoPanel.enabled()).toBe(true)
    } finally {
      process.env.NODE_ENV = prevEnv
      if (prevProd === undefined) delete g.__FLOATPROMPT_PRODUCTION__
      else g.__FLOATPROMPT_PRODUCTION__ = prevProd
      if (prevWin === undefined) delete g.window
      else g.window = prevWin
    }
  })

  it("floatPrompt.enabled() never touches localStorage on rejected hosts, iframes, or ?float=frame", () => {
    const g = globalThis as Record<string, unknown>
    const prevWin = g.window
    const makeTrackedWin = (href: string, frame = false) => {
      const storage = new Map<string, string>()
      const getItem = vi.fn((k: string) => storage.get(k) ?? null)
      const setItem = vi.fn((k: string, v: string) => void storage.set(k, v))
      const removeItem = vi.fn((k: string) => void storage.delete(k))
      const w: Record<string, unknown> = {
        location: { href },
        top: {},
        localStorage: { getItem, setItem, removeItem },
      }
      if (!frame) w.top = w
      return { w, storage, getItem, setItem, removeItem }
    }

    try {
      for (const [href, frame] of [
        ["https://example.com/?float=hide", false],
        ["https://example.com/?float", false],
        ["http://localhost:3000/?float=hide", true],
        ["http://localhost:3000/?float=frame", false],
      ] as const) {
        for (const enabled of [rootPanel.enabled, autoPanel.enabled]) {
          const { w, storage, getItem, setItem, removeItem } = makeTrackedWin(href, frame)
          g.window = w
          expect(enabled()).toBe(false)
          expect(getItem).not.toHaveBeenCalled()
          expect(setItem).not.toHaveBeenCalled()
          expect(removeItem).not.toHaveBeenCalled()
          expect(storage.size).toBe(0)
        }
      }

      // Allowed local page with ?float=hide returns false and records hidden state
      for (const enabled of [rootPanel.enabled, autoPanel.enabled]) {
        const { w, storage, setItem } = makeTrackedWin("http://localhost:3000/?float=hide", false)
        g.window = w
        expect(enabled()).toBe(false)
        expect(setItem).toHaveBeenCalledWith(HIDDEN_KEY, "1")
        expect(storage.get(HIDDEN_KEY)).toBe("1")
      }

      // Allowed non-local page with anyHost: true returns true
      for (const enabled of [rootPanel.enabled, autoPanel.enabled]) {
        const { w } = makeTrackedWin("https://example.com/?float", false)
        g.window = w
        expect(enabled({ anyHost: true })).toBe(true)
      }
    } finally {
      if (prevWin === undefined) delete g.window
      else g.window = prevWin
    }
  })
})

describe("the store's code moves under it (hot reload, a late target)", () => {
  const store = () => {
    const s = new FloatStore()
    s.add({ id: "padding", label: "Padding", type: "slider", code: 24 })
    return s
  }

  it("a value nobody changed follows the new code, and subscribers hear it as the code's, not a floatchange", () => {
    const s = store()
    const heard: unknown[] = []
    let floatchanges = 0
    s.subscribe((c) => heard.push(c))
    s.addEventListener("floatchange", () => floatchanges++)
    expect(s.recode("padding", 32)).toBe(true)
    expect(s.get("padding")).toMatchObject({ code: 32, page: 32, changed: false })
    expect(heard).toEqual([{ id: "padding", value: 32, previous: 24, setBy: "person", committed: true, revision: 1, code: true }])
    expect(floatchanges).toBe(0)
  })

  it("a changed value stays as the person left it, and leaves the changed list once it equals the new code", () => {
    const s = store()
    s.set("padding", 40)
    s.recode("padding", 30)
    expect(s.get("padding")).toMatchObject({ code: 30, page: 40, changed: true, setBy: "person" })
    s.recode("padding", 40)
    expect(s.get("padding")).toMatchObject({ code: 40, page: 40, changed: false })
    expect(s.get("padding")?.setBy).toBeUndefined()
    expect(s.changedCount()).toBe(0)
  })

  it("an error comes and goes with it, and a recode that moves nothing says so", () => {
    const s = store()
    expect(s.recode("padding", 24)).toBe(false)
    s.recode("padding", 24, "Nothing on this page matches \".card\".")
    expect(s.get("padding")?.error).toContain("Nothing")
    s.recode("padding", 24)
    expect(s.get("padding")?.error).toBeUndefined()
    expect(() => s.recode("padding", "24px")).toThrow(/holds a number/)
    expect(() => s.recode("gap", 1)).toThrow(/no value "gap"/)
  })

  it("a commit after a recode that followed the code fires nothing when it lands on the same value", () => {
    const s = store()
    let floatchanges = 0
    s.addEventListener("floatchange", () => floatchanges++)
    s.recode("padding", 32)
    expect(s.set("padding", 32)).toBe(false)
    expect(floatchanges).toBe(0)
  })
})
