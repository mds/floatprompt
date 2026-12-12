// Lightweight shared runtime for entry points and framework adapters:
// gate checks, visibility state, code values, inert controller, and spring math.
// Contains zero panel UI, zero @ui-sdk, and zero static imports of auto.ts or panel.ts.

export {
  asksForFloat,
  asksToHideFloat,
  FRAME_VALUE,
  gateOpen,
  HIDDEN_KEY,
  HIDE_VALUE,
  installVisibilityHotkey,
  isLocalHost,
  isProductionEnv,
  isToolsHidden,
  mergeGate,
  pageAllowed,
  pagePlace,
  PANEL_UI_CLASS,
  REEVALUATE_EVENT,
  SCRIPT_ALWAYS,
  SCRIPT_ANY_HOST,
  SCRIPT_IN_FRAME,
  scriptOptions,
  setToolsHidden,
  toggleToolsHidden,
  type GateOptions,
  type PagePlace,
} from "./gate.ts"
export { declarationValues } from "./code-values.ts"
export { inertPanel } from "./inert.ts"
export { springToCss, springToCssTiming, springToMotion } from "./spring.ts"

import { declarationValues } from "./code-values.ts"
import { gateOpen, installVisibilityHotkey, isProductionEnv, pageAllowed, pagePlace, REEVALUATE_EVENT, type GateOptions } from "./gate.ts"
import { inertPanel } from "./inert.ts"
import type { FloatPromptAutoOptions } from "./auto.ts"
import type { FloatPromptController } from "./index.ts"
import type { StoreListener } from "./store.ts"
import type { Declaration, PlainValue } from "./types.ts"

type PanelEngine = Pick<typeof import("./auto.ts"), "floatPrompt" | "declareFrom">

// Custom controls can share the plugin's in-flight script instead of fetching the same editor twice.
export async function loadPanelEngine(): Promise<PanelEngine> {
  const host = window as Window & { __floatpromptVitePanel?: Promise<PanelEngine | undefined> }
  if (host.__floatpromptVitePanel) {
    const engine = await host.__floatpromptVitePanel
    if (engine) return engine
  }
  return import("./auto.ts")
}

export function createLazyFloatPrompt(
  loadAuto: () => Promise<{ floatPrompt: (n: string, d: Declaration | Record<string, unknown>, o?: FloatPromptAutoOptions) => FloatPromptController }>,
  name: string,
  declaration: Declaration | Record<string, unknown>,
  options: FloatPromptAutoOptions = {},
): FloatPromptController {
  if (isProductionEnv()) return inertPanel(name, declaration)
  const gate: GateOptions = { anyHost: options.anyHost ?? false, always: options.always, inFrame: options.inFrame }
  const fallback = inertPanel(name, declaration)
  if (typeof window === "undefined" || typeof document === "undefined" || !pageAllowed(window, gate)) return fallback
  installVisibilityHotkey(window)

  let real: FloatPromptController | undefined
  let destroyed = false
  let loadSeq = 0
  const listeners = new Set<StoreListener>()
  let stopReal: (() => void) | undefined
  const stopFallback = fallback.subscribe((change) => {
    if (!real) for (const listener of [...listeners]) listener(change)
  })

  const mountIfOpen = () => {
    if (destroyed) return
    const place = pagePlace(window)
    const open = Boolean(place && gateOpen(place, gate))
    if (!open) {
      loadSeq++
      if (real) {
        stopReal?.()
        stopReal = undefined
        real.destroy()
        real = undefined
      }
      return
    }
    if (real) return
    const seq = ++loadSeq
    void loadAuto().then((m) => {
      if (destroyed || seq !== loadSeq || real) return
      const ctrl = m.floatPrompt(name, declaration, { ...options, anyHost: gate.anyHost })
      if (!ctrl.drawn) {
        ctrl.destroy()
        return
      }
      real = ctrl
      stopReal = ctrl.subscribe((change) => {
        for (const listener of [...listeners]) listener(change)
      })
    })
  }

  mountIfOpen()
  window.addEventListener(REEVALUATE_EVENT, mountIfOpen)

  return {
    get name() { return (real ?? fallback).name },
    get drawn() { return (real ?? fallback).drawn },
    get values() { return (real ?? fallback).values },
    get records() { return (real ?? fallback).records },
    get problems() { return (real ?? fallback).problems },
    get element() { return (real ?? fallback).element },
    get launcher() { return (real ?? fallback).launcher },
    get store() { return (real ?? fallback).store },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setValue: (id: string, value: PlainValue) => (real ?? fallback).setValue(id, value),
    setValues: (values: Record<string, PlainValue>) => (real ?? fallback).setValues(values),
    resetValues: () => (real ?? fallback).resetValues(),
    setOpen: (open: boolean) => (real ?? fallback).setOpen(open),
    get open() { return (real ?? fallback).open },
    get corner() { return (real ?? fallback).corner },
    setCorner: (corner) => (real ?? fallback).setCorner(corner),
    setStatus: (status) => (real ?? fallback).setStatus(status),
    floatData: (opts) => (real ?? fallback).floatData(opts),
    get storageKey() { return (real ?? fallback).storageKey },
    destroy: () => {
      if (destroyed) return
      destroyed = true
      loadSeq++
      window.removeEventListener(REEVALUATE_EVENT, mountIfOpen)
      stopReal?.()
      stopFallback()
      listeners.clear()
      const wasDrawn = Boolean(real?.drawn)
      real?.destroy()
      fallback.destroy()
      real = undefined
      if (wasDrawn && typeof window !== "undefined") {
        window.dispatchEvent(new Event(REEVALUATE_EVENT))
      }
    },
  }
}

