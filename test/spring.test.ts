// Unit tests for spring & cubic-bezier math, conversions, CSS/Motion exports, store, persist, and FloatData.

import { describe, expect, it } from "vitest"
import {
  FloatStore,
  copyValuesText,
  declarationValues,
  floatDataRecord,
  isSpringValue,
  parseStored,
  sameSpringValue,
  sampleSpringCurve,
  springCodeValue,
  springMode,
  springSummary,
  springToCss,
  springToCssTiming,
  springToMotion,
  springToPhysics,
  springToTime,
} from "../src/panel/index.ts"

describe("spring values and conversions", () => {
  it("validates Time, Physics, and Cubic values and rejects malformed shapes", () => {
    expect(isSpringValue({ type: "spring", visualDuration: 0.3, bounce: 0.2 })).toBe(true)
    expect(isSpringValue({ type: "spring", stiffness: 300, damping: 25, mass: 1 })).toBe(true)
    expect(isSpringValue({ type: "cubic", duration: 0.3, curve: [0.22, 1, 0.36, 1] })).toBe(true)
    expect(isSpringValue({ type: "spring", visualDuration: 0, bounce: 0.2 })).toBe(false)
    expect(isSpringValue({ type: "cubic", duration: 0.3, curve: [1.5, 0, 0.5, 1] })).toBe(false)
    expect(isSpringValue(0.3)).toBe(false)
  })

  it("extracts code values from Time, Physics, and Cubic control declarations", () => {
    expect(springCodeValue({ type: "spring", visualDuration: 0.4, bounce: 0.25 })).toEqual({
      type: "spring",
      visualDuration: 0.4,
      bounce: 0.25,
    })
    expect(springCodeValue({ type: "spring", stiffness: 400, damping: 30, mass: 1.2 })).toEqual({
      type: "spring",
      stiffness: 400,
      damping: 30,
      mass: 1.2,
    })
    expect(springCodeValue({ type: "spring", mode: "cubic", duration: 0.25, curve: [0.4, 0, 0.2, 1] })).toEqual({
      type: "cubic",
      duration: 0.25,
      curve: [0.4, 0, 0.2, 1],
    })
    expect(declarationValues({ controls: { spring: { type: "spring", visualDuration: 0.35, bounce: 0.15 } } })).toEqual({
      spring: { type: "spring", visualDuration: 0.35, bounce: 0.15 },
    })
  })

  it("round-trips Time <-> Physics losslessly via closed-form spring equations", () => {
    const t0 = { type: "spring" as const, visualDuration: 0.3, bounce: 0.2 }
    const phys = springToPhysics(t0)
    expect(phys.stiffness).toBeCloseTo(438.6, 0)
    expect(phys.damping).toBeCloseTo(33.5, 0)
    expect(phys.mass).toBe(1)
    const back = springToTime(phys)
    expect(back.visualDuration).toBeCloseTo(0.3, 2)
    expect(back.bounce).toBeCloseTo(0.2, 2)
  })

  it("samples curves and emits CSS linear() / cubic-bezier() and Motion transition objects", () => {
    const spring = { type: "spring" as const, visualDuration: 0.3, bounce: 0.3 }
    const sample = sampleSpringCurve(spring, 32)
    expect(sample.points.length).toBe(33)
    expect(sample.points[0]?.y).toBe(0)
    expect(sample.points[sample.points.length - 1]?.y).toBe(1)
    expect(sample.maxY).toBeGreaterThan(1)
    const css = springToCss(spring)
    expect(css.timing.startsWith("linear(0,")).toBe(true)
    expect(css.timing.endsWith(", 1)")).toBe(true)
    expect(springToMotion(spring)).toEqual(spring)
    expect(springSummary(spring)).toBe("0.3s · 0.3")

    const cubic = { type: "cubic" as const, duration: 0.3, curve: [0.22, 1, 0.36, 1] as [number, number, number, number] }
    expect(springMode(cubic)).toBe("cubic")
    expect(springToCssTiming(cubic)).toBe("cubic-bezier(0.22, 1, 0.36, 1)")
    expect(springToMotion(cubic)).toEqual({ duration: 0.3, ease: [0.22, 1, 0.36, 1] })
    expect(sameSpringValue(cubic, { type: "cubic", duration: 0.3, curve: [0.22, 1, 0.36, 1] })).toBe(true)
  })

  it("stores, persists, and exports spring changes in FloatData with CSS timing", () => {
    const store = new FloatStore()
    const code = { type: "spring" as const, visualDuration: 0.3, bounce: 0.2 }
    const next = { type: "spring" as const, visualDuration: 0.45, bounce: 0.35 }
    store.add({ id: "spring", label: "Spring", type: "spring", code })
    store.set("spring", next, "person")
    const record = floatDataRecord(store.all(), {
      id: "motion",
      revision: 1,
      address: "http://localhost/",
      viewport: "1280x800",
    })
    expect(record.values[0]?.changed).toBe(true)
    expect(record.values[0]?.page).toEqual(next)
    expect(record.values[0]?.css?.startsWith("linear(0,")).toBe(true)
    expect(copyValuesText(record)).toContain("linear(0,")

    const parsed = parseStored(JSON.stringify({ v: 1, values: { spring: { value: next, setBy: "person" } }, setAsDefault: [] }))
    expect(parsed.values.spring?.value).toEqual(next)
  })
})
