// floatprompt-sizer: the edge under a long list that sets the list's height (choice.md, "Long lists: compact rows").
// UI SDK ships no part that grows its container (its resizable splits a fixed space), so it's built the way UI SDK's
// docs say to build one: definePrimitive for the state, the change, the commit and the slot; bindDrag for the pointer,
// with Escape canceling a drag; stepFromKey and stepBy for the keys; createParts for the element. Its value is the
// list's height in pixels.

import {
  bindDrag,
  createChange,
  createCommit,
  definePrimitive,
  live,
  type ChangeDetails,
  type CommitDetails,
} from "@ui-sdk/core"
import { stepBy, stepFromKey } from "@ui-sdk/core/number"
import { createParts } from "@ui-sdk/web"

/** The tag, registered once. */
export const SIZER_TAG = "floatprompt-sizer"

type SizerReason = "drag" | "step-key" | "imperative"

interface SizerOptions {
  value?: number
  defaultValue?: number
  min?: number
  max?: number
  step?: number
  onValueChange?: (value: number, details: ChangeDetails<SizerReason>) => void
  onValueCommit?: (value: number, details: CommitDetails<SizerReason>) => void
}

export interface SizerChangeOptions {
  reason?: SizerReason
  event?: Event
}

export const sizer = definePrimitive({
  name: "floatprompt-sizer",
  options: {
    value: "number",
    defaultValue: "number",
    min: "number",
    max: "number",
    step: "number",
    onValueChange: "callback",
    onValueCommit: "callback",
  },
  controlled: ["value"],
  commits: ["value"],
  // The value moves on every drag step: written straight to the element, never a new render (core.md, "Live State").
  live: ["value"],
  state: (options: SizerOptions) => ({
    value: options.value ?? options.defaultValue ?? 0,
    dragging: false,
    min: options.min ?? 0,
    max: options.max ?? Number.MAX_SAFE_INTEGER,
  }),
  sync: (options) => (options.value === undefined ? {} : { value: options.value }),
  api: (context) => {
    const change = createChange(context)
    const commit = createCommit(context)
    let stop: (() => void) | undefined
    context.onDestroy(() => stop?.())
    // The range changes as the list grows or shrinks; the store keeps it so the separator's aria values stay true.
    context.onOptions((options) => {
      context.store.set({ min: options.min ?? 0, max: options.max ?? Number.MAX_SAFE_INTEGER })
    })

    const range = () => {
      const { min = 0, max = Number.MAX_SAFE_INTEGER, step = 1 } = context.options()
      return { min, max: Math.max(min, max), step }
    }
    const clampTo = (value: number) => {
      const { min, max } = range()
      return Math.round(Math.min(max, Math.max(min, value)))
    }
    const value = () => context.store.get().value

    const api = {
      getValue: (): number => value(),
      /** Sets the height, clamped to the range, as a person would. */
      setValue: (next: number, { reason = "imperative", event }: SizerChangeOptions = {}): boolean =>
        change("value", clampTo(next), { reason, event }),
      keydown(event: KeyboardEvent) {
        const move = stepFromKey(event, { arrows: "vertical" })
        if (!move) return
        event.preventDefault()
        // Home and End go to the bounds themselves (the whole list, or its shortest). Down makes the list taller, as
        // dragging down does, so the keys run opposite to a slider's.
        const { min, max } = range()
        const next =
          "bound" in move ? (move.bound === "min" ? min : max) : stepBy(value(), { ...move, direction: -move.direction as 1 | -1 }, range())
        if (api.setValue(next, { reason: "step-key", event })) commit("value", value(), { reason: "step-key", event })
      },
      pointerdown(event: PointerEvent, el: HTMLElement) {
        if (event.button !== 0) return
        event.preventDefault()
        stop?.()
        const start = value()
        const y0 = event.clientY
        context.store.set({ dragging: true })
        stop = bindDrag(el, event, {
          cancelOnEscape: true,
          onMove: ({ y, event: moved }) => {
            api.setValue(start + y - y0, { reason: "drag", event: moved })
          },
          onEnd: (ended, canceled) => {
            context.store.set({ dragging: false })
            if (canceled) api.setValue(start, { reason: "drag", event: ended })
            // A press that didn't move (a click) commits nothing.
            if (value() !== start) commit("value", value(), { reason: "drag", event: ended })
          },
        })
      },
    }
    return api
  },
  agent: { actions: ["setValue"] },
  slots: (slot) => ({
    root: slot({
      role: "separator",
      // Always in the tab order: UI SDK writes the tab stop (roles.d.ts, Focus).
      focus: "tab-stop",
      keys: ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"],
      state: (state) => ({ dragging: state.dragging }),
      live: live((state) => ({ "aria-valuenow": String(state.value) })),
      attrs: (state) => ({
        "aria-orientation": "horizontal",
        "aria-valuemin": String(state.min),
        "aria-valuemax": state.max === Number.MAX_SAFE_INTEGER ? undefined : String(state.max),
        "data-dragging": state.dragging ? "" : undefined,
      }),
      on: {
        keydown: (event, { api }) => api.keydown(event as KeyboardEvent),
        pointerdown: (event, { el, api }) => {
          if (el) api.pointerdown(event as PointerEvent, el)
        },
      },
    }),
  }),
})

/** Registers the element once, however many panels or bundles load this file. */
export function defineSizer(): void {
  if (typeof customElements === "undefined" || customElements.get(SIZER_TAG)) return
  createParts(sizer, { root: { tag: SIZER_TAG, api: ["getValue", "setValue"] } })
}
