// Pure spring & cubic-bezier easing helpers: zero DOM or UI SDK imports so production.ts stays tiny.
// Supports Motion/DialKit Time springs ({ type: "spring", visualDuration, bounce }), Physics springs ({ type: "spring",
// stiffness, damping, mass }), and CSS cubic-bezier curves ({ type: "cubic", duration, curve: [x1, y1, x2, y2] }).

import type { CubicEasingValue, SpringControl, SpringMode, SpringPhysicsValue, SpringTimeValue, SpringValue } from "./types.ts"

export const DEFAULT_SPRING_TIME: SpringTimeValue = { type: "spring", visualDuration: 0.3, bounce: 0.2 }
export const DEFAULT_SPRING_PHYSICS: SpringPhysicsValue = { type: "spring", stiffness: 300, damping: 25, mass: 1 }
export const DEFAULT_CUBIC_EASING: CubicEasingValue = { type: "cubic", duration: 0.3, curve: [0.22, 1, 0.36, 1] }

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))
const roundTo = (n: number, places = 3): number => {
  const f = 10 ** places
  const r = Math.round(n * f) / f
  return Object.is(r, -0) ? 0 : r
}

/** Whether a value is a valid SpringTimeValue, SpringPhysicsValue, or CubicEasingValue. */
export function isSpringValue(v: unknown): v is SpringValue {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  if (o.type === "spring") {
    if (typeof o.visualDuration === "number" && typeof o.bounce === "number") {
      return Number.isFinite(o.visualDuration) && o.visualDuration > 0 && Number.isFinite(o.bounce) && o.bounce >= -1 && o.bounce < 1
    }
    if (typeof o.stiffness === "number" && typeof o.damping === "number" && typeof o.mass === "number") {
      return (
        Number.isFinite(o.stiffness) &&
        o.stiffness > 0 &&
        Number.isFinite(o.damping) &&
        o.damping >= 0 &&
        Number.isFinite(o.mass) &&
        o.mass > 0
      )
    }
    return false
  }
  if (o.type === "cubic") {
    if (typeof o.duration !== "number" || !Number.isFinite(o.duration) || o.duration <= 0) return false
    if (!Array.isArray(o.curve) || o.curve.length !== 4) return false
    const [x1, y1, x2, y2] = o.curve as unknown[]
    return (
      typeof x1 === "number" &&
      typeof y1 === "number" &&
      typeof x2 === "number" &&
      typeof y2 === "number" &&
      Number.isFinite(x1) &&
      Number.isFinite(y1) &&
      Number.isFinite(x2) &&
      Number.isFinite(y2) &&
      x1 >= 0 &&
      x1 <= 1 &&
      x2 >= 0 &&
      x2 <= 1
    )
  }
  return false
}

/** Which mode a SpringValue is in: "time", "physics", or "cubic". */
export function springMode(v: SpringValue): SpringMode {
  if (v.type === "cubic") return "cubic"
  return "visualDuration" in v ? "time" : "physics"
}

/** Value equality for two SpringValues. */
export function sameSpringValue(a: SpringValue, b: SpringValue): boolean {
  const ma = springMode(a)
  const mb = springMode(b)
  if (ma !== mb) return false
  if (ma === "time" && "visualDuration" in a && "visualDuration" in b) {
    return Math.abs(a.visualDuration - b.visualDuration) < 1e-6 && Math.abs(a.bounce - b.bounce) < 1e-6
  }
  if (ma === "physics" && "stiffness" in a && "stiffness" in b) {
    return (
      Math.abs(a.stiffness - b.stiffness) < 1e-6 &&
      Math.abs(a.damping - b.damping) < 1e-6 &&
      Math.abs(a.mass - b.mass) < 1e-6
    )
  }
  if (a.type === "cubic" && b.type === "cubic") {
    return (
      Math.abs(a.duration - b.duration) < 1e-6 &&
      a.curve.every((n, i) => Math.abs(n - b.curve[i]!) < 1e-6)
    )
  }
  return false
}

/** Extracts the normalized starting SpringValue from a SpringControl declaration. */
export function springCodeValue(c: SpringControl): SpringValue {
  if (isSpringValue(c.value)) return cloneSpring(c.value)
  if (c.mode === "cubic" || Array.isArray(c.curve)) {
    const raw = c.curve ?? DEFAULT_CUBIC_EASING.curve
    return {
      type: "cubic",
      duration: roundTo(clamp(c.duration ?? DEFAULT_CUBIC_EASING.duration, 0.05, 4), 3),
      curve: [
        roundTo(clamp(raw[0], 0, 1), 3),
        roundTo(clamp(raw[1], -1, 2), 3),
        roundTo(clamp(raw[2], 0, 1), 3),
        roundTo(clamp(raw[3], -1, 2), 3),
      ],
    }
  }
  if (c.mode === "physics" || c.stiffness !== undefined || c.damping !== undefined || c.mass !== undefined) {
    return {
      type: "spring",
      stiffness: roundTo(clamp(c.stiffness ?? DEFAULT_SPRING_PHYSICS.stiffness, 10, 2000), 2),
      damping: roundTo(clamp(c.damping ?? DEFAULT_SPRING_PHYSICS.damping, 0.5, 200), 2),
      mass: roundTo(clamp(c.mass ?? DEFAULT_SPRING_PHYSICS.mass, 0.1, 10), 2),
    }
  }
  return {
    type: "spring",
    visualDuration: roundTo(clamp(c.visualDuration ?? DEFAULT_SPRING_TIME.visualDuration, 0.05, 4), 3),
    bounce: roundTo(clamp(c.bounce ?? DEFAULT_SPRING_TIME.bounce, 0, 0.95), 3),
  }
}

