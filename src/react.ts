"use client"
// floatprompt/react: <FloatPrompt /> (zero-config page client + live design tools) and useFloatPrompt() for custom controls.
// Production builds resolve to ./react-noop.js.
// Imports only the lightweight runtime (gate + code values); auto.js and panel.js load dynamically on demand.

import { useEffect, useRef, useState } from "react"
import {
  declarationValues,
  gateOpen,
  installVisibilityHotkey,
  isProductionEnv,
  loadPanelEngine,
  pageAllowed,
  pagePlace,
  REEVALUATE_EVENT,
  type GateOptions,
} from "./panel/runtime.ts"
import type { FloatPromptAutoOptions, FloatPromptController } from "./panel/auto.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"

export type { Declaration, FloatPromptAutoOptions, GateOptions, PlainValue }

export interface FloatPromptProps extends GateOptions {
  /** Keep FloatPrompt active in a production build on purpose (default false). */
  production?: boolean
  /** Optional panel name when passing custom `controls`. */
  name?: string
  /** Optional custom controls declaration. Omit for zero-config visual editing, comments, and rulers. */
  controls?: Declaration | Record<string, unknown>
  /** Optional extra panel options when passing custom `controls`. */
  options?: FloatPromptAutoOptions
}

function safeStringify(value: unknown): string | null {
  try {
    return JSON.stringify(value)
  } catch {
    return null
  }
}

function normalizeDeclaration(
  declaration: Declaration | Record<string, unknown>,
  options: FloatPromptAutoOptions | undefined,
): Declaration | Record<string, unknown> {
  if (
    options?.root ||
    typeof declaration !== "object" ||
    declaration === null ||
    Array.isArray(declaration) ||
    (declaration as Record<string, unknown>).header !== undefined
  ) {
    return declaration
  }
  return { pick: true, foot: { count: 0 }, ...declaration, header: true }
}

function wrapCallbacks(latest: { current: FloatPromptAutoOptions | undefined }): FloatPromptAutoOptions {
  const {
    onAction: _a,
    onSetAsDefault: _s,
    onUndoDefault: _u,
    onGrips: _g,
    onOpenChange: _o,
    onCornerChange: _c,
    onMotion: _m,
    ...rest
  } = latest.current ?? {}
  return {
    ...rest,
    onAction: (id) => latest.current?.onAction?.(id),
    onSetAsDefault: (record) => latest.current?.onSetAsDefault?.(record),
    onUndoDefault: (record) => latest.current?.onUndoDefault?.(record),
    onGrips: (on) => latest.current?.onGrips?.(on),
    onOpenChange: (open) => latest.current?.onOpenChange?.(open),
    onCornerChange: (corner) => latest.current?.onCornerChange?.(corner),
    onMotion: (state) => latest.current?.onMotion?.(state),
  }
}

/**
 * Renders nothing. Starts the silent page client in dev, and opens the live FloatPrompt design tools on local dev
 * pages (hide or show with `?float=hide`, `?float`, or Cmd+Shift+F / Ctrl+Shift+F).
 */
