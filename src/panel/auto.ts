// floatprompt/auto: FloatPrompt for a dev page. floatPrompt() draws on local dev addresses in the top frame unless
// hidden for this site (`?float=hide`, the panel's Hide button, or Cmd+Shift+F / Ctrl+Shift+F). Anywhere else or
// under production/unknown environments it returns a panel that draws nothing and hands back the code values (inert.ts).
//
// Exports match src/panel/production.ts 1:1 so any consumer code importing from floatprompt/auto builds cleanly under
// the "production" export condition.

import { declarationValues } from "./code-values.ts"
import { springToCss, springToCssTiming, springToMotion } from "./spring.ts"
import { declareFrom, type DeclareFromOptions } from "./declare-from.ts"
import {
  asksForFloat,
  gateOpen,
  installVisibilityHotkey,
  isProductionEnv,
  mergeGate,
  pageAllowed,
  pagePlace,
  REEVALUATE_EVENT,
  scriptOptions,
  type GateOptions,
} from "./gate.ts"
import { floatPrompt as drawPanel, type FloatChangeEventDetail, type FloatPromptController, type FloatPromptOptions } from "./index.ts"
import { inertPanel } from "./inert.ts"
import type { StoreListener } from "./store.ts"
import type { Declaration, PlainValue } from "./types.ts"

export { asksForFloat, declarationValues, declareFrom, springToCss, springToCssTiming, springToMotion }
export type { DeclareFromOptions, FloatChangeEventDetail, FloatPromptController, FloatPromptOptions, GateOptions }
export type * from "./types.ts"

/** The script tag this build was loaded from, read once as it runs. An ES module has none. */
const fromScript = scriptOptions(typeof document === "undefined" ? undefined : document.currentScript)

/** floatPrompt()'s options here: the engine's, and the gate's (`anyHost`, `always`, `inFrame`). */
export interface FloatPromptAutoOptions extends FloatPromptOptions, GateOptions {}

function extractGate(options: FloatPromptAutoOptions): { gate: GateOptions; rest: FloatPromptOptions } {
  const { anyHost, always, inFrame, ...rest } = options
  const gate: GateOptions = {}
  if (anyHost !== undefined) gate.anyHost = anyHost
  if (always !== undefined) gate.always = always
  if (inFrame !== undefined) gate.inFrame = inFrame
  return { gate, rest }
}

/**
 * Draws a panel when the gate is open (local dev address, top frame, not hidden), and returns its controller.
 * When hidden, on a non-local address, inside a frame, or in production, returns an inert controller with code values.
 */
export function floatPrompt(name: string, declaration: Declaration | Record<string, unknown>, options: FloatPromptAutoOptions = {}): FloatPromptController {
  if (isProductionEnv()) return inertPanel(name, declaration)
  const { gate, rest } = extractGate(options)
  const effective = mergeGate(fromScript, gate)
  if (typeof window === "undefined" || !pageAllowed(window, effective)) return inertPanel(name, declaration)
  installVisibilityHotkey(window)
  const shouldManageVisibility = !effective.always && name !== "__floatprompt_page__"

  const makeActive = (): FloatPromptController =>
    floatPrompt.enabled(gate) ? drawPanel(name, declaration, rest) : inertPanel(name, declaration)

  if (!shouldManageVisibility) {
    return makeActive()
  }

  let active = makeActive()
  let destroyed = false
  const listeners = new Set<StoreListener>()
  let stopForward = active.subscribe((change) => {
    for (const listener of [...listeners]) listener(change)
  })

  const onReevaluate = () => {
    if (destroyed) return
    const wantDrawn = floatPrompt.enabled(gate)
    if (wantDrawn === active.drawn) return
    stopForward()
    active.destroy()
    active = wantDrawn ? drawPanel(name, declaration, rest) : inertPanel(name, declaration)
    stopForward = active.subscribe((change) => {
      for (const listener of [...listeners]) listener(change)
    })
  }
  window.addEventListener(REEVALUATE_EVENT, onReevaluate)

  return {
    get name() {
      return active.name
    },
    get drawn() {
      return active.drawn
    },
    get values() {
      return active.values
    },
    get records() {
      return active.records
    },
    get problems() {
      return active.problems
    },
    get element() {
      return active.element
    },
    get launcher() {
      return active.launcher
    },
    get store() {
      return active.store
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setValue: (id: string, value: PlainValue) => active.setValue(id, value),
    setValues: (values: Record<string, PlainValue>) => active.setValues(values),
    resetValues: () => active.resetValues(),
    setOpen: (open: boolean) => active.setOpen(open),
    get open() {
      return active.open
    },
    get corner() {
      return active.corner
    },
    setCorner: (corner) => active.setCorner(corner),
    setStatus: (status) => active.setStatus(status),
    floatData: (opts) => active.floatData(opts),
    get storageKey() {
      return active.storageKey
    },
    destroy: () => {
      if (destroyed) return
      destroyed = true
      window.removeEventListener(REEVALUATE_EVENT, onReevaluate)
      stopForward()
      listeners.clear()
      active.destroy()
    },
  }
}

/** Whether panels draw on this page now: a local dev address, top frame, and not hidden, unless options say otherwise. */
floatPrompt.enabled = (options: GateOptions = {}): boolean => {
  if (isProductionEnv()) return false
  const win = typeof window === "undefined" ? undefined : window
  const gate = mergeGate(fromScript, options)
  if (!pageAllowed(win, gate)) return false
  const place = pagePlace(win)
  return place !== undefined && gateOpen(place, gate)
}
