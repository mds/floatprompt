// Control Registry: one descriptor per value control type holding its FloatValue
// type, storage validity check (`fits`), read fallback, DOM event binding, and imperative `apply` method. Free of
// `@ui-sdk/web/*` side-effect imports so Node unit tests (`session.ts`, `ledger.ts`) can import `fits`, `fallback`,
// and `valueType` cleanly.

import { withSource } from "@ui-sdk/core/observe"
import { snapAt } from "../bind.ts"
import { optionValue } from "../code-values.ts"
import { isSpacing, lockedStep, nextKeyboardValue, onIncrement, type IncrementSettings } from "../increments.ts"
import { isPadValue, padAxes, padCodeValue } from "../pad.ts"
import { pickedProxyOf } from "../related.ts"
import { DEFAULT_SPRING_TIME, isSpringValue, springCodeValue } from "../spring.ts"
import type { FloatStore, FloatValueType, SetBy } from "../store.ts"
import type { Control, PlainValue, Snap } from "../types.ts"
import { stampBands } from "./bands.ts"
import { bindColorPicker } from "./color-picker.ts"
import { formatHex, swatchEdge } from "./controls.ts"
import { applyPadValue, bindPad } from "./pad.ts"
import { applyRichStringValue, bindBorder, bindGradient, bindShadows, bindToken } from "./rich-controls.ts"
import { applySpringValue, bindSpring } from "./spring.ts"
import { makeRoom } from "./room.ts"

export type ValueControlType =
  | "slider"
  | "number"
  | "switch"
  | "switchgroup"
  | "tabs"
  | "choice"
  | "select"
  | "color"
  | "text"
  | "textarea"
  | "image"
  | "playback"
  | "pad"
  | "spring"
  | "gradient"
  | "shadows"
  | "border"
  | "token"

export type Listen = (el: EventTarget, type: string, fn: (e: Event) => void, capture?: boolean) => void

export interface BindContext {
  el: HTMLElement
  id: string
  control?: Control
  surface: HTMLElement
  store: FloatStore
  listen: Listen
  onDestroy?: (fn: () => void) => void
  problems: string[]
  increments: (id?: string) => IncrementSettings | undefined
  preview: (value: PlainValue, source: unknown) => void
  commit: (value: PlainValue, source: unknown) => void
  guard: (fn: () => void) => void
}

export interface ControlDescriptor {
  readonly valueType: FloatValueType
  fits: (c: Control, value: PlainValue) => boolean
  fallback: (c: Control) => PlainValue
  bind: (ctx: BindContext) => void
  apply: (el: HTMLElement, value: PlainValue, emit?: boolean) => boolean
}

type Detail = { value: unknown; reason?: string; source?: string }
export const detailOf = (e: Event): Detail => (e as CustomEvent<Detail>).detail

let activeApplySetBy: SetBy | undefined

/** Returns the active programmatic `setBy` override during a synchronous `withApplySetBy` scope, if any. */
export const currentApplySetBy = (): SetBy | undefined => activeApplySetBy

/** Scopes a programmatic write so UI SDK and custom control handlers observe the caller's `setBy`. */
export function withApplySetBy<T>(setBy: SetBy | undefined, fn: () => T): T {
  if (!setBy) return fn()
  const prev = activeApplySetBy
  activeApplySetBy = setBy
  try {
    return setBy === "agent" ? withSource("agent", fn) : fn()
  } finally {
    activeApplySetBy = prev
  }
}

/** UI SDK's change source as FloatData's: only the agent bridge is an agent. A typed value is the person's. */
export const setByOf = (source: unknown): SetBy => activeApplySetBy ?? (source === "agent" ? "agent" : "person")

/** Reasons that are a step of an interaction still going (a drag); everything else lands at once. */
export const PREVIEW_REASONS = new Set(["drag", "track-press"])

/** How near, in px, a drag lands on one of the project's values. */
const PULL = 2

/**
 * The project's value a dragged value lands on, when it's within reach of one: the nearest. The reach is PULL, or an
 * eighth of the gap to the next value when they sit closer, so pixels between stay free rather than locking to a hard grid.
 */
