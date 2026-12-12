// Persistence across page reloads: stores FloatValues and Set as default records per page in localStorage.
// Only values are stored here; panel layout state (corner, open/closed, groups) has separate keys.
//
// What comes back from storage is page data like any other: checked for its shape and read as values, never run.
// Storage that's off, full or throwing is fine: FloatPrompt works without it.

import type { FloatDefault } from "./floatdata.ts"
import { isPadValue } from "./pad.ts"
import { isSpringValue } from "./spring.ts"
import type { SetBy } from "./store.ts"
import type { PlainValue } from "./types.ts"

/** The part of Web Storage this needs, so a test can hand in its own. */
export type ValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

/** What's kept for one panel on one page. Values are keyed by their FloatData id (`radius`, or `radius@phone`). */
export interface StoredValues {
  v: 1
  values: Record<string, { value: PlainValue; setBy: SetBy }>
  setAsDefault: FloatDefault[]
}

/** The key's start. The whole key is `floatprompt:values:<panel name>:<origin><path>`. */
export const VALUES_KEY_PREFIX = "floatprompt:values:"

/** The key for one panel on one page: its name, and the page's address as origin and path (no query, no hash). */
export const valuesKey = (name: string, address: string): string => `${VALUES_KEY_PREFIX}${name}:${address.split(/[?#]/)[0] ?? ""}`

export const emptyStored = (): StoredValues => ({ v: 1, values: {}, setAsDefault: [] })

const isPlain = (v: unknown): v is PlainValue =>
  typeof v === "number" ? Number.isFinite(v) : typeof v === "string" || typeof v === "boolean" || isPadValue(v) || isSpringValue(v)
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

/** Reads a stored record's text, keeping only entries of the right shape. Anything else reads as nothing stored. */
export function parseStored(text: string | null | undefined): StoredValues {
  const out = emptyStored()
  if (!text) return out
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return out
  }
  if (!isObject(data) || data.v !== 1) return out
  if (isObject(data.values)) {
    for (const [id, entry] of Object.entries(data.values)) {
      if (!isObject(entry) || !isPlain(entry.value)) continue
      out.values[id] = { value: entry.value, setBy: entry.setBy === "agent" ? "agent" : "person" }
    }
  }
  if (Array.isArray(data.setAsDefault)) {
    for (const d of data.setAsDefault) {
      if (!isObject(d) || typeof d.time !== "string" || typeof d.scope !== "string" || !Array.isArray(d.values)) continue
      const values = d.values.filter((x): x is { id: string; value: PlainValue } => isObject(x) && typeof x.id === "string" && isPlain(x.value))
      out.setAsDefault.push({ time: d.time, scope: d.scope, values: values.map((x) => ({ id: x.id, value: x.value })), setBy: "person" })
    }
  }
  return out
}

/** The stored record for a key, or an empty one when there's none or storage is off. */
export function readStored(storage: ValueStorage | undefined, key: string): StoredValues {
  try {
    return parseStored(storage?.getItem(key))
  } catch {
    return emptyStored()
  }
}

/** Keeps the record, or removes the key once it holds nothing. False when storage is off or full. */
export function writeStored(storage: ValueStorage | undefined, key: string, stored: StoredValues): boolean {
  if (!storage) return false
  try {
    if (!Object.keys(stored.values).length && !stored.setAsDefault.length) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify(stored))
    return true
  } catch {
    return false
  }
}

/** The page's own storage, or nothing when the browser turns it off (reading localStorage can throw). */
export function pageStorage(win: Window | null | undefined): ValueStorage | undefined {
  try {
    return win?.localStorage ?? undefined
  } catch {
    return undefined
  }
}
