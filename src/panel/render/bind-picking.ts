// Edit / Pick mode, waiting state, Spacing mode, Units/Increments, Edit all instances, and spacing band lighting.

import { keepIncrements, nearestStop, nextStop, stepOf, type IncrementSettings } from "../increments.ts"
import { startPicking } from "../pick.ts"
import { pickedProxyOf } from "../related.ts"
import type { TargetingSettings } from "../settings.ts"
import type { FloatStore } from "../store.ts"
import type { Declaration } from "../types.ts"
import { INCREMENTS_IDS } from "./header.ts"
import type { Launcher } from "./launcher.ts"
import { isGripsRow, PICK_ACTION, PICK_WORDS, SAME_ID, type PanelModel } from "./model.ts"
import { detailOf, PREVIEW_REASONS, type Listen } from "./registry.ts"

export interface BindPickingOptions {
  root: HTMLElement
  surface: HTMLElement
  declaration: Declaration
  model: PanelModel
  launcher: Launcher | undefined
  theme: "dark" | "light"
  win: Window | null
  increments: IncrementSettings
  incrementsRow: HTMLElement | null
  targeting?: () => TargetingSettings | undefined
  onIncrementsChange?: () => void
  listen: Listen
  cleanups: Array<() => void>
  restamp: () => void
  isDestroying: () => boolean
  picking?: boolean
  spacing?: boolean
  onPick?: (element: Element) => void
  selected?: () => Element | undefined
  onGrips?: (on: boolean) => void
  onSame?: (on: boolean) => void
  onLight?: (ids: string[], scope?: string) => void
  store?: FloatStore
}

export interface PickingBinding {
  pickButton: HTMLElement | null
  stopPicking: () => void
}

