import { Ajv2020 } from "ajv/dist/2020.js"
import { describe, expect, it } from "vitest"
import floatDataSchema from "../src/panel/floatdata.schema.json" with { type: "json" }
import { buildIdExporter, DECLARED_SCOPE, FloatLedger, identifyElement, scopeChangedCount } from "../src/panel/ledger.ts"
import { floatDataRecord } from "../src/panel/floatdata.ts"
import { FloatStore, type FloatValue } from "../src/panel/store.ts"

const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true, strictRequired: false })
const validateRecord = ajv.compile(floatDataSchema)

describe("FloatLedger helpers", () => {
  it("keeps declared ids bare, keeps unique picked ids bare, and qualifies colliding id families together", () => {
    const exportId = buildIdExporter([
      { scope: DECLARED_SCOPE, id: "width" },
      { scope: DECLARED_SCOPE, id: "padding" },
      { scope: "div.card:nth-of-type(1)", id: "padding" },
      { scope: "div.card:nth-of-type(1)", id: "padding-top" },
      { scope: "div.card:nth-of-type(1)", id: "border-radius" },
      { scope: "h1.headline", id: "font-size" },
    ])

    expect(exportId(DECLARED_SCOPE, "width")).toBe("width")
    expect(exportId(DECLARED_SCOPE, "padding")).toBe("padding")
    expect(exportId("div.card:nth-of-type(1)", "padding")).toBe("div.card:nth-of-type(1)::padding")
    expect(exportId("div.card:nth-of-type(1)", "padding-top")).toBe("div.card:nth-of-type(1)::padding-top")
    // Non-colliding picked ids stay bare.
    expect(exportId("div.card:nth-of-type(1)", "border-radius")).toBe("border-radius")
    expect(exportId("h1.headline", "font-size")).toBe("font-size")
  })

  it("qualifies both picked scopes when two picked scopes share the same id family", () => {
    const exportId = buildIdExporter([
      { scope: "div.card:nth-of-type(1)", id: "padding" },
      { scope: "div.card:nth-of-type(1)", id: "padding-left" },
      { scope: '[data-floatid="pro-card"]', id: "padding" },
      { scope: '[data-floatid="pro-card"]', id: "border-radius" },
    ])
    expect(exportId("div.card:nth-of-type(1)", "padding")).toBe("div.card:nth-of-type(1)::padding")
    expect(exportId("div.card:nth-of-type(1)", "padding-left")).toBe("div.card:nth-of-type(1)::padding-left")
    expect(exportId('[data-floatid="pro-card"]', "padding")).toBe('[data-floatid="pro-card"]::padding')
    expect(exportId('[data-floatid="pro-card"]', "border-radius")).toBe("border-radius")
  })

  it("preserves @mode suffix on declared ids while keeping picked ids mode-free", () => {
    const mode = { name: "phone", media: "(max-width: 600px)", many: true }
    const exportId = buildIdExporter([
      { scope: DECLARED_SCOPE, id: "padding", mode },
      { scope: "div.card", id: "padding" },
    ])
    expect(exportId(DECLARED_SCOPE, "padding", mode)).toBe("padding@phone")
    expect(exportId("div.card", "padding")).toBe("div.card::padding")
  })

  it("counts changed values per scope folding sides equal to their changed all-around value", () => {
    const mk = (id: string, page: number, code: number): FloatValue => ({
      id,
      label: id,
      type: "slider",
      page,
      code,
      changed: page !== code,
    })
    expect(scopeChangedCount([mk("padding", 40, 24), mk("padding-top", 40, 24), mk("padding-right", 40, 24), mk("padding-bottom", 40, 24), mk("padding-left", 40, 24)])).toBe(1)
    expect(scopeChangedCount([mk("padding", 24, 24), mk("padding-top", 40, 24), mk("padding-left", 16, 24)])).toBe(2)
  })

  it("emits valid floatdata/1 records for multi-scope disambiguated ids", () => {
    const values: FloatValue[] = [
      { id: "width", label: "Max width", type: "slider", page: 1120, code: 1080, changed: true, target: ":root", property: "--max-width", unit: "px", setBy: "person" },
      { id: "div.card:nth-of-type(1)::padding", label: "All", group: "div.card › Spacing", type: "slider", page: 40, code: 24, changed: true, target: "div.card:nth-of-type(1)", property: "padding", unit: "px", setBy: "person" },
    ]
    const record = floatDataRecord(values, {
      id: "landing",
      revision: 3,
      address: "http://localhost:4321/r01.html",
      viewport: "1200×800",
      setAsDefault: [
        {
          time: "11:45 AM",
          scope: "Landing",
          values: [
            { id: "width", value: 1120 },
            { id: "div.card:nth-of-type(1)::padding", value: 40 },
          ],
          setBy: "person",
        },
      ],
    })
    expect(validateRecord(record)).toBe(true)
  })

  it("keeps multi-mode Set as default ids clean across reloads without doubling @mode", () => {
    const storeMap = new Map<string, string>()
    const localStorage = {
      get length() {
        return storeMap.size
      },
      key: (i: number) => [...storeMap.keys()][i] ?? null,
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v)
      },
      removeItem: (k: string) => {
        storeMap.delete(k)
      },
    }
    const win = {
      innerWidth: 500,
      innerHeight: 800,
      location: { href: "http://localhost:4321/demo" },
      localStorage,
      matchMedia: (q: string) => ({ matches: q.includes("600px") }),
    }
    const doc = {
      defaultView: win,
      documentElement: {},
      createElement: () => ({ type: "", dataset: {}, textContent: "", remove() {} }),
      addEventListener() {},
      removeEventListener() {},
    } as unknown as Document
    const decl = {
      panel: "Card",
      modes: { phone: "(max-width: 600px)", desktop: "(min-width: 601px)" },
      controls: { radius: { type: "slider" as const, label: "Radius", min: 0, max: 32, value: 12, unit: "px" } },
    }
    const mount = (l: FloatLedger) => {
      const c = [{ ...decl.controls.radius, id: "radius" }]
      const known = l.prepareScope(DECLARED_SCOPE, decl, c, true)
      const s = new FloatStore()
      const k = known.get("radius")
      s.add({ id: "radius", label: "Radius", type: "slider", code: k?.code ?? 12, page: c[0]!.value, ...(k?.setBy ? { setBy: k.setBy } : {}) })
      l.attachView(DECLARED_SCOPE, { append() {}, dispatchEvent() {} } as unknown as HTMLElement, s)
      return s
    }

    const first = new FloatLedger("card", decl, doc)
    const s1 = mount(first)
    s1.set("radius", 24, "person")
    const def1 = first.setAsDefault(new Date("2026-12-01T12:00:00"))
    expect(def1.values).toEqual([{ id: "radius@phone", value: 24 }])
    first.destroy()

    // Reload twice: id must stay "radius@phone", never "radius@phone@phone".
    for (let reload = 0; reload < 2; reload++) {
      const next = new FloatLedger("card", decl, doc)
      mount(next)
      const fd = next.floatData()
      expect(fd.setAsDefault).toHaveLength(1)
      expect(fd.setAsDefault[0]?.values).toEqual([{ id: "radius@phone", value: 24 }])
      expect(validateRecord(fd)).toBe(true)
      next.destroy()
    }
  })

  it("survives restricted localStorage enumeration during restorePicked() and refreshes storageKey on SPA route changes", () => {
    const restrictedStorage = {
      get length(): number {
        throw new Error("SecurityError: storage blocked")
      },
      key(): string | null {
        throw new Error("SecurityError: storage blocked")
      },
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    }
    const location = { href: "http://localhost:4321/page-a", pathname: "/page-a" }
    const win = {
      innerWidth: 800,
      innerHeight: 600,
      location,
      localStorage: restrictedStorage,
      matchMedia: () => ({ matches: false }),
    }
    const doc = {
      defaultView: win,
      documentElement: {},
      createElement: () => ({ type: "", dataset: {}, textContent: "", remove() {} }),
      addEventListener() {},
      removeEventListener() {},
    } as unknown as Document
    const decl = { panel: "Card", controls: { radius: { type: "slider" as const, label: "Radius", min: 0, max: 32, value: 12 } } }
    const ledger = new FloatLedger("card", decl, doc)

    expect(() => ledger.restorePicked()).not.toThrow()
    expect(ledger.storageKey).toContain("/page-a")

    // Simulate SPA route navigation.
    location.href = "http://localhost:4321/page-b"
    location.pathname = "/page-b"
    expect(ledger.storageKey).toContain("/page-b")
    expect(ledger.onRouteChange(false)).toBe(true)
    expect(ledger.onRouteChange(false)).toBe(false)
    expect(ledger.storageKey).toContain("/page-b")
    ledger.destroy()
  })

  it("falls back to React dev fiber for component and _debugSource when no page bridge is present", () => {
    const fakeEl = {
      __reactFiber$abc123: {
        type: "div",
        _debugSource: { fileName: "src/components/HeroCard.tsx", lineNumber: 42 },
        return: {
          type: Object.assign(function HeroCard() {}, { displayName: "HeroCard" }),
          return: null,
        },
      },
    } as unknown as Element

    expect(identifyElement(null, fakeEl)).toEqual({
      component: "HeroCard",
      source: "src/components/HeroCard.tsx:42",
    })

    // Bridge identity wins when present, with React filling any missing field.
    const winWithPartialBridge = {
      FloatPromptPageBridge: {
        identify: () => ({ component: "BridgeHero" }),
      },
    } as unknown as Window
    expect(identifyElement(winWithPartialBridge, fakeEl, true)).toEqual({
      component: "BridgeHero",
      source: "src/components/HeroCard.tsx:42",
    })
  })

  it("omits the floatdata script node when nothing changed and writes it on change, default, or comment", () => {
    let appended: Array<{ type: string; dataset: Record<string, string>; textContent: string; removed?: boolean; remove: () => void }> = []
    let hasComments = false
    const win = {
      innerWidth: 900,
      innerHeight: 700,
      location: { href: "http://localhost:3000/" },
      matchMedia: () => ({ matches: false }),
    }
    const listeners = new Map<string, Set<() => void>>()
    const doc = {
      defaultView: win,
      documentElement: {},
      createElement: () => {
        const el = {
          type: "",
          dataset: {} as Record<string, string>,
          textContent: "",
          removed: false,
          remove() {
            el.removed = true
            appended = appended.filter((n) => n !== el)
          },
        }
        return el
      },
      addEventListener: (type: string, fn: () => void) => {
        const set = listeners.get(type) ?? new Set()
        set.add(fn)
        listeners.set(type, set)
      },
      removeEventListener: (type: string, fn: () => void) => {
        listeners.get(type)?.delete(fn)
      },
    } as unknown as Document
    const root = {
      append: (n: (typeof appended)[number]) => appended.push(n),
      dispatchEvent: () => true,
    } as unknown as HTMLElement
    const decl = { panel: "Card", controls: { radius: { type: "slider" as const, label: "Radius", min: 0, max: 32, value: 12 } } }
    const ledger = new FloatLedger("card", decl, doc, { hasComments: () => hasComments })
    const c = [{ ...decl.controls.radius, id: "radius" }]
    ledger.prepareScope(DECLARED_SCOPE, decl, c, true)
    const store = new FloatStore()
    store.add({ id: "radius", label: "Radius", type: "slider", code: 12, page: 12 })
    ledger.attachView(DECLARED_SCOPE, root, store)

    // Unchanged with no defaults and no comments: script node is omitted.
    expect(appended).toHaveLength(0)

    // Changing a value writes the script node.
    store.set("radius", 24, "person")
    expect(appended).toHaveLength(1)
    expect(JSON.parse(appended[0]!.textContent).values[0]).toMatchObject({ id: "radius", page: 24, changed: true })

    // Resetting back to code removes the script node again.
    store.set("radius", 12, "person")
    expect(appended).toHaveLength(0)

    // Comments trigger writing the script node even when no control values changed.
    hasComments = true
    for (const fn of listeners.get("floatcomment") ?? []) fn()
    expect(appended).toHaveLength(1)

    hasComments = false
    for (const fn of listeners.get("floatcomment") ?? []) fn()
    expect(appended).toHaveLength(0)

    ledger.destroy()
  })
})
