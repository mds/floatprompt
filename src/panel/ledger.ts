// One unified page ledger for FloatPrompt: holds the declared panel's values and every picked element's values together,
// backed by one layered PageWriter and one FloatData record. Switching picks or turning Edit off never drops edits off
// the page or out of FloatData, Copy, or Set as default.

import { findTargets, isBound, isShorthandPart, knownProperty, OWN, PageWriter, readCode, readsFromPage, TEXT_PROPERTY, type Binding } from "./bind.ts"
import { radiusOfCorner } from "./css-shorthands.ts"
import { codeValue } from "./code-values.ts"
import { declareFrom } from "./declare-from.ts"
import { identifyFloatPromptElement, SOURCE_LOCATION, type FloatPromptIdentity, type FloatPromptPage } from "./floatprompt.ts"
import {
  copyValuesText,
  FLOATDATA_SCHEMA,
  floatDataId,
  floatDataValue,
  localTime,
  nodeText,
  scopeWords,
  type FloatData,
  type FloatDataValue,
  type FloatDefault,
  type FloatMode,
} from "./floatdata.ts"
import { emptyStored, pageStorage, readStored, VALUES_KEY_PREFIX, valuesKey, writeStored, type StoredValues, type ValueStorage } from "./persist.ts"
import { pickedName } from "./pick.ts"
import { declaredIdOf, isProxyId, pickedProxyId, pickedProxyOf } from "./related.ts"
import { buildModel, SAME_ID } from "./render/model.ts"
import { fallback, fits, valueType } from "./render/registry.ts"
import { borderLonghands } from "./render/rich-controls.ts"
import { roomBounds } from "./render/room.ts"
import { currentMode, pageAddress, type KnownValue } from "./session.ts"
import { FloatStore, sameValue, type FloatValue, type SetBy, type StoreChange } from "./store.ts"
import type { Control, Declaration, PlainValue, TopGroup } from "./types.ts"
import { watchPage, type PageChange } from "./watch.ts"

/** The declared panel's scope key; every picked scope uses its CSS selector. */
export const DECLARED_SCOPE = ""
/** Separator between a picked scope's selector and a local value id when two scopes share an id. */
export const SCOPE_SEP = "::"

const SIDE = /^(.+)-(top|right|bottom|left)$/

interface Bound {
  control: Control
  reads: boolean
  waiting: boolean
}

interface StoredDefaultItem {
  scope: string
  /** Always the bare local id (`radius`, `padding`), never carrying `@mode` or `scope::`. */
  id: string
  /** Mode name for multi-mode declared defaults (`phone`), undefined otherwise. */
  mode?: string
  value: PlainValue
}

interface StoredDefault {
  time: string
  scope: string
  values: StoredDefaultItem[]
  setBy: "person"
}

interface ScopeEntry {
  scope: string
  panel: string
  label: string
  touchedAt: number
  storageKey: string
  mode: FloatMode | undefined
  store: FloatStore
  stored: StoredValues
  bound: Map<string, Bound>
  controls: Map<string, Control>
  omitted: number
  initialized: boolean
}

const SIDED_PROPS = new Set(["padding", "margin"])
const SIDE_NAMES = ["top", "right", "bottom", "left"] as const

function promotedControlLabel(id: string, fallbackLabel: string): string {
  if (id === "padding") return "Padding"
  if (id === "margin") return "Margin"
  const m = SIDE.exec(id)
  if (m && m[1] && m[2]) return `${m[1][0]!.toUpperCase()}${m[1].slice(1)} ${m[2]}`
  return fallbackLabel
}

export interface LedgerOptions {
  onSetAsDefault?: (record: FloatDefault) => void
  onUndoDefault?: (record: FloatDefault) => void
  /** Fires when a declared control changes while a picked scope is active (Reset or panel.setValue). */
  onDeclaredChange?: (change: StoreChange) => void
  /** Fires when location.pathname changes during a mounted SPA session. */
  onRouteChange?: () => void
  /** Optional check for active page comments so floatdata is written whenever comments exist. */
  hasComments?: () => boolean
  /** Optional element identifier (bridge + React dev fiber fallback) used when restoring picked/hidden elements. */
  identify?: (element: Element) => FloatPromptIdentity | undefined
}

/** Reads component name and `_debugSource` from a React dev fiber when available on an element. */
function reactFiberIdentity(el: Element): FloatPromptIdentity | undefined {
  const host = el as unknown as Record<string, unknown>
  const key = Object.keys(host).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"))
  if (!key) return undefined
  type Fiber = {
    type?: unknown
    return?: Fiber | null
    _debugSource?: { fileName?: unknown; lineNumber?: unknown }
    _debugOwner?: Fiber | null
  }
  let fiber = host[key] as Fiber | null | undefined
  let component = ""
  let source = ""
  for (let steps = 0; fiber && steps < 40; steps++, fiber = fiber.return) {
    if (!component) {
      const t = fiber.type as
        | (((...args: never[]) => unknown) & { displayName?: unknown; name?: unknown })
        | { displayName?: unknown; render?: { displayName?: unknown; name?: unknown } }
        | undefined
      const rawName =
        typeof t === "function"
          ? t.displayName || t.name
          : t && typeof t === "object"
            ? t.displayName || t.render?.displayName || t.render?.name
            : undefined
      if (typeof rawName === "string" && rawName.trim() && !rawName.startsWith("_")) component = rawName.trim()
    }
    if (!source && fiber._debugSource && typeof fiber._debugSource.fileName === "string" && Number.isFinite(fiber._debugSource.lineNumber)) {
      const candidate = `${fiber._debugSource.fileName}:${fiber._debugSource.lineNumber}`
      if (SOURCE_LOCATION.test(candidate)) source = candidate
    }
    if (component && source) break
  }
  if (!component && !source) return undefined
  return { ...(component ? { component } : {}), ...(source ? { source } : {}) }
}

/** Identifies an element's component and source location via the FloatPrompt bridge, falling back to React dev fibers. */
export function identifyElement(
  page: (Window & FloatPromptPage) | null | undefined,
  element: Element,
  useBridge = true,
): FloatPromptIdentity | undefined {
  const fromBridge = useBridge ? identifyFloatPromptElement(page, element) : undefined
  const fromReact = !fromBridge?.component || !fromBridge?.source ? reactFiberIdentity(element) : undefined
  const component = fromBridge?.component ?? fromReact?.component
  const source = fromBridge?.source ?? fromReact?.source
  if (!component && !source) return undefined
  return { ...(component ? { component } : {}), ...(source ? { source } : {}) }
}

const bindingKey = (scope: string, id: string): string => `${scope}\0${id}`
const isBorderComposite = (c: Control | undefined): boolean => c?.type === "border" && (c.property ?? "").trim() === "border"
const borderLonghandKeys = (key: string): [width: string, style: string, color: string] => [`${key}\0bw`, `${key}\0bs`, `${key}\0bc`]

const ownsId = (mode: FloatMode | undefined, qid: string): boolean => (mode?.many ? qid.endsWith(`@${mode.name}`) : !qid.includes("@"))

/** How many values differ from code in one scope, folding sides that match their changed all-around value. */
export function scopeChangedCount(values: readonly FloatValue[]): number {
  const byId = new Map(values.map((v) => [v.id, v]))
  return values.filter((v) => {
    if (!v.changed) return false
    const all = byId.get(SIDE.exec(v.id)?.[1] ?? radiusOfCorner(v.id) ?? "")
    return !(all?.changed && sameValue(all.page, v.page))
  }).length
}

/** Splits a stored default entry's id into its internal (scope, bare id, optional mode). */
function parseDefaultId(raw: string): { scope: string; id: string; mode?: string } {
  const sep = raw.lastIndexOf(SCOPE_SEP)
  if (sep >= 0) return { scope: raw.slice(0, sep), id: raw.slice(sep + SCOPE_SEP.length) }
  const at = raw.lastIndexOf("@")
  if (at >= 0) return { scope: DECLARED_SCOPE, id: raw.slice(0, at), mode: raw.slice(at + 1) }
  return { scope: DECLARED_SCOPE, id: raw }
}

const serializeDefaultItem = (x: StoredDefaultItem): string =>
  x.scope !== DECLARED_SCOPE ? `${x.scope}${SCOPE_SEP}${x.id}` : x.mode ? `${x.id}@${x.mode}` : x.id

/** The family base of a local id (`padding-top` shares family `padding`), so sides and All disambiguate together. */
const idFamily = (localId: string): string => SIDE.exec(localId)?.[1] ?? radiusOfCorner(localId) ?? localId

/**
 * Computes deterministic, collision-free FloatData ids across all scopes included in a record:
 * declared ids stay bare (with `@mode` when multi-mode); picked ids stay bare when no other scope
 * in the record uses the same id family, and qualify as `${scope}::${id}` when they collide.
 */
