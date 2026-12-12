// Lengths as FloatPrompt reads them, in one place (handling uppercase units like `16PX` and scientific notation like
// `1e1px` consistently across parsers).

/** The four sides, in CSS's order. */
export const SIDES = ["top", "right", "bottom", "left"] as const

const PX = /^(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)px$/i
const REM = /^(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)rem$/i

/** A token's value that's one plain length, in a unit FloatPrompt's sliders take. */
export const TOKEN_LENGTH = /^-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:px|rem|em)$/i

/** A computed length in px, or nothing when it isn't one. */
export const px = (text: string): number | undefined => {
  const m = PX.exec(text.trim())
  return m?.[1] === undefined ? undefined : Number(m[1])
}

/** A token's value as px: px as it is, rem at the root's size. Anything else isn't a length here. */
export function tokenPx(value: string, rootFontSize: number): number | undefined {
  const text = value.trim()
  const asPx = px(text)
  if (asPx !== undefined) return asPx
  const rem = REM.exec(text)
  return rem?.[1] !== undefined && rootFontSize ? Math.round(Number(rem[1]) * rootFontSize * 1000) / 1000 : undefined
}
