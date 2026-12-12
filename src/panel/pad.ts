// Pure 2D Pad value & axis helpers (zero DOM / UI SDK imports so production.ts stays tiny).

import type { PadAxis, PadAxisTuple, PadControl, PadValue } from "./types.ts"

export interface ResolvedAxis {
  value: number
  min: number
  max: number
  step: number
  unit: string
  label: string
}

export interface ResolvedPad {
  x: ResolvedAxis
  y: ResolvedAxis
  invertY: boolean
}

/** Whether a value is a finite `{ x, y }` pair. */
export function isPadValue(v: unknown): v is PadValue {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return typeof o.x === "number" && Number.isFinite(o.x) && typeof o.y === "number" && Number.isFinite(o.y)
}

function resolveAxis(
  spec: PadAxis | PadAxisTuple | undefined,
  fallbackValue: number | undefined,
  shared: { min?: number; max?: number; step?: number; unit?: string },
  label: string,
): ResolvedAxis {
  if (Array.isArray(spec)) {
    const [val, min, max, step] = spec
    return {
      value: fallbackValue ?? val,
      min,
      max,
      step: step ?? shared.step ?? 1,
      unit: shared.unit ?? "",
      label,
    }
  }
  const min = spec?.min ?? shared.min ?? 0
  const max = spec?.max ?? shared.max ?? 100
  const step = spec?.step ?? shared.step ?? 1
  const value = fallbackValue ?? spec?.value ?? min
  return {
    value,
    min,
    max,
    step,
    unit: spec?.unit ?? shared.unit ?? "",
    label: spec?.label ?? label,
  }
}

/** Resolves a PadControl's X and Y axis bounds, steps, units, labels, and starting values. */
export function padAxes(c: PadControl): ResolvedPad {
  const shared = { min: c.min, max: c.max, step: c.step, unit: c.unit }
  return {
    x: resolveAxis(c.x, c.value?.x, shared, c.labels?.x ?? "X"),
    y: resolveAxis(c.y, c.value?.y, shared, c.labels?.y ?? "Y"),
    invertY: c.invertY === true,
  }
}

/** Extracts the initial `{ x, y }` value of a PadControl. */
export function padCodeValue(c: PadControl): PadValue {
  const axes = padAxes(c)
  return { x: axes.x.value, y: axes.y.value }
}

/** Clamps and snaps a raw axis number to its `[min, max]` range and `step`. */
export function snapAxis(raw: number, min: number, max: number, step: number): number {
  const lo = Math.min(min, max)
  const hi = Math.max(min, max)
  const clamped = Math.min(hi, Math.max(lo, raw))
  if (!(step > 0)) return Number(clamped.toFixed(6))
  const snapped = min + Math.round((clamped - min) / step) * step
  return Number(Math.min(hi, Math.max(lo, snapped)).toFixed(6))
}

/** Converts an axis value to a `0..100` percentage along its range. */
export function axisPercent(value: number, min: number, max: number, invert = false): number {
  const span = max - min
  const t = span === 0 ? 0.5 : Math.min(1, Math.max(0, (value - min) / span))
  return (invert ? 1 - t : t) * 100
}
