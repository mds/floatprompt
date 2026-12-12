// Increments: the step spacing moves by, locked at 4px by default unless unlocked.
// Panel state kept per origin, never a FloatValue: a slider's drag, its arrow keys, and a grip's drag land on a multiple
// of the step. A typed number goes exactly where it's sent, and a code value off the step stays as it is until moved.

/** Where snapping applies: on picked elements and spacing grips ("element"), or on declared spacing sliders too ("global"). */
export type SnapScope = "element" | "global"

/** How spacing moves: by the step while locked, by the pixel while not. */
export interface IncrementSettings {
  lock: boolean
  /** The step, in px. */
  step: number
  /** Where snapping applies: picked elements + grips ("element"), or every spacing slider on the panel ("global"). */
  scope?: SnapScope
}

export const INCREMENT_DEFAULTS: IncrementSettings = { lock: true, step: 4, scope: "global" }
/**
 * Discrete stops for the Increments step slider (1, 2, 4, 8, 12, 16, 20, 24). Typed input accepts any integer px up to `most`.
 */
export const INCREMENT_STOPS = [1, 2, 4, 8, 12, 16, 20, 24] as const
export const INCREMENT_RANGE = { min: 1, max: 24, most: 999 }

/** The stop nearest a value. */
export const nearestStop = (value: number): number =>
  INCREMENT_STOPS.reduce((best, s) => (Math.abs(s - value) < Math.abs(best - value) ? s : best), INCREMENT_STOPS[0])

/** The next stop from a value its way, or the value itself past the last stop that way. */
export const nextStop = (value: number, direction: 1 | -1): number =>
  (direction > 0 ? INCREMENT_STOPS.find((s) => s > value) : [...INCREMENT_STOPS].reverse().find((s) => s < value)) ?? value

/** A step as it's kept: a whole px from 1 up to `most`, or nothing for anything else. */
export const stepOf = (value: unknown): number | undefined => {
  const n = Math.round(Number(value))
  return n >= INCREMENT_RANGE.min && n <= INCREMENT_RANGE.most ? n : undefined
}

/** Where Increments is kept, per origin. */
export const INCREMENTS_KEY = "floatprompt:increments"

export function keptIncrements(win: Window | null | undefined): IncrementSettings {
  try {
    const kept = JSON.parse(win?.localStorage.getItem(INCREMENTS_KEY) ?? "null") as Partial<IncrementSettings> | null
    const step = kept?.lock === false ? 1 : (stepOf(kept?.step) ?? INCREMENT_DEFAULTS.step)
    return {
      lock: step > 1,
      step,
      scope: kept?.scope === "global" || kept?.scope === "element" ? kept.scope : INCREMENT_DEFAULTS.scope,
    }
  } catch {
    return { ...INCREMENT_DEFAULTS }
  }
}

export function keepIncrements(win: Window | null | undefined, settings: IncrementSettings): void {
  try {
    win?.localStorage.setItem(INCREMENTS_KEY, JSON.stringify(settings))
  } catch {
    // Storage is off: the defaults come back next time.
  }
}

/** A layout or spacing pixel property Increments steps: padding, margin, gap, width/height, border-radius, and inset. */
export const isSpacing = (property: string | undefined): boolean =>
  !!property &&
  /^(?:(?:padding|margin)(?:-(?:top|right|bottom|left|inline|block))?|gap|row-gap|column-gap|(?:min-|max-)?(?:width|height)|border-(?:(?:top|bottom)-(?:left|right)-)?radius|top|right|bottom|left|inset)$/.test(
    property,
  )

/** The step to land on while active (> 1px), or nothing when set to 1px (free movement) or explicitly unlocked. */
export const lockedStep = (settings: IncrementSettings | undefined): number | undefined =>
  settings && settings.lock !== false && settings.step > 1 ? settings.step : undefined

const within = (value: number, min = -Infinity, max = Infinity) => Math.min(max, Math.max(min, value))

/** The multiple of the step nearest a value, within reach. */
export const onIncrement = (value: number, step: number, min?: number, max?: number): number => within(Math.round(value / step) * step, min, max)

/**
 * The next multiple of the step from a value, `steps` of them in its direction: 13 up by 4 is 16 and down is 12, so a
 * value off the step lands on it first.
 */
export function nextIncrement(value: number, direction: 1 | -1, step: number, steps = 1, min?: number, max?: number): number {
  const base = direction > 0 ? Math.floor(value / step + 1e-9) * step : Math.ceil(value / step - 1e-9) * step
  return within(base + direction * step * steps, min, max)
}

/**
 * Next keyboard-arrow value for any numeric control:
 * - On whole-number-capable ranges (declared step >= 1, or span >= 5 like 30..60% with step 0.1):
 *   - Plain arrow always moves by a whole number (1 when declared step <= 1, or declared step when > 1).
 *   - Shift+arrow / PageUp / PageDown always moves by 10 digits (10 when declared step <= 1, or 10 * declared step).
 *   - Option (Alt)+arrow moves by the fine fractional step when declared step < 1 (or 1px to bypass a spacing lock).
 * - On genuinely sub-unit ranges (e.g. opacity 0..1, line-height 0.8..2 where span < 5 and step < 1):
 *   - Plain arrow moves by `step`, Shift+arrow by `10 * step`, Option+arrow by `step`.
 */
export function nextKeyboardValue(
  value: number,
  direction: 1 | -1,
  opts: {
    step: number
    min?: number
    max?: number
    shift?: boolean
    alt?: boolean
    spacingLock?: number
  },
): number {
  const { min, max, shift = false, alt = false, spacingLock } = opts
  const declared = opts.step > 0 && Number.isFinite(opts.step) ? opts.step : 1
  const clean = (n: number) => Number(within(n, min, max).toFixed(6))

  if (spacingLock && spacingLock > 0) {
    if (alt) return clean(nextIncrement(value, direction, declared < 1 ? declared : 1, 1, min, max))
    return clean(nextIncrement(value, direction, spacingLock, shift ? 10 : 1, min, max))
  }

  const span = min !== undefined && max !== undefined ? Math.abs(max - min) : Infinity
  const wholeCapable = declared >= 1 || span >= 5

  if (wholeCapable) {
    if (alt && declared < 1) return clean(nextIncrement(value, direction, declared, 1, min, max))
    const base = declared >= 1 ? declared : 1
    return clean(nextIncrement(value, direction, base, shift ? 10 : 1, min, max))
  }

  return clean(nextIncrement(value, direction, declared, shift && !alt ? 10 : 1, min, max))
}
