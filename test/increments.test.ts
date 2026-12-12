import { describe, expect, it } from "vitest"
import { INCREMENT_DEFAULTS, INCREMENTS_KEY, isSpacing, keepIncrements, keptIncrements, lockedStep, nearestStop, nextIncrement, nextKeyboardValue, nextStop, onIncrement, stepOf } from "../src/panel/increments.ts"

const storage = (initial: Record<string, string> = {}) => {
  const map = new Map(Object.entries(initial))
  return { localStorage: { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) } } as unknown as Window
}

describe("Increments", () => {
  it("starts locked at 4px, and keeps a person's lock and step for the origin", () => {
    expect(INCREMENT_DEFAULTS).toEqual({ lock: true, step: 4, scope: "global" })
    const win = storage()
    expect(keptIncrements(win)).toEqual({ lock: true, step: 4, scope: "global" })
    keepIncrements(win, { lock: false, step: 8, scope: "element" })
    expect(keptIncrements(win)).toEqual({ lock: false, step: 1, scope: "element" })
    keepIncrements(win, { lock: true, step: 8, scope: "global" })
    expect(keptIncrements(win)).toEqual({ lock: true, step: 8, scope: "global" })
    // A kept step out of reach, or unreadable, is the default.
    expect(keptIncrements(storage({ [INCREMENTS_KEY]: '{"lock":true,"step":0}' })).step).toBe(4)
    // A typed step past the slider's stops is kept as typed.
    expect(keptIncrements(storage({ [INCREMENTS_KEY]: '{"lock":true,"step":6}' })).step).toBe(6)
    expect(keptIncrements(storage({ [INCREMENTS_KEY]: '{"lock":true,"step":40}' })).step).toBe(40)
    expect(keptIncrements(storage({ [INCREMENTS_KEY]: "not json" }))).toEqual({ lock: true, step: 4, scope: "global" })
    expect(keptIncrements(undefined)).toEqual({ lock: true, step: 4, scope: "global" })
  })

  it("steps layout and spacing px properties: padding, margin, gap, width/height, border-radius, and inset", () => {
    for (const p of ["padding", "padding-left", "padding-inline", "margin", "margin-top", "gap", "row-gap", "column-gap", "width", "height", "min-width", "max-height", "border-radius", "border-top-left-radius", "top", "inset"]) {
      expect(isSpacing(p), p).toBe(true)
    }
    for (const p of ["font-size", "border-width", "line-height", "opacity", "color", undefined]) expect(isSpacing(p), String(p)).toBe(false)
  })

  it("is active only when step > 1 and not explicitly unlocked", () => {
    expect(lockedStep({ lock: true, step: 4 })).toBe(4)
    expect(lockedStep({ lock: true, step: 1 })).toBeUndefined()
    expect(lockedStep({ lock: false, step: 4 })).toBeUndefined()
    expect(lockedStep(undefined)).toBeUndefined()
  })

  it("lands a drag on the nearest multiple of the step, within the slider's reach", () => {
    expect(onIncrement(13, 4)).toBe(12)
    expect(onIncrement(14, 4)).toBe(16)
    expect(onIncrement(23, 8)).toBe(24)
    expect(onIncrement(-6, 4, -8)).toBe(-4)
    expect(onIncrement(99, 4, 0, 96)).toBe(96)
  })

  it("moves a key to the next multiple in its direction, a value off the step landing on it first", () => {
    expect(nextIncrement(12, 1, 4)).toBe(16)
    expect(nextIncrement(12, -1, 4)).toBe(8)
    expect(nextIncrement(13, 1, 4)).toBe(16)
    expect(nextIncrement(13, -1, 4)).toBe(12)
    expect(nextIncrement(12, 1, 4, 10)).toBe(52)
    expect(nextIncrement(2, -1, 4, 1, 0)).toBe(0)
    expect(nextIncrement(94, 1, 4, 1, 0, 96)).toBe(96)
  })

  it("slides between 1, 2, 4, 8, 12, 16, 20 and 24, and takes any whole px typed", () => {
    expect([1, 2.9, 3.1, 5, 6.5, 10, 13, 23, 30].map(nearestStop)).toEqual([1, 2, 4, 4, 8, 8, 12, 24, 24])
    expect(nextStop(4, 1)).toBe(8)
    expect(nextStop(4, -1)).toBe(2)
    expect(nextStop(6, 1)).toBe(8)
    expect(nextStop(6, -1)).toBe(4)
    expect(nextStop(24, 1)).toBe(24)
    expect(nextStop(1, -1)).toBe(1)
    expect([6, 6.4, 40, 0, -2, "x"].map(stepOf)).toEqual([6, 6, 40, undefined, undefined, undefined])
  })

  it("steps keyboard arrows by whole numbers (1), Shift by 10, and Option by fractions on fractional sliders", () => {
    // Fractional percentage slider like Width: 30..60%, step 0.1
    expect(nextKeyboardValue(34, 1, { step: 0.1, min: 30, max: 60 })).toBe(35)
    expect(nextKeyboardValue(34, -1, { step: 0.1, min: 30, max: 60 })).toBe(33)
    expect(nextKeyboardValue(34, 1, { step: 0.1, min: 30, max: 60, shift: true })).toBe(44)
    expect(nextKeyboardValue(34, -1, { step: 0.1, min: 30, max: 60, shift: true })).toBe(30)
    expect(nextKeyboardValue(34, 1, { step: 0.1, min: 30, max: 60, alt: true })).toBe(34.1)
    expect(nextKeyboardValue(34, -1, { step: 0.1, min: 30, max: 60, alt: true })).toBe(33.9)
    // Off-integer value snaps to the next whole number on plain arrow
    expect(nextKeyboardValue(34.3, 1, { step: 0.1, min: 30, max: 60 })).toBe(35)
    expect(nextKeyboardValue(34.3, -1, { step: 0.1, min: 30, max: 60 })).toBe(34)

    // Pad with step 0.5 (-20..20%)
    expect(nextKeyboardValue(0, 1, { step: 0.5, min: -20, max: 20 })).toBe(1)
    expect(nextKeyboardValue(0, 1, { step: 0.5, min: -20, max: 20, shift: true })).toBe(10)
    expect(nextKeyboardValue(0, 1, { step: 0.5, min: -20, max: 20, alt: true })).toBe(0.5)

    // Whole-step slider (Padding 0..120px, step 1)
    expect(nextKeyboardValue(32, 1, { step: 1, min: 0, max: 120 })).toBe(33)
    expect(nextKeyboardValue(32, 1, { step: 1, min: 0, max: 120, shift: true })).toBe(42)

    // Spacing lock active: Option bypasses 4px lock for 1px fine step
    expect(nextKeyboardValue(32, 1, { step: 1, min: 0, max: 120, spacingLock: 4 })).toBe(36)
    expect(nextKeyboardValue(32, 1, { step: 1, min: 0, max: 120, spacingLock: 4, alt: true })).toBe(33)

    // Sub-unit range (Opacity 0..1, step 0.01) keeps fine steps so 1 tap doesn't slam to max
    expect(nextKeyboardValue(0.5, 1, { step: 0.01, min: 0, max: 1 })).toBe(0.51)
    expect(nextKeyboardValue(0.5, 1, { step: 0.01, min: 0, max: 1, shift: true })).toBe(0.6)
  })
})