export function normalizeAdapterDeclaration(
  declaration: Declaration | Record<string, unknown>,
  options: FloatPromptAutoOptions,
): Declaration | Record<string, unknown> {
  if (
    options.root ||
    typeof declaration !== "object" ||
    declaration === null ||
    Array.isArray(declaration) ||
    (declaration as Record<string, unknown>).header !== undefined
  ) {
    return declaration
  }
  return { pick: true, foot: { count: 0 }, ...declaration, header: true }
}

/** Shared lazy-mounting adapter lifecycle for Vue, Svelte, and Solid wrappers. */
export function mountLazyAdapter(
  name: string,
  declaration: Declaration | Record<string, unknown>,
  options: FloatPromptAutoOptions,
  onValues: (values: Record<string, PlainValue>) => void,
): () => void {
  if (isProductionEnv() || typeof window === "undefined" || !pageAllowed(window, options)) return () => {}
  installVisibilityHotkey(window)
  const panelOptions: FloatPromptAutoOptions = { ...options, anyHost: options.anyHost ?? false }
  const gate: GateOptions = { anyHost: panelOptions.anyHost, always: panelOptions.always, inFrame: panelOptions.inFrame }
  let unmounted = false
  let syncSeq = 0
  let panel: FloatPromptController | undefined
  let stop: (() => void) | undefined

  const sync = () => {
    if (unmounted) return
    const place = typeof window === "undefined" ? undefined : pagePlace(window)
    const open = Boolean(place && gateOpen(place, gate))
    if (!open) {
      syncSeq++
      if (panel) {
        stop?.()
        stop = undefined
        panel.destroy()
        panel = undefined
        onValues(declarationValues(declaration))
      }
      return
    }
    if (panel?.drawn) return
    const seq = ++syncSeq
    void loadPanelEngine().then((m) => {
      if (unmounted || seq !== syncSeq || panel?.drawn) return
      const drawn = m.floatPrompt(name, normalizeAdapterDeclaration(declaration, panelOptions), panelOptions)
      if (!drawn.drawn) {
        drawn.destroy()
        return
      }
      panel = drawn
      onValues(drawn.values)
      stop = drawn.subscribe(() => onValues(drawn.values))
    })
  }

  sync()
  if (typeof window !== "undefined") {
    window.addEventListener("popstate", sync)
    window.addEventListener("hashchange", sync)
    window.addEventListener(REEVALUATE_EVENT, sync)
  }
  return () => {
    unmounted = true
    syncSeq++
    if (typeof window !== "undefined") {
      window.removeEventListener("popstate", sync)
      window.removeEventListener("hashchange", sync)
      window.removeEventListener(REEVALUATE_EVENT, sync)
    }
    stop?.()
    const wasDrawn = Boolean(panel?.drawn)
    panel?.destroy()
    panel = undefined
    if (wasDrawn && typeof window !== "undefined") {
      window.dispatchEvent(new Event(REEVALUATE_EVENT))
    }
  }
}