export function pullTo(snaps: readonly Snap[], value: number): number | undefined {
  const sorted = snaps.filter((s): s is Snap & { value: number } => typeof s.value === "number").sort((a, b) => a.value - b.value)
  let best: { value: number; d: number } | undefined
  sorted.forEach((s, i) => {
    const gaps = [sorted[i - 1], sorted[i + 1]].filter((n): n is Snap & { value: number } => !!n).map((n) => Math.abs(n.value - s.value))
    const reach = Math.min(PULL, ...gaps.map((g) => g / 8))
    const d = Math.abs(s.value - value)
    if (d <= reach && (!best || d < best.d)) best = { value: s.value, d }
  })
  return best?.value
}

/** The contrast of a color on white, as a design tool shows it: "5.2:1, AA". */
export function contrastLine(color: string): string {
  const m = /^#?([0-9a-f]{6})/i.exec(color.trim())
  if (!m?.[1]) return ""
  const hex = m[1]
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const lum = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
  const ratio = 1.05 / (lum + 0.05)
  return `${ratio.toFixed(1)}:1${ratio >= 7 ? ", AAA" : ratio >= 4.5 ? ", AA" : ratio >= 3 ? ", AA large" : ""}`
}

const applyViaApi = (el: HTMLElement, value: PlainValue): boolean => {
  if (typeof value === "number") makeRoom(el, value)
  const api = (el as HTMLElement & { api?: { setValue: (value: never) => boolean } }).api
  return api ? api.setValue(value as never) : false
}

const bindNumeric = (ctx: BindContext, steppedCandidate: boolean): void => {
  const { el, id, store, listen, onDestroy, increments, preview, commit, guard } = ctx
  let alive = true
  onDestroy?.(() => {
    alive = false
  })
  const format = { useGrouping: false, maximumFractionDigits: 3 }
  ;(el as unknown as { format: unknown }).format = format
  const snaps = store.get(id)?.snaps
  const chip = snaps?.length ? el.querySelector<HTMLElement>(":scope > .floatprompt-token[data-snaps]") : null
  const held = store.get(id)
  const spacingProp = held?.property ?? pickedProxyOf(id)?.id
  const stepped = steppedCandidate && isSpacing(spacingProp) && (held?.unit ?? "px") === "px"
  const slider = el as HTMLElement & { api?: { getValue: () => number; setValue: (v: number, opts?: { reason?: "drag" }) => boolean } }
  const bound = (name: "min" | "max") => {
    const n = Number(el.getAttribute(name))
    return el.hasAttribute(name) && Number.isFinite(n) ? n : undefined
  }
  const isNumberInput = el.localName === "floatprompt-number-input"
  listen(
    el,
    "keydown",
    (e) => {
      const k = e as KeyboardEvent
      if (k.metaKey || k.ctrlKey || el.hasAttribute("data-typing") || !slider.api) return
      const up = isNumberInput ? k.key === "ArrowUp" || k.key === "PageUp" : k.key === "ArrowUp" || k.key === "ArrowRight" || k.key === "PageUp"
      const down = isNumberInput ? k.key === "ArrowDown" || k.key === "PageDown" : k.key === "ArrowDown" || k.key === "ArrowLeft" || k.key === "PageDown"
      if (!up && !down) return
      const cur = Number(slider.api.getValue())
      if (!Number.isFinite(cur)) return
      k.preventDefault()
      k.stopPropagation()
      const declared = Number(el.getAttribute("step")) || 1
      const next = nextKeyboardValue(cur, up ? 1 : -1, {
        step: declared,
        min: bound("min"),
        max: bound("max"),
        shift: k.shiftKey || k.key.startsWith("Page"),
        alt: k.altKey,
        spacingLock: stepped ? lockedStep(increments(id)) : undefined,
      })
      slider.api.setValue(next, { reason: "step-key" as never, event: k } as never)
    },
    true,
  )
  listen(el, "valuechange", (e) => {
    const d = detailOf(e)
    const value = Number(d.value)
    const reason = String(d.reason ?? "")
    const step = stepped && (d as { event?: unknown }).event instanceof Event ? lockedStep(increments(id)) : undefined
    if (step && PREVIEW_REASONS.has(reason)) {
      const on = onIncrement(value, step, bound("min"), bound("max"))
      if (on !== value) {
        queueMicrotask(() => {
          if (!alive || !el.isConnected || !slider.api) return
          if (Number(slider.api.getValue()) === value) slider.api.setValue(on, { reason: reason as "drag" })
        })
        return
      }
    } else if (snaps?.length && PREVIEW_REASONS.has(reason)) {
      const near = pullTo(snaps, value)
      if (near !== undefined && near !== value) {
        queueMicrotask(() => {
          if (!alive || !el.isConnected || !slider.api) return
          if (Number(slider.api.getValue()) === value) slider.api.setValue(near, { reason: reason as "drag" })
        })
        return
      }
    }
    if (chip) chip.textContent = snapAt(snaps, value)?.name ?? ""
    guard(() => (PREVIEW_REASONS.has(reason) ? preview(value, d.source) : commit(value, d.source)))
  })
  listen(el, "valuecommit", (e) => {
    const d = detailOf(e)
    const raw = Number(d.value)
    const step = stepped && (d as { event?: unknown }).event instanceof Event ? lockedStep(increments(id)) : undefined
    const next = step ? onIncrement(raw, step, bound("min"), bound("max")) : raw
    if (next !== raw) {
      queueMicrotask(() => {
        if (!alive || !el.isConnected || !slider.api) return
        if (Number(slider.api.getValue()) === raw) slider.api.setValue(next, { reason: "drag" })
      })
    }
    guard(() => commit(next, d.source))
  })
}