export function buildIdExporter(entries: ReadonlyArray<{ scope: string; id: string; mode?: FloatMode }>): (scope: string, id: string, mode?: FloatMode) => string {
  const scopesByFamily = new Map<string, Set<string>>()
  for (const e of entries) {
    const family = idFamily(e.id)
    let set = scopesByFamily.get(family)
    if (!set) scopesByFamily.set(family, (set = new Set()))
    set.add(e.scope)
  }
  return (scope, id, mode) => {
    if (scope === DECLARED_SCOPE) return floatDataId(id, mode)
    const family = idFamily(id)
    const colliding = (scopesByFamily.get(family)?.size ?? 0) > 1
    return colliding ? `${scope}${SCOPE_SEP}${id}` : id
  }
}

function controlMeta(c: Control, path: string[]) {
  return {
    ...(path.length ? { group: path.join(" › ") } : {}),
    ...(c.target ? { target: c.target } : {}),
    ...(c.property ? { property: c.property } : {}),
    ...(c.unit ? { unit: c.unit } : {}),
    ...(c.source ? { source: c.source } : {}),
    ...((c.type === "slider" || c.type === "color") && c.snaps?.length ? { snaps: c.snaps } : {}),
    ...(c.token ? { token: c.token } : {}),
    ...(c.via ? { via: c.via } : {}),
    ...(c.rule ? { rule: c.rule } : {}),
    ...(c.tokenUses ? { tokenUses: c.tokenUses } : {}),
    ...(c.tokenRaw ? { tokenRaw: c.tokenRaw } : {}),
    ...(c.tokenAlias ? { tokenAlias: c.tokenAlias } : {}),
    ...(c.tokenMedia ? { tokenMedia: c.tokenMedia } : {}),
    ...(c.fromBrowser ? { fromBrowser: c.fromBrowser } : {}),
    ...(c.tokenUnthemed ? { tokenUnthemed: c.tokenUnthemed } : {}),
    ...(c.tokenSheet ? { tokenSheet: c.tokenSheet } : {}),
    ...(c.element ? { element: c.element } : {}),
    ...(c.tokenAlso ? { tokenAlso: c.tokenAlso } : {}),
    ...(c.inline ? { inline: c.inline } : {}),
    ...(c.instances ? { instances: c.instances } : {}),
  }
}

export class FloatLedger {
  readonly name: string
  #doc: Document
  #win: Window | null
  #storage: ValueStorage | undefined
  #writer = new PageWriter()
  #hidden = new Set<string>()
  #hideAll = false
  #scopes = new Map<string, ScopeEntry>()
  #active: string = DECLARED_SCOPE
  #attached: string | undefined
  #defaults: StoredDefault[] = []
  #defaultsLoaded = false
  #revision = 0
  #manualRevision = 0
  #manualControlRevisions = new Map<string, number>()
  #replaying = false
  #touchSeq = 0
  #root: HTMLElement | undefined
  #node: HTMLScriptElement | undefined
  #viewCleanups: Array<() => void> = []
  #unwatch: (() => void) | undefined
  #options: LedgerOptions
  #route: string

  constructor(name: string, declaration: Declaration, doc: Document, options: LedgerOptions = {}) {
    this.name = name
    this.#doc = doc
    this.#win = doc.defaultView
    this.#storage = pageStorage(this.#win)
    this.#options = options
    this.#route = this.#win?.location?.pathname ?? ""
    this.#ensureScope(DECLARED_SCOPE, declaration)
  }

  get activeScope(): string {
    return this.#active
  }

  /** Monotonic ledger revision bumped on every committed change across all scopes. */
  get revision(): number {
    return this.#revision
  }

  /** Monotonic manual-edit revision bumped only on committed human (`setBy === "person"`) non-HMR, non-replay writes. */
  get manualRevision(): number {
    return this.#manualRevision
  }

  /** Returns the latest manual-edit revision recorded for `(scope, id)`, or 0 when never manually edited. */
  manualRevisionFor(scope: string, id: string): number {
    return this.#manualControlRevisions.get(`${scope}\0${id}`) ?? 0
  }

  /** Marks an active undo/redo or agent-revert replay so manualRevision never spuriously advances. */
  setReplaying(on: boolean): void {
    this.#replaying = on
  }

  /** Returns the current FloatValue for `(scope, id)` across declared or picked scopes without switching views. */
  getScopeValue(scope: string, id: string): FloatValue | undefined {
    return this.#scopes.get(scope)?.store.get(id)
  }

