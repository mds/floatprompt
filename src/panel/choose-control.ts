// chooseControl: maps any value and hints to the right FloatPrompt control declaration, including short forms. Pick the
// control from what the value is, never from how it's stored: a color stored as a string is still a color.

import type {
  ChoiceOption,
  ChoiceOptionObject,
  Control,
  ControlType,
  NumberControl,
  OptionWords,
  SliderControl,
  Snap,
  SwitchControl,
} from "./types.ts"

/** What the caller knows about the value besides the value itself. */
export interface ChooseControlHints {
  /** The CSS property the value sets, like padding, color or font-family. A CSS variable's name counts too. */
  property?: string
  /** The value's unit, when the value is a bare number. A unit written in the value wins. */
  unit?: string
  /** The options the value can take: words, or objects with a label and parts like an icon or a thumbnail. */
  options?: Array<string | number | ChoiceOptionObject>
  /** The row's label, in the person's own words. */
  label?: string
  /** The value needs exact typing, so a length or other number gets a number field with the same range. */
  exact?: boolean
}

/** chooseControl couldn't pick a control. The message says why, in plain words: ask the person. */
export class ChooseControlError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ChooseControlError"
  }
}

// The thresholds, named so the tests and the skill can show them.

/** Exactly this many options may be tabs, when each is short. */
export const TABS_OPTION_COUNT = 2
/** Max characters per text tab label in the control column (longer labels fall back to a vertical choice list). */
export const TABS_MAX_LABEL_CHARS = 9
/** Max characters per text tab label on a full-width (`full: true`) row. */
export const TABS_FULL_MAX_LABEL_CHARS = 15
/** Options that are icons sit side by side as icon tabs up to this many; more stack as a list with their icons. */
export const ICON_TABS_MAX = 5
/** More plain options than this become a dropdown (`select`); rich options stay a vertical `choice` list. */
export const CHOICE_MAX_OPTIONS = 6
/** Rich choices with pictures/swatches/notes longer than this use compact capped rows. */
export const RICH_CHOICE_COMPACT_AFTER = 12
/** How many compact rows a long list shows before it scrolls inside. */
export const COMPACT_CAP = 6.5
/** Free text longer than this, or with a line break, gets several lines. */
export const TEXTAREA_MIN_CHARS = 40

/** Lengths: 0 to about 4 times the current value, at least 0 to 64px. Step 1px, or 0.25 for rem and em. */
export const LENGTH = {
  scale: 4,
  defaultUnit: "px",
  leastMax: { px: 64, rem: 4, em: 4, "%": 100 } as Record<string, number>,
  step: { px: 1, rem: 0.25, em: 0.25, "%": 1 } as Record<string, number>,
  /** For a unit not listed above, the least max and step. */
  otherLeastMax: 100,
  otherStep: 1,
}

/** Font size: 8px to 4 times the current size. Step 1px, or 0.0625 for rem and em. */
export const FONT_SIZE = {
  scale: 4,
  defaultUnit: "px",
  min: { px: 8, rem: 0.5, em: 0.5 } as Record<string, number>,
  step: { px: 1, rem: 0.0625, em: 0.0625 } as Record<string, number>,
}

/** Font weight: 100 to 900 (step 100 for static weights, step 10 for variable-weight fonts), with named weight snaps. */
export const FONT_WEIGHT = { min: 100, max: 900, step: 100, variableStep: 10, keywords: { normal: 400, bold: 700 } as Record<string, number> }

/** Named CSS font-weight steps shown inside a weight slider as the user scrubs from 100 to 900. */
export const FONT_WEIGHT_SNAPS: Snap[] = [
  { value: 100, name: "Thin", css: "100" },
  { value: 200, name: "Extra Light", css: "200" },
  { value: 300, name: "Light", css: "300" },
  { value: 400, name: "Regular", css: "400" },
  { value: 500, name: "Medium", css: "500" },
  { value: 600, name: "Semibold", css: "600" },
  { value: 700, name: "Bold", css: "700" },
  { value: 800, name: "Extra Bold", css: "800" },
  { value: 900, name: "Black", css: "900" },
]

/** Line height, unitless: 0.8 to 2, step 0.01. */
export const LINE_HEIGHT = { min: 0.8, max: 2, step: 0.01 }

/** Letter spacing, in em: -0.1 to 0.2, step 0.005. A px value gets the same range at 16px to the em. */
export const LETTER_SPACING = { min: -0.1, max: 0.2, step: 0.005, unit: "em", pxPerEm: 16, pxStep: 0.1 }

/** Opacity, or any 0 to 1 amount: 0 to 1, step 0.01. As a percentage, 0 to 100, step 1. */
export const OPACITY = { min: 0, max: 1, step: 0.01, percentStep: 1 }

/** Scale or a ratio: 0 to 3, step 0.01. */
export const SCALE = { min: 0, max: 3, step: 0.01 }