/** Deep-clones a SpringValue so caller mutations never alias stored values. */
export function cloneSpring(v: SpringValue): SpringValue {
  if (v.type === "cubic") return { type: "cubic", duration: v.duration, curve: [...v.curve] as [number, number, number, number] }
  if ("visualDuration" in v) return { type: "spring", visualDuration: v.visualDuration, bounce: v.bounce }
  return { type: "spring", stiffness: v.stiffness, damping: v.damping, mass: v.mass }
}

/** Converts any SpringValue into Physics parameters (SwiftUI / Motion closed-form spring relation). */
export function springToPhysics(v: SpringValue): SpringPhysicsValue {
  if (v.type === "spring" && "stiffness" in v) return { ...v }
  const duration = v.type === "cubic" ? clamp(v.duration, 0.05, 4) : clamp(v.visualDuration, 0.05, 4)
  const bounce = v.type === "cubic" ? 0 : clamp(v.bounce, 0, 0.95)
  const omega = (2 * Math.PI) / duration
  const stiffness = roundTo(clamp(omega * omega, 10, 2000), 1)
  const damping = roundTo(clamp(2 * (1 - bounce) * omega, 0.5, 200), 1)
  return { type: "spring", stiffness, damping, mass: 1 }
}

/** Converts any SpringValue into Time parameters (visualDuration + bounce). */
export function springToTime(v: SpringValue): SpringTimeValue {
  if (v.type === "spring" && "visualDuration" in v) return { ...v }
  if (v.type === "cubic") return { type: "spring", visualDuration: roundTo(clamp(v.duration, 0.05, 4), 2), bounce: 0 }
  const omega = Math.sqrt(v.stiffness / v.mass)
  const visualDuration = roundTo(clamp((2 * Math.PI) / omega, 0.05, 4), 2)
  const zeta = v.damping / (2 * Math.sqrt(v.stiffness * v.mass))
  const bounce = roundTo(clamp(1 - zeta, 0, 0.95), 2)
  return { type: "spring", visualDuration, bounce }
}

/** Analytical damped harmonic oscillator response x(t) from 0 to 1 at time t >= 0 (seconds). */
function evalSpringAt(stiffness: number, damping: number, mass: number, t: number): number {
  const omega0 = Math.sqrt(stiffness / mass)
  const zeta = damping / (2 * Math.sqrt(stiffness * mass))
  if (zeta < 1 - 1e-6) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta)
    const env = Math.exp(-zeta * omega0 * t)
    return 1 - env * (Math.cos(omegaD * t) + ((zeta * omega0) / omegaD) * Math.sin(omegaD * t))
  }
  if (Math.abs(zeta - 1) <= 1e-6) {
    return 1 - (1 + omega0 * t) * Math.exp(-omega0 * t)
  }
  const s = Math.sqrt(zeta * zeta - 1)
  const r1 = -omega0 * (zeta - s)
  const r2 = -omega0 * (zeta + s)
  const c1 = r2 / (r2 - r1)
  const c2 = -r1 / (r2 - r1)
  return 1 - (c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t))
}

/** Estimates settling duration (seconds) where the spring stays within 0.2% of 1. */
function springSettleDuration(stiffness: number, damping: number, mass: number): number {
  const omega0 = Math.sqrt(stiffness / mass)
  const zeta = Math.max(0.05, damping / (2 * Math.sqrt(stiffness * mass)))
  // Envelope decays as exp(-zeta * omega0 * t); -ln(0.002) ~= 6.215.
  const decay = zeta < 1 ? zeta * omega0 : omega0 * (zeta - Math.sqrt(Math.max(0, zeta * zeta - 1)))
  const raw = decay > 0 ? 6.215 / decay : 2
  return roundTo(clamp(raw, 0.15, 4), 3)
}

/** Evaluates a 1D cubic bezier with endpoints 0 and 1 and control coordinates p1, p2 at parameter u in [0, 1]. */
function cubic1d(u: number, p1: number, p2: number): number {
  const inv = 1 - u
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u
}

export interface CurveSample {
  points: Array<{ x: number; y: number }>
  duration: number
  minY: number
  maxY: number
}

