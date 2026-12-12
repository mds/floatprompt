// FloatPrompt's prefixed UI SDK custom elements (`floatprompt-*`):
// Registers every UI SDK primitive FloatPrompt uses under `floatprompt-*` tags via `@ui-sdk/web`'s public
// `createParts` API so FloatPrompt never collides with a host site that ships its own copy of `@ui-sdk/web`
// (defining `ui-*` tags).

import { button } from "@ui-sdk/core/button"
import { collapsible } from "@ui-sdk/core/collapsible"
import { colorPicker } from "@ui-sdk/core/color-picker"
import { field } from "@ui-sdk/core/field"
import { fileInput } from "@ui-sdk/core/file-input"
import { input, textarea } from "@ui-sdk/core/input"
import { numberInput } from "@ui-sdk/core/number-input"
import { popover } from "@ui-sdk/core/popover"
import { radioGroup } from "@ui-sdk/core/radio"
import { scrollArea } from "@ui-sdk/core/scroll-area"
import { segmentedControl } from "@ui-sdk/core/segmented-control"
import { select } from "@ui-sdk/core/select"
import { slider } from "@ui-sdk/core/slider"
import { switchPrimitive } from "@ui-sdk/core/switch"
import { toggle } from "@ui-sdk/core/toggle"
import { tooltip } from "@ui-sdk/core/tooltip"
import { nextKeyboardValue } from "../increments.ts"
import { syncSegmentedIndicator } from "../primitives/segmented.ts"
import { chevronPath } from "../render/icons.ts"
import { bindTyping } from "../render/typing.ts"
import {
  createParts,
  decimalsOf,
  formatNumber,
  numberFormatter,
  wrappedChild,
  type NumberFormat,
  type UiButtonElement,
  type UiCollapsibleElement,
  type UiColorPickerElement,
  type UiFieldElement,
  type UiFileInputElement,
  type UiInputElement,
  type UiNumberInputElement,
  type UiPopoverElement,
  type UiRadioElement,
  type UiRadioGroupElement,
  type UiScrollAreaElement,
  type UiSegmentedControlElement,
  type UiSegmentedControlItemElement,
  type UiSelectElement,
  type UiSliderElement,
  type UiSwitchElement,
  type UiTextareaElement,
  type UiToggleElement,
  type UiTooltipElement,
} from "@ui-sdk/web"

declare global {
  interface HTMLElementTagNameMap {
    "floatprompt-button": UiButtonElement
    "floatprompt-collapsible": UiCollapsibleElement
    "floatprompt-color-picker": UiColorPickerElement
    "floatprompt-field": UiFieldElement
    "floatprompt-file-input": UiFileInputElement
    "floatprompt-input": UiInputElement
    "floatprompt-number-input": UiNumberInputElement
    "floatprompt-popover": UiPopoverElement
    "floatprompt-radio-group": UiRadioGroupElement
    "floatprompt-radio": UiRadioElement
    "floatprompt-scroll-area": UiScrollAreaElement
    "floatprompt-segmented-control": UiSegmentedControlElement
    "floatprompt-segmented-control-item": UiSegmentedControlItemElement
    "floatprompt-select": UiSelectElement
    "floatprompt-slider": UiSliderElement
    "floatprompt-switch": UiSwitchElement
    "floatprompt-textarea": UiTextareaElement
    "floatprompt-toggle": UiToggleElement
    "floatprompt-tooltip": UiTooltipElement
  }
}

/** The button or link wrapped by a FloatPrompt part (matches `@ui-sdk/web`'s `wrappedButton`, using `floatprompt-button`). */
function wrappedButton(el: HTMLElement): HTMLElement | null {
  return (
    el.querySelector<HTMLElement>(":scope > button, :scope > a, :scope > floatprompt-button > button, :scope > floatprompt-button > a") ??
    (el.firstElementChild as HTMLElement | null)
  )
}

