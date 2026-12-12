// The address and frame decide whether any integration is allowed, independently of panel visibility.
import { runInNewContext } from "node:vm"
import { describe, expect, it, vi } from "vitest"
import { pageAllowed, REEVALUATE_EVENT } from "../src/panel/gate.ts"
import { createLazyFloatPrompt, loadPanelEngine, mountLazyAdapter } from "../src/panel/runtime.ts"
import { floatprompt } from "../src/vite.ts"

// Minimal React hook harness for testing <FloatPrompt /> lifecycle and effect dependencies in Node.
const reactHarness = vi.hoisted(() => {
  let cursor = 0
  let hooks: unknown[] = []
  let effects: Array<{ idx: number; fn: () => void | (() => void); deps: unknown[] | undefined }> = []
  let cleanups: Array<(() => void) | undefined> = []

  const depsChanged = (prev: unknown[] | undefined, next: unknown[] | undefined) => {
    if (!prev || !next || prev.length !== next.length) return true
    return next.some((v, i) => !Object.is(v, prev[i]))
  }

  return {
    useRef<T>(initial: T) {
      const i = cursor++
      if (!(i in hooks)) hooks[i] = { current: initial }
      return hooks[i] as { current: T }
    },
    useState<T>(initial: T | (() => T)) {
      const i = cursor++
      if (!(i in hooks)) hooks[i] = typeof initial === "function" ? (initial as () => T)() : initial
      const setState = (next: T | ((prev: T) => T)) => {
        hooks[i] = typeof next === "function" ? (next as (prev: T) => T)(hooks[i] as T) : next
      }
      return [hooks[i] as T, setState] as const
    },
    useEffect(fn: () => void | (() => void), deps?: unknown[]) {
      const i = cursor++
      const prev = hooks[i] as { deps: unknown[] | undefined } | undefined
      if (!prev || depsChanged(prev.deps, deps)) {
        hooks[i] = { deps }
        effects.push({ idx: i, fn, deps })
      }
    },
    mount<P>(Component: (props: P) => unknown, initialProps: P) {
      hooks = []
      cleanups = []
      const render = (props: P) => {
        cursor = 0
        effects = []
        Component(props)
        for (const eff of effects) {
          cleanups[eff.idx]?.()
          const cleanup = eff.fn()
          cleanups[eff.idx] = typeof cleanup === "function" ? cleanup : undefined
        }
      }
      render(initialProps)
      return {
        rerender: render,
        unmount: () => {
          for (let i = cleanups.length - 1; i >= 0; i--) {
            cleanups[i]?.()
            cleanups[i] = undefined
          }
        },
      }
    },
  }
})

vi.mock("react", () => ({
  useRef: reactHarness.useRef,
  useState: reactHarness.useState,
  useEffect: reactHarness.useEffect,
}))
vi.mock("../src/floatprompt.js", () => ({}))

import { FloatPrompt } from "../src/react.ts"

function page(href: string, frame = false, opts: { hasPanel?: boolean } = {}) {
  const events: string[] = []
  const listeners = new Map<string, Set<(e: Event) => void>>()
  const storage = new Map<string, string>()
  let hasPanel = opts.hasPanel ?? false
  const win: Record<string, unknown> = {
    location: new URL(href),
    top: {} as unknown,
    addEventListener: (type: string, fn: (e: Event) => void) => {
      events.push(type)
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    },
    removeEventListener: (type: string, fn: (e: Event) => void) => {
      listeners.get(type)?.delete(fn)
    },
    dispatchEvent: (event: Event) => {
      for (const fn of [...(listeners.get(event.type) ?? [])]) fn(event)
      return true
    },
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    },
  }
  if (!frame) win.top = win
  const scripts: { src: string; async: boolean; onload?: () => void; onerror?: () => void }[] = []
  const boot = floatprompt().transformIndexHtml("", { server: {} })
  for (const tag of boot) {
    expect(tag.attrs?.src).toBeUndefined()
    runInNewContext(tag.children!, {
      window: win,
      URLSearchParams,
      Event,
      setTimeout,
      clearTimeout,
      queueMicrotask,
      document: {
        querySelector: () => (hasPanel ? {} : null),
        createElement: () => ({ setAttribute: () => {} }),
        body: { appendChild: (script: typeof scripts[number]) => scripts.push(script) },
      },
      localStorage: win.localStorage,
    })
  }
  return {
    win: win as unknown as Window & Record<string, unknown>,
    scripts,
    events,
    storage,
    setHasPanel: (v: boolean) => {
      hasPanel = v
    },
    navigate: (nextHref: string, eventType: "popstate" | "hashchange") => {
      win.location = new URL(nextHref)
      ;(win.dispatchEvent as (e: Event) => boolean)(new Event(eventType))
    },
  }
}

