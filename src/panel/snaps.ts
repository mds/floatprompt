// The project's values a control settles on (types.ts, Snap): a length's steps and tokens, a color's palette tokens.

import type { PlainValue, Snap } from "./types.ts"

/** The snap a value sits on, if any: a number within rounding, a color by its hex in any case. */
export function snapAt(snaps: readonly Snap[] | undefined, value: PlainValue): Snap | undefined {
  if (!snaps) return undefined
  if (typeof value === "number") return snaps.find((s) => typeof s.value === "number" && Math.abs(s.value - value) < 1e-6)
  if (typeof value === "string") return snaps.find((s) => typeof s.value === "string" && s.value.toUpperCase() === value.toUpperCase())
  return undefined
}