/** Finds or creates a native child inside a wrapper part (used by color-picker inputs and buttons). */
function ownChild(tag: string): (el: HTMLElement) => HTMLElement {
  return (el) => {
    const written = el.querySelector<HTMLElement>(tag)
    if (written) return written
    const made = el.ownerDocument.createElement(tag)
    el.append(made)
    return made
  }
}

/** Finds or creates a native button inside a wrapper part, moving child nodes into it when created. */
function ownButton(el: HTMLElement): HTMLElement {
  const existing = wrappedButton(el)
  if (existing) return existing
  const btn = el.ownerDocument.createElement("button")
  btn.append(...el.childNodes)
  el.append(btn)
  return btn
}

/** Dispatches a cancelable `action` event carrying `detail.waitUntil(promise)` for `floatprompt-button`. */
function actionOf(el: HTMLElement) {
  return (_event: Event | undefined, details: unknown): Promise<unknown> | void => {
    const waiting: Promise<unknown>[] = []
    let dispatching = true
    const waitUntil = (promise: Promise<unknown>) => {
      if (!dispatching) throw new DOMException("waitUntil() can only be called while the event dispatches.", "InvalidStateError")
      waiting.push(promise)
    }
    const base = details && typeof details === "object" ? (details as Record<string, unknown>) : {}
    const proceed = el.dispatchEvent(new CustomEvent("action", { cancelable: true, composed: true, detail: { ...base, waitUntil } }))
    dispatching = false
    if (!proceed) return undefined
    return waiting.length ? Promise.all(waiting) : undefined
  }
}

const authoredTypes = new WeakMap<HTMLElement, string | null>()
const isButtonType = (t: string | null | undefined): t is "button" | "submit" | "reset" => t === "button" || t === "submit" || t === "reset"

function authoredType(el: HTMLElement): "button" | "submit" | "reset" | undefined {
  const inner = wrappedButton(el)
  if (!inner) return undefined
  const current = inner.getAttribute("type")
  const authored = authoredTypes.get(inner)
  const written = isButtonType(authored) ? authored : "button"
  if (!authoredTypes.has(inner) || current !== written) authoredTypes.set(inner, current)
  const type = authoredTypes.get(inner)
  return isButtonType(type) ? type : undefined
}

const authoredDisabled = new WeakMap<HTMLElement, boolean>()
function stepButtonProps(el: HTMLElement): { disabled?: true } {
  const inner = el.querySelector<HTMLElement>("button")
  if (!inner) return {}
  if (!authoredDisabled.has(inner)) authoredDisabled.set(inner, inner.hasAttribute("disabled"))
  return authoredDisabled.get(inner) ? { disabled: true } : {}
}

function forwardAttributes(host: HTMLElement, target: HTMLElement, names: readonly string[]): () => void {
  const move = (keep: boolean) => {
    for (const name of names) {
      const value = host.getAttribute(name)
      if (value === null) continue
      if (!keep || !target.hasAttribute(name)) target.setAttribute(name, value)
      host.removeAttribute(name)
    }
  }
  move(true)
  const observer = new MutationObserver(() => move(false))
  observer.observe(host, { attributeFilter: [...names] })
  return () => observer.disconnect()
}

function thumbIndex(el: HTMLElement): { index?: number; id?: string } {
  const own = el.closest("floatprompt-slider-thumb")
  if (!own) return {}
  const explicit = own.getAttribute("index")
  const root = own.closest("floatprompt-slider")
  const thumbs = root ? Array.from(root.querySelectorAll("floatprompt-slider-thumb")) : [own]
  const index = explicit === null ? Math.max(0, thumbs.indexOf(own)) : Number(explicit)
  return { index, id: String(index) }
}

