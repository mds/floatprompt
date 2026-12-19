// Values that drive the page: a value binds to a CSS property on an element with `target` and `property`, or to a CSS
// custom property. A bound value is written to its elements' inline style on every change, preview or commit, with its
// unit, and the inline style each element had is put back when the panel goes. Nothing inside
// FloatPrompt itself is ever touched.
//
// Strings are data here too: a selector only selects, a value is only ever a style value, and nothing is run.

import { MOVE_TAG } from "./parts/move.ts"
import { roundTo } from "./choose-control.ts"
import { sameValue } from "./store.ts"
import type { Control, PlainValue, Snap } from "./types.ts"
import { lightDarkParts, readableColor, tokenText, type Via } from "./token-format.ts"
import { snapAt } from "./snaps.ts"
import { LONGHANDS, shorthandsOf } from "./css-shorthands.ts"
import { isPadValue } from "./pad.ts"
import { isSpringValue, springToCssTiming } from "./spring.ts"
export { snapAt } from "./snaps.ts"

/** Types whose value can reach a CSS property: numbers with their unit, colors, pads, springs, and words. */
const BINDABLE = new Set(["slider", "number", "color", "text", "textarea", "tabs", "choice", "select", "pad", "spring", "gradient", "shadows", "border", "token"])
/** Types whose value FloatPrompt can read from the page when the declaration gives none. */
const READABLE = new Set(["slider", "number", "color", "text", "textarea"])

/**
 * FloatPrompt's own property for an element's words (Content, declare-from.ts): the value is written as the element's
 * text, never its markup, and only to an element that holds nothing but words.
 */
export const TEXT_PROPERTY = "text"

/** Standard CSS `corner-shape` property mapped from a 0-100% Corner smoothing slider. */
export const CORNER_SHAPE_PROPERTY = "corner-shape"

/** Maps 0-100% corner smoothing to CSS `corner-shape` (`0` -> `round`, `60` -> `squircle` iOS, `100` -> `superellipse(4)`). */
export function cornerShapeCss(percent: number): string {
  const p = Math.max(0, Math.min(100, percent))
  if (p <= 0) return "round"
  if (Math.round(p) === 60) return "squircle"
  const k = p < 60 ? 1 + p / 60 : 2 + ((p - 60) / 40) * 2
  const r = Math.round(k * 100) / 100
  return `superellipse(${r})`
}

/** Reads a CSS `corner-shape` computed value back to a 0-100% corner smoothing number. */
export function cornerShapePercent(raw: string): number {
  const t = raw.trim().toLowerCase()
  if (!t || t === "round" || t === "normal") return 0
  if (t === "squircle") return 60
  const m = /^superellipse\(\s*([+-]?\d*\.?\d+)\s*\)$/.exec(t)
  if (!m?.[1]) return 0
  const k = Number(m[1])
  if (!Number.isFinite(k) || k <= 1) return 0
  if (k <= 2) return Math.round((k - 1) * 60)
  return Math.min(100, Math.round(60 + ((k - 2) / 2) * 40))
}

const NON_TEXT_TAG = /^(input|textarea|select|button|script|style|svg|math|canvas|iframe|video|audio|object|embed|template|slot|noscript)$/i

/** Whether an element holds only words: text, and no elements or comment hydration anchors inside it. */
export const wordsOnly = (el: Element): boolean =>
  el.children.length === 0 &&
  !NON_TEXT_TAG.test(el.tagName) &&
  (!el.childNodes || ![...el.childNodes].some((n) => n.nodeType === 8)) &&
  (el.textContent ?? "").trim() !== ""

/** An element's words as the page shows them: spaces run together, none at the ends. */
export const wordsOf = (el: Element): string => (el.textContent ?? "").replace(/\s+/g, " ").trim()

/** Where FloatPrompt draws: never a target. */
export const OWN = `[data-floatprompt], ${MOVE_TAG}, script[data-floatdata]`

/**
 * Marks a sample panel drawn on the page (such as gallery specimens) so Target mode can pick and bind its internal
 * elements just like normal page content. Its root carries this beside data-floatprompt.
 */
export const PICKABLE = "[data-floatprompt-pickable]"

