// A panel that draws nothing: what floatPrompt() returns without `?float` (gate.ts) and in a production build
// (production.ts). It touches no page and keeps nothing, but its values are the declaration's code values, and
// setValue and subscribe work on them, so the page's code runs the same with the panel off as with it open and
// unchanged.

import { declarationValues } from "./code-values.ts"
import { FLOATDATA_SCHEMA } from "./floatdata.ts"
import type { FloatPromptController } from "./index.ts"
import type { StoreChange, StoreListener } from "./store.ts"
import type { PlainValue } from "./types.ts"

export function inertPanel(name: string, declaration: unknown): FloatPromptController {
  const code = declarationValues(declaration)
  let values: Record<string, PlainValue> = { ...code }
  const listeners = new Set<StoreListener>()
  let revision = 0
  const setValue = (id: string, value: PlainValue): boolean => {
    const previous = values[id]
    if (previous === undefined || typeof value !== typeof previous) return false
    if (previous === value) return true
    values = { ...values, [id]: value }
    revision++
    const change: StoreChange = { id, value, previous, setBy: "person", committed: true, revision }
    for (const listener of [...listeners]) listener(change)
    return true
  }
  return {
    name,
    drawn: false,
    get values() {
      return { ...values }
    },
    records: [],
    problems: [],
    element: undefined,
    launcher: undefined,
    store: undefined,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setValue,
    setValues: (next) => {
      for (const [id, value] of Object.entries(next)) setValue(id, value)
    },
    resetValues: () => {
      for (const [id, value] of Object.entries(code)) setValue(id, value)
    },
    setOpen: () => {},
    open: false,
    corner: undefined,
    setCorner: () => false,
    setStatus: () => {},
    floatData: () => ({ schema: FLOATDATA_SCHEMA, id: name, revision: 0, address: "", viewport: "", values: [], setAsDefault: [], complete: true }),
    storageKey: "",
    destroy: () => listeners.clear(),
  }
}