const bindSwitch = (ctx: BindContext, togglesWell: boolean): void => {
  const { el, surface, listen, commit, guard } = ctx
  listen(el, "checkedchange", (e) => {
    const d = detailOf(e)
    guard(() => commit(d.value === true, d.source))
    if (!togglesWell) return
    const well = el.closest<HTMLElement>(".floatprompt-well[data-switchwell]")
    const body = well?.querySelector<HTMLElement>(":scope > .floatprompt-wellbody")
    if (well && body && el.closest("floatprompt-field")?.parentElement === well) {
      body.hidden = d.value !== true
      well.toggleAttribute("data-off", d.value !== true)
      stampBands(surface)
    }
  })
}

const applySwitch = (el: HTMLElement, value: PlainValue): boolean => {
  const sw = el as HTMLElement & { api?: { setChecked: (checked: boolean) => boolean } }
  return sw.api ? sw.api.setChecked(Boolean(value)) : false
}

const bindText = (ctx: BindContext): void => {
  const { el, id, store, listen, preview, commit, guard } = ctx
  listen(el, "valuechange", (e) => {
    const d = detailOf(e)
    guard(() => (d.reason === "input-change" ? preview(String(d.value), d.source) : commit(String(d.value), d.source)))
  })
  const field = el.querySelector("input, textarea")
  if (field) listen(field, "change", () => guard(() => commit(String(store.get(id)?.page ?? ""), "keyboard")))
}

const bindStringChoice = (ctx: BindContext): void => {
  const { el, listen, commit, guard } = ctx
  listen(el, "valuechange", (e) => {
    const d = detailOf(e)
    guard(() => commit(String(d.value ?? ""), d.source))
  })
}