export function FloatPrompt({ production = false, name = "page", controls, options, anyHost, always, inFrame }: FloatPromptProps = {}): null {
  const hasControls = controls !== undefined
  const said = hasControls ? safeStringify(controls) : ""
  const effectiveAnyHost = anyHost ?? options?.anyHost
  const effectiveAlways = always ?? options?.always
  const effectiveInFrame = inFrame ?? options?.inFrame
  const controlsRef = useRef(controls)
  const latest = useRef(options)
  useEffect(() => {
    controlsRef.current = controls
    latest.current = options
  })
  useEffect(() => {
    const gate: GateOptions = { anyHost: effectiveAnyHost, always: effectiveAlways, inFrame: effectiveInFrame }
    if (typeof window === "undefined" || !pageAllowed(window, gate)) return
    const g = globalThis as Record<string, unknown>
    if (production) g.__FLOATPROMPT_PRODUCTION__ = true
    if (isProductionEnv() && !production && g.__FLOATPROMPT_PRODUCTION__ !== true) return
    if (effectiveInFrame || effectiveAlways) g.__FLOATPROMPT_ALLOW_IFRAME__ = true
    g.__FLOATPROMPT_PACKAGE__ = true
    const initPlace = pagePlace(window)
    // Reserve the indicator slot before loading floatprompt.js when the panel will mount so the Mac bridge's dark chip never flashes.
    if (initPlace && gateOpen(initPlace, gate) && !g.__floatpromptIndicator) {
      g.__floatpromptIndicator = { set: () => {}, [Symbol.for("floatprompt.pendingIndicator")]: true }
    }
    void import("../src/floatprompt.js")
    installVisibilityHotkey(window)

    let cancelled = false
    let syncSeq = 0
    let activePanel: FloatPromptController | undefined
    let holdingZeroConfig = false
    let zeroConfigMod: typeof import("./panel/zero-config.ts") | undefined

    const sync = () => {
      if (cancelled) return
      const place = typeof window === "undefined" ? undefined : pagePlace(window)
      const open = Boolean(place && gateOpen(place, gate))

      if (!open) {
        syncSeq++
        if (activePanel) {
          activePanel.destroy()
          activePanel = undefined
        }
        if (holdingZeroConfig) {
          holdingZeroConfig = false
          zeroConfigMod?.releaseZeroConfigPanel()
        }
        return
      }

      if (hasControls) {
        if (activePanel) return
        const seq = ++syncSeq
        void loadPanelEngine().then((m) => {
          if (cancelled || seq !== syncSeq || activePanel) return
          const raw = said !== null ? (JSON.parse(said) as Declaration) : (controlsRef.current as Declaration | Record<string, unknown>)
          const wrapped = wrapCallbacks(latest)
          const panelOptions: FloatPromptAutoOptions = {
            ...wrapped,
            anyHost: effectiveAnyHost ?? false,
            ...(effectiveAlways !== undefined ? { always: effectiveAlways } : {}),
            ...(effectiveInFrame !== undefined ? { inFrame: effectiveInFrame } : {}),
          }
          const ctrl = m.floatPrompt(name, normalizeDeclaration(raw, panelOptions), panelOptions)
          if (ctrl.drawn) activePanel = ctrl
          else ctrl.destroy()
        })
        return
      }

      if (holdingZeroConfig && zeroConfigMod?.isZeroConfigPanelMounted()) return
      holdingZeroConfig = false
      const seq = ++syncSeq
      queueMicrotask(() => {
        if (cancelled || seq !== syncSeq) return
        void import("./panel/zero-config.ts").then((m) => {
          zeroConfigMod = m
          if (cancelled || seq !== syncSeq) return
          if (holdingZeroConfig && m.isZeroConfigPanelMounted()) return
          const ctrl = m.mountZeroConfigPanel(gate)
          if (ctrl) holdingZeroConfig = true
        })
      })
    }

    sync()
    if (typeof window !== "undefined") {
      window.addEventListener("popstate", sync)
      window.addEventListener("hashchange", sync)
      window.addEventListener(REEVALUATE_EVENT, sync)
    }
    return () => {
      cancelled = true
      syncSeq++
      if (typeof window !== "undefined") {
        window.removeEventListener("popstate", sync)
        window.removeEventListener("hashchange", sync)
        window.removeEventListener(REEVALUATE_EVENT, sync)
      }
      if (activePanel) {
        const wasDrawn = Boolean(activePanel.drawn)
        activePanel.destroy()
        activePanel = undefined
        if (wasDrawn && typeof window !== "undefined") {
          window.dispatchEvent(new Event(REEVALUATE_EVENT))
        }
      }
      if (holdingZeroConfig) {
        holdingZeroConfig = false
        zeroConfigMod?.releaseZeroConfigPanel()
      }
    }
  }, [production, name, hasControls, said, effectiveAnyHost, effectiveAlways, effectiveInFrame])
  return null
}

/**
 * Mounts FloatPrompt with custom controls for this component and returns its live values keyed by id.
 * Draws on local dev pages when not hidden; returns static code values otherwise and in production.
 */
export function useFloatPrompt(name: string, declaration: Declaration | Record<string, unknown>, options: FloatPromptAutoOptions = {}): Record<string, PlainValue> {
  const said = safeStringify(declaration)
  const [values, setValues] = useState<Record<string, PlainValue>>(() => declarationValues(declaration))
  const declRef = useRef(declaration)
  const latest = useRef(options)
  useEffect(() => {
    declRef.current = declaration
    latest.current = options
  })
  useEffect(() => {
    if (isProductionEnv() || typeof window === "undefined" || !pageAllowed(window, latest.current)) return
    installVisibilityHotkey(window)

    const buildOptions = (): FloatPromptAutoOptions => {
      const wrapped = wrapCallbacks(latest)
      return { ...wrapped, anyHost: wrapped.anyHost ?? false }
    }
    const readDecl = (): Declaration | Record<string, unknown> =>
      said !== null ? (JSON.parse(said) as Declaration) : declRef.current

    let cancelled = false
    let syncSeq = 0
    let panel: FloatPromptController | undefined
    let stop: (() => void) | undefined

    const sync = () => {
      if (cancelled) return
      const panelOptions = buildOptions()
      const gate: GateOptions = { anyHost: panelOptions.anyHost ?? false, always: panelOptions.always, inFrame: panelOptions.inFrame }
      const place = typeof window === "undefined" ? undefined : pagePlace(window)
      const wantDrawn = Boolean(place && gateOpen(place, gate))

      if (!wantDrawn) {
        syncSeq++
        if (panel) {
          stop?.()
          stop = undefined
          panel.destroy()
          panel = undefined
          setValues(declarationValues(readDecl()))
        }
        return
      }

      if (panel?.drawn) return
      const seq = ++syncSeq
      void loadPanelEngine().then((m) => {
        if (cancelled || seq !== syncSeq || panel?.drawn) return
        const next = m.floatPrompt(name, normalizeDeclaration(readDecl(), panelOptions), panelOptions)
        if (!next.drawn) {
          next.destroy()
          return
        }
        panel = next
        setValues(next.values)
        stop = next.subscribe(() => setValues(next.values))
      })
    }

    sync()
    if (typeof window !== "undefined") {
      window.addEventListener("popstate", sync)
      window.addEventListener("hashchange", sync)
      window.addEventListener(REEVALUATE_EVENT, sync)
    }
    return () => {
      cancelled = true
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
  }, [name, said, options.anyHost, options.always, options.inFrame])
  return values
}

export default FloatPrompt
