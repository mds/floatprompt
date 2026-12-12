// A declaration's code values, with nothing drawn and nothing else imported: what a panel that doesn't draw (no
// `?float`, or a production build) hands back, so the page's code reads the same values it would with the panel open.
// The ids match the store's: a key in a controls object, or a control's id or its label as a slug in a list.

import { padCodeValue } from "./pad.ts"
import { springCodeValue } from "./spring.ts"
import type { Control, PlainValue, SpringControl } from "./types.ts"

/** What an option sets: its value, or its label when it has none (a heading sets nothing). */
export const optionValue = (o: string | { label?: string; value?: string; heading?: string }): string | undefined =>
  typeof o === "string" ? o : "heading" in o && o.heading !== undefined ? undefined : (o.value ?? o.label)

/** What people read for an option: its label, or the option itself when it's only words. */
export const optionLabel = (o: string | { label?: string; heading?: string }): string => (typeof o === "string" ? o : (o.label ?? o.heading ?? ""))

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

const DIMENSION = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i

const isPadShortForm = (v: Record<string, unknown>): v is { x: number; y: number } => {
  const keys = Object.keys(v)
  return (
    keys.length === 2 &&
    typeof v.x === "number" &&
    Number.isFinite(v.x) &&
    typeof v.y === "number" &&
    Number.isFinite(v.y)
  )
}

/** An id from a label, for a control written without one: "Corner radius" is "corner-radius". */
export const slug = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-") || "value"

/** A control's code value, as the store keeps it. */
export function codeValue(c: Control): PlainValue | undefined {
  switch (c.type) {
    case "slider":
    case "number":
    case "playback":
    case "switch":
    case "switchgroup":
    case "tabs":
    case "choice":
    case "select":
    case "text":
    case "textarea":
    case "gradient":
    case "shadows":
    case "border":
    case "token":
      return c.value
    case "color":
      return c.value
    case "image":
      return typeof c.value === "number" ? (c.images[c.value] ?? c.images[0] ?? "") : (c.value ?? c.images[0] ?? "")
    case "pad":
      return padCodeValue(c)
    case "spring":
      return springCodeValue(c)
    default: {
      const raw = c as unknown as Record<string, unknown>
      if (raw.type === "easing") {
        return springCodeValue({
          ...raw,
          type: "spring",
          mode: (raw.mode as SpringControl["mode"]) ?? "cubic",
        } as SpringControl)
      }
      return undefined
    }
  }
}

/** Extracts the base value from a short form: `[24, 0, 64]` is 24, `"24px"` is 24, and a bare primitive is itself. */
function shortFormValue(v: unknown): PlainValue | undefined {
  if (Array.isArray(v)) return typeof v[0] === "number" ? v[0] : undefined
  if (typeof v === "number" || typeof v === "boolean") return v
  if (typeof v === "string") {
    const dim = DIMENSION.exec(v.trim())
    if (dim?.[1]) {
      const n = Number(dim[1])
      if (Number.isFinite(n)) return n
    }
    return v
  }
  return undefined
}

/**
 * Every value a declaration gives, keyed by id, as the code has it. A value the page would supply (a bound control
 * with no value) isn't known without the page, so it's left out. Short forms and DialKit-style folders count.
 */
export function declarationValues(declaration: unknown): Record<string, PlainValue> {
  const out: Record<string, PlainValue> = {}
  const put = (id: string | undefined, value: PlainValue | undefined) => {
    if (id && value !== undefined && !(id in out)) out[id] = value
  }
  const one = (c: unknown, key: string | undefined) => {
    if (!isPlainObject(c)) return put(key, shortFormValue(c))
    if (typeof c.type !== "string") {
      if (isPadShortForm(c)) {
        put(key, { x: c.x, y: c.y })
        return
      }
      // A plain object with no type is a folder of its keys (DialKit's shape); `_collapsed` is how it starts.
      for (const [k, v] of Object.entries(c)) if (k !== "_collapsed") one(v, k)
      return
    }
    const control = c as unknown as Control
    // The Spacing grips switch is the panel's own state, never a value.
    if (control.type === "switch" && control.label === "Spacing grips") return
    const id = control.id ?? key ?? (control.label ? slug(control.label) : undefined)
    if (control.type === "group" || control.type === "switchgroup") {
      if (control.type === "switchgroup") put(id, control.value)
      set(control.controls)
      return
    }
    if (control.type === "color" && (control.follows || control.expr)) return
    put(id, codeValue(control))
    if (control.type === "slider" && Array.isArray(control.sides)) {
      for (const side of control.sides) one(side, undefined)
    }
  }
  const set = (controls: unknown) => {
    if (Array.isArray(controls)) for (const c of controls) one(c, undefined)
    else if (isPlainObject(controls)) for (const [key, c] of Object.entries(controls)) one(c, key)
  }
  if (!isPlainObject(declaration)) return out
  set(declaration.top)
  set(declaration.controls)
  if (Array.isArray(declaration.groups)) for (const g of declaration.groups) if (isPlainObject(g)) set(g.controls)
  set(declaration.rows)
  return out
}
