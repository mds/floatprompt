// floatprompt: starts the silent page client in dev, and lazy-loads the design tools on local dev pages.
// Production builds resolve to ./noop.js (0 KB of client or panel code).
// Imports only the lightweight runtime (gate + code values); auto.js and panel.js load dynamically on demand.

import {
  asksForFloat,
  createLazyFloatPrompt,
  declarationValues,
  gateOpen,
  installVisibilityHotkey,
  isProductionEnv,
  loadPanelEngine,
  pageAllowed,
  pagePlace,
  REEVALUATE_EVENT,
  springToCss,
  springToCssTiming,
  springToMotion,
  type GateOptions,
} from "./panel/runtime.ts"
import type { FloatPromptAutoOptions } from "./panel/auto.ts"
import type { DeclareFromOptions } from "./panel/declare-from.ts"
import type { FloatChangeEventDetail, FloatPromptController, FloatPromptOptions } from "./panel/index.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"

export { asksForFloat, declarationValues, springToCss, springToCssTiming, springToMotion }
export type { Declaration, DeclareFromOptions, FloatChangeEventDetail, FloatPromptAutoOptions, FloatPromptController, FloatPromptOptions, GateOptions, PlainValue }
export type * from "./panel/types.ts"

export interface StartOptions extends GateOptions {
  /** Keep FloatPrompt active in a production build on purpose (default false). */
  production?: boolean
}

const CLIENT_BOOTED_KEY = "__FLOATPROMPT_CLIENT_BOOTED__"

let explicitStart = false
let bootSeq = 0
let zeroConfigActive = false
let zeroConfigMod: typeof import("./panel/zero-config.ts") | undefined
let activeGate: GateOptions = { anyHost: false }
let reevaluateBound = false
let loadedDeclareFrom: ((element: Element, options?: DeclareFromOptions) => Declaration) | undefined

function syncZeroConfig(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return
  const place = pagePlace(window)
  const open = Boolean(place && gateOpen(place, activeGate))
  if (!open) {
    bootSeq++
    if (zeroConfigActive) {
      zeroConfigActive = false
      zeroConfigMod?.releaseZeroConfigPanel()
    }
    return
  }
  if (zeroConfigActive && zeroConfigMod?.isZeroConfigPanelMounted()) return
  zeroConfigActive = false
  const seq = ++bootSeq
  queueMicrotask(() => {
    if (seq !== bootSeq) return
    void import("./panel/zero-config.ts").then((m) => {
      zeroConfigMod = m
      if (seq !== bootSeq) return
      if (zeroConfigActive && m.isZeroConfigPanelMounted()) return
      const ctrl = m.mountZeroConfigPanel(activeGate)
      if (ctrl) zeroConfigActive = true
    })
  })
}

function boot(options: StartOptions = {}): void {
  if (typeof window === "undefined" || typeof document === "undefined") return
  if (!pageAllowed(window, options)) return
  const g = globalThis as Record<string, unknown>
  if (options.production) g.__FLOATPROMPT_PRODUCTION__ = true
  if (isProductionEnv() && !options.production && g.__FLOATPROMPT_PRODUCTION__ !== true) return
  if (options.inFrame || options.always) g.__FLOATPROMPT_ALLOW_IFRAME__ = true
  g.__FLOATPROMPT_PACKAGE__ = true
  activeGate = { anyHost: options.anyHost ?? false, always: options.always, inFrame: options.inFrame }
  const place = pagePlace(window)
  // Reserve the indicator slot before loading floatprompt.js when the panel will mount so the Mac bridge's dark chip never flashes.
  if (place && gateOpen(place, activeGate) && !g.__floatpromptIndicator) {
    g.__floatpromptIndicator = { set: () => {}, [Symbol.for("floatprompt.pendingIndicator")]: true }
  }
  if (!g[CLIENT_BOOTED_KEY]) {
    g[CLIENT_BOOTED_KEY] = true
    void import("../src/floatprompt.js")
  }
  installVisibilityHotkey(window)
  if (!reevaluateBound) {
    reevaluateBound = true
    window.addEventListener("popstate", syncZeroConfig)
    window.addEventListener("hashchange", syncZeroConfig)
    window.addEventListener(REEVALUATE_EVENT, syncZeroConfig)
  }
  syncZeroConfig()
}

/** Lazy declareFrom wrapper: returns the loaded implementation once panel code has loaded, else a minimal stub. */
export function declareFrom(element: Element, options?: DeclareFromOptions): Declaration {
  if (loadedDeclareFrom) return loadedDeclareFrom(element, options)
  return { panel: "Element", controls: {} }
}

/**
 * Lazy-loading floatPrompt() from the root entry: returns code values immediately and loads the panel engine on demand
 * when on a local dev page and not hidden. Returns an inert controller when hidden or in production.
 */
export function floatPrompt(
  name: string,
  declaration: Declaration | Record<string, unknown>,
  options: FloatPromptAutoOptions = {},
): FloatPromptController {
  return createLazyFloatPrompt(
    () =>
      loadPanelEngine().then((m) => {
        loadedDeclareFrom = m.declareFrom
        return m
      }),
    name,
    declaration,
    options,
  )
}

floatPrompt.enabled = (options: GateOptions = {}): boolean => {
  if (isProductionEnv()) return false
  const win = typeof window === "undefined" ? undefined : window
  const gate: GateOptions = { ...options, anyHost: options.anyHost ?? false }
  if (!pageAllowed(win, gate)) return false
  const place = pagePlace(win)
  return place !== undefined && gateOpen(place, gate)
}

/** Starts the silent page client and, on local dev pages when not hidden, mounts the zero-config design tools. */
export function start(options: StartOptions = {}): void {
  explicitStart = true
  boot(options)
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  queueMicrotask(() => {
    if (!explicitStart) boot()
  })
}