function makeFakeWindow(href: string, frame = false) {
  const listeners = new Map<string, Set<(e: Event) => void>>()
  const dispatched: string[] = []
  const storage = new Map<string, string>()
  const win: Record<string, unknown> = {
    location: new URL(href),
    top: {} as unknown,
    addEventListener: (type: string, fn: (e: Event) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    },
    removeEventListener: (type: string, fn: (e: Event) => void) => {
      listeners.get(type)?.delete(fn)
    },
    dispatchEvent: (event: Event) => {
      dispatched.push(event.type)
      for (const fn of [...(listeners.get(event.type) ?? [])]) fn(event)
      return true
    },
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    },
  }
  if (!frame) win.top = win
  return { win: win as unknown as Window & Record<string, unknown>, dispatched, storage }
}

const flushMacrotask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const flushMicrotasks = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

describe("development entry points", () => {
  it.each([
    ["https://example.com/?float", false],
    ["http://192.168.1.20/?float=hide", false],
    ["http://localhost/?float=hide", true],
    ["http://localhost/?float=frame", false],
  ] as const)("leave %s (iframe %s) alone before loading the client", (href, frame) => {
    const { win, scripts, events, storage } = page(href, frame)
    expect(pageAllowed(win)).toBe(false)
    expect(scripts).toEqual([])
    expect(events).toEqual([])
    expect(storage.size).toBe(0)
  })

  it("keeps the bridge and shortcut on hidden local pages, without fetching the panel", () => {
    const { win, scripts, events } = page("http://localhost/?float=hide")
    expect(pageAllowed(win)).toBe(true)
    expect(events).toContain("keydown")
    expect(scripts.map((s) => s.src)).toEqual(["/@floatprompt/floatprompt.js"])
  })

  it("executes the bridge before the panel regardless of which finishes downloading first", () => {
    const { scripts } = page("http://localhost/")
    expect(scripts.map((s) => [s.src, s.async])).toEqual([
      ["/@floatprompt/floatprompt.js", false],
      ["/@floatprompt/panel.js", false],
    ])
    expect(floatprompt().transformIndexHtml("")).toEqual([])
  })

  it("preserves explicit host and frame opt-ins independently", () => {
    const { win } = page("https://example.com/", true)
    expect(pageAllowed(win, { anyHost: true })).toBe(false)
    expect(pageAllowed(win, { inFrame: true })).toBe(false)
    expect(pageAllowed(win, { anyHost: true, inFrame: true })).toBe(true)
    expect(pageAllowed(win, { always: true })).toBe(true)
  })

  it("custom controls reuse Vite's editor and mount before Vite's zero-config panel without thrashing", async () => {
    const { win, scripts, setHasPanel } = page("http://localhost/")
    vi.stubGlobal("window", win)
    try {
      const customMounted = loadPanelEngine().then((engine) => {
        setHasPanel(true)
        return engine
      })
      const engine = { floatPrompt: vi.fn(), declareFrom: vi.fn() }
      Object.assign(win, { FloatPrompt: engine })
      scripts[1]!.onload!()
      expect(await customMounted).toBe(engine)
      expect(await loadPanelEngine()).toBe(engine)
      await flushMacrotask()
      // Framework controls mounted on microtasks before Vite's setTimeout(mount, 0), so __floatprompt_page__ never thrashed.
      expect(engine.floatPrompt).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("Vite mounts zero-config once when no custom panel claims the page and coalesces duplicate reevaluate calls", async () => {
    const { win, scripts, setHasPanel } = page("http://localhost/")
    const destroy = vi.fn()
    const engine = {
      floatPrompt: vi.fn(() => {
        setHasPanel(true)
        return { destroy }
      }),
      declareFrom: vi.fn(),
    }
    Object.assign(win, { FloatPrompt: engine })
    scripts[1]!.onload!()
    win.dispatchEvent(new Event(REEVALUATE_EVENT))
    win.dispatchEvent(new Event(REEVALUATE_EVENT))
    await flushMacrotask()
    expect(engine.floatPrompt).toHaveBeenCalledTimes(1)
    expect(engine.floatPrompt).toHaveBeenCalledWith(
      "__floatprompt_page__",
      expect.objectContaining({ panel: "FloatPrompt" }),
      { anyHost: false },
    )
  })

  it("Vite listens to popstate and hashchange, re-syncing ?float=hide and ?float", async () => {
    const { win, scripts, events, storage, setHasPanel, navigate } = page("http://localhost/")
    expect(events).toContain("popstate")
    expect(events).toContain("hashchange")
    const destroy = vi.fn(() => setHasPanel(false))
    const engine = {
      floatPrompt: vi.fn(() => {
        setHasPanel(true)
        return { destroy }
      }),
      declareFrom: vi.fn(),
    }
    Object.assign(win, { FloatPrompt: engine })
    scripts[1]!.onload!()
    await flushMacrotask()
    expect(engine.floatPrompt).toHaveBeenCalledTimes(1)

    navigate("http://localhost/?float=hide", "popstate")
    expect(storage.get("floatprompt:hidden")).toBe("1")
    expect(destroy).toHaveBeenCalledTimes(1)

    navigate("http://localhost/?float#details", "hashchange")
    expect(storage.has("floatprompt:hidden")).toBe(false)
    await flushMacrotask()
    expect(engine.floatPrompt).toHaveBeenCalledTimes(2)
  })

  it("Vite skips injecting panel.js when an ESM panel is already mounted, then injects it after unmount", () => {
    const { win, scripts, setHasPanel } = page("http://localhost/", false, { hasPanel: true })
    expect(scripts.map((s) => s.src)).toEqual(["/@floatprompt/floatprompt.js"])

    setHasPanel(false)
    win.dispatchEvent(new Event(REEVALUATE_EVENT))
    expect(scripts.map((s) => s.src)).toEqual(["/@floatprompt/floatprompt.js", "/@floatprompt/panel.js"])
  })

  it("mountLazyAdapter and createLazyFloatPrompt dispatch floatprompt:reevaluate on destroy only when drawn", async () => {
    const { win, dispatched } = makeFakeWindow("http://localhost/")
    const destroy = vi.fn()
    const drawnCtrl = {
      name: "card",
      drawn: true,
      values: { gap: 16 },
      records: [],
      problems: [],
      subscribe: () => () => {},
      setValue: () => false,
      setValues: () => {},
      resetValues: () => {},
      setOpen: () => {},
      open: false,
      corner: "bottom-right" as const,
      setCorner: () => {},
      setStatus: () => {},
      floatData: () => ({ version: 1, panel: "card", values: [] }),
      storageKey: "card",
      destroy,
    }
    const engine = { floatPrompt: vi.fn(() => drawnCtrl), declareFrom: vi.fn() }
    win.__floatpromptVitePanel = Promise.resolve(engine)
    vi.stubGlobal("window", win)
    vi.stubGlobal("document", {})
    try {
      // mountLazyAdapter: drawn -> unmount dispatches reevaluate
      const stopAdapter = mountLazyAdapter("card", { controls: { gap: [16, 0, 64] } }, {}, () => {})
      await flushMicrotasks()
      expect(engine.floatPrompt).toHaveBeenCalledTimes(1)
      dispatched.length = 0
      stopAdapter()
      expect(destroy).toHaveBeenCalledTimes(1)
      expect(dispatched).toEqual([REEVALUATE_EVENT])

      // mountLazyAdapter: unmounted before draw -> no reevaluate
      dispatched.length = 0
      const stopEarly = mountLazyAdapter("card", { controls: { gap: [16, 0, 64] } }, {}, () => {})
      stopEarly()
      expect(dispatched).toEqual([])

      // createLazyFloatPrompt: drawn -> destroy dispatches reevaluate
      const lazy = createLazyFloatPrompt(async () => engine as never, "card", { controls: { gap: [16, 0, 64] } })
      await flushMicrotasks()
      expect(lazy.drawn).toBe(true)
      dispatched.length = 0
      lazy.destroy()
      expect(destroy).toHaveBeenCalledTimes(2)
      expect(dispatched).toEqual([REEVALUATE_EVENT])

      // createLazyFloatPrompt: destroyed before draw -> no reevaluate
      dispatched.length = 0
      const lazyEarly = createLazyFloatPrompt(async () => engine as never, "card", { controls: { gap: [16, 0, 64] } })
      lazyEarly.destroy()
      expect(dispatched).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("<FloatPrompt controls /> dispatches floatprompt:reevaluate on unmount when drawn", async () => {
    const { win, dispatched } = makeFakeWindow("http://localhost/")
    const destroy = vi.fn()
    const engine = {
      floatPrompt: vi.fn(() => ({ drawn: true, destroy })),
      declareFrom: vi.fn(),
    }
    win.__floatpromptVitePanel = Promise.resolve(engine)
    vi.stubGlobal("window", win)
    try {
      const mounted = reactHarness.mount(FloatPrompt, {
        name: "card",
        controls: { controls: { gap: [16, 0, 64] } },
      })
      await flushMicrotasks()
      expect(engine.floatPrompt).toHaveBeenCalledTimes(1)
      dispatched.length = 0
      mounted.unmount()
      expect(destroy).toHaveBeenCalledTimes(1)
      expect(dispatched).toEqual([REEVALUATE_EVENT])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("<FloatPrompt controls options={{ anyHost, always, inFrame }} /> uses effective gate options and updates when they change", async () => {
    const g = globalThis as Record<string, unknown>
    const prevAllowIframe = g.__FLOATPROMPT_ALLOW_IFRAME__

    try {
      // 1. options.anyHost on a non-local host
      {
        delete g.__FLOATPROMPT_ALLOW_IFRAME__
        const { win } = makeFakeWindow("https://staging.example.com/")
        const destroy = vi.fn()
        const engine = {
          floatPrompt: vi.fn(() => ({ drawn: true, destroy })),
          declareFrom: vi.fn(),
        }
        win.__floatpromptVitePanel = Promise.resolve(engine)
        vi.stubGlobal("window", win)

        const mounted = reactHarness.mount(FloatPrompt, {
          controls: { controls: { gap: [16, 0, 64] } },
          options: { anyHost: false },
        })
        await flushMicrotasks()
        expect(engine.floatPrompt).not.toHaveBeenCalled()

        // Changing options.anyHost triggers the effect via effectiveAnyHost dependency
        mounted.rerender({
          controls: { controls: { gap: [16, 0, 64] } },
          options: { anyHost: true },
        })
        await flushMicrotasks()
        expect(engine.floatPrompt).toHaveBeenCalledTimes(1)
        expect(engine.floatPrompt).toHaveBeenCalledWith(expect.any(String), expect.any(Object), expect.objectContaining({ anyHost: true }))
        expect(g.__FLOATPROMPT_ALLOW_IFRAME__).toBeUndefined()
        mounted.unmount()
      }

      // 2. options.inFrame in an iframe sets __FLOATPROMPT_ALLOW_IFRAME__ and mounts
      {
        delete g.__FLOATPROMPT_ALLOW_IFRAME__
        const { win } = makeFakeWindow("http://localhost/", true)
        const destroy = vi.fn()
        const engine = {
          floatPrompt: vi.fn(() => ({ drawn: true, destroy })),
          declareFrom: vi.fn(),
        }
        win.__floatpromptVitePanel = Promise.resolve(engine)
        vi.stubGlobal("window", win)

        const mounted = reactHarness.mount(FloatPrompt, {
          controls: { controls: { gap: [16, 0, 64] } },
          options: { inFrame: true },
        })
        await flushMicrotasks()
        expect(g.__FLOATPROMPT_ALLOW_IFRAME__).toBe(true)
        expect(engine.floatPrompt).toHaveBeenCalledTimes(1)
        expect(engine.floatPrompt).toHaveBeenCalledWith(expect.any(String), expect.any(Object), expect.objectContaining({ inFrame: true }))
        mounted.unmount()
      }

      // 3. options.always on a hidden non-local iframe sets __FLOATPROMPT_ALLOW_IFRAME__ and mounts
      {
        delete g.__FLOATPROMPT_ALLOW_IFRAME__
        const { win } = makeFakeWindow("https://staging.example.com/?float=hide", true)
        const destroy = vi.fn()
        const engine = {
          floatPrompt: vi.fn(() => ({ drawn: true, destroy })),
          declareFrom: vi.fn(),
        }
        win.__floatpromptVitePanel = Promise.resolve(engine)
        vi.stubGlobal("window", win)

        const mounted = reactHarness.mount(FloatPrompt, {
          controls: { controls: { gap: [16, 0, 64] } },
          options: { always: true },
        })
        await flushMicrotasks()
        expect(g.__FLOATPROMPT_ALLOW_IFRAME__).toBe(true)
        expect(engine.floatPrompt).toHaveBeenCalledTimes(1)
        expect(engine.floatPrompt).toHaveBeenCalledWith(expect.any(String), expect.any(Object), expect.objectContaining({ always: true }))
        mounted.unmount()
      }

      // 4. Explicit top-level prop overrides options.*
      {
        delete g.__FLOATPROMPT_ALLOW_IFRAME__
        const { win } = makeFakeWindow("https://staging.example.com/")
        const engine = {
          floatPrompt: vi.fn(() => ({ drawn: true, destroy: vi.fn() })),
          declareFrom: vi.fn(),
        }
        win.__floatpromptVitePanel = Promise.resolve(engine)
        vi.stubGlobal("window", win)

        const mounted = reactHarness.mount(FloatPrompt, {
          controls: { controls: { gap: [16, 0, 64] } },
          anyHost: false,
          options: { anyHost: true },
        })
        await flushMicrotasks()
        expect(engine.floatPrompt).not.toHaveBeenCalled()
        mounted.unmount()
      }
    } finally {
      vi.unstubAllGlobals()
      if (prevAllowIframe === undefined) delete g.__FLOATPROMPT_ALLOW_IFRAME__
      else g.__FLOATPROMPT_ALLOW_IFRAME__ = prevAllowIframe
    }
  })
})
