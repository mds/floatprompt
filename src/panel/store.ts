// Value store: holds every FloatValue for a panel in canonical FloatData shape. Framework-free EventTarget subclass so
// plain pages, adapters, and tests can read and observe changes directly.
//
// A change arrives as a preview (a drag's every step) or a commit (the drag let go, a key, a click, a typed value).
// Subscribers hear both; `floatchange` fires once per commit, and only when the committed value moved.

import { isPadValue } from "./pad.ts"
import { isSpringValue, sameSpringValue } from "./spring.ts"
import type { ControlType, PlainValue, RuleRef, Snap } from "./types.ts"
import type { Via } from "./token-format.ts"

/** Who made a change. A typed value is always the person's; only UI SDK's `agent` source is an agent. */
export type SetBy = "person" | "agent"

/** Canonical FloatValue types: tabs and selects map to choice, multi-line maps to text, switchgroup maps to switch, and playback time maps to slider. */
export type FloatValueType = Extract<ControlType, "slider" | "number" | "switch" | "choice" | "color" | "text" | "image" | "pad" | "spring">

/** One value the panel holds: what the page shows now, what the code had, and who changed it last. */
export interface FloatValue {
  id: string
  label: string
  type: FloatValueType
  /** The value on the page now. */
  page: PlainValue
  /** The value the source had when FloatPrompt read the page. */
  code: PlainValue
  /** Whether `page` differs from `code`. */
  changed: boolean
  /** The group it sits in, as a path: "Card › Shadow". */
  group?: string
  target?: string
  property?: string
  unit?: string
  source?: string
  /** The project's values it settles on, each written as its own CSS (SliderControl.snaps). */
  snaps?: Snap[]
  /** The page's token it sets, when it's a token's value (ControlBase.token). */
  token?: string
  /** How it reaches its token: form, unit, offset (ControlBase.via). */
  via?: Via
  /** The style rule it comes from (ControlBase.rule). */
  rule?: RuleRef
  /** How many rules use its token (ControlBase.tokenUses). */
  tokenUses?: number
  tokenRaw?: string
  tokenAlias?: string
  tokenMedia?: string
  fromBrowser?: true | "unreadable"
  tokenUnthemed?: string
  tokenSheet?: string
  element?: string
  tokenAlso?: string[]
  inline?: string
  instances?: number
  /** Written only once someone changed the value. */
  setBy?: SetBy
  /** Why the value couldn't be read or reach the page, in plain words. The value is then the last one known. */
  error?: string
}

/** What a subscriber hears. `committed` is false for a drag's previews. */
export interface StoreChange {
  id: string
  value: PlainValue
  previous: PlainValue
  setBy: SetBy
  committed: boolean
  /** Rises with every committed change, so a reader can tell fresh from stale. */
  revision: number
  /**
   * The code moved, not a person or an agent: hot reload rewrote the page's styles, or a value's target appeared
   * (recode). `value` is the page value after it, which followed the code when it hadn't been changed.
   */
  code?: true
  /** The picked element's selector when the change came from a picked scope; omitted for the declared panel. */
  scope?: string
}

export type StoreListener = (change: StoreChange) => void

/** The detail of a `floatchange` event. */
export type FloatChangeDetail = StoreChange & { value: PlainValue; committed: true }

/** A value the store can't take, said plainly. */
export class FloatStoreError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "FloatStoreError"
  }
}

/** Two values are the same when they read the same; colors and words ignore case ("#3d5afe" is "#3D5AFE"). */
export function sameValue(a: PlainValue, b: PlainValue): boolean {
  if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase()
  if (isPadValue(a) && isPadValue(b)) return a.x === b.x && a.y === b.y
  if (isSpringValue(a) && isSpringValue(b)) return sameSpringValue(a, b)
  return a === b
}

export class FloatStore extends EventTarget {
  #values = new Map<string, FloatValue>()
  /** The last committed value of each id, so a commit that moved nothing fires nothing. */
  #committed = new Map<string, PlainValue>()
  #listeners = new Set<StoreListener>()
  #revision = 0