/** An angle: -180 to 180, or 0 to 360 once the value is past 180, step 1 degree. */
export const ANGLE = { min: -180, max: 180, turn: 360, step: 1, defaultUnit: "deg" }

/** A duration or delay: 0 to 4 times the current value, at least 0 to 1000ms. Step 10ms. */
export const DURATION = {
  scale: 4,
  defaultUnit: "ms",
  leastMax: { ms: 1000, s: 1 } as Record<string, number>,
  step: { ms: 10, s: 0.01 } as Record<string, number>,
  msLeastMax: 1000,
  msStep: 10,
}

/** The named easings, after the project's own. */
export const NAMED_EASINGS = ["ease", "ease-in", "ease-out", "ease-in-out", "linear"] as const

/** The system fonts, after the fonts the page loads: CSS's own system font names, so they work on any machine. */
export const SYSTEM_FONTS = ["system-ui", "ui-sans-serif", "ui-serif", "ui-monospace", "ui-rounded"] as const

/** Text alignment's options, by their CSS values, and their icons. Options that are icons are icon tabs. */
export const TEXT_ALIGN_ICONS: Record<string, string> = {
  left: "align-start",
  center: "align-center",
  right: "align-end",
  justify: "align-justify",
}
/**
 * Left, center, and right alignment options. Justify shows as a fourth option only on text that is already justified,
 * so its value is never lost.
 */
const TEXT_ALIGN_OPTIONS = ["left", "center", "right"]
const TEXT_ALIGN_ALL = [...TEXT_ALIGN_OPTIONS, "justify"]

/**
 * The other ways CSS writes an alignment, as the one of the four it shows as. `start` and `end` read as left and right
 * in left-to-right text (declareFrom reads the page's direction first), and the browsers' own forms read as their
 * plain one, so Align always shows the four and never a fifth.
 */
export const TEXT_ALIGN_SAME: Record<string, string> = {
  start: "left",
  end: "right",
  "match-parent": "left",
  "-webkit-match-parent": "left",
  "justify-all": "justify",
  "-webkit-left": "left",
  "-webkit-center": "center",
  "-webkit-right": "right",
  "-moz-left": "left",
  "-moz-center": "center",
  "-moz-right": "right",
  "-khtml-left": "left",
  "-khtml-center": "center",
  "-khtml-right": "right",
}