/** Wires Edit/Pick mode, waiting state, Spacing mode, Units/Increments, Edit all instances, and slider band lighting. */
export function bindPicking(opts: BindPickingOptions): PickingBinding {
  const { root, surface, declaration, model, launcher, theme, win, increments, incrementsRow, listen, cleanups, restamp, isDestroying } = opts

  // A spacing slider lights its bands on the page while hovered, focused, or dragged (for active picks, promoted edited
  // elements, and declared spacing controls bound to a page target).
  if (opts.onLight) {
    const SIDES = ["top", "right", "bottom", "left"]
    const spacingIdsForProp = (prop: string): string[] => {
      const p = prop.trim().toLowerCase()
      if (p === "padding" || p === "margin") return SIDES.map((s) => `${p}-${s}`)
      if (p === "gap") return ["column-gap", "row-gap"]
      if (/^(padding|margin)-(top|right|bottom|left)$|^(row|column)-gap$/.test(p)) return [p]
      return []
    }
    const targetFor = (el: HTMLElement): { ids: string[]; scope?: string } => {
      const axis = el.dataset.axis
      const rawBase = el.dataset.base ?? ""
      const baseProxy = pickedProxyOf(rawBase)
      const base = baseProxy?.id ?? rawBase
      if (axis === "x" && (base === "padding" || base === "margin")) {
        return { ids: [`${base}-left`, `${base}-right`], ...(baseProxy ? { scope: baseProxy.scope } : {}) }
      }
      if (axis === "y" && (base === "padding" || base === "margin")) {
        return { ids: [`${base}-top`, `${base}-bottom`], ...(baseProxy ? { scope: baseProxy.scope } : {}) }
      }
      const rawId = el.dataset.id ?? ""
      const idProxy = pickedProxyOf(rawId)
      const id = idProxy?.id ?? rawId
      const direct = spacingIdsForProp(id)
      if (direct.length) {
        if (idProxy) return { ids: direct, scope: idProxy.scope }
        const rec = opts.store?.get(rawId)
        return { ids: direct, ...(rec?.target && !declaration.picked ? { scope: rec.target } : {}) }
      }
      // Declared bound slider whose custom id (e.g. "cardPad") targets a CSS spacing property.
      const rec = rawId ? opts.store?.get(rawId) : undefined
      if (rec?.property && rec.target) {
        const fromProp = spacingIdsForProp(rec.property)
        if (fromProp.length) return { ids: fromProp, scope: rec.target }
      }
      return { ids: [] }
    }
    let held: HTMLElement | undefined
    let hovered: HTMLElement | undefined
    let focused: HTMLElement | undefined
    const lightNow = () => {
      const on = held ?? hovered ?? focused
      if (!on) {
        opts.onLight?.([])
        return
      }
      const { ids, scope } = targetFor(on)
      opts.onLight?.(ids, scope)
    }
    for (const slider of surface.querySelectorAll<HTMLElement>("floatprompt-slider:is([data-id], [data-axis])")) {
      if (!targetFor(slider).ids.length) continue
      listen(slider, "pointerenter", () => {
        hovered = slider
        lightNow()
      })
      listen(slider, "pointerleave", () => {
        if (hovered === slider) hovered = undefined
        lightNow()
      })
      listen(slider, "valuechange", () =>
        queueMicrotask(() => {
          if (!isDestroying() && root.isConnected) lightNow()
        }),
      )
      listen(slider, "focusin", () => {
        focused = slider
        lightNow()
      })
      listen(slider, "focusout", () => {
        if (focused === slider) focused = undefined
        lightNow()
      })
      listen(slider, "pointerdown", () => {
        held = slider
        lightNow()
      })
    }
    const viewWin = root.ownerDocument.defaultView
    if (viewWin) {
      listen(viewWin, "pointerup", () => {
        if (!held) return
        held = undefined
        lightNow()
      })
    }
    cleanups.push(() => opts.onLight?.([]))
  }

  // Edit all instances: the picked element's values change every element like it, or it alone.
  const same = surface.querySelector(`floatprompt-switch[data-id="${SAME_ID}"]`)
  if (same) listen(same, "checkedchange", (e) => opts.onSame?.(detailOf(e).value === true))

  // Spacing grips: the row's switch, for a panel with no header.
  const gripsId = model.sections.flatMap((s) => (s.kind === "top" ? s.controls : [])).find(isGripsRow)?.id
  const gripsRow = gripsId ? surface.querySelector(`floatprompt-switch[data-id="${CSS.escape(gripsId)}"]`) : null
  if (gripsRow) listen(gripsRow, "checkedchange", (e) => opts.onGrips?.(detailOf(e).value === true))

  // Pick element / Edit mode.
  const pickButton = surface.querySelector<HTMLElement>(`floatprompt-button[data-action="${PICK_ACTION}"]`)
  type Toggle = HTMLElementTagNameMap["floatprompt-toggle"]
  const targetMode = surface.querySelector<Toggle>('floatprompt-toggle.floatprompt-modebox[data-mode="target"]')
  const spacingMode = surface.querySelector<Toggle>('floatprompt-toggle.floatprompt-modebox[data-mode="spacing"]')
  const wait = surface.querySelector<HTMLElement>('.floatprompt-band[data-kind="wait"]')

  const waiting = (on: boolean) => {
    if (!wait || wait.hidden === !on) return
    const hasOtherContent = [...surface.querySelectorAll<HTMLElement>(":scope > .floatprompt-band")].some((band) => {
      const kind = band.dataset.kind
      return kind !== "header" && kind !== "wait" && kind !== "foot" && !band.hidden
    })
    if (on && !hasOtherContent) {
      // Hold the panel's current height while waiting when no declared sections sit below.
      const vp = root.querySelector<HTMLElement>(".floatprompt-viewport")
      const scale = parseFloat(win?.getComputedStyle(root).getPropertyValue("--fp-scale") ?? "1") || 1
      const currentH = vp ? vp.getBoundingClientRect().height / scale : 0
      if (currentH > 0) root.style.setProperty("--fp-live-wait-height", `${currentH.toFixed(2)}px`)
    } else {
      root.style.removeProperty("--fp-live-wait-height")
    }
    wait.hidden = !on
    root.toggleAttribute("data-waiting", on && !hasOtherContent)
    restamp()
  }

  const spacing = (on: boolean) => {
    root.toggleAttribute("data-spacing", on)
  }

  let stopPicking: (() => void) | undefined
  let restoringTarget = false
  const picking = (on: boolean) => {
    root.toggleAttribute("data-picking", on)
    if (targetMode && !spacingMode) {
      spacing(on)
      if (!isDestroying()) opts.onGrips?.(on)
    }
    pickButton?.toggleAttribute("data-picking", on)
    const words = pickButton?.querySelector("button")
    if (words) words.textContent = on ? PICK_WORDS.stop : PICK_WORDS.start
    waiting(on && !declaration.picked)
    if (!on) targetMode?.api?.setPressed?.(false)
  }
  const togglePicking = (on: boolean) => {
    if (!on) return stopPicking?.()
    if (stopPicking) return
    stopPicking = startPicking(root.ownerDocument, {
      before: launcher?.element ?? root,
      theme: root.dataset.theme === "light" ? "light" : "dark",
      ...(opts.targeting ? { targeting: opts.targeting } : {}),
      onPick: (element) => opts.onPick?.(element),
      ...(opts.selected ? { selected: opts.selected } : {}),
      onStop: () => {
        stopPicking = undefined
        picking(false)
      },
    })
    picking(true)
  }

  if (pickButton) listen(pickButton, "action", () => togglePicking(!stopPicking))
  if (targetMode) {
    listen(targetMode, "pressedchange", (e) => {
      const on = detailOf(e).value === true
      togglePicking(on)
      if (restoringTarget) return
      if (on && wait?.localName === "floatprompt-collapsible") (wait as HTMLElementTagNameMap["floatprompt-collapsible"]).api?.setOpen?.(true)
    })
  }
  if (spacingMode) {
    listen(spacingMode, "pressedchange", (e) => {
      const on = detailOf(e).value === true
      if (on) targetMode?.api?.setPressed?.(false)
      spacing(on)
      opts.onGrips?.(on)
    })
  }
  if (targetMode && spacingMode) {
    listen(targetMode, "pressedchange", (e) => {
      if (detailOf(e).value === true) spacingMode.api?.setPressed?.(false)
    })
  }

  // Units / Increments lock and step slider.
  if (incrementsRow) {
    const lock = incrementsRow.querySelector<HTMLElement>(`floatprompt-toggle[data-id="${INCREMENTS_IDS.lock}"]`)
    const step = incrementsRow.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>(`floatprompt-slider[data-id="${INCREMENTS_IDS.step}"]`)
    if (lock) {
      listen(lock, "pressedchange", (e) => {
        increments.lock = detailOf(e).value === true
        incrementsRow.toggleAttribute("data-unlocked", !increments.lock)
        keepIncrements(win, increments)
        opts.onIncrementsChange?.()
      })
    }
    if (step) {
      ;(step as unknown as { format: unknown }).format = { useGrouping: false, maximumFractionDigits: 0 }
      listen(step, "valuechange", (e) => {
        const d = detailOf(e)
        const value = Number(d.value)
        if ((d as { event?: unknown }).event instanceof Event && PREVIEW_REASONS.has(String(d.reason ?? ""))) {
          const stop = nearestStop(value)
          if (stop !== value) {
            queueMicrotask(() => {
              if (isDestroying() || !step.isConnected || !step.api) return
              if (Number(step.api.getValue()) === value) step.api.setValue(stop, { reason: "drag" })
            })
            return
          }
        }
        const n = stepOf(value)
        if (n === undefined || n === increments.step) return
        increments.step = n
        increments.lock = n > 1
        keepIncrements(win, increments)
        opts.onIncrementsChange?.()
      })
      listen(
        step,
        "keydown",
        (e) => {
          const k = e as KeyboardEvent
          if (k.altKey || k.metaKey || k.ctrlKey || k.shiftKey) return
          const up = k.key === "ArrowUp" || k.key === "ArrowRight"
          if (!up && k.key !== "ArrowDown" && k.key !== "ArrowLeft") return
          k.preventDefault()
          k.stopPropagation()
          if (!step.api) return
          step.api.setValue(nextStop(Number(step.api.getValue()), up ? 1 : -1), { reason: "keyboard" as never })
        },
        true,
      )
    }
  }

  if (opts.spacing && spacingMode) root.toggleAttribute("data-spacing", true)
  if (opts.picking) {
    restoringTarget = true
    try {
      targetMode?.api?.setPressed?.(true)
    } finally {
      restoringTarget = false
    }
    if (!stopPicking) togglePicking(true)
  }
  cleanups.push(() => stopPicking?.())

  return { pickButton, stopPicking: () => togglePicking(false) }
}
