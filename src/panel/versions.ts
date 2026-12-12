// Built-in panel Versions (named value snapshots persisted per panel per page in localStorage).
// Version 1 (and any declared presets) stay locked as baselines; user-saved versions update live as you tweak,
// can be renamed by double-clicking, and can be deleted cleanly without remounting the panel.

import { isPadValue } from "./pad.ts"
import type { ValueStorage } from "./persist.ts"
import { isSpringValue } from "./spring.ts"
import type { PlainValue } from "./types.ts"

export interface VersionEntry {
  id: string
  name: string
  values: Record<string, PlainValue>
  /** Baseline version (code defaults or declared preset): preserved cleanly when switching back and cannot be deleted. */
  locked?: boolean
  /** Original code/preset label for a locked baseline, used to persist custom renames cleanly. */
  defaultName?: string
}

export interface VersionsBook {
  v: 1
  activeId: string
  items: VersionEntry[]
}

export const VERSIONS_KEY_PREFIX = "floatprompt:versions:"

export const versionsKey = (panelName: string, address: string): string =>
  `${VERSIONS_KEY_PREFIX}${panelName}:${address.split(/[?#]/)[0] ?? ""}`

const isPlain = (v: unknown): v is PlainValue =>
  typeof v === "number" ? Number.isFinite(v) : typeof v === "string" || typeof v === "boolean" || isPadValue(v) || isSpringValue(v)

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

const cloneValue = (v: PlainValue): PlainValue => (typeof v === "object" && v !== null ? (JSON.parse(JSON.stringify(v)) as PlainValue) : v)

export function cloneValues(values: Record<string, PlainValue>): Record<string, PlainValue> {
  const out: Record<string, PlainValue> = {}
  for (const [k, v] of Object.entries(values)) {
    if (isPlain(v)) out[k] = cloneValue(v)
  }
  return out
}

/** Parses persisted user versions and baseline renames from JSON text, discarding anything malformed. */
export function parseVersions(
  text: string | null | undefined,
): { activeId: string; userItems: VersionEntry[]; names: Record<string, string> } | null {
  if (!text) return null
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObject(data) || data.v !== 1 || !Array.isArray(data.items)) return null
  const userItems: VersionEntry[] = []
  const seen = new Set<string>()
  for (const raw of data.items) {
    if (!isObject(raw) || typeof raw.id !== "string" || !raw.id || typeof raw.name !== "string" || !raw.name.trim()) continue
    if (raw.locked === true || seen.has(raw.id)) continue
    const vals: Record<string, PlainValue> = {}
    if (isObject(raw.values)) {
      for (const [k, v] of Object.entries(raw.values)) {
        if (isPlain(v)) vals[k] = cloneValue(v)
      }
    }
    seen.add(raw.id)
    userItems.push({ id: raw.id, name: raw.name.trim(), values: vals })
  }
  const names: Record<string, string> = {}
  if (isObject(data.names)) {
    for (const [id, rawName] of Object.entries(data.names)) {
      if (typeof rawName === "string" && rawName.trim()) names[id] = rawName.trim()
    }
  }
  return { activeId: typeof data.activeId === "string" ? data.activeId : "", userItems, names }
}

/** Builds the live versions book by combining fresh code baselines/presets with persisted user versions. */
export function buildVersionsBook(
  defaults: Record<string, PlainValue>,
  presets: Record<string, Record<string, PlainValue>> | undefined,
  storage: ValueStorage | undefined,
  key: string,
): VersionsBook {
  const baselines: VersionEntry[] = []
  const presetEntries = presets ? Object.entries(presets) : []
  if (presetEntries.length > 0) {
    baselines.push({ id: "baseline:default", name: "Default", defaultName: "Default", values: cloneValues(defaults), locked: true })
    for (const [name, vals] of presetEntries) {
      baselines.push({
        id: `preset:${name}`,
        name,
        defaultName: name,
        values: { ...cloneValues(defaults), ...cloneValues(vals) },
        locked: true,
      })
    }
  } else {
    baselines.push({ id: "baseline:v1", name: "Version 1", defaultName: "Version 1", values: cloneValues(defaults), locked: true })
  }

  let stored: { activeId: string; userItems: VersionEntry[]; names: Record<string, string> } | null = null
  try {
    stored = parseVersions(storage?.getItem(key))
  } catch {
    stored = null
  }
  if (stored?.names) {
    for (const entry of baselines) {
      const custom = stored.names[entry.id]
      if (custom) entry.name = custom
    }
  }
  const items = [...baselines, ...(stored?.userItems ?? [])]
  const activeValid = stored?.activeId && items.some((it) => it.id === stored.activeId)
  return {
    v: 1,
    activeId: activeValid ? stored!.activeId : baselines[0]!.id,
    items,
  }
}

export function writeVersionsBook(storage: ValueStorage | undefined, key: string, book: VersionsBook): boolean {
  if (!storage) return false
  const userItems = book.items.filter((it) => !it.locked)
  const names: Record<string, string> = {}
  for (const it of book.items) {
    if (it.locked && it.defaultName && it.name !== it.defaultName) names[it.id] = it.name
  }
  const hasNames = Object.keys(names).length > 0
  try {
    if (!userItems.length && !hasNames && book.activeId === book.items[0]?.id) {
      storage.removeItem(key)
    } else {
      storage.setItem(key, JSON.stringify({ v: 1, activeId: book.activeId, items: userItems, ...(hasNames ? { names } : {}) }))
    }
    return true
  } catch {
    return false
  }
}

/** Picks the next clean version name (Version 2, Version 3, ...) not already taken. */
export function nextVersionName(items: readonly VersionEntry[]): string {
  const used = new Set(items.map((it) => it.name.toLowerCase()))
  let n = Math.max(2, items.length + 1)
  while (used.has(`version ${n}`)) n++
  return `Version ${n}`
}

export function addVersion(book: VersionsBook, snapshot: Record<string, PlainValue>, customName?: string): VersionEntry {
  const name = (customName ?? "").trim() || nextVersionName(book.items)
  const id = `v:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  const entry: VersionEntry = { id, name, values: cloneValues(snapshot) }
  book.items.push(entry)
  book.activeId = id
  return entry
}

export function renameVersion(book: VersionsBook, id: string, nextName: string): boolean {
  const entry = book.items.find((it) => it.id === id)
  const clean = nextName.trim()
  if (!entry || !clean) return false
  entry.name = clean
  return true
}

export function removeVersion(book: VersionsBook, id: string): boolean {
  const idx = book.items.findIndex((it) => it.id === id)
  if (idx < 0 || book.items[idx]!.locked) return false
  book.items.splice(idx, 1)
  if (book.activeId === id) {
    book.activeId = book.items[Math.max(0, idx - 1)]?.id ?? book.items[0]?.id ?? ""
  }
  return true
}

export function updateActiveVersion(book: VersionsBook, snapshot: Record<string, PlainValue>): boolean {
  const active = book.items.find((it) => it.id === book.activeId)
  if (!active || active.locked) return false
  active.values = cloneValues(snapshot)
  return true
}