export const CONTROL_REGISTRY: Record<ValueControlType, ControlDescriptor> = {
  slider: {
    valueType: "slider",
    fits: (c, v) => c.type === "slider" && typeof v === "number" && v >= c.min && v <= c.max,
    fallback: (c) => (c.type === "slider" ? c.min : 0),
    bind: (ctx) => bindNumeric(ctx, true),
    apply: applyViaApi,
  },
  number: {
    valueType: "number",
    fits: (c, v) => c.type === "number" && typeof v === "number" && (c.min === undefined || v >= c.min) && (c.max === undefined || v <= c.max),
    fallback: (c) => (c.type === "number" ? (c.min ?? 0) : 0),
    bind: (ctx) => bindNumeric(ctx, false),
    apply: applyViaApi,
  },
  playback: {
    valueType: "slider",
    fits: (c, v) => c.type === "playback" && typeof v === "number" && v >= 0 && v <= c.max,
    fallback: () => "",
    bind: (ctx) => bindNumeric(ctx, true),
    apply: applyViaApi,
  },
  switch: {
    valueType: "switch",
    fits: (_c, v) => typeof v === "boolean",
    fallback: () => "",
    bind: (ctx) => bindSwitch(ctx, false),
    apply: applySwitch,
  },
  switchgroup: {
    valueType: "switch",
    fits: (_c, v) => typeof v === "boolean",
    fallback: () => "",
    bind: (ctx) => bindSwitch(ctx, true),
    apply: applySwitch,
  },
  tabs: {
    valueType: "choice",
    fits: (c, v) => c.type === "tabs" && typeof v === "string" && (c.options as Array<Parameters<typeof optionValue>[0]>).some((o) => optionValue(o) === v),
    fallback: () => "",
    bind: bindStringChoice,
    apply: applyViaApi,
  },
  choice: {
    valueType: "choice",
    fits: (c, v) => c.type === "choice" && typeof v === "string" && (c.options as Array<Parameters<typeof optionValue>[0]>).some((o) => optionValue(o) === v),
    fallback: () => "",
    bind: bindStringChoice,
    apply: (el, v) => applyViaApi(el, String(v)),
  },
  select: {
    valueType: "choice",
    fits: (c, v) =>
      c.type === "select" &&
      typeof v === "string" &&
      [...(c.options ?? []), ...(c.groups ?? []).flatMap((g) => g.options)].some((o) => optionValue(o) === v),
    fallback: () => "",
    bind: bindStringChoice,
    apply: applyViaApi,
  },
  color: {
    valueType: "color",
    fits: (_c, v) => typeof v === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v),
    fallback: () => "#000000",
    bind: (ctx) => {
      const { el, id, store, listen, preview, commit, guard } = ctx
      const field = el.closest("floatprompt-popover")?.querySelector<HTMLElement>(".floatprompt-colorfield")
      const held = store.get(id)
      const palette = held?.snaps
      const cp = bindColorPicker({
        el,
        listen,
        ...(ctx.onDestroy ? { onDestroy: ctx.onDestroy } : {}),
        ...(held?.target ? { targetSelector: held.target } : {}),
        ...(held?.property ? { property: held.property } : {}),
      })
      const show = (value: string, syncPicker = true) => {
        const sw = field?.querySelector<HTMLElement>(".floatprompt-swatch")
        if (sw) {
          sw.style.setProperty("--fp-live-swatch", value)
          const edge = swatchEdge(value)
          if (edge) sw.setAttribute("data-swatch-edge", edge)
          else sw.removeAttribute("data-swatch-edge")
        }
        const hex = field?.querySelector(".floatprompt-hex[data-live]")
        if (hex) hex.textContent = formatHex(value)
        const chip = field?.querySelector<HTMLElement>(".floatprompt-token[data-snaps]")
        if (chip) chip.textContent = snapAt(palette, value)?.name ?? ""
        const contrast = el.querySelector("[data-contrast]")
        if (contrast) contrast.textContent = contrastLine(value)
        if (syncPicker) cp.sync(value)
      }
      const initialColor = String(store.get(id)?.page ?? "")
      const attrColor = el.getAttribute("default-value") ?? ""
      show(initialColor, initialColor.toUpperCase() !== attrColor.toUpperCase())
      if (palette?.length) {
        listen(store, "floatchange", (e) => {
          const d = (e as CustomEvent<{ id: string; value: unknown }>).detail
          if (d?.id === id && typeof d.value === "string") show(d.value)
        })
      }
      listen(el, "valuechange", (e) => {
        const d = detailOf(e)
        show(String(d.value))
        guard(() => (PREVIEW_REASONS.has(d.reason ?? "") ? preview(String(d.value).toUpperCase(), d.source) : commit(String(d.value).toUpperCase(), d.source)))
      })
      listen(el, "valuecommit", (e) => {
        const d = detailOf(e)
        guard(() => commit(String(d.value).toUpperCase(), d.source))
      })
    },
    apply: applyViaApi,
  },
  text: {
    valueType: "text",
    fits: (_c, v) => typeof v === "string",
    fallback: () => "",
    bind: bindText,
    apply: applyViaApi,
  },
  textarea: {
    valueType: "text",
    fits: (_c, v) => typeof v === "string",
    fallback: () => "",
    bind: bindText,
    apply: applyViaApi,
  },
  image: {
    valueType: "image",
    fits: (c, v) => c.type === "image" && typeof v === "string" && (c.images.includes(v) || v.trim().length > 0),
    fallback: () => "",
    bind: (ctx) => {
      const { el, listen, commit, guard } = ctx
      listen(el, "valuechange", (e) => {
        const d = detailOf(e)
        const square = el.querySelectorAll<HTMLElement>(".floatprompt-image")[Number(d.value)]
        guard(() => commit(square?.dataset.swatch ?? "", d.source))
      })
      const files = el.parentElement?.querySelector("floatprompt-file-input")
      if (files) {
        listen(files, "valuechange", (e) => {
          const file = (detailOf(e).value as File[] | undefined)?.[0]
          if (file) guard(() => commit(file.name, detailOf(e).source))
        })
      }
    },
    apply: (el, value) => {
      const group = el as HTMLElement & { api?: { setValue: (v: string) => boolean } }
      const images = [...el.querySelectorAll<HTMLElement>(".floatprompt-image")].map((i) => i.dataset.swatch)
      const index = images.indexOf(String(value))
      return index >= 0 && Boolean(group.api?.setValue(String(index)))
    },
  },
  pad: {
    valueType: "pad",
    fits: (c, v) => {
      if (c.type !== "pad" || !isPadValue(v)) return false
      const { x, y } = padAxes(c)
      const inBounds = (n: number, lo: number, hi: number) => n >= Math.min(lo, hi) && n <= Math.max(lo, hi)
      return inBounds(v.x, x.min, x.max) && inBounds(v.y, y.min, y.max)
    },
    fallback: (c) => (c.type === "pad" ? padCodeValue(c) : { x: 0, y: 0 }),
    bind: ({ el, id, store, listen, onDestroy, preview, commit }) => {
      bindPad(el, listen, {
        code: () => {
          const v = store.get(id)?.code
          return isPadValue(v) ? v : { x: 0, y: 0 }
        },
        preview: (value) => preview(value, "pointer"),
        commit: (value) => commit(value, "pointer"),
        ...(onDestroy ? { onDestroy } : {}),
      })
    },
    apply: (el, value, emit = true) => (isPadValue(value) ? applyPadValue(el, value, emit) : false),
  },
  spring: {
    valueType: "spring",
    fits: (c, v) => c.type === "spring" && isSpringValue(v),
    fallback: (c) => (c.type === "spring" ? springCodeValue(c) : { ...DEFAULT_SPRING_TIME }),
    bind: ({ el, id, store, listen, onDestroy, preview, commit }) => {
      bindSpring(el, listen, {
        code: () => {
          const v = store.get(id)?.code
          return isSpringValue(v) ? v : { ...DEFAULT_SPRING_TIME }
        },
        preview: (value) => preview(value, "pointer"),
        commit: (value) => commit(value, "pointer"),
        ...(onDestroy ? { onDestroy } : {}),
      })
    },
    apply: (el, value, emit = true) => (isSpringValue(value) ? applySpringValue(el, value, emit) : false),
  },
  gradient: {
    valueType: "text",
    fits: (c, v) => c.type === "gradient" && typeof v === "string",
    fallback: (c) => (c.type === "gradient" ? c.value : "linear-gradient(135deg, #FF24BD 0%, #3D5AFE 100%)"),
    bind: ({ el, id, store, listen, onDestroy, preview, commit }) => {
      bindGradient(el, listen, {
        initial: String(store.get(id)?.page ?? ""),
        preview: (v) => preview(v, "pointer"),
        commit: (v) => commit(v, "pointer"),
        ...(onDestroy ? { onDestroy } : {}),
      })
    },
    apply: (el, value, emit = true) => applyRichStringValue(el, String(value), emit),
  },
  shadows: {
    valueType: "text",
    fits: (c, v) => c.type === "shadows" && typeof v === "string",
    fallback: (c) => (c.type === "shadows" ? c.value : "none"),
    bind: ({ el, id, store, listen, onDestroy, preview, commit }) => {
      bindShadows(el, listen, {
        initial: String(store.get(id)?.page ?? "none"),
        preview: (v) => preview(v, "pointer"),
        commit: (v) => commit(v, "pointer"),
        ...(onDestroy ? { onDestroy } : {}),
      })
    },
    apply: (el, value, emit = true) => applyRichStringValue(el, String(value), emit),
  },
  border: {
    valueType: "text",
    fits: (c, v) => c.type === "border" && typeof v === "string",
    fallback: (c) => (c.type === "border" ? c.value : "1px solid #FFFFFF29"),
    bind: ({ el, id, control, store, listen, onDestroy, preview, commit }) => {
      bindBorder(el, listen, {
        initial: String(store.get(id)?.page ?? "1px solid #FFFFFF29"),
        ...(control?.type === "border" && control.mode ? { preferredMode: control.mode } : {}),
        preview: (v) => preview(v, "pointer"),
        commit: (v) => commit(v, "pointer"),
        ...(onDestroy ? { onDestroy } : {}),
      })
    },
    apply: (el, value, emit = true) => applyRichStringValue(el, String(value), emit),
  },
  token: {
    valueType: "text",
    fits: (c, v) => c.type === "token" && typeof v === "string",
    fallback: (c) => (c.type === "token" ? c.value : ""),
    bind: ({ el, control, listen, commit }) => {
      bindToken(el, listen, {
        tokens: control?.type === "token" ? control.tokens : [],
        commit: (v) => commit(v, "pointer"),
      })
    },
    apply: (el, value, emit = true) => applyRichStringValue(el, String(value), emit),
  },
}