/** A CSS keyword: lowercase words joined by hyphens, like `space-between`, `-webkit-left` or `uppercase`. */
const KEYWORD = /^-?[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
/** Keywords whose words run together. */
const KEYWORD_WORDS: Record<string, string> = { nowrap: "No wrap" }

/**
 * A CSS keyword in the person's words: "space-between" is "Space between", "row" is "Row", "-webkit-center" is
 * "Center". Anything that isn't a keyword comes back as it is.
 */
export function keywordWords(keyword: string): string {
  if (!KEYWORD.test(keyword)) return keyword
  const named = KEYWORD_WORDS[keyword]
  if (named) return named
  const words = keyword.replace(/^-(?:webkit|moz|ms|o|khtml)-/, "").replace(/-/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Reserved control types planned for future releases. */
export const LATER_TYPES = ["timeline"] as const

const KNOWN_TYPES: ReadonlySet<string> = new Set<ControlType>([
  "slider", "number", "switch", "tabs", "choice", "select", "color", "text", "textarea", "filter", "image",
  "playback", "pad", "spring", "gradient", "shadows", "border", "token", "group", "switchgroup", "action", "readonly",
  "mixed", "note", "hint", "notice",
])

// CSS's named colors, plus transparent and currentcolor.
const NAMED_COLORS = new Set(
  (
    "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood " +
    "cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray " +
    "darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen " +
    "darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue " +
    "firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew " +
    "hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan " +
    "lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray " +
    "lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue " +
    "mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred " +
    "midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid " +
    "palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple " +
    "rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue " +
    "slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white " +
    "whitesmoke yellow yellowgreen transparent currentcolor"
  ).split(" "),
)

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const COLOR_FUNCTION = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(.*\)$/is
const COLOR_EXPRESSION = /^(?:color-mix|light-dark)\(.*\)$/is
const GRADIENT_FUNCTION = /^(?:linear|radial)-gradient\(.*\)$/is
const CUBIC_BEZIER_FUNCTION = /^cubic-bezier\(\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*\)$/i
const CSS_VAR = /^var\(\s*--[\w-]+\s*(?:,.*)?\)$/s
const CSS_TOKEN_NAME = /^--[A-Za-z0-9_-]+$/
const DIMENSION = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i
const EASING_FUNCTION = /^(?:cubic-bezier|steps|linear)\(.*\)$/is
const IMAGE_URL = /^url\(\s*(['"]?)(.*?)\1\s*\)$/is
const IMAGE_FILE = /\.(?:png|jpe?g|gif|webp|avif|svg)(?:[?#].*)?$/i
const BORDER_STYLE_WORD = /\b(?:solid|dashed|dotted)\b/i
const BORDER_SHORTHAND = /^(?:(?:\d+\.?\d*(?:px|rem|em)?)\s+){1,4}(?:solid|dashed|dotted)\b/i
const BORDER_MULTI_WIDTH = /^(?:\d+\.?\d*(?:px|rem|em)?\s+){2,4}(?:solid|dashed|dotted)\b/i
const SHADOW_SHORTHAND = /^(?:inset\s+)?[+-]?\d+\.?\d*(?:px|rem|em)?\s+[+-]?\d+\.?\d*(?:px|rem|em)?(?:\s+[+-]?\d+\.?\d*(?:px|rem|em)?){0,2}\s+(?:#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\()/i

const COLOR_PROPERTY = /(?:^|-)color$|^(?:fill|stroke|background)$/i
const LENGTH_PROPERTY = new RegExp(
  [
    "^(?:padding|margin|inset|scroll-padding|scroll-margin)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?$",
    "^(?:row-|column-)?gap$",
    "radius$",
    "^(?:min-|max-)?(?:width|height|inline-size|block-size)$",
    "^(?:top|right|bottom|left)$",
    "^border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?-width$",
    "^(?:outline-width|outline-offset|border-spacing|text-indent|flex-basis)$",
  ].join("|"),
  "i",
)
const DURATION_PROPERTY = /^(?:transition|animation)-(?:duration|delay)$/i
const EASING_PROPERTY = /^(?:transition|animation)-timing-function$/i
const ANGLE_PROPERTY = /^(?:rotate|hue-rotate)$/i
const OPACITY_PROPERTY = /^(?:opacity|fill-opacity|stroke-opacity|flood-opacity|stop-opacity)$/i
const NUMBER_PROPERTY = /^(?:z-index|column-count)$/i
const IMAGE_PROPERTY = /^(?:background-image|list-style-image|border-image-source|mask-image)$/i
const ANGLE_UNITS: Record<string, number> = { deg: 1, grad: 400 / 360, rad: Math.PI / 180, turn: 1 / 360 }
const DURATION_UNITS = new Set(["ms", "s"])

/**
 * Picks the control for a value based on its semantics and hints, and returns its full declaration.
 *
 * Reads DialKit's short forms too: `[24, 0, 64]` or `[24, 0, 64, 2]` is a slider (`[default, min, max, step?]`), a
 * bare number a slider with its range inferred, `true` a switch, a color string a color, other strings text, and a
 * plain object with no type a group of its keys (`_collapsed: true` starts it closed). An object with a type is a
 * declaration already, and comes back as it is.
 *
 * Throws ChooseControlError when no row fits, so the agent asks the person instead of guessing.
 */
export function chooseControl(value: unknown, hints: ChooseControlHints = {}): Control {
  let control = choose(value, hints)
  if (hints.exact && control.type === "slider") control = toNumberField(control)
  if (hints.label && control.label === undefined) control.label = hints.label
  return control
}

/**
 * Two values that move together, like x and y: two sliders on one shared range, and a Link switch row. The link
 * starts on when the two values are the same.
 */
export function chooseLinkedPair(
  first: unknown,
  second: unknown,
  hints: ChooseControlHints & { labels?: [string, string] } = {},
): [SliderControl, SliderControl, SwitchControl] {
  const { labels, ...rest } = hints
  const a = chooseControl(first, { ...rest, exact: false, label: labels?.[0] })
  const b = chooseControl(second, { ...rest, exact: false, label: labels?.[1] })
  if (a.type !== "slider" || b.type !== "slider") {
    throw new ChooseControlError("A linked pair is two values on sliders, like x and y. These two aren't.")
  }
  if ((a.unit ?? "") !== (b.unit ?? "")) {
    throw new ChooseControlError(`A linked pair moves together, so both values need one unit, not ${a.unit ?? "none"} and ${b.unit ?? "none"}.`)
  }
  const min = Math.min(a.min, b.min)
  const max = Math.max(a.max, b.max)
  const step = Math.min(a.step ?? 1, b.step ?? 1)
  const link: SwitchControl = { type: "switch", label: "Link", value: a.value === b.value }
  return [{ ...a, min, max, step }, { ...b, min, max, step }, link]
}

function toNumberField(slider: SliderControl): NumberControl {
  const field: NumberControl = { type: "number", value: slider.value, min: slider.min, max: slider.max }
  if (slider.step !== undefined) field.step = slider.step
  if (slider.unit !== undefined) field.unit = slider.unit
  return field
}

function choose(value: unknown, hints: ChooseControlHints): Control {
  const property = hints.property?.trim().toLowerCase()

  if (typeof value === "boolean") return { type: "switch", value }
  if (Array.isArray(value)) return fromTuple(value, hints)
  if (value !== null && typeof value === "object") return fromObject(value as Record<string, unknown>, hints)

  if (typeof value === "string") {
    const text = value.trim()
    if (GRADIENT_FUNCTION.test(text)) return { type: "gradient", value: text }
    if ((property === "box-shadow" && text && text.toLowerCase() !== "none") || (!property && SHADOW_SHORTHAND.test(text))) {
      return { type: "shadows", value: text }
    }
    const isBorderProp = property === "border" || /^border-(?:top|right|bottom|left)$/.test(property ?? "")
    if ((isBorderProp && text && text.toLowerCase() !== "none" && BORDER_STYLE_WORD.test(text)) || (!property && BORDER_SHORTHAND.test(text))) {
      const mode = BORDER_MULTI_WIDTH.test(text) ? "sides" : "all"
      return { type: "border", value: text, mode }
    }
    const color = colorFrom(text, property)
    if (color) return color
    if (property && COLOR_PROPERTY.test(property)) return { type: "color", value: text }
  }

  // A timing function: bare cubic-bezier(...) maps to the interactive cubic spring editor; named easings or project
  // easing lists stay a choice.
  if (typeof value === "string") {
    const text = value.trim()
    const bezier = !hints.options?.length ? CUBIC_BEZIER_FUNCTION.exec(text) : null
    if (bezier) {
      const curve: [number, number, number, number] = [Number(bezier[1]), Number(bezier[2]), Number(bezier[3]), Number(bezier[4])]
      if (curve.every(Number.isFinite)) return { type: "spring", mode: "cubic", duration: 0.3, curve }
    }
    const byProperty = property !== undefined && EASING_PROPERTY.test(property)
    if (byProperty || (!hints.options?.length && isEasing(text))) return easing(text, hints.options)
  }

  if (hints.options?.length && !isFontFamily(property)) return fromOptions(value, hints.options, property)

  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new ChooseControlError(`${value} isn't a number a control can hold.`)
    return fromNumber(value, hints.unit?.trim() ?? "", property)
  }
  if (typeof value === "string") return fromString(value.trim(), value, hints, property)

  throw new ChooseControlError(`There's no control for a value of type ${value === null ? "null" : typeof value}.`)
}

// A DialKit slider tuple: [default, min, max, step?]. Its unit and step come from the property when it has one.
function fromTuple(tuple: unknown[], hints: ChooseControlHints): SliderControl {
  const isTuple = (tuple.length === 3 || tuple.length === 4) && tuple.every((n) => typeof n === "number" && Number.isFinite(n))
  if (!isTuple) {
    throw new ChooseControlError(
      "A list is a slider only as [default, min, max] or [default, min, max, step], all numbers. For options, pass them as hints.options.",
    )
  }
  const [value, min, max, step] = tuple as [number, number, number, number?]
  if (min >= max) throw new ChooseControlError(`The slider's min (${min}) must be below its max (${max}).`)
  if (value < min || value > max) throw new ChooseControlError(`The slider's value (${value}) is outside ${min} to ${max}.`)
  const property = hints.property?.trim().toLowerCase()
  const known = property || hints.unit ? fromNumber(value, hints.unit?.trim() ?? "", property) : undefined
  const slider: SliderControl = {
    type: "slider",
    value,
    min,
    max,
    step: step ?? (known?.type === "slider" ? known.step : undefined) ?? dialkitStep(max - min),
  }
  const unit = known?.unit
  if (unit) slider.unit = unit
  return slider
}

// DialKit's step for a tuple without one: 0.01 for ranges up to 1, 0.1 up to 10, 1 up to 100, 10 above.
function dialkitStep(range: number): number {
  if (range <= 1) return 0.01
  if (range <= 10) return 0.1
  if (range <= 100) return 1
  return 10
}

// An object: a declaration with a type comes back as it is; a plain `{ x, y }` numeric pair is a 2D pad;
// any other plain object is a folder group of its keys.
function fromObject(object: Record<string, unknown>, hints: ChooseControlHints): Control {
  if (typeof object.type === "string") {
    if (object.type === "easing") {
      const rest = structuredClone(object) as Record<string, unknown>
      rest.type = "spring"
      if (rest.mode === undefined) rest.mode = "cubic"
      return rest as unknown as Control
    }
    if (KNOWN_TYPES.has(object.type)) return structuredClone(object) as unknown as Control
    if ((LATER_TYPES as readonly string[]).includes(object.type)) {
      throw new ChooseControlError(
        `FloatPrompt doesn't draw ${object.type} yet. Until it does, a duration is a slider and a timing function a choice.`,
      )
    }
    throw new ChooseControlError(`FloatPrompt has no control of type ${object.type}.`)
  }
  const keys = Object.keys(object)
  // Plain spring shorthand objects without an explicit `type` map directly to the unified `spring` editor.
  if (
    keys.every((k) => k === "visualDuration" || k === "bounce") &&
    typeof object.visualDuration === "number" &&
    Number.isFinite(object.visualDuration) &&
    object.visualDuration > 0 &&
    typeof object.bounce === "number" &&
    Number.isFinite(object.bounce)
  ) {
    return { type: "spring", visualDuration: object.visualDuration, bounce: Math.min(0.95, Math.max(-0.95, object.bounce)) }
  }
  if (
    keys.every((k) => k === "stiffness" || k === "damping" || k === "mass") &&
    typeof object.stiffness === "number" &&
    Number.isFinite(object.stiffness) &&
    typeof object.damping === "number" &&
    Number.isFinite(object.damping)
  ) {
    const mass = typeof object.mass === "number" && Number.isFinite(object.mass) ? object.mass : 1
    return { type: "spring", mode: "physics", stiffness: object.stiffness, damping: object.damping, mass }
  }
  if (
    keys.every((k) => k === "duration" || k === "curve") &&
    typeof object.duration === "number" &&
    Number.isFinite(object.duration) &&
    Array.isArray(object.curve) &&
    object.curve.length === 4 &&
    object.curve.every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    return {
      type: "spring",
      mode: "cubic",
      duration: object.duration,
      curve: object.curve as [number, number, number, number],
    }
  }
  if (
    keys.length === 2 &&
    typeof object.x === "number" &&
    Number.isFinite(object.x) &&
    typeof object.y === "number" &&
    Number.isFinite(object.y)
  ) {
    const unit = hints.unit?.trim() ?? ""
    const property = hints.property?.trim().toLowerCase()
    const sx = fromNumber(object.x, unit, property)
    const sy = fromNumber(object.y, unit, property)
    const u = (sx.type === "slider" ? sx.unit : undefined) ?? (sy.type === "slider" ? sy.unit : undefined) ?? (unit || undefined)
    let min = Math.min(sx.type === "slider" ? sx.min : 0, sy.type === "slider" ? sy.min : 0)
    let max = Math.max(sx.type === "slider" ? sx.max : 100, sy.type === "slider" ? sy.max : 100)
    let step = Math.min(sx.type === "slider" ? (sx.step ?? 1) : 1, sy.type === "slider" ? (sy.step ?? 1) : 1)
    if (u === "%" && object.x >= 0 && object.x <= 100 && object.y >= 0 && object.y <= 100) {
      min = 0
      max = 100
      step = 1
    }
    return {
      type: "pad",
      value: { x: roundTo(object.x, step), y: roundTo(object.y, step) },
      x: { min, max, step },
      y: { min, max, step },
      ...(u ? { unit: u } : {}),
    }
  }
  const controls: Record<string, Control> = {}
  let open = true
  for (const [key, child] of Object.entries(object)) {
    if (key === "_collapsed") {
      open = child !== true
      continue
    }
    controls[key] = chooseControl(child)
  }
  return open ? { type: "group", controls } : { type: "group", open: false, controls }
}

// A color string: hex, rgb, hsl, oklch and the other color functions, a named color, or a CSS variable in a color
// property. Alpha when the value has it. A named color counts only when the property isn't a known other kind.
function colorFrom(text: string, property: string | undefined): Control | undefined {
  const colorProperty = property !== undefined && COLOR_PROPERTY.test(property)
  if (COLOR_EXPRESSION.test(text)) return { type: "color", expr: text }
  if (HEX.test(text)) return withAlpha(text, text.length === 5 || text.length === 9)
  if (COLOR_FUNCTION.test(text)) return withAlpha(text, functionHasAlpha(text))
  const lower = text.toLowerCase()
  if (NAMED_COLORS.has(lower)) {
    const otherKind = property !== undefined && !colorProperty && !property.startsWith("--")
    if (!otherKind) return withAlpha(text, lower === "transparent")
  }
  if (colorProperty && CSS_VAR.test(text)) return { type: "color", value: text }
  return undefined
}

function withAlpha(value: string, alpha: boolean): Control {
  return alpha ? { type: "color", value, alpha: true } : { type: "color", value }
}

function functionHasAlpha(text: string): boolean {
  const inside = text.slice(text.indexOf("(") + 1, text.lastIndexOf(")"))
  if (inside.includes("/")) return true
  return inside.split(",").length === 4
}

const isFontFamily = (property: string | undefined) => property === "font-family"

// A number, with its unit, by what the property or the unit says it is.
function fromNumber(value: number, unit: string, property: string | undefined): Control {
  const u = unit.toLowerCase()

  if (property === "font-size") return fontSize(value, u || FONT_SIZE.defaultUnit)
  if (property === "font-weight") {
    const step = value % 100 !== 0 ? FONT_WEIGHT.variableStep : FONT_WEIGHT.step
    return { ...slider(value, FONT_WEIGHT.min, FONT_WEIGHT.max, step, ""), snaps: FONT_WEIGHT_SNAPS }
  }
  if (property === "line-height" && !u) return slider(value, LINE_HEIGHT.min, LINE_HEIGHT.max, LINE_HEIGHT.step, "")
  if (property === "letter-spacing") return letterSpacing(value, u)
  if (property !== undefined && OPACITY_PROPERTY.test(property)) {
    return u === "%" ? slider(value, 0, 100, OPACITY.percentStep, "%") : slider(value, OPACITY.min, OPACITY.max, OPACITY.step, "")
  }
  if (property === "scale") return slider(value, SCALE.min, SCALE.max, SCALE.step, "")
  if (property === "z-index") return slider(value, Math.min(-10, value), Math.max(100, value), 1, "")
  if (property === "column-count") return slider(value, Math.min(1, value), Math.max(12, value), 1, "")
  if (property !== undefined && DURATION_PROPERTY.test(property)) return duration(value, u || DURATION.defaultUnit)
  if (property !== undefined && ANGLE_PROPERTY.test(property)) return angle(value, u || ANGLE.defaultUnit)
  if (property !== undefined && LENGTH_PROPERTY.test(property)) return length(value, u || LENGTH.defaultUnit)
  if (property === "line-height") return length(value, u)

  if (DURATION_UNITS.has(u)) return duration(value, u)
  if (u in ANGLE_UNITS) return angle(value, u)
  if (u) return length(value, u)
  return inferred(value)
}

function length(value: number, unit: string): SliderControl {
  const step = LENGTH.step[unit] ?? LENGTH.otherStep
  const leastMax = LENGTH.leastMax[unit] ?? LENGTH.otherLeastMax
  const max = Math.max(ceilTo(Math.abs(value) * LENGTH.scale, step), leastMax)
  // A negative length (a pulled-in margin) gets the same reach on both sides.
  return slider(value, value < 0 ? -max : 0, max, step, unit)
}

function fontSize(value: number, unit: string): SliderControl {
  const step = FONT_SIZE.step[unit] ?? LENGTH.step[unit] ?? LENGTH.otherStep
  const min = Math.min(FONT_SIZE.min[unit] ?? 0, value)
  const max = Math.max(ceilTo(value * FONT_SIZE.scale, step), min + step)
  return slider(value, min, max, step, unit)
}

function letterSpacing(value: number, unit: string): SliderControl {
  if (unit === "px") {
    const { min, max, pxPerEm, pxStep } = LETTER_SPACING
    return slider(value, roundTo(min * pxPerEm, pxStep), roundTo(max * pxPerEm, pxStep), pxStep, "px")
  }
  return slider(value, LETTER_SPACING.min, LETTER_SPACING.max, LETTER_SPACING.step, LETTER_SPACING.unit)
}

function duration(value: number, unit: string): SliderControl {
  const step = DURATION.step[unit] ?? DURATION.msStep
  const leastMax = DURATION.leastMax[unit] ?? DURATION.msLeastMax
  return slider(value, 0, Math.max(ceilTo(value * DURATION.scale, step), leastMax), step, unit)
}

// In degrees as the table says; another angle unit gets the same range and a 1 degree step, written in that unit.
function angle(value: number, unit: string): SliderControl {
  const per = ANGLE_UNITS[unit] ?? 1
  const inUnit = (degrees: number) => roundTo(degrees * per, ANGLE_PRECISION)
  const degrees = value / per
  const step = inUnit(ANGLE.step)
  if (degrees >= ANGLE.min && degrees <= ANGLE.max) return slider(value, inUnit(ANGLE.min), inUnit(ANGLE.max), step, unit)
  if (degrees > ANGLE.max && degrees <= ANGLE.turn) return slider(value, 0, inUnit(ANGLE.turn), step, unit)
  const reach = Math.ceil(Math.abs(degrees) / ANGLE.turn) * ANGLE.turn
  return slider(value, inUnit(-reach), inUnit(reach), step, unit)
}
const ANGLE_PRECISION = 0.0001

// DialKit's ranges for a bare number with nothing else known.
function inferred(value: number): SliderControl {
  if (value < 0) return slider(value, value * 3, -value * 3, 1, "")
  if (value <= 1) return slider(value, 0, 1, 0.01, "")
  if (value <= 10) return slider(value, 0, roundTo(value * 3, 0.1), 0.1, "")
  if (value <= 100) return slider(value, 0, roundTo(value * 3, 1), 1, "")
  return slider(value, 0, roundTo(value * 3, 10), 10, "")
}

function slider(value: number, min: number, max: number, step: number, unit: string): SliderControl {
  // Round initial values to the control's step so computed subpixels like 507.047px display cleanly as 507px.
  value = roundTo(value, step)
  const control: SliderControl = { type: "slider", value, min: Math.min(min, value), max: Math.max(max, value), step }
  if (unit) control.unit = unit
  return control
}

// A string that isn't a color: a number with its unit, a keyword, an easing, a font, an image or free text.
function fromString(text: string, raw: string, hints: ChooseControlHints, property: string | undefined): Control {
  if (isFontFamily(property)) return fontFamily(text, hints.options)
  if (property === "text-align") return textAlign(text)

  const image = IMAGE_URL.exec(text)
  if (image?.[2]) return { type: "image", images: [image[2]], value: 0 }
  if (property !== undefined && IMAGE_PROPERTY.test(property) && text !== "none") return { type: "image", images: [text], value: 0 }
  if (!/\s/.test(text) && IMAGE_FILE.test(text)) return { type: "image", images: [text], value: 0 }

  const dimension = DIMENSION.exec(text)
  if (dimension) return fromNumber(Number(dimension[1]), dimension[2] || (hints.unit?.trim() ?? ""), property)

  if (CSS_VAR.test(text)) {
    throw new ChooseControlError(
      `${text} is a CSS variable, and its value isn't known here. Pass its value, or its property when it's a color.`,
    )
  }
  const weight = property === "font-weight" ? FONT_WEIGHT.keywords[text.toLowerCase()] : undefined
  if (weight !== undefined) return fromNumber(weight, "", property)
  if (property === "letter-spacing" && text.toLowerCase() === "normal") return letterSpacing(0, LETTER_SPACING.unit)
  if (property !== undefined && isNumericProperty(property)) {
    throw new ChooseControlError(
      `${property} is ${text}, which has no number to slide. Ask the person which value to start from.`,
    )
  }

  if (raw.includes("\n") || text.length > TEXTAREA_MIN_CHARS) return { type: "textarea", value: raw }
  return { type: "text", value: raw }
}

function isNumericProperty(property: string): boolean {
  return (
    LENGTH_PROPERTY.test(property) ||
    DURATION_PROPERTY.test(property) ||
    ANGLE_PROPERTY.test(property) ||
    OPACITY_PROPERTY.test(property) ||
    NUMBER_PROPERTY.test(property) ||
    ["font-size", "font-weight", "line-height", "letter-spacing", "scale"].includes(property)
  )
}

function isEasing(text: string): boolean {
  return (NAMED_EASINGS as readonly string[]).includes(text.toLowerCase()) || EASING_FUNCTION.test(text)
}

// A timing function: a choice of the project's easings, then the named ones. The current value is always an option.
// The named ones are CSS keywords, so they show in plain words ("Ease in out") and set their keyword.
function easing(text: string, projectEasings: ChooseControlHints["options"]): Control {
  const options = unique([...(projectEasings ?? []).map(optionLabel), ...NAMED_EASINGS])
  if (!options.includes(text)) options.unshift(text)
  return listFrom(text, options.map((o) => optionObject(o, "transition-timing-function")))
}

// A font family: a dropdown of the fonts the page loads, then the system fonts. The value is the stack's first font.
function fontFamily(text: string, pageFonts: ChooseControlHints["options"]): Control {
  const first = (text.split(",")[0] ?? "").trim().replace(/^(['"])(.*)\1$/, "$2")
  if (!first) throw new ChooseControlError("The font family is empty. Ask the person which font to start from.")
  const system = [...SYSTEM_FONTS] as string[]
  const onPage = unique((pageFonts ?? []).map(optionLabel)).filter((f) => !system.includes(f))
  if (!onPage.includes(first) && !system.includes(first)) onPage.unshift(first)
  if (!onPage.length) return { type: "select", options: system, value: first }
  return {
    type: "select",
    groups: [
      { label: "On this page", options: onPage },
      { label: "System", options: system },
    ],
    value: first,
  }
}

// Text alignment: left, center and right, shown as their icons, with the current one chosen; justify too when the text
// is justified. `start`, `end` and the browsers' own forms show as the one they are (TEXT_ALIGN_SAME), never as another.
function textAlign(text: string): Control {
  const lower = text.toLowerCase()
  const value = TEXT_ALIGN_SAME[lower] ?? lower
  if (!TEXT_ALIGN_ALL.includes(value)) {
    throw new ChooseControlError(`text-align is ${text}, which isn't left, center, right or justify. Ask the person.`)
  }
  const options = value === "justify" ? TEXT_ALIGN_ALL : TEXT_ALIGN_OPTIONS
  return listFrom(value, options.map((o) => ({ ...optionObject(o, "text-align"), icon: TEXT_ALIGN_ICONS[o] })))
}

function optionLabel(option: string | number | ChoiceOptionObject): string {
  return typeof option === "object" ? option.label : String(option)
}

function unique(list: string[]): string[] {
  return [...new Set(list)]
}

/**
 * One option as an object. For a CSS property, an option that's a CSS keyword shows in plain words and keeps the
 * keyword as its value: `row` is `{ label: "Row", value: "row" }`. Words a person wrote stay as they are.
 */
function optionObject(o: string | number | ChoiceOptionObject, property: string | undefined): ChoiceOptionObject {
  if (typeof o === "object") return { ...o }
  const text = String(o)
  if (property !== undefined && KEYWORD.test(text)) {
    const label = keywordWords(text)
    return label === text ? { label } : { label, value: text }
  }
  return { label: text }
}

const valueOf = (o: ChoiceOptionObject): string => o.value ?? o.label

// Options given by the caller: on and off is a switch; otherwise tabs, a vertical list, or a long list.
function fromOptions(value: unknown, options: NonNullable<ChooseControlHints["options"]>, property: string | undefined): Control {
  const objects = options.map((o) => optionObject(o, property))
  const labels = objects.map(valueOf)
  const onOff = onOffSwitch(value, labels)
  if (onOff) return onOff
  const current = typeof value === "string" || typeof value === "number" ? String(value) : undefined
  if (current === undefined) {
    throw new ChooseControlError(`A value of type ${typeof value} can't be one of these options. Ask the person.`)
  }
  if (property === "font-family") return fontFamily(current, options)
  // Strict selection from bare CSS custom property names (`--space-4`, `--accent`) uses the inline `token` picker.
  if (CSS_TOKEN_NAME.test(current) && labels.every((l) => CSS_TOKEN_NAME.test(l)) && labels.includes(current)) {
    return {
      type: "token",
      value: current,
      tokens: objects.map((o) => ({
        name: valueOf(o),
        value: o.desc ?? o.end ?? valueOf(o),
        ...(o.swatch ? { swatch: o.swatch } : {}),
      })),
    }
  }
  return listFrom(current, objects)
}

const ON_OFF: Array<[on: string, off: string]> = [
  ["on", "off"],
  ["true", "false"],
]

// Never a choice of On and Off: that's a switch.
function onOffSwitch(value: unknown, labels: string[]): Control | undefined {
  if (labels.length !== 2) return undefined
  const lower = labels.map((l) => l.toLowerCase())
  for (const [on, off] of ON_OFF) {
    if (lower.includes(on) && lower.includes(off)) {
      const v = typeof value === "boolean" ? value : String(value).toLowerCase() === on
      return { type: "switch", value: v }
    }
  }
  return undefined
}

const isRich = (o: ChoiceOptionObject) => Boolean(o.desc || o.thumb || o.swatch || o.end || o.disabled)

// Picks tabs, a vertical choice, a dropdown or compact rows from the options' count and parts. `value` is the chosen
// option's value: its keyword where its words differ, else its words.
function listFrom(value: string, options: ChoiceOptionObject[]): Control {
  const values = options.map(valueOf)
  if (!values.includes(value)) {
    throw new ChooseControlError(`The current value ${value} isn't one of the options (${values.join(", ")}). Ask the person.`)
  }
  const allIcons = options.every((o) => o.icon)
  const anyRich = options.some(isRich)
  const words = options.map(plainWords)

  // Options that are icons sit side by side as icon tabs, like Figma's Align. Each icon is keyed by its option's value.
  if (allIcons && !anyRich && options.length >= TABS_OPTION_COUNT && options.length <= ICON_TABS_MAX) {
    return { type: "tabs", options: words, value, icons: Object.fromEntries(options.map((o) => [valueOf(o), o.icon as string])) }
  }
  // Exactly two short options render as tabs; labels longer than TABS_MAX_LABEL_CHARS overflow a compact tab button
  // and belong in a vertical choice list instead.
  if (options.length === TABS_OPTION_COUNT && !anyRich && !allIcons && options.every((o) => o.label.length <= TABS_MAX_LABEL_CHARS)) {
    return { type: "tabs", options: words, value }
  }
  // More than CHOICE_MAX_OPTIONS (6) plain options become a select dropdown.
  if (options.length > CHOICE_MAX_OPTIONS && !anyRich && !options.some((o) => o.icon)) {
    return { type: "select", options: words, value }
  }
  // Long rich lists (> CHOICE_MAX_OPTIONS with pictures/swatches/notes) use compact capped rows; icon-only grids stay unconstrained.
  if (options.length > CHOICE_MAX_OPTIONS && anyRich) {
    return { type: "choice", layout: "compact", cap: COMPACT_CAP, options: options.map(plainOption), value }
  }
  // Three or more, or two with pictures or notes: a vertical list.
  return { type: "choice", options: options.map(plainOption), value }
}

// An option's words, and its value where it differs, for tabs and dropdowns: just its words when they're its value.
function plainWords(o: ChoiceOptionObject): string | OptionWords {
  return o.value === undefined || o.value === o.label ? o.label : { label: o.label, value: o.value }
}

// An option with nothing but its words is written as its words.
function plainOption(o: ChoiceOptionObject): ChoiceOption {
  const { value, ...rest } = o
  const out = value === undefined || value === o.label ? rest : o
  return Object.keys(out).length === 1 ? out.label : out
}

function decimals(step: number): number {
  const text = String(step)
  const dot = text.indexOf(".")
  return dot === -1 ? 0 : text.length - dot - 1
}

/** A number on a step's grid, with the step's own decimals: roundTo(507.047, 1) is 507. */
export function roundTo(x: number, step: number): number {
  return Number((Math.round(x / step) * step).toFixed(decimals(step)))
}

function ceilTo(x: number, step: number): number {
  return Number((Math.ceil(x / step - 1e-9) * step).toFixed(decimals(step)))
}