function formatSliderValue(value: number, step: number, locale: string | undefined, format: NumberFormat | undefined): string {
  if (typeof format === "function") return formatNumber(value, locale, format)
  const options: Intl.NumberFormatOptions = { ...format }
  if (options.maximumFractionDigits === undefined && options.maximumSignificantDigits === undefined) {
    const stepDecimals = decimalsOf(step) + (options.style === "percent" ? -2 : 0)
    const intlMax = numberFormatter(undefined, options).resolvedOptions().maximumFractionDigits ?? 0
    options.maximumFractionDigits = Math.max(options.minimumFractionDigits ?? 0, stepDecimals, intlMax)
  }
  return formatNumber(value, locale, options)
}

const popupKinds = { container: "string" as const }
const popupApi = ["isOpen", "setOpen", "open", "close", "toggle", "getPayload", "focus"] as const
const popupState = {
  open: {
    get: (api: { isOpen: () => boolean }) => api.isOpen(),
    set: (api: { setOpen: (open: boolean) => void }, open: unknown) => api.setOpen(Boolean(open)),
  },
}
const popupPortal = {
  slots: ["content"],
  container: () => null,
}

const textApi = ["getValue", "setValue", "clear", "focus"] as const
const textState = {
  value: {
    get: (api: { getValue: () => string }) => api.getValue(),
    set: (api: { setValue: (v: string) => void }, value: unknown) => api.setValue(value == null ? "" : String(value)),
  },
}
const controlProps = {
  attributes: ["disabled", "readonly", "required"],
  read: (el: HTMLElement) => {
    const f = el as HTMLInputElement | HTMLTextAreaElement
    return { disabled: f.disabled, readOnly: f.readOnly, required: f.required }
  },
}

const automaticSelectValues = new WeakSet<HTMLElement>()
const TEXT_CURSOR_DWELL_MS = 1000

/** Stops `focusin` from bubbling out of FloatPrompt text inputs so host modal focus traps never steal focus. */
function guardFocusIn(el: HTMLElement): () => void {
  const onFocusIn = (e: Event) => {
    if (el.closest("[data-floatprompt]")) e.stopPropagation()
  }
  el.addEventListener("focusin", onFocusIn)
  return () => el.removeEventListener("focusin", onFocusIn)
}