const descriptorOf = (type: string | undefined): ControlDescriptor | undefined =>
  type && type in CONTROL_REGISTRY ? CONTROL_REGISTRY[type as ValueControlType] : undefined

/** The FloatValue type FloatData records for a control's type. */
export const valueType = (c: Control): FloatValueType => descriptorOf(c.type)?.valueType ?? (c.type as FloatValueType)

/** Whether a stored value fits its control: the right kind, in range, one of its options. */
export const fits = (c: Control, value: PlainValue): boolean => descriptorOf(c.type)?.fits(c, value) ?? false

/** The value a bound control draws at when the page couldn't give one: the start of its range, black, or no words. */
export const fallback = (c: Control): PlainValue => descriptorOf(c.type)?.fallback(c) ?? ""

/** Fallback type inference from a DOM element's tag when a control isn't in typeById. */
function inferTypeFromElement(el: HTMLElement): ValueControlType | undefined {
  switch (el.localName) {
    case "floatprompt-slider":
      return "slider"
    case "floatprompt-number-input":
      return "number"
    case "floatprompt-color-picker":
      return "color"
    case "floatprompt-switch":
      return el.closest(".floatprompt-well[data-switchwell]") ? "switchgroup" : "switch"
    case "floatprompt-radio-group":
      return el.classList.contains("floatprompt-imageset") ? "image" : "choice"
    case "floatprompt-segmented-control":
      return "tabs"
    case "floatprompt-select":
      return "select"
    case "floatprompt-input":
      return "text"
    case "floatprompt-textarea":
      return "textarea"
    default:
      if (el.classList.contains("floatprompt-padbox")) return "pad"
      if (el.classList.contains("floatprompt-springbox")) return "spring"
      if (el.classList.contains("floatprompt-gradbox")) return "gradient"
      if (el.classList.contains("floatprompt-shadowbox")) return "shadows"
      if (el.classList.contains("floatprompt-borderbox")) return "border"
      if (el.classList.contains("floatprompt-tokenrow")) return "token"
      return undefined
  }
}