/** Whether an element is FloatPrompt's own: its panels, launchers, state nodes and the outline, but no pickable panel's. */
export const isOwn = (el: Element): boolean => el.closest(OWN) !== null && el.closest(PICKABLE) === null

/** A control that names an element and a CSS property. */
export const isBound = (c: Control): boolean => Boolean(c.target && c.property && BINDABLE.has(c.type))

/** `box-shadow (blur)` names one part of a shorthand: FloatPrompt doesn't rewrite shorthands, so code applies it. */
export const isShorthandPart = (property: string): boolean => /[\s(]/.test(property.trim())

/** The declaration leaves the value to the page: none given, or the variable itself (`var(--accent)`). */
export const readsFromPage = (c: Control): boolean => {
  const value = (c as { value?: unknown }).value
  return READABLE.has(c.type) && (value === undefined || (typeof value === "string" && /^var\(\s*--[\w-]+\s*\)$/.test(value.trim())))
}

/**
 * The elements a selector matches on the page, outside FloatPrompt. Words for what went wrong otherwise; `missing` when
 * the selector reads but matches nothing yet, so the value can attach once something appears.
 */
export function findTargets(doc: Document, selector: string): { elements: HTMLElement[] } | { error: string; missing?: true } {
  let found: Element[]
  try {
    found = [...doc.querySelectorAll(selector)]
  } catch {
    return { error: `"${selector}" isn't a selector this browser can read.` }
  }
  const elements = found.filter((el): el is HTMLElement => "style" in el && !isOwn(el))
  if (!elements.length) return { error: `Nothing on this page matches "${selector}".`, missing: true }
  return { elements }
}

/** Whether the browser knows the property. A CSS variable always is. */
export function knownProperty(win: Window | null | undefined, property: string): boolean {
  if (property.startsWith("--") || property === TEXT_PROPERTY || property === CORNER_SHAPE_PROPERTY) return true
  // TypeScript's Window has no CSS; a page's window does.
  const css = (win as (Window & { CSS?: typeof CSS }) | null | undefined)?.CSS
  return css?.supports ? css.supports(property, "inherit") : true
}

/** A value as a style value: a number with its unit, a token name wrapped in var(), words and colors as they are. */
export const cssValue = (value: PlainValue, unit: string | undefined, property?: string): string =>
  typeof value === "number"
    ? `${value}${unit ?? ""}`
    : isPadValue(value)
      ? `${value.x}${unit ?? ""} ${value.y}${unit ?? ""}`
      : isSpringValue(value)
        ? springToCssTiming(value)
        : typeof value === "string" &&
            property !== TEXT_PROPERTY &&
            (!property || !property.startsWith("--")) &&
            /^--[a-zA-Z0-9_-]+$/.test(value.trim())
          ? `var(${value.trim()})`
          : String(value)

const round = (n: number): number => Math.round(n * 1000) / 1000

/** A CSS number in the declaration's unit: px to rem or em, s to ms and back. Words for what doesn't convert. */
export function readNumber(text: string, unit: string, sizes: { root: number; element: number }): { value: number } | { error: string } {
  const m = /^(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)([a-z%]*)$/i.exec(text.trim())
  if (!m?.[1]) return { error: `The page has "${text.trim() || "nothing"}" here, which isn't one number.` }
  const n = Number(m[1])
  const from = (m[2] ?? "").toLowerCase()
  const to = unit.toLowerCase()
  if (from === to || n === 0) return { value: round(n) }
  if (from === "px" && to === "rem" && sizes.root) return { value: round(n / sizes.root) }
  if (from === "px" && to === "em" && sizes.element) return { value: round(n / sizes.element) }
  // A token in rem or em read for a px control (a derived token's base, token-format.ts).
  if (from === "rem" && to === "px" && sizes.root) return { value: round(n * sizes.root) }
  if (from === "em" && to === "px" && sizes.element) return { value: round(n * sizes.element) }
  if (from === "s" && to === "ms") return { value: round(n * 1000) }
  if (from === "ms" && to === "s") return { value: round(n / 1000) }
  return { error: `The page has ${text.trim()}, which doesn't read in ${to || "no unit"}.` }
}

const COLOR_CACHE_MAX = 512
const colorReaders = new WeakMap<
  Document,
  { ctx: CanvasRenderingContext2D | null; cache: Map<string, { value: string } | { error: string }> }
>()

/** Any CSS color as uppercase hex, the way the color control keeps it: #RRGGBB, or #RRGGBBAA with alpha. */
export function readColor(doc: Document, text: string): { value: string } | { error: string } {
  const words = text.trim()
  if (!words) return { error: `The page has "nothing" here, which isn't a color.` }
  let entry = colorReaders.get(doc)
  if (!entry) {
    const canvas = doc.createElement("canvas")
    canvas.width = 1
    canvas.height = 1
    entry = { ctx: canvas.getContext("2d", { willReadFrequently: true }), cache: new Map() }
    colorReaders.set(doc, entry)
  }
  const context = entry.ctx
  if (!context) return { error: `The page has "${words}" here, which isn't a color.` }
  const cached = entry.cache.get(words)
  if (cached) return { ...cached }
  const store = (result: { value: string } | { error: string }) => {
    if (entry.cache.size >= COLOR_CACHE_MAX) {
      const oldest = entry.cache.keys().next().value
      if (oldest !== undefined) entry.cache.delete(oldest)
    }
    entry.cache.set(words, result)
    return { ...result }
  }
  // The canvas reads a color the way CSS does and writes it back as hex or rgba(). One it can't read leaves both probes.
  context.fillStyle = "#000000"
  context.fillStyle = words
  const black = context.fillStyle
  context.fillStyle = "#ffffff"
  context.fillStyle = words
  if (black !== context.fillStyle) return store({ error: `The page has "${words}" here, which isn't a color this browser reads.` })
  const read = String(context.fillStyle)
  const hex = (n: number) => n.toString(16).padStart(2, "0")
  if (/^#[0-9a-f]{6}$/i.test(read)) return store({ value: read.toUpperCase() })
  const m = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/.exec(read)
  if (m) {
    const alpha = m[4] === undefined ? "" : hex(Math.round(Number(m[4]) * 255))
    return store({ value: `#${hex(Number(m[1]))}${hex(Number(m[2]))}${hex(Number(m[3]))}${alpha}`.toUpperCase() })
  }
  // A color the canvas keeps in its own space (`oklch()`, `color(display-p3 …)`, Tailwind v4's every color) is painted
  // as one pixel and read back in sRGB, as the screen shows it.
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = words
  context.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0, a = 255] = context.getImageData(0, 0, 1, 1).data
  return store({ value: `#${hex(r)}${hex(g)}${hex(b)}${a === 255 ? "" : hex(a)}`.toUpperCase() })
}

/** What the page has for a bound control now, on its first element, in the control's own terms. */
export function readCode(c: Control, el: HTMLElement): { value: PlainValue } | { error: string } {
  const doc = el.ownerDocument
  const win = doc.defaultView
  const property = c.property ?? ""
  if (!win) return { error: "The page has no window to read from." }
  if (property === TEXT_PROPERTY) return wordsOnly(el) ? { value: wordsOf(el) } : { error: "This element holds more than words, so its text can't be written here." }
  const style = win.getComputedStyle(el)
  // A mixed shorthand contains several numbers. The Radius slider starts at the first corner,
  // and the four individual values determine whether it displays Mixed.
  const readProperty = property === "border-radius" && c.type === "slider" && c.sides?.length ? "border-top-left-radius" : property
  const text = style.getPropertyValue(readProperty).trim()
  if (property === CORNER_SHAPE_PROPERTY) return { value: cornerShapePercent(text) }
  switch (c.type) {
    case "slider":
    case "number": {
      const root = parseFloat(win.getComputedStyle(doc.documentElement).fontSize) || 0
      // An em token is measured against the element that uses it, not the root it's defined on.
      const element = c.via?.em ?? (parseFloat(style.fontSize) || 0)
      const read = readNumber(text, c.unit ?? "", { root, element })
      // Through a derived token, the element's value: the token's, plus its offset (token-format.ts).
      if ("value" in read && c.via?.offset) read.value += c.via.offset
      // Whole pixels, milliseconds and percents round to the control's step; rem/em values stay exact so a 0.25 step
      // does not round 0.625rem to 0.75. The page keeps its own value until edited.
      const whole = /^(px|ms|%)$/.test(c.unit ?? "")
      const step = whole ? ((c as { step?: number }).step ?? 1) : undefined
      return "value" in read && step ? { value: roundTo(read.value, step) } : read
    }
    case "color":
      // A light-dark() token is read by the branch the element shows.
      const branch = c.via?.lightDark ? (lightDarkParts(text)?.[c.via.lightDark.side] ?? text) : text
      return readColor(doc, c.via?.format ? readableColor(branch, c.via.format) : branch)
    default:
      return text ? { value: text } : { error: `The page has nothing set for ${property} here.` }
  }
}

/** What a bound value needs on the page: its elements, its property and unit. */
export interface Binding {
  elements: HTMLElement[]
  property: string
  unit?: string
  code: PlainValue
  /** The project's values: one of them is written as its own CSS (`var(--space-6)`), not its number. */
  snaps?: Snap[]
  /** How the value reaches its token: its form, unit and offset (token-format.ts). */
  via?: Via
}

/** A value in its token's own form, when it has one (token-format.ts, tokenText). */
function viaText(b: Binding, value: PlainValue): string | undefined {
  if (!b.via) return undefined
  const first = b.elements[0]
  const win = first?.ownerDocument.defaultView
  const root = win && first ? parseFloat(win.getComputedStyle(first.ownerDocument.documentElement).fontSize) || 16 : 16
  const own = win && first ? parseFloat(win.getComputedStyle(first).fontSize) || root : root
  return tokenText(value, b.via, root, own)
}


/**
 * Writes bound values to the page and puts it back. Each element's own inline value is kept the first time it's
 * written, and comes back when the value returns to its code value and when the panel goes. Several bindings (a shared
 * scope and one element's own) may write the same property on an element: the newest write wins on the page, and taking
 * it back lets the one under it show again, or puts back the page's own style when none is left.
 */
export class PageWriter {
  #bindings = new Map<string, Binding>()
  #kept = new Map<HTMLElement, Map<string, { value: string; priority: string }>>()
  /** Baseline computed max-width (px) remembered before lifting `max-width: none` for an unclamped width/fill write. */
  #baseMaxWidth = new Map<HTMLElement, number | null>()
  /**
   * Active writes per element and property, keyed by binding id in write order: the entry with the highest seq is on
   * the page now.
   */
  #active = new Map<HTMLElement, Map<string, Map<string, { text: string; seq: number }>>>()
  #hidden = new Set<string>()
  #seq = 0
  #withoutAllDepth = 0
  /**
   * Each changed element's own inline style from before FloatPrompt's first write, whole. A property's own value is read
   * from it, never from the element as it is: a shorthand and its longhands overlap, so once FloatPrompt has set
   * `padding`, the element's `padding-top` reads back FloatPrompt's value, not the one the page had.
   */
  #origin = new Map<HTMLElement, string>()
  /** Each element's style attribute exactly as the page wrote it (null for none), put back byte for byte. */
  #attribute = new Map<HTMLElement, string | null>()

  bind(id: string, binding: Binding): void {
    const prev = this.#bindings.get(id)
    if (prev && prev.property !== binding.property) {
      for (const el of prev.elements) {
        this.#clear(el, prev.property, id)
        if (prev.property !== "max-width") this.#clear(el, "max-width", id)
      }
    } else if (prev) {
      for (const el of prev.elements) {
        if (!binding.elements.includes(el)) {
          this.#clear(el, prev.property, id)
          if (prev.property !== "max-width") this.#clear(el, "max-width", id)
        }
      }
    }
    this.#bindings.set(id, binding)
  }

  /** Drops one binding and gives its elements back to whatever else writes them, or to the page. */
  unbind(id: string): void {
    this.#hidden.delete(id)
    const b = this.#bindings.get(id)
    if (!b) return
    for (const el of b.elements) {
      this.#clear(el, b.property, id)
      if (b.property !== "max-width") this.#clear(el, "max-width", id)
    }
    this.#bindings.delete(id)
  }

  /**
   * Temporarily lifts the given binding ids off the page (compare-with-code eye toggle) without losing their active
   * writes, write order, or kept baseline styles. Passing a smaller set replays un-hidden writes in exact write order.
   */
  setHidden(keys: ReadonlySet<string>): void {
    const changed: string[] = []
    for (const id of this.#hidden) if (!keys.has(id)) changed.push(id)
    for (const id of keys) if (!this.#hidden.has(id)) changed.push(id)
    if (!changed.length) return
    this.#hidden = new Set(keys)
    const touched = new Set<HTMLElement>()
    for (const id of changed) {
      const b = this.#bindings.get(id)
      if (!b) continue
      for (const el of b.elements) if (this.#kept.has(el)) touched.add(el)
    }
    for (const el of touched) {
      const props = this.#kept.get(el)
      if (props?.has(TEXT_PROPERTY)) el.textContent = props.get(TEXT_PROPERTY)?.value ?? ""
      this.#resetKeptStyles(el)
      this.#replayElement(el)
    }
  }

  has(id: string): boolean {
    return this.#bindings.has(id)
  }

  /** The elements a bound value reaches now. */
  elements(id: string): readonly HTMLElement[] {
    return this.#bindings.get(id)?.elements ?? []
  }

  /**
   * The value's elements changed: some appeared (a late target, a component remounted by hot reload), some went. The
   * new ones get the value now when it isn't the code's; ones that went get their own style back.
   */
  retarget(id: string, elements: HTMLElement[], value: PlainValue): void {
    const b = this.#bindings.get(id)
    if (!b) return
    for (const el of b.elements) {
      if (!elements.includes(el)) {
        this.#clear(el, b.property, id)
        if (b.property !== "max-width") this.#clear(el, "max-width", id)
      }
    }
    b.elements = elements
    this.write(id, value)
  }

  /** The code's value moved (hot reload): the value is written against the new one from here on. */
  setCode(id: string, code: PlainValue): void {
    const b = this.#bindings.get(id)
    if (b) b.code = code
  }

  /**
   * Reads what the page's own styles give, under FloatPrompt's inline value: each element's own inline value goes back
   * for the read and FloatPrompt's comes back after it, in one synchronous step, so nothing paints in between.
   */
  readOwn<T>(id: string, read: (el: HTMLElement) => T): T | undefined {
    const b = this.#bindings.get(id)
    const first = b?.elements[0]
    if (!b || !first) return undefined
    const was = this.#kept.get(first)?.get(b.property)
    if (!was) return read(first)
    // Words: what the page holds under FloatPrompt's is the text it had, which hot reload doesn't rewrite in place.
    if (b.property === TEXT_PROPERTY) return undefined
    return this.withoutElements([first], () => read(first))
  }

  /**
   * Runs `fn` with these elements temporarily back at the inline styles and words the page had before FloatPrompt, then
   * puts every active FloatPrompt write back in exact write order, all in one synchronous step so nothing paints.
   */
  withoutElements<T>(elements: Iterable<HTMLElement>, fn: () => T): T {
    const touched: HTMLElement[] = []
    for (const el of elements) {
      if (!this.#kept.has(el) || touched.includes(el)) continue
      touched.push(el)
      const props = this.#kept.get(el)
      if (!props) continue
      if (props.has(TEXT_PROPERTY)) el.textContent = props.get(TEXT_PROPERTY)?.value ?? ""
      this.#resetKeptStyles(el)
    }
    try {
      return fn()
    } finally {
      for (const el of touched) this.#replayElement(el)
    }
  }

  /**
   * Runs `fn` with every element FloatPrompt has written temporarily back at the page's own inline styles and words,
   * then puts every active write back in exact write order. Used when probing code values so edits in other scopes or
   * on :root never pollute a fresh read.
   */
  withoutAll<T>(fn: () => T): T {
    if (this.#withoutAllDepth > 0) {
      this.#withoutAllDepth++
      try {
        return fn()
      } finally {
        this.#withoutAllDepth--
      }
    }
    this.#withoutAllDepth = 1
    const docs = new Set<Document>()
    for (const el of this.#kept.keys()) if (el.ownerDocument) docs.add(el.ownerDocument)
    if (!docs.size) {
      for (const b of this.#bindings.values()) {
        const d = b.elements[0]?.ownerDocument
        if (d) docs.add(d)
      }
    }
    if (!docs.size && typeof document !== "undefined") docs.add(document)
    const xrayRoots: HTMLElement[] = []
    for (const doc of docs) {
      const root = doc.documentElement
      if (root?.hasAttribute("data-floatprompt-xray")) {
        root.removeAttribute("data-floatprompt-xray")
        xrayRoots.push(root)
      }
    }
    try {
      return this.withoutElements(this.#kept.keys(), fn)
    } finally {
      for (const root of xrayRoots) root.setAttribute("data-floatprompt-xray", "")
      this.#withoutAllDepth = 0
    }
  }

  /**
   * Puts a value on its elements; at its code value, each element's own style (or another scope's write) comes back.
   * With `preserveOrder`, an already-active write with the same CSS text keeps its existing write order instead of
   * moving above newer writes from other scopes.
   */
  write(id: string, value: PlainValue, preserveOrder = false): void {
    const b = this.#bindings.get(id)
    if (!b) return
    if (sameValue(value, b.code)) {
      for (const el of b.elements) {
        this.#clear(el, b.property, id)
        if (b.property !== "max-width") this.#clear(el, "max-width", id)
      }
      return
    }
    // Never a snap naming the property it's written to (a token set to itself empties it).
    const snap = snapAt(b.snaps, value)
    const text =
      b.property === CORNER_SHAPE_PROPERTY && typeof value === "number"
        ? cornerShapeCss(value)
        : (snap && !snap.css.includes(`var(${b.property})`) ? snap.css : undefined) ?? viaText(b, value) ?? cssValue(value, b.unit, b.property)
    for (const el of b.elements) {
      if (b.property === TEXT_PROPERTY && !wordsOnly(el) && !this.#kept.get(el)?.has(TEXT_PROPERTY)) continue
      const liftMax = this.#shouldLiftMaxWidth(el, b.property, text)
      this.#keep(el, b.property)
      let byProp = this.#active.get(el)
      if (!byProp) this.#active.set(el, (byProp = new Map()))
      let writes = byProp.get(b.property)
      if (!writes) byProp.set(b.property, (writes = new Map()))
      const existing = writes.get(id)
      if (preserveOrder && existing && existing.text === text) continue
      const seq = ++this.#seq
      writes.delete(id)
      writes.set(id, { text, seq })
      if (!this.#hidden.has(id)) {
        if (b.property === TEXT_PROPERTY) el.textContent = text
        else el.style.setProperty(b.property, text)
      }
      if (liftMax) {
        this.#keep(el, "max-width")
        let maxWrites = byProp.get("max-width")
        if (!maxWrites) byProp.set("max-width", (maxWrites = new Map()))
        maxWrites.delete(id)
        maxWrites.set(id, { text: "none", seq })
        if (!this.#hidden.has(id)) el.style.setProperty("max-width", "none")
      } else if (b.property !== "max-width" && byProp.get("max-width")?.has(id)) {
        this.#clear(el, "max-width", id)
      }
    }
  }

  /**
   * Returns true when a `width` (fixed px or `100%` Fill) or flex `Fill` write would otherwise be silently clamped by
   * the element's authored `max-width`.
   */
  #shouldLiftMaxWidth(el: HTMLElement, property: string, text: string): boolean {
    if (property !== "width" && property !== "flex") return false
    const isFill = (property === "width" && text === "100%") || (property === "flex" && text.startsWith("1 "))
    const pxMatch = property === "width" ? /^(-?\d+(?:\.\d+)?)px$/.exec(text) : null
    if (!isFill && !pxMatch) return false
    let baseMax = this.#baseMaxWidth.get(el)
    if (baseMax === undefined) {
      const win = el.ownerDocument.defaultView
      const raw = win ? win.getComputedStyle(el).maxWidth : ""
      const n = /^(-?\d+(?:\.\d+)?)px$/.exec(raw)
      baseMax = n ? Number(n[1]) : null
      this.#baseMaxWidth.set(el, baseMax)
    }
    if (baseMax === null) return false
    if (isFill) return true
    return Number(pxMatch![1]) > baseMax
  }

  /** Every element back to the inline style it had before FloatPrompt. */
  restoreAll(): void {
    this.#active.clear()
    this.#hidden.clear()
    for (const [el, props] of this.#kept) for (const property of [...props.keys()]) this.#putBack(el, property)
    this.#kept.clear()
    this.#baseMaxWidth.clear()
    this.#origin.clear()
    this.#attribute.clear()
    this.#bindings.clear()
  }

  #replayElement(el: HTMLElement): void {
    const byProp = this.#active.get(el)
    if (!byProp) return
    const winners: Array<{ property: string; text: string; seq: number }> = []
    for (const [property, writes] of byProp) {
      let best: { text: string; seq: number } | undefined
      for (const [id, entry] of writes) {
        if (this.#hidden.has(id)) continue
        if (!best || entry.seq > best.seq) best = entry
      }
      if (best) winners.push({ property, text: best.text, seq: best.seq })
    }
    // Replaying in ascending write order preserves shorthand-then-longhand overrides (padding, then padding-top).
    winners.sort((a, b) => a.seq - b.seq)
    for (const { property, text } of winners) {
      if (property === TEXT_PROPERTY) el.textContent = text
      else el.style.setProperty(property, text)
    }
  }

  #clear(el: HTMLElement, property: string, id: string): void {
    const byProp = this.#active.get(el)
    const writes = byProp?.get(property)
    if (writes) {
      writes.delete(id)
      if (!writes.size) byProp?.delete(property)
      if (byProp && !byProp.size) this.#active.delete(el)
      if (byProp?.size) {
        // Other active writes remain on this element (including overlapping shorthands/longhands): restore its
        // baseline and replay remaining writes in exact write order rather than calling removeProperty.
        if (property === TEXT_PROPERTY) {
          if (!byProp.has(TEXT_PROPERTY)) {
            const was = this.#kept.get(el)?.get(TEXT_PROPERTY)
            if (was) el.textContent = was.value
            this.#kept.get(el)?.delete(TEXT_PROPERTY)
          }
        } else {
          this.#resetKeptStyles(el)
          if (!byProp.has(property)) this.#kept.get(el)?.delete(property)
        }
        this.#replayElement(el)
        return
      }
    }
    this.#putBack(el, property)
  }

  /** Restores any pending-substitution `var(...)` shorthands from `#origin` that CSSOM dropped when a longhand was written. */
  #restoreOriginVarShorthands(el: HTMLElement, property: string, getOwn: () => CSSStyleDeclaration): void {
    const origin = this.#origin.get(el) ?? ""
    if (!origin.includes("var(")) return
    const own = getOwn()
    const shorthands = shorthandsOf(property)
    for (let i = shorthands.length - 1; i >= 0; i--) {
      const sh = shorthands[i]!
      const shVal = own.getPropertyValue(sh)
      if (shVal && el.style.getPropertyValue(sh) !== shVal) {
        el.style.setProperty(sh, shVal, own.getPropertyPriority(sh))
      }
    }
    // Also recover any shorthand outside shorthandsOf() (e.g. `flex: var(--f)`) whose raw origin text had var().
    for (const part of origin.split(";")) {
      const at = part.indexOf(":")
      if (at < 0) continue
      const name = part.slice(0, at).trim().toLowerCase()
      if (!name || name.startsWith("--")) continue
      const rawVal = part.slice(at + 1)
      if (!rawVal.includes("var(")) continue
      const ownVal = own.getPropertyValue(name)
      if (ownVal && !el.style.getPropertyValue(name)) {
        el.style.setProperty(name, ownVal, own.getPropertyPriority(name))
      }
    }
  }

  /** Whether `el.style` matches `#origin` (allowing declaration reordering after restoring dropped shorthands). */
  #sameStyles(el: HTMLElement, origin: string): boolean {
    if (el.style.cssText === origin) return true
    const own = el.ownerDocument.createElement("div").style
    own.cssText = origin
    if (el.style.length !== own.length) return false
    const present = new Set<string>()
    for (let i = 0; i < el.style.length; i++) present.add(el.style[i]!)
    if (present.size !== own.length) return false
    for (let i = 0; i < own.length; i++) {
      const p = own[i]!
      if (!present.has(p)) return false
      if (el.style.getPropertyValue(p) !== own.getPropertyValue(p) || el.style.getPropertyPriority(p) !== own.getPropertyPriority(p)) {
        return false
      }
    }
    if (origin.includes("var(")) {
      const norm = (css: string) =>
        css
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean)
          .sort()
      const a = norm(el.style.cssText)
      const b = norm(origin)
      if (a.length !== b.length || a.some((v, i) => v !== b[i])) return false
    }
    return true
  }

  /** Restores the raw `style` attribute byte-for-byte when `el.style` matches `#origin`. */
  #restoreAttributeIfOrigin(el: HTMLElement): void {
    if (!this.#origin.has(el)) return
    const origin = this.#origin.get(el) ?? ""
    if (!this.#sameStyles(el, origin)) return
    const attr = this.#attribute.get(el)
    if (attr === null || attr === undefined) {
      void el.getAttribute("style")
      if (!el.style.cssText) el.removeAttribute("style")
    } else {
      el.setAttribute("style", attr)
    }
  }

  /**
   * Restores only the CSS properties this writer has touched on `el` back to their pre-FloatPrompt inline values,
   * leaving any unrelated inline styles intact.
   */
  #resetKeptStyles(el: HTMLElement): void {
    const props = this.#kept.get(el)
    if (!props) return
    let own: CSSStyleDeclaration | undefined
    const getOwn = () => {
      if (!own) {
        own = el.ownerDocument.createElement("div").style
        own.cssText = this.#origin.get(el) ?? ""
      }
      return own
    }
    for (const [property, was] of props) {
      if (property === TEXT_PROPERTY) continue
      if (was.value) el.style.setProperty(property, was.value, was.priority)
      else if (LONGHANDS[property]) {
        el.style.removeProperty(property)
        const base = getOwn()
        for (const part of LONGHANDS[property] ?? []) {
          const value = base.getPropertyValue(part)
          if (value) el.style.setProperty(part, value, base.getPropertyPriority(part))
        }
        this.#restoreOriginVarShorthands(el, property, getOwn)
      } else {
        el.style.removeProperty(property)
        this.#restoreOriginVarShorthands(el, property, getOwn)
      }
    }
    this.#restoreAttributeIfOrigin(el)
  }

  #keep(el: HTMLElement, property: string): void {
    let props = this.#kept.get(el)
    if (!props) this.#kept.set(el, (props = new Map()))
    if (props.has(property)) return
    if (property === TEXT_PROPERTY) return void props.set(property, { value: el.textContent ?? "", priority: "" })
    if (!this.#origin.has(el)) {
      this.#attribute.set(el, el.getAttribute("style"))
      this.#origin.set(el, el.style.cssText)
    }
    const own = el.ownerDocument.createElement("div").style
    own.cssText = this.#origin.get(el) ?? ""
    props.set(property, { value: own.getPropertyValue(property), priority: own.getPropertyPriority(property) })
  }

  #putBack(el: HTMLElement, property: string): void {
    const props = this.#kept.get(el)
    const was = props?.get(property)
    if (!props || !was) return
    let own: CSSStyleDeclaration | undefined
    const getOwn = () => {
      if (!own) {
        own = el.ownerDocument.createElement("div").style
        own.cssText = this.#origin.get(el) ?? ""
      }
      return own
    }
    if (property === TEXT_PROPERTY) el.textContent = was.value
    else if (was.value) el.style.setProperty(property, was.value, was.priority)
    else if (LONGHANDS[property]) {
      // A shorthand the element didn't have inline: each of its parts back as the page had it, never the shorthand
      // removed whole, which would otherwise take the page's own `padding-top` with it.
      el.style.removeProperty(property)
      const base = getOwn()
      for (const part of LONGHANDS[property] ?? []) {
        const value = base.getPropertyValue(part)
        if (value) el.style.setProperty(part, value, base.getPropertyPriority(part))
      }
      this.#restoreOriginVarShorthands(el, property, getOwn)
    } else {
      el.style.removeProperty(property)
      this.#restoreOriginVarShorthands(el, property, getOwn)
    }
    props.delete(property)
    if (this.#origin.has(el) && ![...props.keys()].some((p) => p !== TEXT_PROPERTY)) {
      // Every value back: restore the style attribute verbatim as the page wrote it, without trailing semicolons or an empty attribute.
      const hasActiveCss = [...(this.#active.get(el)?.keys() ?? [])].some((p) => p !== TEXT_PROPERTY)
      if (!hasActiveCss) this.#restoreAttributeIfOrigin(el)
      this.#attribute.delete(el)
      this.#origin.delete(el)
      this.#baseMaxWidth.delete(el)
    }
    if (!props.size) {
      this.#kept.delete(el)
      this.#baseMaxWidth.delete(el)
    }
  }
}