  /**
   * Adds a value at its code value, or at a value it had before (a reload brings back the person's), with who set it.
   * Adding an id twice is a mistake in the declaration, said plainly.
   */
  add(value: Omit<FloatValue, "page" | "changed"> & { page?: PlainValue }): FloatValue {
    if (this.#values.has(value.id)) throw new FloatStoreError(`Two controls share the id "${value.id}". Give each its own id.`)
    const page = value.page ?? value.code
    const { setBy, ...rest } = value
    const changed = !sameValue(page, value.code)
    const entry: FloatValue = { ...rest, page, changed, ...(changed && setBy ? { setBy } : {}) }
    this.#values.set(value.id, entry)
    this.#committed.set(value.id, page)
    return { ...entry }
  }

  /** Removes a value, for a panel that's taken down. */
  remove(id: string): void {
    this.#values.delete(id)
    this.#committed.delete(id)
  }

  has(id: string): boolean {
    return this.#values.has(id)
  }

  /** One FloatValue, as a copy. */
  get(id: string): FloatValue | undefined {
    const v = this.#values.get(id)
    return v ? { ...v } : undefined
  }

  /** Every FloatValue, in the order they were added. */
  all(): FloatValue[] {
    return [...this.#values.values()].map((v) => ({ ...v }))
  }

  /** Every value on the page now, keyed by id. */
  values(): Record<string, PlainValue> {
    return Object.fromEntries([...this.#values].map(([id, v]) => [id, v.page]))
  }

  get revision(): number {
    return this.#revision
  }

  /** How many values differ from the code. */
  changedCount(): number {
    let n = 0
    for (const v of this.#values.values()) if (v.changed) n++
    return n
  }

  /** A step that isn't final yet, like a drag's. Subscribers hear it; `floatchange` waits for the commit. */
  preview(id: string, value: PlainValue, setBy: SetBy): void {
    this.#write(id, value, setBy, false)
  }

  /** A committed change. Fires `floatchange` once, when the value moved from the last commit. */
  set(id: string, value: PlainValue, setBy: SetBy = "person"): boolean {
    return this.#write(id, value, setBy, true)
  }

  /** Puts a value, or every value, back to the code's. Each one that moves is a person's commit. */
  reset(id?: string): void {
    const ids = id === undefined ? [...this.#values.keys()] : [id]
    for (const key of ids) {
      const v = this.#values.get(key)
      if (v) this.set(key, v.code, "person")
    }
  }

  /**
   * Updates code defaults underneath an active panel (for example after HMR rewrites styles or a target mounts later).
   * Unmodified values follow the new code value; modified values stay as edited and clear once equal to the new code.
   * and leaving it out clears it. Subscribers hear it with `code: true`; it's never a floatchange, as nobody changed
   * anything. False when nothing about the value moved.
   */
  recode(id: string, code: PlainValue, error?: string): boolean {
    const entry = this.#values.get(id)
    if (!entry) throw new FloatStoreError(`There's no value "${id}" in this panel.`)
    if (typeof code !== typeof entry.code) {
      throw new FloatStoreError(`"${id}" holds a ${typeof entry.code}; ${JSON.stringify(code)} is a ${typeof code}.`)
    }
    if (sameValue(code, entry.code) && entry.error === error) return false
    const previous = entry.page
    if (!entry.changed) entry.page = code
    entry.code = code
    entry.changed = !sameValue(entry.page, code)
    if (!entry.changed) delete entry.setBy
    if (error) entry.error = error
    else delete entry.error
    this.#committed.set(id, entry.page)
    this.#revision++
    const change: StoreChange = { id, value: entry.page, previous, setBy: entry.setBy ?? "person", committed: true, revision: this.#revision, code: true }
    for (const listener of [...this.#listeners]) listener(change)
    return true
  }

  /**
   * Updates the displayed page value of an untouched control (for example when a declared CSS variable changes the
   * computed value of a picked element) without altering its original `code` baseline or marking it changed.
   */
  syncDisplay(id: string, value: PlainValue): boolean {
    const entry = this.#values.get(id)
    if (!entry || entry.changed) return false
    if (typeof value !== typeof entry.code) return false
    if (sameValue(value, entry.page)) return false
    const previous = entry.page
    entry.page = value
    this.#committed.set(id, value)
    this.#revision++
    const change: StoreChange = { id, value, previous, setBy: "person", committed: true, revision: this.#revision, code: true }
    for (const listener of [...this.#listeners]) listener(change)
    return true
  }

  /** Hears every preview and commit. Returns the way to stop. */
  subscribe(listener: StoreListener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #write(id: string, value: PlainValue, setBy: SetBy, committed: boolean): boolean {
    const entry = this.#values.get(id)
    if (!entry) throw new FloatStoreError(`There's no value "${id}" in this panel.`)
    if (typeof value !== typeof entry.code) {
      throw new FloatStoreError(`"${id}" holds a ${typeof entry.code}; ${JSON.stringify(value)} is a ${typeof value}.`)
    }
    const previous = entry.page
    const last = this.#committed.get(id) ?? previous
    if (committed && sameValue(value, last) && sameValue(value, previous)) return false
    if (!committed && sameValue(value, previous)) return false
    entry.page = value
    entry.changed = !sameValue(value, entry.code)
    entry.setBy = setBy
    if (committed) {
      this.#committed.set(id, value)
      this.#revision++
    }
    const change: StoreChange = { id, value, previous, setBy, committed, revision: this.#revision }
    for (const listener of [...this.#listeners]) listener(change)
    if (committed && !sameValue(value, last)) {
      this.dispatchEvent(new CustomEvent<FloatChangeDetail>("floatchange", { detail: { ...change, committed: true } }))
    }
    return true
  }
}