/** Binds every value part in `surface` into `store` through the registry. */
export function bindControlValues(
  surface: HTMLElement,
  store: FloatStore,
  typeById: ReadonlyMap<string, ValueControlType>,
  listen: Listen,
  problems: string[],
  increments: (id?: string) => IncrementSettings | undefined = () => undefined,
  controlById?: ReadonlyMap<string, Control>,
  onDestroy?: (fn: () => void) => void,
  isSuppressed?: () => boolean,
): void {
  for (const el of surface.querySelectorAll<HTMLElement>("[data-id]")) {
    const id = el.dataset.id ?? ""
    if (!store.has(id)) continue
    const type = typeById.get(id) ?? inferTypeFromElement(el)
    const desc = descriptorOf(type)
    if (!desc) continue
    const control = controlById?.get(id)
    desc.bind({
      el,
      id,
      ...(control ? { control } : {}),
      surface,
      store,
      listen,
      ...(onDestroy ? { onDestroy } : {}),
      problems,
      increments,
      preview: (value, source) => {
        if (isSuppressed?.()) return
        store.preview(id, value, setByOf(source))
      },
      commit: (value, source) => {
        if (isSuppressed?.()) return
        store.set(id, value, setByOf(source))
      },
      guard: (fn) => {
        try {
          fn()
        } catch (error) {
          problems.push(error instanceof Error ? error.message : String(error))
        }
      },
    })
  }
}

/** Moves a control's part to `value` via its registry descriptor. */
export function applyControlValue(
  surface: HTMLElement,
  id: string,
  value: PlainValue,
  typeById: ReadonlyMap<string, ValueControlType>,
  emit = true,
): boolean {
  const el = surface.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
  if (!el) return false
  const type = typeById.get(id) ?? inferTypeFromElement(el)
  const desc = descriptorOf(type)
  return desc ? desc.apply(el, value, emit) : applyViaApi(el, value)
}