  #noteManualEdit(scope: string, id: string): void {
    this.#manualRevision++
    this.#manualControlRevisions.set(`${scope}\0${id}`, this.#manualRevision)
  }

  get storageKey(): string {
    const currentKey = this.#scopeKey(this.#active)
    const entry = this.#scopes.get(this.#active)
    if (entry && (this.#win?.location?.pathname ?? "") !== this.#route) return currentKey
    return entry?.storageKey ?? currentKey
  }

  /**
   * Handles SPA pathname changes: drops previous route's picked scopes from the DOM without touching their stored
   * values, refreshes the declared scope's storage key, and restores any saved picks for the new route.
   */
  onRouteChange(pickEnabled = false): boolean {
    const nextRoute = this.#win?.location?.pathname ?? ""
    if (nextRoute === this.#route) return false
    this.#route = nextRoute
    for (const scope of [...this.#scopes.keys()]) {
      if (scope !== DECLARED_SCOPE) this.#dropPickedScope(scope)
    }
    const declared = this.#scopes.get(DECLARED_SCOPE)
    if (declared) {
      for (const id of declared.bound.keys()) {
        this.#unbindKey(bindingKey(DECLARED_SCOPE, id))
      }
      declared.bound.clear()
      declared.store = new FloatStore()
      declared.stored = emptyStored()
      declared.initialized = false
      declared.storageKey = this.#scopeKey(DECLARED_SCOPE)
    }
    this.#defaults = []
    this.#defaultsLoaded = false
    this.#active = DECLARED_SCOPE
    if (pickEnabled) this.restorePicked()
    this.#revision++
    this.#writeNode()
    return true
  }

  get activeStore(): FloatStore {
    return this.#scopes.get(this.#active)!.store
  }

  get declaredStore(): FloatStore {
    return this.#scopes.get(DECLARED_SCOPE)!.store
  }

  /** Whether the panel has any declared controls of its own. */
  hasDeclaredControls(): boolean {
    return this.declaredStore.all().length > 0
  }

  /** Runs `fn` with every FloatPrompt write temporarily lifted off the page so code reads see the page's own styles. */
  withoutAll<T>(fn: () => T): T {
    return this.#writer.withoutAll(fn)
  }

  /** Changed values outside the currently displayed scope, for the Values count. */
  otherChangedCount(activeStore?: FloatStore): number {
    const store = activeStore ?? this.#scopes.get(this.#active)?.store
    const proxiedDeclared = new Set<string>()
    const proxiedPickedScopes = new Set<string>()
    if (store) {
      for (const v of store.all()) {
        const did = declaredIdOf(v.id)
        if (did) proxiedDeclared.add(did)
        const pp = pickedProxyOf(v.id)
        if (pp) proxiedPickedScopes.add(pp.scope)
      }
    }
    let total = 0
    for (const entry of this.#scopes.values()) {
      if (entry.scope === this.#active) continue
      if (entry.scope !== DECLARED_SCOPE && proxiedPickedScopes.has(entry.scope)) continue
      const values = entry.scope === DECLARED_SCOPE && proxiedDeclared.size ? entry.store.all().filter((v) => !proxiedDeclared.has(v.id)) : entry.store.all()
      total += scopeChangedCount(values)
    }
    return total
  }

  /** Whether the footer compare eye is currently hiding every change across all scopes. */
  get compareHiddenAll(): boolean {
    return this.#hideAll
  }

  /**
   * Updates which changed values are temporarily hidden by the compare eye (showing code values on the page and in
   * `values()` without touching `store`, `records()`, `FloatData`, `Copy`, or storage). Returns every value whose
   * displayed value flipped so subscribers (React/Vue/Svelte/Solid and plain JS) can redraw cleanly.
   */
  setCompareHidden(activeHiddenIds: ReadonlySet<string>, hideAll: boolean): Array<{ id: string; value: PlainValue; previous: PlainValue; scope: string }> {
    const prev = new Map<string, PlainValue>()
    for (const entry of this.#scopes.values()) {
      for (const v of entry.store.all()) {
        if (isProxyId(v.id)) continue
        prev.set(bindingKey(entry.scope, v.id), this.#effectiveValue(entry.scope, v))
      }
    }
    const nextHidden = new Set<string>()
    const addHidden = (scope: string, id: string) => {
      const key = bindingKey(scope, id)
      nextHidden.add(key)
      if (isBorderComposite(this.#scopes.get(scope)?.bound.get(id)?.control)) {
        for (const k of borderLonghandKeys(key)) nextHidden.add(k)
      }
    }
    if (hideAll) {
      for (const entry of this.#scopes.values()) {
        for (const v of entry.store.all()) {
          if (v.changed && !isProxyId(v.id)) addHidden(entry.scope, v.id)
        }
      }
    }
    for (const id of activeHiddenIds) {
      const did = declaredIdOf(id)
      if (did) {
        if (this.declaredStore.get(did)?.changed) addHidden(DECLARED_SCOPE, did)
        continue
      }
      const pp = pickedProxyOf(id)
      if (pp) {
        const pEntry = this.#scopes.get(pp.scope)
        if (!pEntry) continue
        if (pEntry.store.get(pp.id)?.changed) addHidden(pp.scope, pp.id)
        if (SIDED_PROPS.has(pp.id)) {
          for (const side of SIDE_NAMES) {
            const sid = `${pp.id}-${side}`
            if (pEntry.store.get(sid)?.changed) addHidden(pp.scope, sid)
          }
        }
        continue
      }
      if (this.activeStore.get(id)?.changed) {
        addHidden(this.#active, id)
      }
    }
    this.#hideAll = hideAll
    this.#hidden = nextHidden
    this.#writer.setHidden(nextHidden)
    const diffs: Array<{ id: string; value: PlainValue; previous: PlainValue; scope: string }> = []
    for (const entry of this.#scopes.values()) {
      for (const v of entry.store.all()) {
        if (isProxyId(v.id)) continue
        const key = bindingKey(entry.scope, v.id)
        const before = prev.get(key)
        const now = this.#effectiveValue(entry.scope, v)
        if (before !== undefined && !sameValue(before, now)) diffs.push({ id: v.id, value: now, previous: before, scope: entry.scope })
      }
    }
    return diffs
  }

  /** Combined live values: declared keys always stay intact and win on collision; active picked keys fill the rest.
   * Any value currently hidden by a compare eye returns its code value so page subscribers render the code state. */
  values(): Record<string, PlainValue> {
    const declared: Record<string, PlainValue> = {}
    for (const v of this.declaredStore.all()) if (!isProxyId(v.id)) declared[v.id] = this.#effectiveValue(DECLARED_SCOPE, v)
    if (this.#active === DECLARED_SCOPE) return declared
    const picked: Record<string, PlainValue> = {}
    for (const v of this.activeStore.all()) if (!isProxyId(v.id)) picked[v.id] = this.#effectiveValue(this.#active, v)
    return { ...picked, ...declared }
  }

  /** Active scope records plus changed records from every other scope. */
  records(): FloatValue[] {
    const active = this.#scopes.get(this.#active)
    const out: FloatValue[] = active ? active.store.all().filter((v) => !isProxyId(v.id)) : []
    for (const entry of this.#scopes.values()) {
      if (entry.scope === this.#active) continue
      for (const v of entry.store.all()) if (v.changed && !isProxyId(v.id)) out.push(v)
    }
    return out
  }

  /** Declared scope records only, excluding proxy rows and picked-element scopes. */
  declaredRecords(): FloatValue[] {
    return this.declaredStore.all().filter((v) => !isProxyId(v.id))
  }

  /**
   * On page load (when pick is enabled), restores every previously picked scope from storage into real ledger scopes
   * with PageWriter bindings, so DOM styles, Values count, and FloatData are complete before anything is picked.
   */
  restorePicked(): void {
    const storage = this.#storage
    if (!storage) return
    const raw = storage as Storage
    const start = `${VALUES_KEY_PREFIX}${this.name} `
    const end = `:${pageAddress(this.#win)}`
    const keys: string[] = []
    try {
      if (typeof raw.length !== "number") return
      for (let i = 0; i < raw.length; i++) {
        const key = raw.key(i)
        if (key?.startsWith(start) && key.endsWith(end)) keys.push(key)
      }
    } catch {
      return
    }
    const foundScopes: Array<{ key: string; scope: string; els: HTMLElement[]; hidden: boolean }> = []
    for (const key of keys) {
      const kept = readStored(storage, key)
      if (!Object.keys(kept.values).length) continue
      const scope = key.slice(start.length, key.length - end.length)
      const found = findTargets(this.#doc, scope)
      if ("error" in found || !found.elements[0]) continue
      foundScopes.push({ key, scope, els: found.elements, hidden: kept.values.display?.value === "none" })
    }
    // Restore broader shared scopes before narrower single-element overrides so narrower edits layer on top.
    foundScopes.sort((a, b) => b.els.length - a.els.length)
    for (const { scope, els, hidden } of foundScopes) {
      let decl: Declaration
      try {
        decl = this.#writer.withoutAll(() => declareFrom(els[0]!, { target: scope }))
      } catch {
        continue
      }
      // Words belong to one element only; drop text controls from multi-element scopes so omitted stays 0.
      if (els.length > 1 && decl.groups) {
        for (const g of decl.groups) {
          if (Array.isArray(g.controls)) {
            g.controls = g.controls.filter((c) => c.property !== TEXT_PROPERTY)
          } else if (g.controls) {
            for (const [k, c] of Object.entries(g.controls)) {
              if ((c as Control).property === TEXT_PROPERTY) delete g.controls[k]
            }
          }
        }
      }
      const entry = this.#ensureScope(scope, decl)
      if (els[0]) entry.label = pickedName(els[0])
      entry.touchedAt = ++this.#touchSeq
      const problems: string[] = []
      const model = buildModel(decl, problems)
      const controls: Control[] = []
      const groupPaths = new Map<string, string[]>()
      const walk = (c: Control, path: string[]) => {
        if (c.type === "group" || c.type === "switchgroup") {
          const next = c.label ? [...path, c.label] : path
          if (c.type === "switchgroup") {
            controls.push(c)
            if (c.id) groupPaths.set(c.id, path)
          }
          for (const inner of (c.controls as Control[]) ?? []) walk(inner, next)
          return
        }
        if (c.id === SAME_ID) return
        controls.push(c)
        if (c.id) groupPaths.set(c.id, path)
        if (c.type === "slider" && c.sides) {
          for (const side of c.sides) {
            controls.push(side)
            if (side.id) groupPaths.set(side.id, path)
          }
        }
      }
      for (const s of model.sections) {
        if (s.kind === "top" || s.kind === "rows") s.controls.forEach((c) => walk(c, []))
        if (s.kind === "group") s.group.controls.forEach((c) => walk(c, [s.group.label]))
      }
      const identity = els[0]
        ? this.#options.identify
          ? this.#options.identify(els[0])
          : identifyElement(this.#win as (Window & FloatPromptPage) | null, els[0])
        : undefined
      if (identity?.source) {
        for (const c of controls) {
          if (c.type !== "group" && !c.source) c.source = identity.source
        }
      }
      const known = this.prepareScope(scope, decl, controls)
      const store = new FloatStore()
      for (const c of controls) {
        if (!c.id || (c.type === "color" && (c.follows || c.expr))) continue
        const drawn = codeValue(c)
        if (drawn === undefined || store.has(c.id)) continue
        const k = known.get(c.id)
        store.add({
          id: c.id,
          label: c.label ?? c.id,
          type: valueType(c),
          code: k?.code ?? drawn,
          page: drawn,
          ...(k?.setBy ? { setBy: k.setBy } : {}),
          ...(k?.error ? { error: k.error } : {}),
          ...controlMeta(c, groupPaths.get(c.id) ?? []),
        })
      }
      entry.store = store
      entry.initialized = true
      for (const v of store.all()) if (v.changed) this.#writeBinding(scope, v.id, v.page)
      // Restore a temporarily deleted element (`display: none`, Delete key in Edit mode), preserving its source.
      const hiddenSource = identity?.source ?? controls.find((c) => c.source)?.source
      if (hidden && els[0]) this.hideElement(els[0], scope, decl.panel ?? scope, hiddenSource)
      // Drop any restored scope that ended up with no changed values after code comparison.
      if (!entry.store.changedCount()) this.#dropPickedScope(scope)
    }
    this.#ensureWatcher()
  }

  /**
   * Temporarily hides a picked element (`display: none`, reversible via Cmd-Z / Reset / FloatData) without removing
   * its DOM node, so undo and Reset restore its exact original style.
   */
  hideElement(element: HTMLElement, selector: string, label: string, source?: string): { code: string } | undefined {
    const code = this.#writer.withoutAll(() => this.#win?.getComputedStyle(element).display || "block")
    if (code === "none") return undefined
    const entry = this.#ensureScope(selector, { panel: label })
    const key = bindingKey(selector, "display")
    this.#writer.bind(key, { elements: [element], property: "display", code })
    const control: Control = {
      type: "choice",
      id: "display",
      label: "Display",
      options: [code, "none"],
      value: code,
      target: selector,
      property: "display",
      ...(source ? { source } : {}),
    }
    entry.bound.set("display", { control, reads: false, waiting: false })
    entry.controls.set("display", control)
    entry.label = label
    entry.touchedAt = ++this.#touchSeq
    if (entry.store.has("display")) {
      entry.store.set("display", "none", "person")
    } else {
      entry.store.add({
        id: "display",
        label: "Display",
        type: "choice",
        code,
        page: "none",
        setBy: "person",
        group: label,
        target: selector,
        property: "display",
        ...(source ? { source } : {}),
      })
    }
    this.#writer.write(key, "none")
    entry.initialized = true
    this.#revision++
    this.#saveScope(entry)
    this.#writeNode()
    this.#ensureWatcher()
    return { code }
  }

  /** Restores a temporarily hidden element back to its code display and clears the hidden record. */
  unhideElement(selector: string): boolean {
    const entry = this.#scopes.get(selector)
    const v = entry?.store.get("display")
    if (!entry || !v) return false
    const key = bindingKey(selector, "display")
    entry.store.set("display", v.code, "person")
    this.#writer.write(key, v.code)
    entry.store.remove("display")
    this.#writer.unbind(key)
    entry.bound.delete("display")
    this.#saveScope(entry)
    if (selector !== this.#active && !entry.store.changedCount()) this.#dropPickedScope(selector)
    this.#revision++
    this.#writeNode()
    return true
  }

  /**
   * Prepares controls before renderPanel draws a scope: reads bound code values from the page (under all active
   * FloatPrompt writes), restores kept values from storage (or live in-memory values), and updates PageWriter bindings
   * without disturbing write order of existing bindings.
   */
  prepareScope(scope: string, declaration: Declaration, controls: Control[], activate = false): Map<string, KnownValue> {
    const entry = this.#ensureScope(scope, declaration)
    if (activate) this.#active = scope
    const returningDeclared = scope === DECLARED_SCOPE && entry.initialized
    const known = new Map<string, KnownValue>()

    if (returningDeclared) {
      // Returning to the declared panel after Edit off: draw every control at its live in-memory value without
      // resetting non-bound controls, re-reading storage, or bumping write order in PageWriter.
      for (const c of controls) {
        if (!c.id) continue
        const pp = pickedProxyOf(c.id)
        if (pp) {
          const pv = this.#scopes.get(pp.scope)?.store.get(pp.id)
          if (pv) {
            ;(c as { value?: PlainValue }).value = pv.page
            if (pv.error && !c.reason) c.reason = pv.error
            known.set(c.id, { code: pv.code, ...(pv.setBy ? { setBy: pv.setBy } : {}), ...(pv.error ? { error: pv.error } : {}) })
          }
          continue
        }
        const v = entry.store.get(c.id)
        if (!v) continue
        ;(c as { value?: PlainValue }).value = v.page
        if (v.error && !c.reason) c.reason = v.error
        known.set(c.id, { code: v.code, ...(v.setBy ? { setBy: v.setBy } : {}), ...(v.error ? { error: v.error } : {}) })
      }
      return known
    }

    const prevBoundIds = new Set(entry.bound.keys())
    const nextBoundIds = new Set<string>()
    entry.bound.clear()
    entry.omitted = 0

    const stored = readStored(this.#storage, entry.storageKey)
    const keep = emptyStored()
    for (const [qid, item] of Object.entries(stored.values)) if (!ownsId(entry.mode, qid)) keep.values[qid] = item
    const codes = new Map<string, PlainValue>()

    const fitsScope = (c: Control, value: PlainValue): boolean => {
      if (fits(c, value)) return true
      // Picked sliders expand dynamically via makeRoom() when dragged on canvas or typed past max, so stored values
      // above max (or below a negative min) stay valid on re-pick and reload.
      if (scope !== DECLARED_SCOPE && c.type === "slider" && typeof value === "number" && Number.isFinite(value)) {
        return c.min < 0 ? true : value >= c.min
      }
      return false
    }

    const expandBounds = (c: Control, value: PlainValue) => {
      if (c.type === "slider" && typeof value === "number") {
        const next = roomBounds(c.min, c.max, value)
        c.min = next.min
        c.max = next.max
      }
    }

    const restore = (id: string, code: PlainValue, c: Control, draw: (value: PlainValue) => void): SetBy | undefined => {
      const qid = floatDataId(id, entry.mode)
      codes.set(qid, code)
      const s = stored.values[qid]
      if (s && fitsScope(c, s.value) && !sameValue(s.value, code)) {
        expandBounds(c, s.value)
        draw(s.value)
        keep.values[qid] = s
        return s.setBy
      }
      // Fallback to in-memory ledger state when storage is disabled or full.
      if (entry.initialized) {
        const prev = entry.store.get(id)
        if (prev?.changed && fitsScope(c, prev.page) && !sameValue(prev.page, code)) {
          expandBounds(c, prev.page)
          draw(prev.page)
          keep.values[qid] = { value: prev.page, setBy: prev.setBy ?? "person" }
          return prev.setBy
        }
      }
      return undefined
    }

    const targetCache = new Map<string, ReturnType<typeof findTargets>>()
    const resolveTargets = (selector: string) => {
      let found = targetCache.get(selector)
      if (!found) {
        found = findTargets(this.#doc, selector)
        targetCache.set(selector, found)
      }
      return found
    }
    const pendingBinds: Array<{ id: string; control: Control; code: PlainValue; binding: Binding }> = []
    const processControls = () => {
      for (const c of controls) {
        if (!c.id) continue
        const proxied = declaredIdOf(c.id)
        if (proxied && scope !== DECLARED_SCOPE) {
          const dv = this.declaredStore.get(proxied)
          if (dv) {
            ;(c as { value?: PlainValue }).value = dv.page
            if (dv.error && !c.reason) c.reason = dv.error
            known.set(c.id, { code: dv.code, ...(dv.setBy ? { setBy: dv.setBy } : {}), ...(dv.error ? { error: dv.error } : {}) })
          }
          continue
        }
        const pp = pickedProxyOf(c.id)
        if (pp) {
          const pv = this.#scopes.get(pp.scope)?.store.get(pp.id)
          if (pv) {
            ;(c as { value?: PlainValue }).value = pv.page
            if (pv.error && !c.reason) c.reason = pv.error
            known.set(c.id, { code: pv.code, ...(pv.setBy ? { setBy: pv.setBy } : {}), ...(pv.error ? { error: pv.error } : {}) })
          }
          continue
        }
        if (scope !== DECLARED_SCOPE) entry.controls.set(c.id, { ...c })
        if (c.type === "color" && (c.follows || c.expr)) {
          entry.omitted++
          continue
        }
        const reads = readsFromPage(c)
        const binding = isBound(c) ? this.#bindControl(c, resolveTargets) : undefined
        const error = binding && "error" in binding ? binding.error : undefined
        if (binding) entry.bound.set(c.id, { control: c, reads, waiting: "error" in binding && binding.waiting === true })
        const code = codeValue(c)
        if (code === undefined) {
          entry.omitted++
          continue
        }
        if (binding && "binding" in binding) {
          pendingBinds.push({ id: c.id, control: c, code, binding: binding.binding })
        }
        const setBy = restore(c.id, code, c, (v) => ((c as { value?: PlainValue }).value = v))
        known.set(c.id, { code, ...(setBy ? { setBy } : {}), ...(error ? { error } : {}) })
      }
    }
    if (controls.some((c) => c.id && !isProxyId(c.id) && isBound(c) && readsFromPage(c))) {
      this.#writer.withoutAll(processControls)
    } else {
      processControls()
    }
    for (const item of pendingBinds) {
      item.binding.code = item.code
      const key = bindingKey(scope, item.id)
      if (isBorderComposite(item.control)) {
        const lh = borderLonghands(String(item.code))
        const [bwKey, bsKey, bcKey] = borderLonghandKeys(key)
        this.#writer.bind(bwKey, { elements: item.binding.elements, property: "border-width", code: lh.width })
        this.#writer.bind(bsKey, { elements: item.binding.elements, property: "border-style", code: lh.style })
        this.#writer.bind(bcKey, { elements: item.binding.elements, property: "border-color", code: lh.color })
      } else {
        this.#writer.bind(key, item.binding)
      }
      nextBoundIds.add(item.id)
    }

    // Only unbind keys that are no longer present in this scope, keeping active bindings' write order intact.
    for (const oldId of prevBoundIds) if (!nextBoundIds.has(oldId)) this.#unbindKey(bindingKey(scope, oldId))

    // Load and prune unified Set as default records once on initial declared prepare (after restorePicked ran).
    if (scope === DECLARED_SCOPE && !this.#defaultsLoaded) {
      this.#defaultsLoaded = true
      const rawDefaults: StoredDefault[] = []
      for (const d of stored.setAsDefault) {
        rawDefaults.push({
          time: d.time,
          scope: d.scope,
          values: d.values.map((x) => ({ ...parseDefaultId(x.id), value: x.value })),
          setBy: "person",
        })
      }
      this.#defaults = this.#pruneDefaults(rawDefaults, codes)
    }

    entry.stored = { v: 1, values: keep.values, setAsDefault: scope === DECLARED_SCOPE ? this.#serializeDefaults() : [] }
    writeStored(this.#storage, entry.storageKey, entry.stored)
    return known
  }

  /**
   * Registers a dynamically added runtime control in the declared scope: binds it to the DOM if `target` + `property`
   * are present, seeds its initial code/page value in `declaredStore`, and updates the FloatData script node.
   */
  addDeclaredControl(c: Control, groupPath: string[] = []): { ok: boolean; code?: PlainValue; error?: string } {
    const entry = this.#scopes.get(DECLARED_SCOPE)
    if (!entry || !c.id) return { ok: false, error: "Panel ledger is unavailable." }
    const existing = entry.store.get(c.id)
    if (existing) return { ok: true, code: existing.code }
    if (c.type === "color" && (c.follows || c.expr)) {
      return { ok: false, error: "Derived color controls cannot be added at runtime." }
    }
    const reads = readsFromPage(c)
    const binding = isBound(c) ? this.#bindControl(c) : undefined
    const error = binding && "error" in binding ? binding.error : undefined
    if (binding && "error" in binding && !binding.waiting) {
      return { ok: false, error: binding.error }
    }
    const code = codeValue(c)
    if (code === undefined) {
      return { ok: false, error: error ?? "Control has no initial value." }
    }
    if (binding) entry.bound.set(c.id, { control: c, reads, waiting: "error" in binding && binding.waiting === true })
    if (binding && "binding" in binding) {
      binding.binding.code = code
      const key = bindingKey(DECLARED_SCOPE, c.id)
      if (isBorderComposite(c)) {
        const lh = borderLonghands(String(code))
        const [bwKey, bsKey, bcKey] = borderLonghandKeys(key)
        this.#writer.bind(bwKey, { elements: binding.binding.elements, property: "border-width", code: lh.width })
        this.#writer.bind(bsKey, { elements: binding.binding.elements, property: "border-style", code: lh.style })
        this.#writer.bind(bcKey, { elements: binding.binding.elements, property: "border-color", code: lh.color })
      } else {
        this.#writer.bind(key, binding.binding)
      }
    }
    entry.store.add({
      id: c.id,
      label: c.label ?? c.id,
      type: valueType(c),
      code,
      page: code,
      ...(error ? { error } : {}),
      ...controlMeta(c, groupPath),
    })
    this.#revision++
    this.#writeNode()
    this.#ensureWatcher()
    return { ok: true, code }
  }

  /**
   * Attaches the newly drawn panel root and store for `scope`: applies changed values to the DOM (preserving existing
   * write order so re-attaching a broader or declared scope never clobbers newer overrides), writes the single
   * FloatData script node, listens to store commits, and ensures the shared page watcher is running.
   */
  attachView(scope: string, root: HTMLElement, store: FloatStore): void {
    this.detachView()
    const entry = this.#scopes.get(scope)
    if (!entry) return
    this.#active = scope
    this.#attached = scope
    entry.store = store
    entry.initialized = true
    this.#root = root

    for (const v of store.all()) if (v.changed && !isProxyId(v.id)) this.#writeBinding(scope, v.id, v.page, true)

    this.#viewCleanups.push(
      store.subscribe((change) => {
        const proxied = declaredIdOf(change.id)
        if (proxied && scope !== DECLARED_SCOPE) {
          if (change.committed) this.setDeclaredValue(proxied, change.value, change.setBy)
          else this.previewDeclaredValue(proxied, change.value, change.setBy)
          return
        }
        const pp = pickedProxyOf(change.id)
        if (pp) {
          if (change.committed) this.setPickedValue(pp.scope, pp.id, change.value, change.setBy)
          else this.previewPickedValue(pp.scope, pp.id, change.value, change.setBy)
          return
        }
        // A linked token can change a corner's baseline without a stylesheet reload.
        // The writer must clear its inline override when the slider returns to that new baseline.
        if (change.code) {
          const cur = store.get(change.id)
          if (cur) this.#writer.setCode(bindingKey(scope, change.id), cur.code)
          if (cur && !cur.changed) {
            this.#writeBinding(scope, change.id, cur.code)
            return
          }
        }
        this.#writeBinding(scope, change.id, change.value)
      }),
    )
    const onCommit = (e: Event) => {
      const detail = (e as CustomEvent<StoreChange>).detail
      const id = detail?.id
      if (isProxyId(id)) return
      if (detail && !detail.code && !this.#replaying && detail.setBy === "person") {
        this.#noteManualEdit(scope, detail.id)
      }
      this.#onScopeCommit(scope)
    }
    store.addEventListener("floatchange", onCommit)
    this.#viewCleanups.push(() => store.removeEventListener("floatchange", onCommit))

    const read = (e: Event) => {
      const from = e.target instanceof Element ? e.target.closest("[data-floatowner]") : null
      if (from && from.getAttribute("data-floatowner") !== this.name) return
      this.#writeNode()
    }
    this.#doc.addEventListener("floatread", read)
    this.#viewCleanups.push(() => this.#doc.removeEventListener("floatread", read))

    const onComment = () => this.#writeNode()
    this.#doc.addEventListener("floatcomment", onComment)
    this.#viewCleanups.push(() => this.#doc.removeEventListener("floatcomment", onComment))

    this.#writeNode()
    this.#ensureWatcher()
  }

  /**
   * Detaches the active view before redrawing another scope: clones the active store's values into a quiet store kept
   * in the ledger so view.destroy() never wipes them, and leaves all DOM writes alive in PageWriter.
   */
  detachView(): void {
    for (const fn of this.#viewCleanups.splice(0)) fn()
    const prev = this.#attached
    this.#attached = undefined
    if (prev !== undefined) {
      const current = this.#scopes.get(prev)
      if (current) {
        const kept = new FloatStore()
        for (const v of current.store.all()) if (!isProxyId(v.id)) kept.add(v.changed ? v : { ...v, page: v.code })
        current.store = kept
        // Drop unchanged picked scopes so the ledger holds only active or modified scopes.
        if (current.scope !== DECLARED_SCOPE && !kept.changedCount()) this.#dropPickedScope(current.scope)
      }
    }
    this.#node?.remove()
    this.#node = undefined
    this.#root = undefined
  }

  /**
   * The latest change wins: when a picked scope changes `property` on elements that another narrower picked
   * scope also changed (for that property or its sides), clear the older narrower override on the page and in storage.
   */
  replaceOverlapping(scope: string, property: string, target?: string, setBy: SetBy = "person"): boolean {
    if (scope === DECLARED_SCOPE || !property) return false
    const found = findTargets(this.#doc, target ?? scope)
    if ("error" in found) return false
    const els = new Set(found.elements)
    const drop = (p: string | undefined) => Boolean(p && (p === property || SIDE.exec(p)?.[1] === property))
    let changed = false
    for (const other of [...this.#scopes.values()]) {
      if (other.scope === DECLARED_SCOPE || other.scope === scope) continue
      let touched = false
      for (const v of other.store.all()) {
        if (!v.changed || !drop(v.property)) continue
        const otherFound = findTargets(this.#doc, v.target ?? other.scope)
        const otherEls = "elements" in otherFound ? otherFound.elements : []
        // Only a scope covering every element of `other` replaces it: a single-element override sits on top of a
        // shared scope without deleting the shared scope for sibling elements.
        if (!otherEls.length || otherEls.length > els.size || !otherEls.every((el) => els.has(el))) continue
        other.store.set(v.id, v.code, setBy)
        this.#writer.write(bindingKey(other.scope, v.id), v.code)
        touched = true
      }
      if (touched) {
        changed = true
        this.#saveScope(other)
        if (!other.store.changedCount()) this.#dropPickedScope(other.scope)
      }
    }
    if (changed) {
      this.#revision++
      this.#writeNode()
    }
    return changed
  }

  /** Previews a value on the declared scope while a picked scope is active (live slider drag from a proxy row). */
  previewDeclaredValue(id: string, value: PlainValue, setBy: SetBy = "person"): boolean {
    const entry = this.#scopes.get(DECLARED_SCOPE)
    if (!entry || !entry.store.has(id)) return false
    let emitted: StoreChange | undefined
    const stop = entry.store.subscribe((c) => {
      emitted = c
    })
    try {
      entry.store.preview(id, value, setBy)
    } finally {
      stop()
    }
    this.#writeBinding(DECLARED_SCOPE, id, value)
    if (emitted) this.#options.onDeclaredChange?.(emitted)
    return Boolean(emitted)
  }

  /** Updates a value on the declared scope while a picked scope is active, notifying page subscribers and floatchange. */
  setDeclaredValue(id: string, value: PlainValue, setBy: SetBy = "person"): boolean {
    const entry = this.#scopes.get(DECLARED_SCOPE)
    if (!entry || !entry.store.has(id)) return false
    let emitted: StoreChange | undefined
    const stop = entry.store.subscribe((c) => {
      emitted = c
    })
    let moved = false
    try {
      moved = entry.store.set(id, value, setBy)
    } finally {
      stop()
    }
    this.#writeBinding(DECLARED_SCOPE, id, value)
    if (moved) {
      if (!this.#replaying && setBy === "person") this.#noteManualEdit(DECLARED_SCOPE, id)
      this.#revision++
      this.#saveScope(entry)
      this.#writeNode()
      if (emitted) this.#options.onDeclaredChange?.(emitted)
    }
    return moved
  }

  /** Previews a value on a promoted picked scope while another scope is active. */
  previewPickedValue(scope: string, id: string, value: PlainValue, setBy: SetBy = "person"): boolean {
    const entry = this.#scopes.get(scope)
    if (!entry || !entry.store.has(id)) return false
    const v = entry.store.get(id)
    entry.store.preview(id, value, setBy)
    this.#writer.write(bindingKey(scope, id), value)
    if (typeof value === "number" && SIDED_PROPS.has(id) && !v?.token) {
      for (const side of SIDE_NAMES) {
        const sid = `${id}-${side}`
        if (!entry.store.has(sid)) continue
        entry.store.preview(sid, value, setBy)
        this.#writer.write(bindingKey(scope, sid), value)
      }
    }
    return true
  }

  /** Commits a value on a promoted picked scope while another scope is active. */
  setPickedValue(scope: string, id: string, value: PlainValue, setBy: SetBy = "person"): boolean {
    const entry = this.#scopes.get(scope)
    if (!entry || !entry.store.has(id)) return false
    const v = entry.store.get(id)
    let moved = entry.store.set(id, value, setBy)
    this.#writer.write(bindingKey(scope, id), value)
    if (typeof value === "number" && SIDED_PROPS.has(id) && !v?.token) {
      for (const side of SIDE_NAMES) {
        const sid = `${id}-${side}`
        if (!entry.store.has(sid)) continue
        if (entry.store.set(sid, value, setBy)) moved = true
        this.#writer.write(bindingKey(scope, sid), value)
      }
    }
    if (moved) {
      if (!this.#replaying && setBy === "person") {
        this.#noteManualEdit(scope, id)
        if (typeof value === "number" && SIDED_PROPS.has(id) && !v?.token) {
          for (const side of SIDE_NAMES) {
            const sid = `${id}-${side}`
            if (entry.store.has(sid)) this.#noteManualEdit(scope, sid)
          }
        }
      }
      this.#revision++
      this.#saveScope(entry)
      this.#writeNode()
    }
    return moved
  }

  /** Resets one picked scope back to code, clears its storage, and drops it from the ledger. */
  resetScope(scope: string, setBy: SetBy = "person"): boolean {
    if (scope === DECLARED_SCOPE) return false
    const entry = this.#scopes.get(scope)
    if (!entry) return false
    let any = false
    for (const v of entry.store.all()) {
      if (!v.changed) continue
      entry.store.set(v.id, v.code, setBy)
      if (!this.#replaying && setBy === "person") this.#noteManualEdit(scope, v.id)
      this.#writeBinding(scope, v.id, v.code)
      any = true
    }
    writeStored(this.#storage, entry.storageKey, emptyStored())
    if (scope !== this.#active) this.#dropPickedScope(scope)
    if (any) {
      this.#revision++
      this.#writeNode()
    }
    return any
  }

  /** Drops a non-active picked scope when all of its values are back at code. */
  dropIfClean(scope: string): boolean {
    if (scope === DECLARED_SCOPE || scope === this.#active) return false
    const entry = this.#scopes.get(scope)
    if (!entry || scopeChangedCount(entry.store.all()) > 0) return false
    writeStored(this.#storage, entry.storageKey, emptyStored())
    this.#dropPickedScope(scope)
    this.#revision++
    this.#writeNode()
    return true
  }

  /**
   * Builds collapsed promoted groups for every modified picked scope (newest edited first), containing only the
   * controls that changed on that element.
   */
  promotedGroups(excludeScope?: string): Array<TopGroup & { scope: string }> {
    const entries = [...this.#scopes.values()]
      .filter((entry) => entry.scope !== DECLARED_SCOPE && entry.scope !== excludeScope && scopeChangedCount(entry.store.all()) > 0)
      .sort((a, b) => b.touchedAt - a.touchedAt)

    const out: Array<TopGroup & { scope: string }> = []
    for (const entry of entries) {
      const all = entry.store.all().filter((v) => !isProxyId(v.id))
      const byId = new Map(all.map((v) => [v.id, v]))
      const emittedSided = new Set<string>()
      const controls: Control[] = []
      for (const v of all) {
        if (!v.changed) continue
        const sideMatch = SIDE.exec(v.id)
        const base = sideMatch && SIDED_PROPS.has(sideMatch[1]!) ? sideMatch[1]! : SIDED_PROPS.has(v.id) ? v.id : undefined
        if (base) {
          if (emittedSided.has(base)) continue
          const baseRaw = entry.controls.get(base)
          if (baseRaw?.type === "slider" && baseRaw.sides?.length) {
            emittedSided.add(base)
            const allV = byId.get(base)
            const sides = baseRaw.sides.map((side) => {
              const sv = side.id ? byId.get(side.id) : undefined
              const val = sv && typeof sv.page === "number" ? sv.page : side.value
              const bounds = roomBounds(side.min, side.max, val)
              const sc: Record<string, unknown> = {
                ...side,
                ...bounds,
                id: pickedProxyId(entry.scope, side.id ?? ""),
                value: val,
              }
              delete sc.target
              delete sc.property
              return sc as unknown as typeof side
            })
            const allVal = allV && typeof allV.page === "number" ? allV.page : baseRaw.value
            const allBounds = roomBounds(baseRaw.min, baseRaw.max, allVal)
            const sideVals = sides.map((s) => s.value)
            const sidesMode =
              sides.length === 4 && sideVals.some((val) => val !== sideVals[0])
                ? sideVals[0] === sideVals[2] && sideVals[1] === sideVals[3]
                  ? "axes"
                  : "sides"
                : baseRaw.sidesMode
            const clone: Record<string, unknown> = {
              ...baseRaw,
              ...allBounds,
              ...(sidesMode ? { sidesMode } : {}),
              id: pickedProxyId(entry.scope, base),
              value: allVal,
              sides,
            }
            delete clone.target
            delete clone.property
            controls.push({
              type: "group",
              label: base === "padding" ? "Padding" : "Margin",
              open: true,
              controls: [clone as unknown as Control],
            })
            continue
          }
        }
        const raw = entry.controls.get(v.id) ?? entry.bound.get(v.id)?.control
        if (!raw) continue
        const clone: Record<string, unknown> = {
          ...raw,
          ...(raw.type === "slider" && typeof v.page === "number" ? roomBounds(raw.min, raw.max, v.page) : {}),
          id: pickedProxyId(entry.scope, v.id),
          label: promotedControlLabel(v.id, raw.label ?? v.label ?? v.id),
          value: v.page,
        }
        delete clone.target
        delete clone.property
        delete clone.sides
        delete clone.controls
        controls.push(clone as unknown as Control)
      }
      if (controls.length) {
        out.push({ label: entry.label, open: false, scope: entry.scope, controls })
      }
    }
    return out
  }

  /** Resets every scope other than the currently displayed one, notifying subscribers for any declared resets. */
  resetOtherScopes(setBy: SetBy = "person"): void {
    let any = false
    const declaredChanges: StoreChange[] = []
    for (const entry of [...this.#scopes.values()]) {
      if (entry.scope === this.#active) continue
      const stop = entry.scope === DECLARED_SCOPE ? entry.store.subscribe((c) => declaredChanges.push(c)) : undefined
      try {
        for (const v of entry.store.all()) {
          if (!v.changed) continue
          entry.store.set(v.id, v.code, setBy)
          if (!this.#replaying && setBy === "person") this.#noteManualEdit(entry.scope, v.id)
          this.#writeBinding(entry.scope, v.id, v.code)
          any = true
        }
      } finally {
        stop?.()
      }
      if (entry.scope === DECLARED_SCOPE) {
        this.#saveScope(entry)
      } else {
        writeStored(this.#storage, entry.storageKey, emptyStored())
        this.#dropPickedScope(entry.scope)
      }
    }
    if (any) {
      this.#revision++
      this.#writeNode()
      for (const change of declaredChanges) this.#options.onDeclaredChange?.(change)
    }
  }

  /** Unified FloatData record (`floatdata/1`): active scope's values plus all changed values from every other scope. */
  floatData(options: { atStart?: Record<string, PlainValue> } = {}): FloatData {
    const viewport = this.#win ? `${this.#win.innerWidth}×${this.#win.innerHeight}` : ""
    const rootFontSize = (typeof this.#win?.getComputedStyle === "function" && parseFloat(this.#win.getComputedStyle(this.#doc.documentElement).fontSize)) || 16
    const elementCounts = new Map<string, number | undefined>()
    const elements = (target: string) => {
      if (elementCounts.has(target)) return elementCounts.get(target)
      let count: number | undefined
      try {
        count = typeof this.#doc?.querySelectorAll === "function" ? this.#doc.querySelectorAll(target).length : undefined
      } catch {
        count = undefined
      }
      elementCounts.set(target, count)
      return count
    }

    const active = this.#scopes.get(this.#active)
    const items: Array<{ scope: string; mode: FloatMode | undefined; value: FloatValue }> = []
    if (active) {
      for (const v of active.store.all()) if (!isProxyId(v.id)) items.push({ scope: active.scope, mode: active.mode, value: v })
    }
    for (const entry of this.#scopes.values()) {
      if (entry.scope === this.#active) continue
      for (const v of entry.store.all()) {
        if (v.changed && !isProxyId(v.id)) items.push({ scope: entry.scope, mode: entry.mode, value: v })
      }
    }

    const exportId = buildIdExporter([
      ...items.map((x) => ({ scope: x.scope, id: x.value.id, ...(x.mode ? { mode: x.mode } : {}) })),
      ...this.#defaults.flatMap((d) => d.values.map((x) => ({ scope: x.scope, id: x.id }))),
    ])

    const values: FloatDataValue[] = items.map(({ scope, mode, value }) => {
      const id = exportId(scope, value.id, mode)
      // Only fall back to bare value.id when the exported id wasn't disambiguated, so declared atStart never leaks
      // onto a colliding picked scope.
      const atStart = options.atStart?.[id] ?? (scope === DECLARED_SCOPE || id === value.id ? options.atStart?.[value.id] : undefined)
      return floatDataValue(scope === DECLARED_SCOPE ? value : { ...value, id }, mode, atStart, rootFontSize, elements)
    })

    const setAsDefault: FloatDefault[] = this.#defaults.map((d) => ({
      time: d.time,
      scope: d.scope,
      values: d.values.map((x) => ({
        id: x.scope === DECLARED_SCOPE ? (x.mode ? `${x.id}@${x.mode}` : x.id) : exportId(x.scope, x.id),
        value: x.value,
      })),
      setBy: "person",
    }))

    let omitted = 0
    for (const entry of this.#scopes.values()) omitted += entry.omitted

    const record: FloatData = {
      schema: FLOATDATA_SCHEMA,
      id: this.name,
      revision: this.#revision,
      address: pageAddress(this.#win),
      viewport,
      values,
      setAsDefault,
      complete: omitted === 0,
    }
    if (omitted > 0) record.omitted = omitted
    return record
  }

  copyText(): string {
    return copyValuesText(this.floatData())
  }

  /** One press of Set as default: records every changed value across all scopes in the ledger. */
  setAsDefault(at: Date): FloatDefault {
    const entries: StoredDefaultItem[] = []
    const touchedScopes = new Set<string>()
    for (const entry of this.#scopes.values()) {
      const modeName = entry.mode?.many ? entry.mode.name : undefined
      for (const v of entry.store.all()) {
        if (!v.changed || isProxyId(v.id)) continue
        entries.push({ scope: entry.scope, id: v.id, ...(modeName ? { mode: modeName } : {}), value: v.page })
        touchedScopes.add(entry.scope)
      }
    }
    const active = this.#scopes.get(this.#active)
    const declared = this.#scopes.get(DECLARED_SCOPE)
    const labelOwner = touchedScopes.size === 1 && active && touchedScopes.has(active.scope) ? active : touchedScopes.size === 0 && active ? active : (declared ?? active)
    const scopeLabel = scopeWords(labelOwner?.panel ?? this.name, labelOwner?.mode)
    this.#defaults.push({ time: localTime(at), scope: scopeLabel, values: entries, setBy: "person" })
    this.#revision++
    if (declared) this.#saveScope(declared)
    const record = this.floatData()
    this.#writeNode(record)
    const exported = record.setAsDefault.at(-1)!
    this.#root?.dispatchEvent(new CustomEvent("floatdefault", { detail: structuredClone(exported), bubbles: true }))
    this.#options.onSetAsDefault?.(structuredClone(exported))
    return exported
  }

  /** Takes back the last Set as default from FloatData and storage. */
  undoDefault(): FloatDefault | undefined {
    if (!this.#defaults.length) return undefined
    const exported = this.floatData().setAsDefault.at(-1)
    const popped = this.#defaults.pop()
    if (!popped || !exported) return undefined
    this.#revision++
    const declared = this.#scopes.get(DECLARED_SCOPE)
    if (declared) this.#saveScope(declared)
    this.#writeNode()
    this.#root?.dispatchEvent(new CustomEvent("floatdefaultundo", { detail: structuredClone(exported), bubbles: true }))
    this.#options.onUndoDefault?.(structuredClone(exported))
    return exported
  }

  /** Takes the whole ledger down: every bound element across every scope gets its own style back. */
  destroy(): void {
    this.detachView()
    this.#unwatch?.()
    this.#unwatch = undefined
    this.#hidden.clear()
    this.#hideAll = false
    this.#writer.restoreAll()
    this.#scopes.clear()
  }

  #effectiveValue(scope: string, v: FloatValue): PlainValue {
    return v.changed && (this.#hideAll || this.#hidden.has(bindingKey(scope, v.id))) ? v.code : v.page
  }

  #scopeKey(scope: string): string {
    return valuesKey(scope ? `${this.name} ${scope}` : this.name, pageAddress(this.#win))
  }

  #ensureScope(scope: string, declaration: Declaration): ScopeEntry {
    const existing = this.#scopes.get(scope)
    if (existing) {
      if (declaration.panel) existing.panel = declaration.panel
      if (declaration.picked) existing.label = declaration.picked
      return existing
    }
    const entry: ScopeEntry = {
      scope,
      panel: declaration.panel ?? this.name,
      label: declaration.picked ?? declaration.panel ?? scope,
      touchedAt: ++this.#touchSeq,
      storageKey: this.#scopeKey(scope),
      mode: scope === DECLARED_SCOPE ? currentMode(declaration, this.#win) : undefined,
      store: new FloatStore(),
      stored: emptyStored(),
      bound: new Map(),
      controls: new Map(),
      omitted: 0,
      initialized: false,
    }
    this.#scopes.set(scope, entry)
    return entry
  }

  #unbindKey(key: string): void {
    this.#hidden.delete(key)
    this.#writer.unbind(key)
    for (const sub of borderLonghandKeys(key)) {
      this.#hidden.delete(sub)
      this.#writer.unbind(sub)
    }
  }

  #writeBinding(scope: string, id: string, value: PlainValue, keepOrder = false): void {
    const key = bindingKey(scope, id)
    const entry = this.#scopes.get(scope)
    if (isBorderComposite(entry?.bound.get(id)?.control)) {
      const lh = borderLonghands(String(value))
      const [bwKey, bsKey, bcKey] = borderLonghandKeys(key)
      this.#writer.write(bwKey, lh.width, keepOrder)
      this.#writer.write(bsKey, lh.style, keepOrder)
      this.#writer.write(bcKey, lh.color, keepOrder)
      return
    }
    this.#writer.write(key, value, keepOrder)
  }

  #dropPickedScope(scope: string): void {
    const entry = this.#scopes.get(scope)
    if (!entry || scope === DECLARED_SCOPE) return
    for (const id of entry.bound.keys()) {
      this.#unbindKey(bindingKey(scope, id))
    }
    this.#scopes.delete(scope)
  }

  #bindControl(
    c: Control,
    resolveTargets: (selector: string) => ReturnType<typeof findTargets> = (selector) => findTargets(this.#doc, selector),
  ): { binding: Binding } | { error: string; waiting?: boolean } | undefined {
    const property = (c.property ?? "").trim()
    const reads = readsFromPage(c)
    let result: { binding: Binding } | { error: string; waiting?: boolean } | undefined
    const found = resolveTargets(c.target ?? "")
    if ("error" in found) result = { error: found.error, ...(found.missing ? { waiting: true } : {}) }
    else if (isShorthandPart(property)) {
      result = reads ? { error: `FloatPrompt can't read one part of ${property.split(/[\s(]/)[0]} from the page. Give its value in the declaration.` } : undefined
    } else if (!knownProperty(this.#win, property)) result = { error: `This browser doesn't know the CSS property "${property}".` }
    else {
      if (reads) {
        const first = found.elements[0]
        // Read under all active FloatPrompt writes so edits in other scopes or on :root never look like code.
        const read = first ? this.#writer.withoutAll(() => readCode(c, first)) : { error: "Nothing to read." }
        if ("error" in read) result = read
        else (c as { value?: PlainValue }).value = read.value
      }
      const snaps = c.type === "slider" || c.type === "color" ? c.snaps : undefined
      if (!result) result = { binding: { elements: [...found.elements], property, ...(c.unit ? { unit: c.unit } : {}), ...(snaps?.length ? { snaps } : {}), ...(c.via ? { via: c.via } : {}), code: "" } }
    }
    if (result && "error" in result) {
      if (reads) (c as { value?: PlainValue }).value = fallback(c)
      if (!c.reason) c.reason = result.error
    }
    return result
  }

  #onScopeCommit(scope: string): void {
    const entry = this.#scopes.get(scope)
    if (!entry) return
    if (scope !== DECLARED_SCOPE) entry.touchedAt = ++this.#touchSeq
    this.#revision++
    this.#saveScope(entry)
    this.#writeNode()
  }

  #serializeDefaults(): FloatDefault[] {
    return this.#defaults.map((d) => ({
      time: d.time,
      scope: d.scope,
      values: d.values.map((x) => ({ id: serializeDefaultItem(x), value: x.value })),
      setBy: "person",
    }))
  }

  #pruneDefaults(list: StoredDefault[], declaredCodes?: Map<string, PlainValue>): StoredDefault[] {
    const declared = this.#scopes.get(DECLARED_SCOPE)
    const curMode = declared?.mode?.many ? declared.mode.name : undefined
    const out: StoredDefault[] = []
    for (const d of list) {
      // Preserve an explicitly empty Set as default press, and prune individual entries whose code now equals them.
      if (!d.values.length) {
        out.push(d)
        continue
      }
      const values = d.values.filter((x) => {
        if (x.scope === DECLARED_SCOPE) {
          // Leave other modes' defaults alone: only the active mode's code is known right now.
          if (x.mode !== curMode) return true
          const qid = curMode ? `${x.id}@${curMode}` : x.id
          const code = declaredCodes ? declaredCodes.get(qid) : declared?.store.get(x.id)?.code
          return code === undefined ? false : !sameValue(code, x.value)
        }
        const entry = this.#scopes.get(x.scope)
        const code = entry?.store.get(x.id)?.code
        return code === undefined ? false : !sameValue(code, x.value)
      })
      if (values.length) out.push({ ...d, values })
    }
    return out
  }

  #saveScope(entry: ScopeEntry): void {
    const values: StoredValues["values"] = {}
    for (const [qid, item] of Object.entries(entry.stored.values)) if (!ownsId(entry.mode, qid)) values[qid] = item
    for (const v of entry.store.all()) if (v.changed && !isProxyId(v.id)) values[floatDataId(v.id, entry.mode)] = { value: v.page, setBy: v.setBy ?? "person" }
    entry.stored = { v: 1, values, setAsDefault: entry.scope === DECLARED_SCOPE ? this.#serializeDefaults() : [] }
    writeStored(this.#storage, entry.storageKey, entry.stored)
  }

  #hasExportableData(): boolean {
    if (this.#defaults.length > 0) return true
    for (const entry of this.#scopes.values()) {
      if (entry.store.changedCount() > 0) return true
    }
    if (this.#options.hasComments?.()) return true
    try {
      if (typeof this.#doc.querySelector === "function" && this.#doc.querySelector('[data-floatprompt="comments"] .floatprompt-comment-pin')) {
        return true
      }
    } catch {
      // Minimal document mock without querySelector.
    }
    return false
  }

  #writeNode(precomputed?: FloatData): void {
    if (!this.#hasExportableData()) {
      if (this.#node) {
        this.#node.remove()
        this.#node = undefined
      }
      return
    }
    const record = precomputed ?? this.floatData()
    if (!this.#node && this.#root) {
      const node = this.#doc.createElement("script")
      node.type = "application/json"
      node.dataset.floatdata = "1"
      node.dataset.floatowner = this.name
      this.#root.append(node)
      this.#node = node
    }
    if (this.#node) this.#node.textContent = nodeText(record)
  }

  #ensureWatcher(): void {
    if (this.#unwatch) return
    let hasBound = false
    for (const entry of this.#scopes.values()) if (entry.bound.size) hasBound = true
    if (!hasBound) return
    this.#unwatch = watchPage(
      this.#doc,
      (el) => Boolean(el.closest(OWN)),
      (change) => this.#pageMoved(change),
    )
  }

  #pageMoved(change: PageChange): void {
    if ((this.#win?.location?.pathname ?? "") !== this.#route) {
      this.#options.onRouteChange?.()
      return
    }
    let moved = false
    const touched: ScopeEntry[] = []
    for (const entry of this.#scopes.values()) {
      let scopeMoved = false
      for (const [id, b] of entry.bound) {
        if (!entry.store.has(id)) continue
        const key = bindingKey(entry.scope, id)
        if (b.waiting) {
          if (change.elements) scopeMoved = this.#attachLate(entry, id, b) || scopeMoved
          continue
        }
        if (isBorderComposite(b.control)) {
          const [bwKey, bsKey, bcKey] = borderLonghandKeys(key)
          if (!this.#writer.has(bwKey)) continue
          if (change.elements) {
            const found = findTargets(this.#doc, b.control.target ?? "")
            const now = "elements" in found ? found.elements : []
            const was = this.#writer.elements(bwKey)
            if (now.length !== was.length || now.some((el, i) => el !== was[i])) {
              const lh = borderLonghands(String(entry.store.get(id)?.page ?? ""))
              this.#writer.retarget(bwKey, now, lh.width)
              this.#writer.retarget(bsKey, now, lh.style)
              this.#writer.retarget(bcKey, now, lh.color)
            }
          }
          continue
        }
        if (!this.#writer.has(key)) continue
        let reread = change.styles
        if (change.elements) {
          const found = findTargets(this.#doc, b.control.target ?? "")
          const now = "elements" in found ? found.elements : []
          const was = this.#writer.elements(key)
          if (now.length !== was.length || now.some((el, i) => el !== was[i])) {
            this.#writer.retarget(key, now, entry.store.get(id)?.page ?? "")
            reread ||= now.some((el) => !was.includes(el))
          }
        }
        if (reread && b.reads) scopeMoved = this.#reread(entry, id, b) || scopeMoved
      }
      if (scopeMoved) {
        moved = true
        touched.push(entry)
      }
    }
    if (!moved) return
    this.#defaults = this.#pruneDefaults(this.#defaults)
    this.#revision++
    for (const entry of touched) this.#saveScope(entry)
    const declared = this.#scopes.get(DECLARED_SCOPE)
    if (declared && !touched.includes(declared)) this.#saveScope(declared)
    this.#writeNode()
  }

  #attachLate(entry: ScopeEntry, id: string, b: Bound): boolean {
    const found = findTargets(this.#doc, b.control.target ?? "")
    if ("error" in found) return false
    const c = { ...b.control, reason: undefined } as Control
    if (b.reads) delete (c as { value?: PlainValue }).value
    const result = this.#bindControl(c)
    if (result && "error" in result) {
      b.waiting = false
      return entry.store.recode(id, entry.store.get(id)?.code ?? "", result.error)
    }
    b.waiting = false
    const code = codeValue(c) ?? entry.store.get(id)?.code ?? ""
    const key = bindingKey(entry.scope, id)
    if (result) {
      result.binding.code = code
      if (isBorderComposite(c)) {
        const lh = borderLonghands(String(code))
        const [bwKey, bsKey, bcKey] = borderLonghandKeys(key)
        this.#writer.bind(bwKey, { elements: result.binding.elements, property: "border-width", code: lh.width })
        this.#writer.bind(bsKey, { elements: result.binding.elements, property: "border-style", code: lh.style })
        this.#writer.bind(bcKey, { elements: result.binding.elements, property: "border-color", code: lh.color })
      } else {
        this.#writer.bind(key, result.binding)
      }
    }
    entry.store.recode(id, code)
    this.#writeBinding(entry.scope, id, entry.store.get(id)?.page ?? code)
    return true
  }

  /** Re-reads untouched bound controls in `scope` from the live DOM after a bound declared CSS/token control changes. */
  refreshScope(scope: string, declaredId?: string): void {
    if (declaredId !== undefined) {
      const declaredBound = this.#scopes.get(DECLARED_SCOPE)?.bound.get(declaredId)
      const prop = declaredBound?.control.property
      if (!prop || prop === TEXT_PROPERTY) return
    }
    const entry = this.#scopes.get(scope)
    if (!entry) return
    const targetCache = new Map<string, HTMLElement | undefined>()
    for (const [id, b] of entry.bound) {
      const v = entry.store.get(id)
      if (!v || v.changed || isProxyId(id)) continue
      const target = b.control.target ?? ""
      let first: HTMLElement | undefined
      if (targetCache.has(target)) {
        first = targetCache.get(target)
      } else {
        const found = findTargets(this.#doc, target)
        first = "elements" in found ? found.elements[0] : undefined
        targetCache.set(target, first)
      }
      if (!first) continue
      const read = readCode(b.control, first)
      if ("error" in read || sameValue(read.value, v.page) || typeof read.value !== typeof v.code) continue
      entry.store.syncDisplay(id, read.value)
    }
  }

  #reread(entry: ScopeEntry, id: string, b: Bound): boolean {
    const before = entry.store.get(id)
    if (!before) return false
    const key = bindingKey(entry.scope, id)
    const read = this.#writer.readOwn(key, (el) => readCode(b.control, el))
    if (!read || "error" in read || sameValue(read.value, before.code) || typeof read.value !== typeof before.code) return false
    this.#writer.setCode(key, read.value)
    return entry.store.recode(id, read.value)
  }
}