/** Samples normalized curve coordinates (x in [0, 1], y typically [0, 1] with spring/bezier overshoot). */
export function sampleSpringCurve(v: SpringValue, steps = 48): CurveSample {
  const points: Array<{ x: number; y: number }> = []
  let minY = 0
  let maxY = 1
  if (v.type === "cubic") {
    const [x1, y1, x2, y2] = v.curve
    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const x = cubic1d(u, x1, x2)
      const y = cubic1d(u, y1, y2)
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      points.push({ x, y })
    }
    return { points, duration: v.duration, minY, maxY }
  }
  const { stiffness, damping, mass } = springToPhysics(v)
  const duration = springSettleDuration(stiffness, damping, mass)
  for (let i = 0; i <= steps; i++) {
    const x = i / steps
    const y = i === 0 ? 0 : i === steps ? 1 : evalSpringAt(stiffness, damping, mass, x * duration)
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    points.push({ x, y })
  }
  return { points, duration, minY, maxY }
}

/** Converts a SpringValue to a CSS timing function: `cubic-bezier(...)` or modern CSS `linear(...)`. */
export function springToCssTiming(v: SpringValue): string {
  if (v.type === "cubic") {
    const [x1, y1, x2, y2] = v.curve.map((n) => roundTo(n, 3))
    return `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`
  }
  const sample = sampleSpringCurve(v, 24)
  const stops = sample.points.map((p, i) => {
    if (i === 0) return "0"
    if (i === sample.points.length - 1) return "1"
    return String(roundTo(p.y, 4))
  })
  return `linear(${stops.join(", ")})`
}

/** Converts a SpringValue to CSS timing function, duration, and combined shorthand. */
export function springToCss(v: SpringValue): { timing: string; duration: string; transition: string } {
  const timing = springToCssTiming(v)
  const secs = v.type === "cubic" ? v.duration : sampleSpringCurve(v, 16).duration
  const duration = `${roundTo(secs, 3)}s`
  return { timing, duration, transition: `${duration} ${timing}` }
}

/** Converts a SpringValue into a Motion (`motion/react`) transition object. */
export function springToMotion(v: SpringValue): Record<string, unknown> {
  if (v.type === "cubic") return { duration: v.duration, ease: [...v.curve] }
  return { ...v }
}

/** Short label for the collapsed spring pill readout (fits inside the 108px control column). */
export function springSummary(v: SpringValue): string {
  if (v.type === "cubic") return `${roundTo(v.duration, 2)}s · cb`
  if ("visualDuration" in v) return `${roundTo(v.visualDuration, 2)}s · ${roundTo(v.bounce, 2)}`
  return `${Math.round(v.stiffness)} / ${Math.round(v.damping)}`
}

/** Compact single-value readout for the collapsible spring header row (e.g. `0.35s`, `1.15s`, `500 / 32`). */
export function springReadout(v: SpringValue): string {
  if (v.type === "cubic") return `${roundTo(v.duration, 2)}s`
  if ("visualDuration" in v) return `${roundTo(v.visualDuration, 2)}s`
  return `${Math.round(v.stiffness)} / ${Math.round(v.damping)}`
}

/** Builds an SVG `<path d="...">` string for a SpringValue inside a box `(w x h)` with vertical padding for overshoot. */
export function springSvgPath(v: SpringValue, width: number, height: number, padX = 2, padY = 4): string {
  const sample = sampleSpringCurve(v, 48)
  const loY = Math.min(0, sample.minY)
  const hiY = Math.max(1.28, sample.maxY + 0.08)
  const spanY = Math.max(0.001, hiY - loY)
  const innerW = Math.max(1, width - padX * 2)
  const innerH = Math.max(1, height - padY * 2)
  const mapX = (x: number) => roundTo(padX + x * innerW, 2)
  const mapY = (y: number) => roundTo(padY + (1 - (y - loY) / spanY) * innerH, 2)
  return sample.points.map((p, i) => `${i === 0 ? "M" : "L"}${mapX(p.x)} ${mapY(p.y)}`).join(" ")
}

/** Returns coordinate mapping helpers for interactive SVG curve graph rendering and cubic-bezier handle dragging. */
export function springGraphMetrics(v: SpringValue, width: number, height: number, padX = 8, padY = 10) {
  const sample = sampleSpringCurve(v, 48)
  const loY = Math.min(-0.15, sample.minY - 0.05)
  const hiY = Math.max(1.32, sample.maxY + 0.08)
  const spanY = Math.max(0.001, hiY - loY)
  const innerW = Math.max(1, width - padX * 2)
  const innerH = Math.max(1, height - padY * 2)
  const toX = (x: number) => roundTo(padX + x * innerW, 2)
  const toY = (y: number) => roundTo(padY + (1 - (y - loY) / spanY) * innerH, 2)
  const fromX = (px: number) => clamp((px - padX) / innerW, 0, 1)
  const fromY = (py: number) => clamp(loY + (1 - (py - padY) / innerH) * spanY, -0.5, 1.8)
  const d = sample.points.map((p, i) => `${i === 0 ? "M" : "L"}${toX(p.x)} ${toY(p.y)}`).join(" ")
  return { d, sample, toX, toY, fromX, fromY, baselineY: toY(0), targetY: toY(1) }
}