/** Registers all 17 `floatprompt-*` UI SDK custom elements. Idempotent and safe on repeated calls. */
export function defineUiElements(): void {
  if (typeof customElements === "undefined" || customElements.get("floatprompt-slider")) return

  // 1. button
  createParts(button, {
    root: {
      tag: "floatprompt-button",
      target: wrappedButton,
      display: "contents",
      kinds: { type: null },
      options: (el) => ({ type: authoredType(el), action: actionOf(el) }),
    },
  })

  // 2. collapsible
  createParts(collapsible, {
    root: {
      tag: "floatprompt-collapsible",
      display: "block",
      state: {
        open: {
          get: (api) => api.isOpen(),
          set: (api, open) => api.setOpen(Boolean(open)),
        },
      },
      api: ["isOpen", "setOpen", "open", "close", "toggle", "focus"],
      render(el, instance) {
        let alive = true
        const syncChev = () => {
          if (!alive || !el.isConnected) return
          const open = (instance.get() as { open?: boolean }).open === true
          const path = el.querySelector<SVGPathElement>(":scope > :not(floatprompt-collapsible-panel) .floatprompt-chev path")
          if (path) path.setAttribute("d", chevronPath(open ? 1 : 0))
        }
        const unsub = instance.subscribe(() => {
          if (el.hasAttribute("data-fp-animated-chev")) return
          syncChev()
        })
        queueMicrotask(syncChev)
        return () => {
          alive = false
          unsub()
        }
      },
    },
    trigger: {
      tag: "floatprompt-collapsible-trigger",
      display: "contents",
      target: wrappedButton,
    },
    panel: { tag: "floatprompt-collapsible-panel", display: "block" },
  })

  // 3. color-picker
  createParts(colorPicker, {
    root: {
      tag: "floatprompt-color-picker",
      display: "block",
      formAssociated: true,
      state: {
        value: {
          get: (api) => api.getValue(),
          set: (api, value) => api.setValue(String(value)),
        },
      },
      api: ["getValue", "setValue", "focus"],
      render(el) {
        const win = el.ownerDocument.defaultView
        let raf = 0
        const sync = () => {
          if (raf) win?.cancelAnimationFrame(raf)
          raf = win ? win.requestAnimationFrame(() => syncSegmentedIndicator(el)) : 0
          if (!win) syncSegmentedIndicator(el)
        }
        sync()
        const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : undefined
        ro?.observe(el)
        return () => {
          if (raf) win?.cancelAnimationFrame(raf)
          ro?.disconnect()
        }
      },
    },
    area: { tag: "floatprompt-color-picker-area", display: "block" },
    "area-thumb": { tag: "floatprompt-color-picker-area-thumb", display: "block" },
    "area-canvas": { tag: "floatprompt-color-picker-area-canvas", display: "contents", target: ownChild("canvas") },
    slider: { tag: "floatprompt-color-picker-slider", display: "block" },
    "slider-thumb": { tag: "floatprompt-color-picker-slider-thumb", display: "block" },
    input: { tag: "floatprompt-color-picker-input", display: "contents", target: ownChild("input"), render: guardFocusIn },
    "channel-input": { tag: "floatprompt-color-picker-channel-input", display: "contents", target: ownChild("input"), render: guardFocusIn },
    swatch: { tag: "floatprompt-color-picker-swatch", display: "block" },
    "eye-dropper": { tag: "floatprompt-color-picker-eye-dropper", display: "contents", target: ownButton },
    swatches: { tag: "floatprompt-color-picker-swatches", display: "block" },
    "swatch-item": { tag: "floatprompt-color-picker-swatch-item", display: "contents", target: ownButton },
  })

  // 4. field
  createParts(field, {
    root: {
      tag: "floatprompt-field",
      display: "block",
      kinds: { invalid: (value) => value !== "false" },
    },
    label: { tag: "floatprompt-field-label", display: "block" },
    description: { tag: "floatprompt-field-description", display: "block" },
    error: { tag: "floatprompt-field-error", display: "block" },
  })

  // 5. file-input
  createParts(fileInput, {
    root: {
      tag: "floatprompt-file-input",
      display: "block",
      formAssociated: true,
      state: {
        value: {
          get: (api) => api.getValue(),
          set: (api, files) => api.setValue(Array.isArray(files) ? files : []),
        },
      },
      api: ["getValue", "setValue", "addFiles", "removeFile", "clear", "open", "focus", "isDragging"],
      children: {
        input: (el) => {
          const existing = el.querySelector<HTMLInputElement>(':scope > input[type="file"]')
          if (existing) return existing
          const made = el.ownerDocument.createElement("input")
          made.type = "file"
          el.append(made)
          return made
        },
      },
    },
    trigger: {
      tag: "floatprompt-file-input-trigger",
      display: "contents",
      target: (el) => el.querySelector<HTMLElement>("button") ?? (el.firstElementChild as HTMLElement | null),
    },
    dropzone: { tag: "floatprompt-file-input-dropzone", display: "block", properties: ["pasteTarget"] },
  })

  // 6. input
  createParts(input, {
    root: {
      tag: "floatprompt-input",
      display: "contents",
      children: { root: (el) => el.querySelector<HTMLElement>(":scope > input") },
      childProps: controlProps,
      state: textState,
      api: [...textApi],
      render: guardFocusIn,
    },
  })

  // 7. number-input
  createParts(numberInput, {
    root: {
      tag: "floatprompt-number-input",
      display: "block",
      formAssociated: true,
      kinds: { controlId: null },
      options: (el) => ({
        ...(el.closest("floatprompt-field")?.hasAttribute("disabled") ? { disabled: true } : {}),
      }),
      state: {
        value: {
          get: (api) => api.getValue(),
          set: (api, value) => api.setValue(value as number | null),
        },
      },
      api: ["getValue", "setValue", "increment", "decrement", "focus"],
      portal: {
        slots: ["scrub-area-cursor"],
        container: (el) => {
          const root = el.getRootNode()
          return root && root.nodeType === 11 ? (root as ShadowRoot) : (el.ownerDocument.documentElement ?? el.ownerDocument.body)
        },
      },
      render: guardFocusIn,
    },
    group: { tag: "floatprompt-number-input-group", display: "block" },
    control: { tag: "floatprompt-number-input-control", display: "contents", target: (el) => el.querySelector<HTMLElement>("input") },
    increment: {
      tag: "floatprompt-number-input-increment",
      display: "contents",
      target: (el) => el.querySelector<HTMLElement>("button"),
      context: stepButtonProps,
    },
    decrement: {
      tag: "floatprompt-number-input-decrement",
      display: "contents",
      target: (el) => el.querySelector<HTMLElement>("button"),
      context: stepButtonProps,
    },
    "scrub-area": "floatprompt-number-input-scrub-area",
    "scrub-area-cursor": { tag: "floatprompt-number-input-scrub-area-cursor", display: "block" },
  })

  // 8. popover
  createParts(popover, {
    root: {
      tag: "floatprompt-popover",
      display: "contents",
      defaults: { dismissible: true },
      kinds: popupKinds,
      options: () => ({ container: undefined }),
      state: popupState,
      api: [...popupApi],
      portal: popupPortal,
    },
    trigger: { tag: "floatprompt-popover-trigger", display: "contents", target: wrappedButton },
    close: { tag: "floatprompt-popover-close", display: "contents", target: wrappedButton },
    content: { tag: "floatprompt-popover-content", kinds: popupKinds },
    title: {
      tag: "floatprompt-popover-title",
      display: "block",
      render(el) {
        if (el.hasAttribute("as-child") || el.hasAttribute("role")) return
        if (el.querySelector("h1, h2, h3, h4, h5, h6, [role=heading]")) return
        el.setAttribute("role", "heading")
        el.setAttribute("aria-level", "2")
      },
    },
    description: { tag: "floatprompt-popover-description", display: "block" },
    arrow: { tag: "floatprompt-popover-arrow", display: "block" },
  })

  // 9. radio-group
  createParts(radioGroup, {
    root: {
      tag: "floatprompt-radio-group",
      defaults: { loop: true },
      self: "group",
      display: "block",
      formAssociated: true,
      state: {
        value: {
          get: (api) => api.getValue(),
          set: (api, value) => api.setValue(value as string | null),
        },
      },
      api: ["getValue", "setValue", "focus"],
      render(el) {
        const win = el.ownerDocument.defaultView
        let raf = 0
        const sync = () => {
          if (raf) win?.cancelAnimationFrame(raf)
          raf = win ? win.requestAnimationFrame(() => syncSegmentedIndicator(el)) : 0
          if (!win) syncSegmentedIndicator(el)
        }
        sync()
        const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : undefined
        ro?.observe(el)
        return () => {
          if (raf) win?.cancelAnimationFrame(raf)
          ro?.disconnect()
        }
      },
    },
    radio: { tag: "floatprompt-radio", slot: "root", formAssociated: true },
    indicator: "floatprompt-radio-indicator",
  })

  // 10. scroll-area
  createParts(scrollArea, {
    root: {
      tag: "floatprompt-scroll-area",
      display: "block",
      api: ["scrollToEnd", "scrollToStart", "isAtEnd", "isAtStart", "isSticking"],
    },
    viewport: { tag: "floatprompt-scroll-area-viewport", display: "block" },
    content: { tag: "floatprompt-scroll-area-content", display: "block" },
  })

  // 11. segmented-control
  createParts(segmentedControl, {
    root: {
      tag: "floatprompt-segmented-control",
      defaults: { loop: true },
      display: "block",
      formAssociated: true,
      state: {
        value: {
          get: (api) => api.getValue(),
          set: (api, value) => api.setValue(value as string | null),
        },
      },
      api: ["getValue", "setValue", "focus"],
      render(el) {
        const win = el.ownerDocument.defaultView
        let raf = 0
        const sync = () => {
          if (raf) win?.cancelAnimationFrame(raf)
          raf = win ? win.requestAnimationFrame(() => syncSegmentedIndicator(el)) : 0
          if (!win) syncSegmentedIndicator(el)
        }
        sync()
        const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : undefined
        ro?.observe(el)
        return () => {
          if (raf) win?.cancelAnimationFrame(raf)
          ro?.disconnect()
        }
      },
    },
    item: { tag: "floatprompt-segmented-control-item", formAssociated: true },
    indicator: "floatprompt-segmented-control-indicator",
  })

  // 12. select
  createParts(select, {
    root: {
      tag: "floatprompt-select",
      defaults: { loop: true, dismissible: true },
      formAssociated: true,
      display: "contents",
      kinds: popupKinds,
      options: (el) => {
        const start = el.getAttribute("default-value") ?? el.getAttribute("value")
        return {
          container: undefined,
          ...(start !== null ? { defaultValue: start } : {}),
        }
      },
      state: {
        value: {
          get: (api) => api.getValue(),
          set: (api, value) => api.setValue(value == null ? null : String(value)),
        },
        query: {
          get: (api) => api.getQuery(),
          set: (api, query) => api.setQuery(query == null ? "" : String(query)),
        },
        ...popupState,
      },
      api: ["isOpen", "setOpen", "open", "close", "toggle", "getValue", "setValue", "clear", "getQuery", "setQuery", "focus"],
      portal: popupPortal,
    },
    label: { tag: "floatprompt-select-label", display: "block" },
    trigger: {
      tag: "floatprompt-select-trigger",
      display: "contents",
      target: wrappedButton,
      render(el) {
        const target = wrappedButton(el)
        if (target && !target.childNodes.length) target.append(el.ownerDocument.createElement("floatprompt-select-value"))
      },
    },
    value: {
      tag: "floatprompt-select-value",
      rebind: ["placeholder", "maxLabels", "getMoreLabel"],
      render(el) {
        if (!el.childNodes.length && !el.hasAttribute("as-child")) automaticSelectValues.add(el)
      },
      context: (el) => ({ text: automaticSelectValues.has(el) }),
      kinds: { text: null },
    },
    clear: { tag: "floatprompt-select-clear", display: "contents", target: wrappedButton },
    content: { tag: "floatprompt-select-content", kinds: popupKinds },
    input: { tag: "floatprompt-select-input", display: "contents", target: wrappedChild("input") },
    item: { tag: "floatprompt-select-item", display: "block", properties: ["value"] },
    "item-indicator": "floatprompt-select-item-indicator",
    group: { tag: "floatprompt-select-group", display: "block" },
    "group-label": { tag: "floatprompt-select-group-label", display: "block" },
    separator: { tag: "floatprompt-select-separator", display: "block" },
    arrow: { tag: "floatprompt-select-arrow", display: "block" },
  })

  // 13. slider
  createParts(slider, {
    root: {
      tag: "floatprompt-slider",
      display: "block",
      formAssociated: true,
      kinds: { thumbInputId: null },
      state: {
        value: {
          get: (api) => api.getValue(),
          set: (api, value) => api.setValue(value as number | number[]),
        },
      },
      api: ["getValue", "setValue", "focus"],
      render(el, instance) {
        const cleanups: Array<() => void> = []
        const addListen = (target: EventTarget, type: string, fn: (e: Event) => void, capture?: boolean) => {
          target.addEventListener(type, fn, capture)
          cleanups.push(() => target.removeEventListener(type, fn, capture))
        }
        const isScrubber = el.classList.contains("floatprompt-scrubber")
        const syncUnder = () => {
          if (isScrubber) return
          const thumb = el.querySelector<HTMLElement>("floatprompt-slider-thumb")
          const valueBox = el.querySelector<HTMLElement>(".floatprompt-value")
          if (!thumb || !valueBox) return
          const win = el.ownerDocument.defaultView
          const measure = () => {
            const t = thumb.getBoundingClientRect()
            if (t.width) el.toggleAttribute("data-floatprompt-under", t.right + 2 > valueBox.getBoundingClientRect().left)
          }
          if (win) win.requestAnimationFrame(measure)
          else measure()
        }
        const update = () => {
          const state = instance.get() as {
            value: number | number[]
            step: number
            format?: NumberFormat
            locale?: string
            pageLocale?: string | null
          }
          const locale = state.locale ?? state.pageLocale ?? undefined
          const values = Array.isArray(state.value) ? state.value : [state.value]
          const parts = Array.from(el.querySelectorAll<HTMLElement>("floatprompt-slider-value")).filter((part) => part.closest("floatprompt-slider") === el)
          for (const part of parts) {
            if (!("text" in part.dataset) && part.childNodes.length) continue
            part.dataset.text = ""
            const thumb = part.closest("floatprompt-slider-thumb")
            let next: string
            if (thumb) {
              const idx = thumbIndex(part).index ?? 0
              next = formatSliderValue(values[idx] ?? values[0] ?? 0, state.step, locale, state.format)
            } else {
              next = values.map((v) => formatSliderValue(v, state.step, locale, state.format)).join(" \u2013 ")
            }
            if (part.textContent !== next) part.textContent = next
          }
          syncUnder()
        }
        const unsubscribe = instance.subscribe(update)
        queueMicrotask(update)
        if (!isScrubber) {
          addListen(el, "pointerenter", syncUnder)
          addListen(el, "focusin", syncUnder)
          // Universal Shift (10x) / Option (0.1x) arrow-key stepping for any slider not intercepted by a spacing lock.
          addListen(el, "keydown", (e) => {
            const k = e as KeyboardEvent
            if (k.defaultPrevented || k.metaKey || k.ctrlKey || el.hasAttribute("data-typing") || el.hasAttribute("disabled")) return
            const up = k.key === "ArrowUp" || k.key === "ArrowRight" || k.key === "PageUp"
            const down = k.key === "ArrowDown" || k.key === "ArrowLeft" || k.key === "PageDown"
            if (!up && !down) return
            const api = (el as HTMLElement & { api?: { getValue: () => number | number[]; setValue: (v: number, o?: Record<string, unknown>) => boolean } }).api
            if (!api) return
            const cur = Number(api.getValue())
            if (!Number.isFinite(cur)) return
            const bound = (name: "min" | "max"): number | undefined => {
              const raw = el.getAttribute(name)
              if (raw === null) return undefined
              const n = Number(raw)
              return Number.isFinite(n) ? n : undefined
            }
            const step = Number(el.getAttribute("step")) || 1
            k.preventDefault()
            k.stopPropagation()
            const next = nextKeyboardValue(cur, up ? 1 : -1, {
              step,
              min: bound("min"),
              max: bound("max"),
              shift: k.shiftKey || k.key.startsWith("Page"),
              alt: k.altKey,
            })
            api.setValue(next, { reason: "step-key", event: k })
          })
          // Delay text cursor over digits so scrubbing near the right edge stays a clean pointer.
          const valueBox = el.querySelector<HTMLElement>(".floatprompt-value")
          if (valueBox) {
            let dwellTimer: ReturnType<typeof setTimeout> | undefined
            const clearDwell = () => {
              if (dwellTimer !== undefined) {
                clearTimeout(dwellTimer)
                dwellTimer = undefined
              }
              valueBox.removeAttribute("data-text-cursor")
            }
            addListen(valueBox, "pointerenter", () => {
              clearDwell()
              if (el.hasAttribute("disabled") || el.hasAttribute("data-dragging")) return
              dwellTimer = setTimeout(() => {
                dwellTimer = undefined
                if (!el.hasAttribute("data-dragging") && valueBox.matches(":hover")) {
                  valueBox.setAttribute("data-text-cursor", "")
                }
              }, TEXT_CURSOR_DWELL_MS)
            })
            addListen(valueBox, "pointerleave", clearDwell)
            addListen(valueBox, "pointerdown", clearDwell)
            cleanups.push(clearDwell)
          }
          // Universal double-click type-in and number-drag on every interactive slider.
          if (!el.hasAttribute("disabled") && !el.closest("[data-force]")) {
            bindTyping(el, addListen, (fn) => cleanups.push(fn))
          }
        }
        return () => {
          unsubscribe()
          for (const fn of cleanups) fn()
        }
      },
    },
    control: { tag: "floatprompt-slider-control", display: "block" },
    track: { tag: "floatprompt-slider-track", display: "block" },
    indicator: { tag: "floatprompt-slider-indicator", display: "block" },
    thumb: {
      tag: "floatprompt-slider-thumb",
      display: "block",
      context: thumbIndex,
      render(el) {
        const existing = el.querySelector<HTMLElement>(":scope > floatprompt-slider-thumb-input > input")
        if (existing) return forwardAttributes(el, existing, ["aria-label", "aria-labelledby", "aria-describedby"])
        const wrapper = el.ownerDocument.createElement("floatprompt-slider-thumb-input")
        const range = el.ownerDocument.createElement("input")
        const stopForward = forwardAttributes(el, range, ["aria-label", "aria-labelledby", "aria-describedby"])
        wrapper.append(range)
        el.append(wrapper)
        return stopForward
      },
    },
    "thumb-input": {
      tag: "floatprompt-slider-thumb-input",
      display: "contents",
      context: thumbIndex,
      target: (el) => el.querySelector<HTMLElement>("input"),
    },
    value: { tag: "floatprompt-slider-value", display: "block" },
  })

  // 14. switch
  createParts(switchPrimitive, {
    root: {
      tag: "floatprompt-switch",
      formAssociated: true,
      state: {
        checked: {
          get: (api) => api.getChecked(),
          set: (api, checked) => api.setChecked(Boolean(checked)),
        },
      },
      api: ["getChecked", "setChecked", "toggle", "focus"],
    },
    thumb: { tag: "floatprompt-switch-thumb", display: "block" },
  })

  // 15. textarea
  createParts(textarea, {
    root: {
      tag: "floatprompt-textarea",
      display: "contents",
      children: { root: (el) => el.querySelector<HTMLElement>(":scope > textarea") },
      childProps: controlProps,
      silent: ["onSubmit"],
      state: textState,
      api: [...textApi],
      render: guardFocusIn,
    },
  })

  // 16. toggle
  createParts(toggle, {
    root: {
      tag: "floatprompt-toggle",
      target: wrappedButton,
      display: "contents",
      kinds: { group: null, toolbar: null },
      state: {
        pressed: {
          get: (api) => api.isPressed(),
          set: (api, pressed) => api.setPressed(Boolean(pressed)),
        },
      },
      api: ["isPressed", "setPressed", "toggle", "focus"],
    },
    icon: "floatprompt-toggle-icon",
  })

  // 17. tooltip
  createParts(tooltip, {
    root: {
      tag: "floatprompt-tooltip",
      display: "contents",
      defaults: { closeOnPress: true },
      kinds: popupKinds,
      options: () => ({ container: undefined }),
      state: popupState,
      api: [...popupApi],
      portal: popupPortal,
    },
    trigger: {
      tag: "floatprompt-tooltip-trigger",
      display: "contents",
      target: (el) => el.querySelector<HTMLElement>("button, a[href]") ?? (el.firstElementChild as HTMLElement | null),
    },
    content: { tag: "floatprompt-tooltip-content", kinds: popupKinds },
    arrow: { tag: "floatprompt-tooltip-arrow", display: "block" },
  })
}
