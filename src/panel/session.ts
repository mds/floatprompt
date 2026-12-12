// One panel's FloatData session on the page: binds values to the DOM, persists across reloads, maintains the inert
// state node, records Set as default snapshots, and dispatches lifecycle events.
//
//   prepare(controls)   before anything draws: reads bound values' code from the page, finds their elements, and
//                       brings back the person's stored values, so each part draws at its value from the start
//   attach(root, store) after: writes the node, applies restored values, follows the store, and watches the page for
//                       targets that appear late and code that hot reload changes (watch.ts)
//
// The node holds values only. Where the panel is, whether it's open, which groups are open and the rest of its own UI
// state never go in it, and never go in storage.

import { findTargets, isBound, isShorthandPart, knownProperty, OWN, PageWriter, readCode, readsFromPage, type Binding } from "./bind.ts"
import { floatDataId, floatDataRecord, makeFloatDefault, nodeText, copyValuesText, type FloatData, type FloatDefault, type FloatMode } from "./floatdata.ts"
import { emptyStored, pageStorage, readStored, valuesKey, writeStored, type StoredValues, type ValueStorage } from "./persist.ts"
import { codeValue } from "./code-values.ts"
import { fallback, fits } from "./render/registry.ts"
import { sameValue, type FloatStore, type SetBy } from "./store.ts"
import type { Control, Declaration, PlainValue } from "./types.ts"
import { watchPage, type PageChange } from "./watch.ts"

export { fits }

/** What FloatPrompt knows about a value before it draws: its code value, who set its restored value, and any error. */
export interface KnownValue {
  code: PlainValue
  setBy?: SetBy
  error?: string
}

