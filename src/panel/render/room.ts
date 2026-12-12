// Expands a slider's range dynamically when a value is set past its bounds (via spacing grip, typed number, or undo).
// UI SDK's slider clamps to its max, so max expands first (1.5x past the value) and never shrinks back while mounted.

/** Computes expanded slider bounds so a value past max (or below a negative min) always has room. */
export function roomBounds(min: number, max: number, value: number): { min: number; max: number } {
  const nextMax = Number.isFinite(max) && Number.isFinite(value) && value > max ? Math.ceil(value * 1.5) : max
  const nextMin = Number.isFinite(min) && Number.isFinite(value) && min < 0 && value < min ? Math.floor(value * 1.5) : min
  return { min: nextMin, max: nextMax }
}

/** Makes room on a slider for a value past its max (or below a negative min); true when the range changed. */
export function makeRoom(slider: Element, value: number): boolean {
  if (slider.localName !== "floatprompt-slider" || !Number.isFinite(value)) return false
  const max = Number(slider.getAttribute("max"))
  const min = Number(slider.getAttribute("min"))
  const next = roomBounds(min, max, value)
  let changed = false
  if (next.max !== max) {
    slider.setAttribute("max", String(next.max))
    changed = true
  }
  if (next.min !== min) {
    slider.setAttribute("min", String(next.min))
    changed = true
  }
  return changed
}