/** The page's address for FloatData and storage: origin and path, with no query or hash (which can hold secrets). */
export const pageAddress = (win: Window | null | undefined): string => (win?.location.href ?? "").split(/[?#]/)[0] ?? ""

/** The mode in use: the first whose media query matches now, or the first. None for a panel with no modes. */
export function currentMode(declaration: Declaration, win: Window | null | undefined): FloatMode | undefined {
  const modes = Object.entries(declaration.modes ?? {})
  if (!modes.length) return undefined
  const matching = modes.find(([, media]) => {
    try {
      return win?.matchMedia(media).matches ?? false
    } catch {
      return false
    }
  })
  const [name, media] = matching ?? modes[0] ?? ["", ""]
  return { name, media, many: modes.length > 1 }
}

/** A bound value the session follows on the page: its control as drawn, and whether its code comes from the page. */
interface Bound {
  control: Control
  /** The page gives its code (no value in the declaration), so hot reload can move it. */
  reads: boolean
  /** Its target matched nothing when the panel drew; it attaches when one appears. */
  waiting: boolean
}

export interface SessionOptions {
  /** Set as default was pressed: the record it made. */
  onSetAsDefault?: (record: FloatDefault) => void
  /** The person took back their last Set as default. */
  onUndoDefault?: (record: FloatDefault) => void
  /**
   * Keeps this panel's values apart from the same panel's others on the page: a picked element's panel keeps its values
   * under its element's selector, so picking another element never brings back the first one's values.
   */
  scope?: string
}

export class FloatSession {
  readonly name: string
  readonly mode: FloatMode | undefined
  #panel: string
  #doc: Document
  #win: Window | null
  #storage: ValueStorage | undefined
  #key: string
  #stored: StoredValues = emptyStored()
  #defaults: FloatDefault[] = []
  #writer = new PageWriter()
  #omitted = 0
  #revision = 0
  #store: FloatStore | undefined
  #root: HTMLElement | undefined
  #node: HTMLScriptElement | undefined
  #cleanups: Array<() => void> = []
  #options: SessionOptions
  /** Every bound value that reaches the page or waits to, by id. */
  #bound = new Map<string, Bound>()

  constructor(name: string, declaration: Declaration, doc: Document, options: SessionOptions = {}) {
    this.name = name
    this.#panel = declaration.panel ?? name
    this.#doc = doc
    this.#win = doc.defaultView
    this.#storage = pageStorage(this.#win)
    this.#key = valuesKey(options.scope ? `${name} ${options.scope}` : name, pageAddress(this.#win))
    this.mode = currentMode(declaration, this.#win)
    this.#options = options
  }

  /** The storage key this panel's values live under on this page. */
  get storageKey(): string {
    return this.#key
  }

  /** Whether a FloatData id belongs to the mode in use (stored values of other modes are kept as they are). */
  #owns(qid: string): boolean {
    return this.mode?.many ? qid.endsWith(`@${this.mode.name}`) : !qid.includes("@")
  }

  /**
   * Before drawing. Mutates the model's own copies of each control: a bound value's code read from the page, a row
   * dimmed with the reason its value can't reach the page, a stored value drawn in place of the code's.
   */
  prepare(controls: Control[]): Map<string, KnownValue> {
    const known = new Map<string, KnownValue>()
    const stored = readStored(this.#storage, this.#key)
    const keep = emptyStored()
    for (const [qid, entry] of Object.entries(stored.values)) if (!this.#owns(qid)) keep.values[qid] = entry
    const codes = new Map<string, PlainValue>()

    const restore = (id: string, code: PlainValue, c: Control, draw: (value: PlainValue) => void): SetBy | undefined => {
      const qid = floatDataId(id, this.mode)
      codes.set(qid, code)
      const s = stored.values[qid]
      if (!s || !fits(c, s.value) || sameValue(s.value, code)) return undefined
      draw(s.value)
      keep.values[qid] = s
      return s.setBy
    }

    for (const c of controls) {
      if (!c.id) continue
      if (c.type === "color" && (c.follows || c.expr)) {
        this.#omitted++
        continue
      }
      const reads = readsFromPage(c)
      const binding = isBound(c) ? this.#bind(c) : undefined
      const error = binding && "error" in binding ? binding.error : undefined
      if (binding) this.#bound.set(c.id, { control: c, reads, waiting: "error" in binding && binding.waiting === true })
      const code = codeValue(c)
      if (code === undefined) {
        this.#omitted++
        continue
      }
      if (binding && "binding" in binding) {
        binding.binding.code = code
        this.#writer.bind(c.id, binding.binding)
      }
      const setBy = restore(c.id, code, c, (v) => ((c as { value?: PlainValue }).value = v))
      known.set(c.id, { code, ...(setBy ? { setBy } : {}), ...(error ? { error } : {}) })
    }

    // A value set as default that now equals its code value was written into source: drop it from the record,
    // and remove any record once empty.
    for (const d of stored.setAsDefault) {
      const values = d.values.filter((x) => {
        const code = codes.get(x.id)
        return code === undefined ? !this.#owns(x.id) : !sameValue(code, x.value)
      })
      if (values.length) keep.setAsDefault.push({ ...d, values })
    }
    this.#defaults = keep.setAsDefault
    this.#stored = keep
    writeStored(this.#storage, this.#key, keep)
    return known
  }

  /** Finds a bound control's elements and reads its code from the page when the declaration gives none. */
  #bind(c: Control): { binding: Binding } | { error: string; waiting?: boolean } | undefined {
    const property = (c.property ?? "").trim()
    const reads = readsFromPage(c)
    let result: { binding: Binding } | { error: string; waiting?: boolean } | undefined
    const found = findTargets(this.#doc, c.target ?? "")
    if ("error" in found) result = { error: found.error, ...(found.missing ? { waiting: true } : {}) }
    else if (isShorthandPart(property)) {
      // One part of a shorthand reaches the page through code (subscribe), so only its reading can fail.
      result = reads ? { error: `FloatPrompt can't read one part of ${property.split(/[\s(]/)[0]} from the page. Give its value in the declaration.` } : undefined
    } else if (!knownProperty(this.#win, property)) result = { error: `This browser doesn't know the CSS property "${property}".` }
    else {
      if (reads) {
        const first = found.elements[0]
        const read = first ? readCode(c, first) : { error: "Nothing to read." }
        if ("error" in read) result = read
        else (c as { value?: PlainValue }).value = read.value
      }
      const snaps = c.type === "slider" || c.type === "color" ? c.snaps : undefined
      if (!result) result = { binding: { elements: found.elements, property, ...(c.unit ? { unit: c.unit } : {}), ...(snaps?.length ? { snaps } : {}), ...(c.via ? { via: c.via } : {}), code: "" } }
    }
    if (result && "error" in result) {
      if (reads) (c as { value?: PlainValue }).value = fallback(c)
      if (!c.reason) c.reason = result.error
    }
    return result
  }

  /** After drawing: the node, the restored values on the page, and the store followed from here on. */
  attach(root: HTMLElement, store: FloatStore): void {
    this.#store = store
    this.#root = root
    const node = this.#doc.createElement("script")
    node.type = "application/json"
    node.dataset.floatdata = "1"
    node.dataset.floatowner = this.name
    root.append(node)
    this.#node = node
    for (const v of store.all()) if (v.changed) this.#writer.write(v.id, v.page)
    // Every step reaches the page live; only a commit rewrites the node and storage, once.
    this.#cleanups.push(store.subscribe((change) => this.#writer.write(change.id, change.value)))
    const commit = () => this.#changed()
    store.addEventListener("floatchange", commit)
    this.#cleanups.push(() => store.removeEventListener("floatchange", commit))
    // A reader asks for a refresh: from anywhere on the page, or from this panel's own node or root.
    const read = (e: Event) => {
      const from = e.target instanceof Element ? e.target.closest("[data-floatowner]") : null
      if (from && from.getAttribute("data-floatowner") !== this.name) return
      this.#write()
    }
    this.#doc.addEventListener("floatread", read)
    this.#cleanups.push(() => this.#doc.removeEventListener("floatread", read))
    this.#write()
    // One observer for the panel, only when something on the page is bound, gone when the panel goes.
    if (this.#bound.size) this.#cleanups.push(watchPage(this.#doc, (el) => Boolean(el.closest(OWN)), (change) => this.#pageMoved(change)))
  }

  /**
   * The page moved under the panel. A waiting target that appeared attaches; a bound value's elements follow what its
   * selector matches now; a code value the page gives is read again when the stylesheets changed. Each value whose
   * code moved is told to the store (recode), and the node and storage are written once.
   */
  #pageMoved(change: PageChange): void {
    const store = this.#store
    if (!store) return
    let moved = false
    for (const [id, b] of this.#bound) {
      if (!store.has(id)) continue
      if (b.waiting) {
        if (change.elements) moved = this.#attachLate(id, b) || moved
        continue
      }
      if (!this.#writer.has(id)) continue
      let reread = change.styles
      if (change.elements) {
        const found = findTargets(this.#doc, b.control.target ?? "")
        const now = "elements" in found ? found.elements : []
        const was = this.#writer.elements(id)
        if (now.length !== was.length || now.some((el, i) => el !== was[i])) {
          this.#writer.retarget(id, now, store.get(id)?.page ?? "")
          reread ||= now.some((el) => !was.includes(el))
        }
      }
      if (reread && b.reads) moved = this.#reread(id, b) || moved
    }
    if (moved) this.#committed()
  }

  /** A target that matched nothing when the panel drew is on the page now: bind it, and read its code if the page gives it. */
  #attachLate(id: string, b: Bound): boolean {
    const store = this.#store
    const found = findTargets(this.#doc, b.control.target ?? "")
    if (!store || "error" in found) return false
    const c = { ...b.control, reason: undefined } as Control
    if (b.reads) delete (c as { value?: PlainValue }).value
    const result = this.#bind(c)
    if (result && "error" in result) {
      // It's there, but it can't be read or reached: the row stays dimmed, with the new reason.
      b.waiting = false
      return store.recode(id, store.get(id)?.code ?? "", result.error)
    }
    b.waiting = false
    const code = codeValue(c) ?? store.get(id)?.code ?? ""
    if (result) {
      result.binding.code = code
      this.#writer.bind(id, result.binding)
    }
    store.recode(id, code)
    // A value restored from storage, or one the person moved while the target was away, reaches it now.
    this.#writer.write(id, store.get(id)?.page ?? code)
    return true
  }

  /** Reads a bound value's code from the page's own styles again, under FloatPrompt's inline value. */
  #reread(id: string, b: Bound): boolean {
    const store = this.#store
    const before = store?.get(id)
    if (!store || !before) return false
    const read = this.#writer.readOwn(id, (el) => readCode(b.control, el))
    if (!read || "error" in read || sameValue(read.value, before.code) || typeof read.value !== typeof before.code) return false
    this.#writer.setCode(id, read.value)
    return store.recode(id, read.value)
  }

  /**
   * After code values moved: values set as default that now equal the code were written into source, so they leave
   * their records (a record with nothing left goes), storage keeps only what still differs, and the node is rewritten.
   */
  #committed(): void {
    const codes = new Map((this.#store?.all() ?? []).map((v) => [floatDataId(v.id, this.mode), v.code]))
    this.#defaults = this.#defaults
      .map((d) => ({ ...d, values: d.values.filter((x) => !codes.has(x.id) || !sameValue(codes.get(x.id) as PlainValue, x.value)) }))
      .filter((d) => d.values.length)
    this.#changed()
  }

  /** The panel's FloatData record now. */
  floatData(options: { atStart?: Record<string, PlainValue> } = {}): FloatData {
    const viewport = this.#win ? `${this.#win.innerWidth}×${this.#win.innerHeight}` : ""
    return floatDataRecord(this.#store?.all() ?? [], {
      id: this.name,
      revision: this.#revision,
      address: pageAddress(this.#win),
      viewport,
      ...(this.mode ? { mode: this.mode } : {}),
      setAsDefault: this.#defaults,
      omitted: this.#omitted,
      ...(options.atStart ? { atStart: options.atStart } : {}),
      rootFontSize: (typeof this.#win?.getComputedStyle === "function" && parseFloat(this.#win.getComputedStyle(this.#doc.documentElement).fontSize)) || 16,
      elements: (target) => {
        try {
          return typeof this.#doc?.querySelectorAll === "function" ? this.#doc.querySelectorAll(target).length : undefined
        } catch {
          return undefined
        }
      },
    })
  }

  /** What Copy values puts on the clipboard. */
  copyText(): string {
    return copyValuesText(this.floatData())
  }

  /** One press of Set as default: one record, kept, written, and told to the page. Nothing is written anywhere else. */
  setAsDefault(at: Date): FloatDefault {
    const record = makeFloatDefault(this.#store?.all() ?? [], at, this.#panel, this.mode)
    this.#defaults.push(record)
    this.#changed()
    this.#root?.dispatchEvent(new CustomEvent("floatdefault", { detail: structuredClone(record), bubbles: true }))
    this.#options.onSetAsDefault?.(structuredClone(record))
    return record
  }

  /**
   * Undoes the last Set as default snapshot: removes its record from FloatData and localStorage, and dispatches
   * `floatdefaultundo`. Returns undefined when there is none.
   */
  undoDefault(): FloatDefault | undefined {
    const record = this.#defaults.pop()
    if (!record) return undefined
    this.#changed()
    this.#root?.dispatchEvent(new CustomEvent("floatdefaultundo", { detail: structuredClone(record), bubbles: true }))
    this.#options.onUndoDefault?.(structuredClone(record))
    return record
  }

  /** The page back as it was: every bound element's own style, and the node gone. Stored values stay. */
  destroy(): void {
    for (const fn of this.#cleanups.splice(0)) fn()
    this.#writer.restoreAll()
    this.#node?.remove()
    this.#node = undefined
  }

  /** Something the record holds changed: a new revision, kept in storage, and the node rewritten. */
  #changed(): void {
    this.#revision++
    this.#save()
    this.#write()
  }

  #save(): void {
    const values: StoredValues["values"] = {}
    for (const [qid, entry] of Object.entries(this.#stored.values)) if (!this.#owns(qid)) values[qid] = entry
    for (const v of this.#store?.all() ?? []) if (v.changed) values[floatDataId(v.id, this.mode)] = { value: v.page, setBy: v.setBy ?? "person" }
    this.#stored = { v: 1, values, setAsDefault: this.#defaults }
    writeStored(this.#storage, this.#key, this.#stored)
  }

  #write(): void {
    if (this.#node) this.#node.textContent = nodeText(this.floatData())
  }
}
