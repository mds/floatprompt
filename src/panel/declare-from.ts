// declareFrom(element): builds a panel declaration for a picked element from its computed styles, grouped like a design
// inspector (Content, Layout, Spacing, Typography, Fill, Stroke, Effects), omitting empty groups. Focuses on the visual
// properties people adjust most rather than exposing every CSS property.
//
// - Every control is picked by chooseControl from what the value is, and bound to the element with `target` (a stable
//   selector built for it) and `property`, so it drives the page live.
// - `value` is left out wherever the page gives the same value back, so FloatPrompt reads the code from the page each
//   time it draws, and again when hot reload rewrites the styles. It's written where the page's own form doesn't read in
//   the control's terms (a line height in px shown as a ratio, `normal` letter spacing, a choice).
// - `source` is left out, since the page can't say which file and line set a value, unless `sources` gives it.
// - The site's tokens (its CSS variables on :root and the element's ancestors) are offered, never required: its colors
//   as every color control's project colors, and a length scale on a length whose value matches one of its tokens.
//
// The part that reads the DOM is small (declareFrom, pageTokens, selectorFor); the rules are plain functions on plain
// data (declarationFrom), so they're tested without a browser.

import { CORNER_SHAPE_PROPERTY, cornerShapePercent, isOwn, readColor, TEXT_PROPERTY, wordsOf, wordsOnly } from "./bind.ts"
import { parseTracks } from "./grid.ts"
import { withoutPageRoom } from "./parts/page-room.ts"
import { INHERITED, indexTokens, isScaleStep, linkFor, reachOf, ruleFor, stepPrefix, suspendStates, type TokenIndex } from "./token-probe.ts"
import { LONGHANDS, moduleClass, shorthandsOf } from "./css-shorthands.ts"
import { isUtilityClass } from "./utility-class.ts"
import { colorFormat, lightDarkParts, readableColor, type Via } from "./token-format.ts"
import { createTokenPolicy } from "./token-policy.ts"
import { px, SIDES, TOKEN_LENGTH, tokenPx } from "./lengths.ts"
import { chooseControl, ChooseControlError, FONT_WEIGHT, type ChooseControlHints } from "./choose-control.ts"
import type { ColorControl, Control, Declaration, NumberControl, PageToken, RuleRef, SidesMode, SliderControl, StyleSnapshot, TopGroup } from "./types.ts"
export type { PageToken, StyleSnapshot } from "./types.ts"

/** Replaced elements honor CSS width and height even when computed `display` is `"inline"`. */
const REPLACED_TAGS = new Set(["svg", "img", "video", "canvas", "iframe", "object", "embed"])

/** Inspector groups in canonical display order. */
export const DECLARE_GROUPS = ["Content", "Layout", "Spacing", "Typography", "Fill", "Stroke", "Effects"] as const
type GroupName = (typeof DECLARE_GROUPS)[number]


export interface DeclareFromOptions {
  /** The panel's name. Defaults to the element's: its data-floatid, its id, its first class or its tag, in words. */
  panel?: string
  /** The selector the values bind to. Defaults to a stable selector built for the element (selectorFor). */
  target?: string
  /**
   * Where each property is set in the source, by CSS property: `{ padding: "src/card.css:8" }`. A property falls back
   * to its shorthands' entries, nearest first (css-shorthands.ts): `padding-top` to `padding-block-start`,
   * `padding-block`, then `padding`; a border part to its `border-*`, then `border`; `background-color` to
   * `background`. Without it, `source` is left out.
   */
  sources?: Record<string, string>
  /** Offer the page's tokens. On unless false. */
  tokens?: boolean
}


/** Reads any CSS color as hex (#RRGGBB or #RRGGBBAA), or nothing when it isn't a color. */
export type ColorReader = (text: string) => string | undefined

/** At most this many project colors in a picker: two rows of swatches across the popover. */
export const PROJECT_COLORS_MAX = 16

const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)$/
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"] as const
const words = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export { px } from "./lengths.ts"

/**
 * Initial sides grouping from an element's four values (top, right, bottom, left):
 * - all four at 0 -> "sides" (expanded so dragging one grip adds just that side);
 * - all four equal and non-zero -> "all";
 * - symmetric top/bottom and left/right pairs -> "axes" (X and Y linked);
 * - anything else -> "sides".
 */
export function sidesModeOf(top: number, right: number, bottom: number, left: number): SidesMode {
  if (top === 0 && right === 0 && bottom === 0 && left === 0) return "sides"
  if (top === right && right === bottom && bottom === left) return "all"
  if (top === bottom && left === right) return "axes"
  return "sides"
}

/** A token's scale: the tokens that share its name up to its last part (`--space-6` is on `--space-`). */
const scaleOf = (name: string): string => {
  // A step number at the end names its scale as what comes before it (`--size-7`, `--md-ref-palette-primary40`); a
  // one-word token (`--radius`, `--spacing`) is a scale of its own, never every one-word token's.
  const step = stepPrefix(name)
  if (step) return step.prefix
  const cut = name.lastIndexOf("-")
  return cut <= 1 ? name : name.slice(0, cut + 1)
}

/**
 * The length scale a value is on, when one of the page's tokens holds it: every token on the matching token's scale,
 * by name, in px and in order. Nothing when no token holds the value.
 */
export function tokenScale(value: number, tokens: readonly PageToken[], rootFontSize: number, property?: string): Record<string, number> | undefined {
  // Zero never matches a length token by value alone (a `:root` variable at 0px like `--hero-offset` must not stamp
  // onto every 0px radius, padding, or margin slider; real `var(--x)` links are handled by `tokenOf`).
  if (value === 0) return undefined
  const lengths = tokens
    .filter((t) => !property || fits(property, t.name))
    .map((t) => ({ name: t.name, px: tokenPx(t.value, rootFontSize) }))
    .filter((t): t is { name: string; px: number } => t.px !== undefined)
  const match = lengths.find((t) => t.px === value)
  if (!match) return undefined
  const scale = scaleOf(match.name)
  const on = scale === match.name ? [match] : lengths.filter((t) => t.name.startsWith(scale) && !t.name.slice(scale.length).includes("-"))
  return Object.fromEntries([...on].sort((a, b) => a.px - b.px).map((t) => [t.name, t.px]))
}

/** A token's kind, from the words of its name: spacing, type (font size), line height, corner, or none it says. */
type TokenKind = "spacing" | "type" | "leading" | "corner" | undefined
function kindOf(name: string): TokenKind {
  // By whole words between its dashes and underscores (so `round` won't match `background` and `text` won't
  // match `context`): Tailwind's `--text-sm--line-height` is a line height, `--text-sm` a font size.
  const words = name.toLowerCase().replace(/^--/, "").split(/[-_]+/)
  const has = (...w: string[]) => w.some((x) => words.includes(x))
  if (has("leading", "lh") || (has("line") && has("height"))) return "leading"
  if (has("radius", "radii", "rounded", "round", "corner", "corners")) return "corner"
  // A spacing word at the end names a spacing token whatever comes before it (`--label-gap`, `--body-padding`).
  const spacingWords = ["space", "spacing", "gap", "gutter", "pad", "padding", "margin", "inset", "stack", "size", "sizes"]
  if (spacingWords.includes(words.at(-1) ?? "")) return "spacing"
  if (has("font", "text", "type", "typescale", "fs", "heading", "display", "body", "title", "label", "headline")) return "type"
  if (has(...spacingWords)) return "spacing"
  return undefined
}

/** The kind of token a property takes. */
function kindFor(property: string): TokenKind {
  if (property === "font-size" || property === "letter-spacing") return "type"
  if (property === "line-height") return "leading"
  if (/radius$/.test(property)) return "corner"
  return "spacing"
}

/**
 * Whether a token's name could be a value of a property's kind: a spacing scale isn't offered for a font size, nor a type
 * scale for padding, nor a line height for either, nor any of them for a corner. A name that
 * says nothing of its kind (`--gutter` aside, `--x-3`) fits anything.
 */
function fits(property: string, name: string): boolean {
  const kind = kindOf(name)
  return kind === undefined || kind === kindFor(property)
}

/**
 * A rule that's one of the element's own utility classes (`.text-white`, `.md\:p-8`), marked with the class: the agent
 * changes the className, never the shared rule.
 */
function utilityMarked(element: Element, rule: RuleRef | undefined): RuleRef | undefined {
  if (!rule || rule.inherited) return rule
  const cls = [...element.classList].find((c) => `.${CSS.escape(c)}` === rule.selector.trim())
  return cls && isUtilityClass(cls.replace(/^(?:[a-z0-9-]+:)+/, "")) ? { ...rule, utilityClass: cls } : rule
}

/** A step's own scale: every token sharing its name up to the step, by px, in order. */
function scaleNamed(name: string, tokens: readonly PageToken[], rootFontSize: number, measure?: (name: string) => number | undefined): Record<string, number> | undefined {
  const scale = scaleOf(name)
  const on = tokens
    .filter((t) => t.name.startsWith(scale) && /^a?\d+(?:\.\d+)?$/i.test(t.name.slice(scale.length)))
    // A fluid step (`clamp()`) measured by the browser.
    .map((t) => ({ name: t.name, px: tokenPx(t.value, rootFontSize) ?? measure?.(t.name) }))
    .filter((t): t is { name: string; px: number } => t.px !== undefined)
  return on.length ? Object.fromEntries(on.sort((a, b) => a.px - b.px).map((t) => [t.name, t.px])) : undefined
}

/** Resolves all color tokens in one pass for both swatch pickers and palette snaps. */
function resolveColorTokens(
  tokens: readonly PageToken[],
  color: ColorReader,
  isStep?: (name: string) => boolean,
): { palette: Array<{ value: string; name: string; css: string }>; swatches: Array<{ name: string; hex: string }> } {
  const palette: Array<{ value: string; name: string; css: string }> = []
  const swatches: Array<{ name: string; hex: string }> = []
  const seen = new Set<string>()
  for (const t of tokens) {
    const format = colorFormat(t.value)
    const readable = readableColor(t.value, format)
    const paletteHex = color(readable)
    const swatchHex = readable === t.value ? paletteHex : color(t.value)
    if (swatchHex !== undefined) swatches.push({ name: t.name, hex: swatchHex })
    if (!paletteHex || seen.has(t.name)) continue
    seen.add(t.name)
    palette.push({ value: paletteHex.toUpperCase(), name: t.name.replace(/^--/, ""), css: format === "hsl-channels" ? `hsl(var(${t.name}))` : `var(${t.name})` })
  }
  // A semantic token before a palette step of the same color (`--primary` over `--blue-11`), so its name is the one
  // written: a hard step would stop following the theme.
  const ordered = isStep ? [...palette.filter((p) => !isStep(`--${p.name}`)), ...palette.filter((p) => isStep(`--${p.name}`))] : palette
  return { palette: ordered, swatches }
}

function pickColorSwatches(swatches: ReadonlyArray<{ name: string; hex: string }>, currentHex?: string): Record<string, string> | undefined {
  if (!swatches.length) return undefined
  const ordered = currentHex ? [...swatches.filter((t) => t.hex === currentHex), ...swatches.filter((t) => t.hex !== currentHex)] : swatches
  return Object.fromEntries(ordered.slice(0, PROJECT_COLORS_MAX).map((t) => [t.name, t.hex]))
}

/** The page's color tokens as hex, the one holding the current color first, at most PROJECT_COLORS_MAX. */
export function colorTokens(tokens: readonly PageToken[], color: ColorReader, current?: string): Record<string, string> | undefined {
  const colors = tokens.map((t) => ({ name: t.name, hex: color(t.value) })).filter((t): t is { name: string; hex: string } => t.hex !== undefined)
  return pickColorSwatches(colors, current ? color(current) : undefined)
}

/** A panel's name from the element's own: "pricing-card" is "Pricing card", "heroTitle" is "Hero title". */
export function nameWords(raw: string): string {
  const spaced = raw
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_.]+/g, " ")
    .trim()
    .toLowerCase()
  return words(spaced || "Element")
}

/**
 * The control for one CSS property's computed value, picked by chooseControl and bound to the target, or nothing when
 * the value can't be a control (`auto`, `none`, a value with no number to slide).
 */
export function controlFor(
  property: string,
  text: string,
  label: string,
  target: string,
  extra: { hints?: ChooseControlHints; value?: "page" | "keep"; tokens?: Record<string, number> | Record<string, string>; source?: string } = {},
): Control | undefined {
  let c: Control
  try {
    c = chooseControl(text, { property, ...extra.hints })
  } catch (error) {
    if (error instanceof ChooseControlError) return undefined
    throw error
  }
  const out = { ...c, label, target, property } as Control & { value?: unknown }
  if ((extra.value ?? "page") === "page") delete out.value
  // A color's tokens are colors, a length's are numbers: the caller gives the ones its property takes.
  if (extra.tokens && Object.keys(extra.tokens).length) {
    if (out.type === "color") (out as ColorControl).tokens = extra.tokens as Record<string, string>
    else if (out.type === "slider" || out.type === "number") (out as SliderControl | NumberControl).tokens = extra.tokens as Record<string, number>
  }
  if (extra.source) out.source = extra.source
  return out as Control
}

/** The source for a property: its own entry, or its shorthand's (`padding-top` falls back to `padding`). */
function sourceOf(sources: Record<string, string> | undefined, property: string): string | undefined {
  if (!sources) return undefined
  if (sources[property]) return sources[property]
  // Its shorthands, nearest first (css-shorthands.ts): a side falls back to its all-around value, a border part to the
  // border.
  for (const shorthand of shorthandsOf(property)) if (sources[shorthand]) return sources[shorthand]
  return property.startsWith("border-") && !property.endsWith("radius") ? sources.border : undefined
}

/** True when a CSS background-image value is a single linear-gradient(...) or radial-gradient(...) layer. */
function isSingleGradient(css: string): boolean {
  const s = css.trim()
  if (!/^(?:linear|radial)-gradient\(/i.test(s) || !s.endsWith(")")) return false
  let depth = 0
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === "(") depth++
    else if (ch === ")") {
      depth--
      if (depth === 0 && i < s.length - 1) return false
    } else if (ch === "," && depth === 0) return false
  }
  return depth === 0
}

/**
 * The declaration for an element, from its computed styles (the rules; declareFrom reads the page). `target` is the
 * selector every control binds to.
 */
export function declarationFrom(snap: StyleSnapshot, target: string, panel: string, color: ColorReader, options: Pick<DeclareFromOptions, "sources" | "tokens"> = {}): Declaration {
  const s = (p: string) => snap.style(p).trim()
  const offerTokens = options.tokens !== false
  const groups = new Map<GroupName, Record<string, Control>>()
  const put = (group: GroupName, id: string, raw: Control | undefined) => {
    const c = raw && withScope(raw)
    if (!c) return
    const set = groups.get(group) ?? {}
    set[id] = c
    groups.set(group, set)
  }
  const source = (p: string) => sourceOf(options.sources, p)
  const { tokenOf, mediaHelp, asToken, snapsFor, withOthers, oneToken } = createTokenPolicy(snap, offerTokens)
  // A token control keeps the element it came from and the rule that names the token so the record identifies both.
  const naming = (property: string, kind: "length" | "color"): { element: string; rule?: RuleRef } => {
    const rule = offerTokens ? snap.ruled?.(property, kind) : undefined
    return { element: target, ...(rule ? { rule } : {}) }
  }
  // The element's own values carry how many elements share its classes, and its inline declaration when one sets it,
  // inside groups too.
  const withScope = (c: Control): Control => {
    const inner = (c as { controls?: Record<string, Control> }).controls
    if (inner) return { ...c, controls: Object.fromEntries(Object.entries(inner).map(([k, x]) => [k, withScope(x)])) } as Control
    const sides = (c as { sides?: Control[] }).sides
    const withSides = sides ? ({ ...c, sides: sides.map(withScope) } as Control) : c
    if (c.target !== target || !c.property) return withSides
    const inline = offerTokens ? snap.inlineText?.(c.property) : undefined
    const many = snap.instances && snap.instances > 1 ? { instances: snap.instances } : {}
    return { ...withSides, ...many, ...(inline ? { inline } : {}) }
  }
  // No rule FloatPrompt can read and no inline style sets it, nor an ancestor's for an inherited value: the browser's own
  // default, or a stylesheet from another origin.
  const fromBrowser = (property: string, kind: "length" | "color" = "length"): { fromBrowser: true | "unreadable" } | Record<string, never> => {
    if (!offerTokens || !snap.ruled || !snap.inline || snap.inline(property) || snap.linked?.(property, kind)) return {}
    return { fromBrowser: snap.unreadable?.().length ? "unreadable" : true }
  }
  const lengthControl = (property: string, label: string, text = s(property), value: "page" | "keep" = "page", allowToken = true) => {
    // A token written as a plain length (`24px`, `1.5rem`) is that token, in its own unit; anything else it holds
    // (a calc(), another var()) stays the element's own value.
    const token = allowToken ? tokenOf(property, "length") : undefined
    if (token && TOKEN_LENGTH.test(token.value) && token.offset === 0) return { ...asToken(controlFor(property, token.value, label, target, { value, ...(source(property) ? { source: source(property) } : {}) }), token), ...naming(property, "length") } as Control
    // A token this value is built on with an offset (shadcn's `calc(var(--radius) - 2px)`): the element's own value
    // shows, and a change writes the base token, less the offset, in its own unit (token-format.ts).
    const shown = px(text)
    if (token && TOKEN_LENGTH.test(token.value) && shown !== undefined) {
      const unit = /rem$/.test(token.value) ? "rem" : /em$/.test(token.value) ? "em" : "px"
      const c = controlFor(property, `${shown}px`, label, target, { value })
      const em = unit === "em" ? { em: px(s("font-size")) ?? 16 } : {}
      if (c) return { ...asToken(c, token), ...naming(property, "length"), via: { unit, offset: token.offset, ...em }, help: `Sets ${token.name}, so everything built on it changes too.` } as Control
    }
    const n = px(text)
    if (n === undefined) return undefined
    // The scale of the step the element's rule names, when it names one (`--space-4` is on --space-*, whatever other
    // token shares its value); else the scale its value is on.
    const step = offerTokens ? snap.linked?.(property, "length") : undefined
    const tokens = offerTokens ? ((step && snap.isStep?.(step.name) ? scaleNamed(step.name, snap.tokens, snap.rootFontSize, snap.measure) : undefined) ?? tokenScale(n, snap.tokens, snap.rootFontSize, property)) : undefined
    const made = controlFor(property, `${n}px`, label, target, { value, ...(tokens ? { tokens } : {}), ...(source(property) ? { source: source(property) } : {}) })
    const rule = offerTokens ? snap.ruled?.(property, "length") : undefined
    const c = made ? ({ ...made, ...mediaHelp(property, "length"), ...(rule ? { rule } : fromBrowser(property)) } as Control) : made
    const snaps = c?.type === "slider" && c.unit === "px" ? snapsFor(property, tokens, c.max) : undefined
    return snaps?.length ? { ...(c as SliderControl), snaps } : c
  }
  const length = (group: GroupName, property: string, label: string, text = s(property)) => put(group, property, lengthControl(property, label, text))
  // The project's palette and color swatches, resolved in one token pass per pick for every color control.
  let resolvedColors: { palette: Array<{ value: string; name: string; css: string }>; swatches: Array<{ name: string; hex: string }> } | undefined
  const colorOf = (group: GroupName, property: string, label: string, text = s(property)) => {
    const hex = color(text)
    if (!hex) return
    resolvedColors ??= offerTokens ? resolveColorTokens(snap.tokens, color, snap.isStep) : { palette: [], swatches: [] }
    const tokens = offerTokens ? pickColorSwatches(resolvedColors.swatches, hex) : undefined
    const made = controlFor(property, hex, label, target, { ...(tokens ? { tokens } : {}), ...(source(property) ? { source: source(property) } : {}) })
    // The project's palette, as places the color settles on: on one of its tokens' colors, it's written `var(--blue-9)`.
    // Every color token, never capped as the swatches are (Tailwind has some 250), shadcn's bare channels read through
    // hsl() and written so.
    const { palette } = resolvedColors
    const c = made && palette.length ? ({ ...made, snaps: palette } as Control) : made
    // A color token keeps its own form when it's written back: oklch stays oklch, shadcn's bare channels stay channels.
    const token = tokenOf(property, "color")
    // A light-dark() token: the branch the element shows is the one edited, in its own form, with the other branch kept.
    // Which branch: the one whose color the element has.
    const both = token ? lightDarkParts(token.value) : undefined
    const shown = both ? hex : undefined
    const side: 0 | 1 = both && shown && color(readableColor(both[1], colorFormat(both[1]))) === shown && color(readableColor(both[0], colorFormat(both[0]))) !== shown ? 1 : 0
    const branch = both ? both[side] : token?.value
    const format = branch !== undefined ? colorFormat(branch) : undefined
    const usable = token && token.offset === 0 && branch !== undefined && color(readableColor(branch, format))
    const via: Via | undefined = both ? { format: format ?? "hex", lightDark: { side, other: both[side === 0 ? 1 : 0] } } : format !== "hex" ? { format } : undefined
    const rule = !usable && offerTokens ? snap.ruled?.(property, "color") : undefined
    // A token control carries no palette: a palette entry naming the token itself would create a self-referential var().
    const own = usable && c ? (({ snaps: _snaps, ...rest }) => rest)(c as Control & { snaps?: unknown }) : c
    put(group, property, usable ? ({ ...asToken(own as Control, token), ...naming(property, "color"), ...(via ? { via } : {}) } as Control) : c ? ({ ...c, ...mediaHelp(property, "color"), ...(rule ? { rule } : fromBrowser(property, "color")) } as Control) : c)
  }
  const choice = (group: GroupName, property: string, label: string, options: string[], text = s(property)) => {
    const all = options.includes(text) ? options : [...options, text]
    put(group, property, controlFor(property, text, label, target, { hints: { options: all }, value: "keep", ...(source(property) ? { source: source(property) } : {}) }))
  }

  const selectOf = (
    group: GroupName,
    id: string,
    property: string,
    label: string,
    options: Array<{ label: string; value: string }>,
    value: string,
    boundTarget = target,
  ) => {
    const opts = options.some((o) => o.value === value) ? options : [...options, { label: words(value.replace(/-/g, " ")), value }]
    put(group, id, {
      type: "select",
      label,
      options: opts,
      value,
      target: boundTarget,
      property,
      ...(source(property) ? { source: source(property) } : {}),
    } as Control)
  }
  const tabsOf = (
    group: GroupName,
    id: string,
    property: string,
    label: string,
    options: Array<{ label: string; value: string }>,
    value: string,
    boundTarget = target,
    icons?: Record<string, string>,
  ) => {
    put(group, id, {
      type: "tabs",
      label,
      options,
      ...(icons ? { icons } : {}),
      value,
      target: boundTarget,
      property,
      ...(source(property) ? { source: source(property) } : {}),
    } as Control)
  }

  const display = s("display")
  const inline = display === "inline" && !snap.replaced
  const flex = /(?:^|-)flex$/.test(display)
  const grid = /(?:^|-)grid$/.test(display)

  // Layout: Sizing mode at top (mirrors Sides in Spacing), followed by Width, Max width, Height, Radius, and Auto Layout.
  const widthPx = !inline ? px(s("width")) : undefined
  const maxWidthRaw = !inline ? s("max-width") : ""
  const maxWidthPx = maxWidthRaw && maxWidthRaw !== "none" && maxWidthRaw !== "auto" ? px(maxWidthRaw) : undefined
  if (snap.parent?.flex && !inline) {
    const grows = (parseFloat(s("flex-grow")) || 0) > 0
    tabsOf(
      "Layout",
      "flex",
      "flex",
      "Sizing",
      [
        { label: "Hug", value: "0 0 auto" },
        { label: "Fill", value: "1 1 0%" },
      ],
      grows ? "1 1 0%" : "0 0 auto",
      target,
      { "0 0 auto": "sizing-hug", "1 1 0%": "sizing-fill" },
    )
  } else if (!inline && widthPx !== undefined) {
    // Non-flex elements get a 3-icon Sizing switcher (Fill / Hug / Fixed) at the top of Layout so constrained elements
    // like `h1 { max-width: 540px }` snap full width or hug content in one click.
    const fixedValue = `${Math.round(widthPx)}px`
    const inlineBox = display === "inline" || display.startsWith("inline-")
    const initialSizing = maxWidthPx !== undefined ? fixedValue : inlineBox ? "fit-content" : "100%"
    tabsOf(
      "Layout",
      "sizing",
      "width",
      "Sizing",
      [
        { label: "Fill", value: "100%" },
        { label: "Hug", value: "fit-content" },
        { label: "Fixed", value: fixedValue },
      ],
      initialSizing,
      target,
      { "100%": "sizing-fill", "fit-content": "sizing-hug", [fixedValue]: "sizing-fixed" },
    )
  }
  if (!inline) {
    length("Layout", "width", "Width")
    if (maxWidthPx !== undefined) length("Layout", "max-width", "Max width")
    length("Layout", "height", "Height")
  }
  const corners = CORNERS.map((c) => s(`border-${c}-radius`))
  const allCornersEqual = corners.every((c) => c === corners[0])
  const baseRadius = corners[0] ?? "0px"
  const radiusControl = lengthControl("border-radius", "Radius", baseRadius, "page", allCornersEqual)
  if (radiusControl && radiusControl.type === "slider") {
    const cornerSides: SliderControl[] = []
    for (let i = 0; i < CORNERS.length; i++) {
      const c = CORNERS[i]!
      const prop = `border-${c}-radius`
      const side = lengthControl(prop, words(c.replace("-", " ")), corners[i] ?? "0px", "page", false)
      if (side?.type === "slider") {
        // Keep linked corner values in the same unit as their master, including rem and em tokens.
        // The page reader converts the computed pixels when the slider binds.
        if (radiusControl.unit && radiusControl.unit !== side.unit) {
          side.unit = radiusControl.unit
          side.max = radiusControl.max
          if (radiusControl.step !== undefined) side.step = radiusControl.step
          delete side.snaps
          delete side.tokens
        } else if (radiusControl.token && side.snaps) {
          // The shared token can move. Its original numeric value is no longer a fixed corner snap.
          side.snaps = side.snaps.filter((snap) => snap.css !== `var(${radiusControl.token})`)
        }
        cornerSides.push({ ...side, id: prop })
      }
    }
    const supportsCornerShape =
      typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports(CORNER_SHAPE_PROPERTY, "squircle")
    const smoothVal = supportsCornerShape ? cornerShapePercent(s(CORNER_SHAPE_PROPERTY)) : 0
    if (cornerSides.length === 4) {
      if (supportsCornerShape) {
        const smoothingControl: SliderControl = {
          type: "slider",
          id: CORNER_SHAPE_PROPERTY,
          label: "Smoothing",
          min: 0,
          max: 100,
          step: 1,
          unit: "%",
          value: smoothVal,
          target,
          property: CORNER_SHAPE_PROPERTY,
          ...(source(CORNER_SHAPE_PROPERTY) ? { source: source(CORNER_SHAPE_PROPERTY) } : {}),
        }
        radiusControl.sides = [...cornerSides, smoothingControl]
      } else {
        radiusControl.sides = cornerSides
      }
      if (!allCornersEqual || smoothVal > 0) radiusControl.sidesOpen = true
    }
    put("Layout", "border-radius", radiusControl)
  }
  if (flex) {
    choice("Layout", "flex-direction", "Direction", ["row", "column"])
    const wrapRaw = s("flex-wrap")
    if (wrapRaw === "nowrap" || wrapRaw === "wrap") {
      tabsOf(
        "Layout",
        "flex-wrap",
        "flex-wrap",
        "Wrap",
        [
          { label: "No wrap", value: "nowrap" },
          { label: "Wrap", value: "wrap" },
        ],
        wrapRaw,
      )
    } else if (wrapRaw) {
      choice("Layout", "flex-wrap", "Wrap", ["nowrap", "wrap", "wrap-reverse"], wrapRaw)
    }
    const justifyRaw = s("justify-content")
    if (justifyRaw) {
      const justifyVal = justifyRaw === "normal" || justifyRaw === "start" ? "flex-start" : justifyRaw === "end" ? "flex-end" : justifyRaw
      selectOf(
        "Layout",
        "justify-content",
        "justify-content",
        "Justify",
        [
          { label: "Start", value: "flex-start" },
          { label: "Center", value: "center" },
          { label: "End", value: "flex-end" },
          { label: "Space between", value: "space-between" },
          { label: "Space around", value: "space-around" },
          { label: "Space evenly", value: "space-evenly" },
        ],
        justifyVal,
      )
    }
    const alignRaw = s("align-items")
    if (alignRaw) {
      const alignVal = alignRaw === "normal" ? "stretch" : alignRaw === "start" ? "flex-start" : alignRaw === "end" ? "flex-end" : alignRaw
      selectOf(
        "Layout",
        "align-items",
        "align-items",
        "Align",
        [
          { label: "Stretch", value: "stretch" },
          { label: "Start", value: "flex-start" },
          { label: "Center", value: "center" },
          { label: "End", value: "flex-end" },
          { label: "Baseline", value: "baseline" },
        ],
        alignVal,
      )
    }
    if (snap.flexChildren && snap.flexChildren.count >= 2 && !/^column/.test(s("flex-direction"))) {
      tabsOf(
        "Layout",
        "items-flex",
        "flex",
        "Items",
        [
          { label: "Hug", value: "0 0 auto" },
          { label: "Fill", value: "1 1 0%" },
        ],
        snap.flexChildren.allGrow ? "1 1 0%" : "0 0 auto",
        `${target} > *`,
      )
    }
  }
  if (grid) {
    const tracks = parseTracks(s("grid-template-columns"))
    const uniform = tracks.length >= 1 && tracks.length <= 6 && tracks.every((t) => Math.abs(t - (tracks[0] ?? 0)) <= 2)
    if (uniform) {
      const colVal = `repeat(${tracks.length}, minmax(0, 1fr))`
      selectOf(
        "Layout",
        "grid-template-columns",
        "grid-template-columns",
        "Columns",
        [
          { label: "1 column", value: "repeat(1, minmax(0, 1fr))" },
          { label: "2 columns", value: "repeat(2, minmax(0, 1fr))" },
          { label: "3 columns", value: "repeat(3, minmax(0, 1fr))" },
          { label: "4 columns", value: "repeat(4, minmax(0, 1fr))" },
          { label: "Auto fit", value: "repeat(auto-fit, minmax(180px, 1fr))" },
        ],
        colVal,
      )
    }
    const justifyRaw = s("justify-items")
    if (justifyRaw) {
      const justifyVal = justifyRaw === "normal" || justifyRaw === "legacy" ? "stretch" : justifyRaw
      selectOf(
        "Layout",
        "justify-items",
        "justify-items",
        "Justify",
        [
          { label: "Stretch", value: "stretch" },
          { label: "Start", value: "start" },
          { label: "Center", value: "center" },
          { label: "End", value: "end" },
        ],
        justifyVal,
      )
    }
    const alignRaw = s("align-items")
    if (alignRaw) {
      const alignVal = alignRaw === "normal" ? "stretch" : alignRaw
      selectOf(
        "Layout",
        "align-items",
        "align-items",
        "Align",
        [
          { label: "Stretch", value: "stretch" },
          { label: "Start", value: "start" },
          { label: "Center", value: "center" },
          { label: "End", value: "end" },
        ],
        alignVal,
      )
    }
  }

  // Spacing: padding all the way around, with 3 modes (All, X/Y axes, Each side): all-zero starts broken apart so
  // dragging a grip adds just that side; uniform non-zero (even token-backed) starts locked on All with the mode switch
  // still available; symmetric top/bottom + left/right starts in X/Y mode.
  const pad = SIDES.map((side) => s(`padding-${side}`))
  const padPx = pad.map((p) => px(p) ?? 0)
  const even = pad.every((p) => p === pad[0])
  const padMode = sidesModeOf(padPx[0] ?? 0, padPx[1] ?? 0, padPx[2] ?? 0, padPx[3] ?? 0)
  const padding = lengthControl("padding", "Padding", pad[0], even ? "page" : "keep")
  const tokenPad = oneToken("padding", padding)
  const sides = SIDES.map((side, i) => lengthControl(`padding-${side}`, words(side), pad[i], tokenPad ? "keep" : "page", !tokenPad))
  // Padding and Margin are headings of their own in Spacing.
  const heading = (label: string, id: string, c: Control | undefined) =>
    c && put("Spacing", `${id}-group`, { type: "group", label, controls: { [id]: { ...c, label: "All" } } } as Control)
  if (padding?.type === "slider" && sides.every((c) => c?.type === "slider")) {
    const own = tokenPad
      ? padding
      : withOthers("padding", padding.token ? (lengthControl("padding", "Padding", pad[0], even ? "page" : "keep", false) as SliderControl) : padding)
    heading("Padding", "padding", {
      ...own,
      sides: sides.map((c, i) => ({ ...(c as SliderControl), id: `padding-${SIDES[i]}` })),
      sidesMode: padMode,
      ...(padMode === "sides" ? { sidesOpen: true } : {}),
    })
  } else heading("Padding", "padding", padding)
  // Margin the same way, when the element has any: symmetric sideways margins over 120px are centering, never offered.
  const mar = SIDES.map((side) => s(`margin-${side}`))
  const marPx = mar.map((m) => px(m) ?? 0)
  const centeredMargin = (marPx[1] ?? 0) > 120 && (marPx[3] ?? 0) > 120 && Math.abs((marPx[1] ?? 0) - (marPx[3] ?? 0)) <= 2
  const isCenteredSide = (i: number) => centeredMargin && (i === 1 || i === 3)
  if (marPx.some((n, i) => n !== 0 && !isCenteredSide(i))) {
    const evenMargin = mar.every((m) => m === mar[0])
    const margin = lengthControl("margin", "Margin", mar[0], evenMargin ? "page" : "keep")
    const tokenMar = oneToken("margin", margin)
    const sideMargins = SIDES.map((side, i) =>
      isCenteredSide(i) ? undefined : lengthControl(`margin-${side}`, words(side), mar[i], tokenMar ? "keep" : "page", !tokenMar),
    )
    const kept = sideMargins.map((c, i) => [c, i] as const).filter(([c]) => c?.type === "slider")
    const marMode: SidesMode =
      kept.length === 4
        ? sidesModeOf(marPx[0] ?? 0, marPx[1] ?? 0, marPx[2] ?? 0, marPx[3] ?? 0)
        : evenMargin && (marPx[0] ?? 0) !== 0
          ? "all"
          : "sides"
    if (margin?.type === "slider" && kept.length >= 2) {
      const own = tokenMar
        ? margin
        : withOthers("margin", margin.token ? (lengthControl("margin", "Margin", mar[0], evenMargin ? "page" : "keep", false) as SliderControl) : margin)
      heading("Margin", "margin", {
        ...own,
        sides: kept.map(([c, i]) => ({ ...(c as SliderControl), id: `margin-${SIDES[i]}` })),
        sidesMode: marMode,
        ...(marMode === "sides" ? { sidesOpen: true } : {}),
      })
    } else heading("Margin", "margin", margin)
  }
  if (flex || grid) {
    // A flex or grid container's `normal` gap is none at all, so it reads as 0, and the 0 is written.
    const gap = (property: string, label: string, text: string) => {
      if (text === "normal") put("Spacing", property, controlFor(property, "0px", label, target, { value: "keep", ...(source(property) ? { source: source(property) } : {}) }))
      else length("Spacing", property, label, text)
    }
    const row = s("row-gap")
    const column = s("column-gap")
    if (row === column) gap("gap", "Gap", row)
    else {
      gap("row-gap", "Row gap", row)
      gap("column-gap", "Column gap", column)
    }
  }

  // Content: direct text of a text-only element, editable in place (plain text, never markup). Uses a full-width
  // multi-line field that grows with content up to 5 lines; the section heading already labels it.
  if (snap.text) {
    put("Content", TEXT_PROPERTY, { type: "textarea", label: "Text", full: true, target, property: TEXT_PROPERTY, ...(source(TEXT_PROPERTY) ? { source: source(TEXT_PROPERTY) } : {}) } as Control)
  }

  // Typography: only for an element with words of its own, as a design tool shows it for a text layer.
  if (snap.ownText) {
    const family = s("font-family")
    const primaryFont = family.split(",")[0]?.trim().replace(/^(["'])(.*)\1$/, "$2").toLowerCase() ?? ""
    const isKnownVariable = /^(?:system-ui|-apple-system|blinkmacsystemfont|sf pro|inter|geist|roboto flex|fraunces|plus jakarta sans|instrument sans|newsreader|source sans|recursive|manrope|dm sans|bricolage)/i.test(primaryFont)
    const isKnownOpenType = isKnownVariable || /^(?:ibm plex|jetbrains mono|fira code|monaspace|georgia|garamond|playfair|merriweather|lora|mona sans|hubot sans)/i.test(primaryFont)
    const rawVar = s("font-variation-settings") || "normal"

    put("Typography", "font-family", controlFor("font-family", family, "Font", target, { hints: { options: snap.fonts }, value: "keep", ...(source("font-family") ? { source: source("font-family") } : {}) }))
    length("Typography", "font-size", "Size")
    const weight = s("font-weight")
    if (NUMBER.test(weight)) {
      const weightCtrl = controlFor("font-weight", weight, "Weight", target, source("font-weight") ? { source: source("font-weight") } : {})
      if (weightCtrl && weightCtrl.type === "slider") {
        const weightNum = Number(weight)
        const hasVariableWeight =
          snap.fontCaps?.weightVariable !== undefined
            ? snap.fontCaps.weightVariable
            : Boolean(snap.fontCaps?.variable) ||
              isKnownVariable ||
              /["']wght["']/.test(rawVar) ||
              (Number.isFinite(weightNum) && weightNum % 100 !== 0)
        if (hasVariableWeight) {
          weightCtrl.step = FONT_WEIGHT.variableStep
          const range = snap.fontCaps?.weightRange
          if (range) {
            const min = Math.min(range[0], weightNum)
            const max = Math.max(range[1], weightNum)
            weightCtrl.min = min
            weightCtrl.max = max
            if (weightCtrl.snaps) {
              weightCtrl.snaps = weightCtrl.snaps.filter((sn) => typeof sn.value === "number" && sn.value >= min && sn.value <= max)
            }
          }
        }
      }
      put("Typography", "font-weight", weightCtrl)
    }
    // Line height reads as a ratio of the font size, which the page's px doesn't give back; one
    // its rule writes as a length (`2rem`) stays a length, so a change never turns it unitless.
    const lh = px(s("line-height"))
    const size = px(s("font-size"))
    const lhRaw = offerTokens ? snap.ruled?.("line-height", "length")?.raw : undefined
    if (lh !== undefined && lhRaw && /\d(?:px|rem|em)$/.test(lhRaw)) length("Typography", "line-height", "Line height")
    else if (lh !== undefined && size) {
      const ratio = Math.round((lh / size) * 100) / 100
      // Where a ratio comes from too: its rule (often an ancestor's, `body { font: 16px/1.5 … }`) or the browser's
      // default.
      const made = controlFor("line-height", String(ratio), "Line height", target, { value: "keep", ...(source("line-height") ? { source: source("line-height") } : {}) })
      const rule = offerTokens ? snap.ruled?.("line-height", "length") : undefined
      put("Typography", "line-height", made ? ({ ...made, ...(rule ? { rule } : fromBrowser("line-height")) } as Control) : made)
    }
    const spacing = s("letter-spacing")
    if (spacing === "normal") put("Typography", "letter-spacing", controlFor("letter-spacing", spacing, "Letter spacing", target, { value: "keep", ...(source("letter-spacing") ? { source: source("letter-spacing") } : {}) }))
    else length("Typography", "letter-spacing", "Letter spacing", spacing)
    // `start` and `end` are left and right in the page's direction, so the four alignments show as four icons.
    const rtl = s("direction") === "rtl"
    const align = ({ start: rtl ? "right" : "left", end: rtl ? "left" : "right" } as Record<string, string>)[s("text-align")] ?? s("text-align")
    put("Typography", "text-align", controlFor("text-align", align, "Align", target, { value: "keep", ...(source("text-align") ? { source: source("text-align") } : {}) }))
    colorOf("Typography", "color", "Color")

    // Typography subcategories: folded by default unless non-default, gated by detected font capabilities so only
    // relevant OpenType / Variable controls appear.

    const selectControl = (
      property: string,
      label: string,
      options: Array<{ label: string; value: string }>,
      raw: string,
      fallback: string,
    ): Control => {
      const normalized = raw.trim() || fallback
      const hasOpt = options.some((o) => o.value === normalized)
      const list = hasOpt ? options : [...options, { label: normalized, value: normalized }]
      const src = source(property)
      return {
        type: "select",
        label,
        options: list,
        value: normalized,
        target,
        property,
        ...(src ? { source: src } : {}),
      } as Control
    }

    // 1. Details: Decoration (icon tabs), Case (icon tabs), Numbers (tabular/oldstyle/slashed-zero), and Wrap.
    const rawDeco = s("text-decoration-line").split(/\s+/)[0] || "none"
    const decoVal = rawDeco === "underline" || rawDeco === "line-through" || rawDeco === "overline" ? rawDeco : "none"
    const rawCase = s("text-transform") || "none"
    const caseVal = rawCase === "uppercase" || rawCase === "lowercase" || rawCase === "capitalize" ? rawCase : "none"
    const rawNum = s("font-variant-numeric") || "normal"
    const rawWrap = s("text-wrap") || "wrap"
    const wrapVal = rawWrap === "balance" || rawWrap === "pretty" || rawWrap === "nowrap" ? rawWrap : "wrap"
    const detailsOpen = decoVal !== "none" || caseVal !== "none" || rawNum !== "normal" || wrapVal !== "wrap"
    const tabsControl = (
      property: string,
      label: string,
      options: Array<{ label: string; value: string }>,
      value: string,
      icons?: Record<string, string>,
    ): Control => {
      const src = source(property)
      return {
        type: "tabs",
        label,
        options,
        ...(icons ? { icons } : {}),
        value,
        target,
        property,
        ...(src ? { source: src } : {}),
      } as Control
    }
    put("Typography", "details-group", {
      type: "group",
      label: "Details",
      open: detailsOpen,
      controls: {
        "text-decoration-line":
          decoVal === "overline"
            ? selectControl(
                "text-decoration-line",
                "Decoration",
                [
                  { label: "None", value: "none" },
                  { label: "Underline", value: "underline" },
                  { label: "Strikethrough", value: "line-through" },
                  { label: "Overline", value: "overline" },
                ],
                decoVal,
                "none",
              )
            : tabsControl(
                "text-decoration-line",
                "Decoration",
                [
                  { label: "None", value: "none" },
                  { label: "Underline", value: "underline" },
                  { label: "Strikethrough", value: "line-through" },
                ],
                decoVal,
                { none: "deco-none", underline: "deco-underline", "line-through": "deco-strike" },
              ),
        "text-transform": tabsControl(
          "text-transform",
          "Case",
          [
            { label: "None", value: "none" },
            { label: "Uppercase", value: "uppercase" },
            { label: "Lowercase", value: "lowercase" },
            { label: "Capitalize", value: "capitalize" },
          ],
          caseVal,
          { none: "case-none", uppercase: "case-upper", lowercase: "case-lower", capitalize: "case-title" },
        ),
        "font-variant-numeric": selectControl(
          "font-variant-numeric",
          "Numbers",
          [
            { label: "Default", value: "normal" },
            { label: "Tabular", value: "tabular-nums" },
            { label: "Oldstyle", value: "oldstyle-nums" },
            { label: "Slashed zero", value: "slashed-zero" },
            { label: "Tabular + zero", value: "tabular-nums slashed-zero" },
          ],
          rawNum,
          "normal",
        ),
        "text-wrap": selectControl(
          "text-wrap",
          "Wrap",
          [
            { label: "Auto", value: "wrap" },
            { label: "Balance", value: "balance" },
            { label: "Pretty", value: "pretty" },
            { label: "No wrap", value: "nowrap" },
          ],
          wrapVal,
          "wrap",
        ),
      },
    } as Control)

    // 2. OpenType: Ligatures and Stylistic alternates (shown for OpenType-capable fonts or active features).
    const rawLig = s("font-variant-ligatures") || "normal"
    const rawFeat = s("font-feature-settings") || "normal"
    const hasOpenType = Boolean(snap.fontCaps?.openType) || isKnownOpenType || rawLig !== "normal" || rawFeat !== "normal"
    if (hasOpenType) {
      const openTypeOpen = rawLig !== "normal" || rawFeat !== "normal"
      put("Typography", "opentype-group", {
        type: "group",
        label: "OpenType",
        open: openTypeOpen,
        controls: {
          "font-variant-ligatures": selectControl(
            "font-variant-ligatures",
            "Ligatures",
            [
              { label: "Normal", value: "normal" },
              { label: "None", value: "none" },
              { label: "Discretionary", value: "common-ligatures discretionary-ligatures" },
            ],
            rawLig,
            "normal",
          ),
          "font-feature-settings": selectControl(
            "font-feature-settings",
            "Alternates",
            [
              { label: "Default", value: "normal" },
              { label: "Alt 1 (ss01)", value: '"ss01"' },
              { label: "Alt 2 (ss02)", value: '"ss02"' },
              { label: "Alt 3 (ss03)", value: '"ss03"' },
              { label: "Open digits (cv01)", value: '"cv01"' },
              { label: "Slashed zero", value: '"zero"' },
              { label: "Case forms", value: '"case"' },
            ],
            rawFeat,
            "normal",
          ),
        },
      } as Control)
    }

    // 3. Variable: Optical size, Style (icon tabs), and Stretch (shown when variable font capabilities or variation settings exist).
    const rawOpsz = s("font-optical-sizing") || "auto"
    const rawFontStyle = s("font-style") || "normal"
    const fontStyleVal = rawFontStyle.startsWith("oblique") ? "oblique" : rawFontStyle === "italic" ? "italic" : "normal"
    const rawStretch = s("font-stretch") || "100%"
    const stretchPctMap: Record<string, number> = {
      "ultra-condensed": 50,
      "extra-condensed": 62.5,
      condensed: 75,
      "semi-condensed": 87.5,
      normal: 100,
      "semi-expanded": 112.5,
      expanded: 125,
      "extra-expanded": 150,
      "ultra-expanded": 200,
    }
    const parsedStretch = stretchPctMap[rawStretch] ?? (parseFloat(rawStretch) || 100)
    const stretchNum = Math.round(parsedStretch)
    const hasVariable = Boolean(snap.fontCaps?.variable) || isKnownVariable || rawVar !== "normal" || rawOpsz === "none" || stretchNum !== 100
    if (hasVariable) {
      const variableOpen = rawOpsz !== "auto" || fontStyleVal !== "normal" || stretchNum !== 100
      put("Typography", "variable-group", {
        type: "group",
        label: "Variable",
        open: variableOpen,
        controls: {
          "font-optical-sizing": {
            type: "tabs",
            label: "Optical size",
            options: [
              { label: "Auto", value: "auto" },
              { label: "None", value: "none" },
            ],
            value: rawOpsz === "none" ? "none" : "auto",
            target,
            property: "font-optical-sizing",
            ...(source("font-optical-sizing") ? { source: source("font-optical-sizing") } : {}),
          } as Control,
          "font-style":
            fontStyleVal === "oblique"
              ? selectControl(
                  "font-style",
                  "Style",
                  [
                    { label: "Normal", value: "normal" },
                    { label: "Italic", value: "italic" },
                    { label: "Oblique", value: "oblique" },
                  ],
                  fontStyleVal,
                  "normal",
                )
              : tabsControl(
                  "font-style",
                  "Style",
                  [
                    { label: "Normal", value: "normal" },
                    { label: "Italic", value: "italic" },
                  ],
                  fontStyleVal,
                  { normal: "style-normal", italic: "style-italic" },
                ),
          "font-stretch": {
            type: "slider",
            label: "Stretch",
            min: Math.min(50, stretchNum),
            max: Math.max(150, stretchNum),
            step: 1,
            unit: "%",
            value: stretchNum,
            target,
            property: "font-stretch",
            ...(source("font-stretch") ? { source: source("font-stretch") } : {}),
          } as Control,
        },
      } as Control)
    }
  }

  // Fill: a background color and/or single linear/radial CSS gradient the element has.
  const background = color(s("background-color"))
  if (background && !/^#[0-9A-F]{6}00$/i.test(background)) colorOf("Fill", "background-color", "Background")
  const bgImage = s("background-image")
  if (bgImage && isSingleGradient(bgImage)) {
    put("Fill", "background-image", {
      type: "gradient",
      label: "Gradient",
      value: bgImage,
      open: false,
      target,
      property: "background-image",
      ...(source("background-image") ? { source: source("background-image") } : {}),
    } as Control)
  }

  // Stroke: a border the element has, as one group of width, style and color, per side when
  // the sides differ.
  const borders = SIDES.map((side) => ({ side, width: px(s(`border-${side}-width`)) ?? 0, style: s(`border-${side}-style`), color: s(`border-${side}-color`) }))
  const drawn = borders.filter((b) => b.width > 0 && b.style !== "none" && b.style !== "hidden")
  const STYLES = ["solid", "dashed", "dotted", "double"]
  const same = (a: (typeof borders)[number], b: (typeof borders)[number]) => a.width === b.width && a.style === b.style && a.color === b.color
  const first = borders[0]
  if (drawn.length === 4 && first && borders.every((b) => same(b, first))) {
    length("Stroke", "border-width", "Width", `${first.width}px`)
    choice("Stroke", "border-style", "Style", STYLES, first.style)
    colorOf("Stroke", "border-color", "Color", first.color)
  } else {
    for (const b of drawn) {
      length("Stroke", `border-${b.side}-width`, `${words(b.side)} width`, `${b.width}px`)
      choice("Stroke", `border-${b.side}-style`, `${words(b.side)} style`, STYLES, b.style)
      colorOf("Stroke", `border-${b.side}-color`, `${words(b.side)} color`, b.color)
    }
  }

  // Effects: box-shadow stack (when drawn) and opacity (when translucent).
  const boxShadow = s("box-shadow")
  if (boxShadow && boxShadow !== "none") {
    put("Effects", "box-shadow", {
      type: "shadows",
      label: "Shadows",
      value: boxShadow,
      target,
      property: "box-shadow",
      ...(source("box-shadow") ? { source: source("box-shadow") } : {}),
    } as Control)
  }
  const opacity = s("opacity")
  if (NUMBER.test(opacity) && Number(opacity) < 1) put("Effects", "opacity", controlFor("opacity", opacity, "Opacity", target, source("opacity") ? { source: source("opacity") } : {}))

  const out: TopGroup[] = []
  for (const label of DECLARE_GROUPS) {
    const controls = groups.get(label)
    if (controls && Object.keys(controls).length) out.push({ label, controls })
  }
  return { panel, groups: out, foot: { count: 0 } }
}

// The page's side.

/** A CSS string, quoted, for an attribute selector. */
const cssString = (value: string) => `"${value.replace(/["\\]/g, "\\$&").replace(/\n/g, "\\a ")}"`

/** Class names that read the same on every load: plain words, not a framework's variants or arbitrary values. */
const plainClass = (c: string) => /^-?[A-Za-z_][\w-]*$/.test(c)

/**
 * A stable selector for an element: its data-floatid hint, its id, or the shortest chain of its tag and plain classes,
 * with a place among its siblings where needed, that matches it and nothing else.
 */
export function selectorFor(el: Element): string {
  const doc = el.ownerDocument
  const esc = (s: string) => (doc.defaultView?.CSS?.escape ?? ((x: string) => x))(s)
  const only = (selector: string) => {
    try {
      const found = [...doc.querySelectorAll(selector)].filter((e) => !isOwn(e))
      return found.length === 1 && found[0] === el
    } catch {
      return false
    }
  }
  const anchor = (node: Element): string | undefined => {
    const floatid = node.getAttribute("data-floatid")
    if (floatid) return `[data-floatid=${cssString(floatid)}]`
    if (node.id && !/\s/.test(node.id) && doc.querySelectorAll(`#${esc(node.id)}`).length === 1) return `#${esc(node.id)}`
    return undefined
  }
  const own = anchor(el)
  if (own) return own
  const simple = (node: Element) => `${node.localName}${[...node.classList].filter(plainClass).slice(0, 2).map((c) => `.${esc(c)}`).join("")}`
  const place = (node: Element) => {
    const same = [...(node.parentElement?.children ?? [])].filter((s) => s.localName === node.localName)
    return same.length > 1 ? `:nth-of-type(${same.indexOf(node) + 1})` : ""
  }
  const chain: string[] = []
  let node: Element | null = el
  while (node && node !== doc.documentElement) {
    chain.unshift(simple(node))
    if (only(chain.join(" > "))) return chain.join(" > ")
    chain[0] = `${chain[0]}${place(node)}`
    if (only(chain.join(" > "))) return chain.join(" > ")
    const parent: Element | null = node.parentElement
    const parentAnchor = parent ? anchor(parent) : undefined
    if (parentAnchor) {
      chain.unshift(parentAnchor)
      return chain.join(" > ")
    }
    node = parent
  }
  return chain.join(" > ")
}

/** The element's own name, for the panel: its data-floatid, its id, its first plain class or its tag. */
function nameFor(el: Element): string {
  // A CSS Modules class names it by its own name (`_card_1x2ab_1` is Card), never its hash, and a utility class never
  // names it.
  const cls = [...el.classList].find((c) => plainClass(c) && !isUtilityClass(c))
  const raw = el.getAttribute("data-floatid") ?? (el.id || undefined) ?? (cls ? (moduleClass(cls)?.local ?? cls) : undefined) ?? el.localName
  return nameWords(raw)
}

/** Every custom property's name in a list of rules, nested rules included. */
function ruleNames(rules: CSSRuleList, into: Set<string>): void {
  for (const rule of [...rules]) {
    const style = (rule as CSSStyleRule).style
    if (style) for (const name of [...style]) if (name.startsWith("--")) into.add(name)
    const inner = (rule as CSSGroupingRule).cssRules
    if (inner) ruleNames(inner, into)
  }
}

/**
 * The page's CSS variables as the element sees them (on :root and its ancestors, inherited down), each with its
 * value there, in the order the page's stylesheets set them. FloatPrompt's own (`--fp-*`) are never the page's.
 */
export function pageTokens(el: Element, index?: TokenIndex): PageToken[] {
  const doc = el.ownerDocument
  const win = doc.defaultView
  if (!win) return []
  // The names the pick's index already holds, its sheet filter and all; walked here only without one.
  const names = new Set<string>(index ? index.defs.keys() : [])
  if (!index) {
    for (const sheet of [...doc.styleSheets]) {
      try {
        ruleNames(sheet.cssRules, names)
      } catch {
        // A stylesheet from another origin can't be read; its variables still show in the computed style below.
      }
    }
  }
  for (let node: Element | null = el; node; node = node.parentElement) {
    const style = (node as HTMLElement).style
    if (style) for (const name of [...style]) if (name.startsWith("--")) names.add(name)
  }
  const computed = win.getComputedStyle(el)
  for (const name of [...computed]) if (name.startsWith("--")) names.add(name)
  const out: PageToken[] = []
  for (const name of names) {
    // FloatPrompt's own, and Tailwind's internal ones (`--tw-ring-offset-width` and the like), are never the page's tokens.
    if (name.startsWith("--fp-") || name.startsWith("--tw-")) continue
    const value = computed.getPropertyValue(name).trim()
    if (value) out.push({ name, value })
  }
  return out
}

/**
 * Builds a panel's declaration from an element on the page: its computed styles, grouped as a design tool's properties
 * panel is, each control bound to the element. Pass it to floatPrompt(), with `header: true` for the launcher:
 * `floatPrompt("card", { ...declareFrom(card), header: true })`.
 */
export function declareFrom(element: Element, options: DeclareFromOptions = {}): Declaration {
  if (isOwn(element)) throw new Error("FloatPrompt doesn't build a panel for its own parts. Pick an element on the page.")
  const doc = element.ownerDocument
  const win = doc.defaultView
  if (!win) throw new Error("The element isn't on a page with a window, so its styles can't be read.")
  // Inside a shadow root, its styles are the component's own and its selectors can't be found from the page: said so,
  // naming the host, instead of a panel of values that can't reach it.
  const root = element.getRootNode()
  if (root instanceof win.ShadowRoot) {
    const host = root.host.localName
    throw new Error(`This element is inside <${host}>'s shadow root, which FloatPrompt can't style from the page. Pick <${host}> itself and change what it reads from outside, its custom properties or attributes.`)
  }
  const computed = win.getComputedStyle(element)
  const faceList = [...(doc.fonts ?? [])]
  const fonts = [...new Set(faceList.map((f) => f.family.replace(/^(["'])(.*)\1$/, "$2")))]
  const activeFamily = computed.fontFamily.split(",")[0]?.trim().replace(/^(["'])(.*)\1$/, "$2").toLowerCase() ?? ""
  const matchingFaces = faceList.filter((f) => f.family.replace(/^(["'])(.*)\1$/, "$2").toLowerCase() === activeFamily)
  const weightRanges = matchingFaces
    .map((f) => {
      const m = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/.exec(f.weight.trim())
      if (!m?.[1] || !m[2]) return undefined
      const a = Math.max(1, Math.min(1000, Number(m[1])))
      const b = Math.max(1, Math.min(1000, Number(m[2])))
      return a < b ? ([a, b] as [number, number]) : undefined
    })
    .filter((r): r is [number, number] => r !== undefined)
  const fontCaps =
    matchingFaces.length > 0
      ? {
          variable:
            weightRanges.length > 0 ||
            matchingFaces.some((f) => /\s/.test(f.weight.trim()) || /\s/.test(f.stretch.trim()) || /oblique\s+\S+\s+\S+/i.test(f.style)),
          weightVariable: weightRanges.length > 0 || matchingFaces.some((f) => /\s/.test(f.weight.trim())),
          ...(weightRanges.length > 0
            ? {
                weightRange: [
                  Math.min(...weightRanges.map((r) => r[0])),
                  Math.max(...weightRanges.map((r) => r[1])),
                ] as [number, number],
              }
            : {}),
          openType: matchingFaces.some((f) => f.status === "loaded"),
        }
      : undefined
  // One pass over the page's rules for the whole pick, shared by the token probe and the rule finder.
  const index = options.tokens === false ? undefined : indexTokens(doc)
  // Read at rest and without FloatPrompt's temporary pinned-header overrides: the rules that match only because the
  // pointer is over it (it was just clicked), token-only ones, and temporary fixed-header room rules are set aside
  // synchronously until the reading's done, then put back cleanly before paint.
  return withoutPageRoom(doc, () => {
    const resume = index ? suspendStates(element, index) : () => {}
    try {
      return declarationAtRest(element, options, snapOf(element, options, index, computed, fonts, fontCaps))
    } finally {
      resume()
    }
  })
}

/** The element's snapshot: what the browser computes for it, and the page's tokens and rules as they apply to it. */
function snapOf(
  element: Element,
  options: DeclareFromOptions,
  index: ReturnType<typeof indexTokens> | undefined,
  computed: CSSStyleDeclaration,
  fonts: string[],
  fontCaps?: StyleSnapshot["fontCaps"],
): StyleSnapshot {
  const doc = element.ownerDocument
  const win = doc.defaultView as Window
  const parentEl = element.parentElement
  const parentStyle = parentEl && parentEl !== doc.body && parentEl !== doc.documentElement ? win.getComputedStyle(parentEl) : undefined
  const parent = parentStyle
    ? {
        flex: /(?:^|-)flex$/.test(parentStyle.display),
        grid: /(?:^|-)grid$/.test(parentStyle.display),
        direction: parentStyle.flexDirection,
      }
    : undefined
  const flexChildren = /(?:^|-)flex$/.test(computed.display)
    ? (() => {
        const kids = [...element.children].filter((c) => {
          const cs = win.getComputedStyle(c)
          return cs.display !== "none" && cs.position !== "absolute" && cs.position !== "fixed"
        })
        return {
          count: kids.length,
          allGrow: kids.length > 0 && kids.every((k) => (parseFloat(win.getComputedStyle(k).flexGrow) || 0) > 0),
        }
      })()
    : undefined
  const replaced = REPLACED_TAGS.has(element.tagName.toLowerCase())
  const snap: StyleSnapshot = {
    style: (p) => computed.getPropertyValue(p),
    rootFontSize: parseFloat(win.getComputedStyle(doc.documentElement).fontSize) || 16,
    ...(replaced ? { replaced } : {}),
    ownText: [...element.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== ""),
    ...(wordsOnly(element) ? { text: wordsOf(element) } : {}),
    fonts,
    ...(fontCaps ? { fontCaps } : {}),
    ...(parent ? { parent } : {}),
    ...(flexChildren ? { flexChildren } : {}),
    tokens: options.tokens === false ? [] : pageTokens(element, index),
    ruled: (() => {
      // Each property once per pick, cached like `linked`.
      const asked = new Map<string, RuleRef | undefined>()
      return (property: string, kind: "length" | "color") => {
                if (!index) return undefined
        const key = `${property}|${kind}`
        if (!asked.has(key)) asked.set(key, utilityMarked(element, ruleFor(element, property, index, kind)))
        return asked.get(key)
      }
    })(),
    inline: (property: string) => {
      // The element's own inline style, or for an inherited property an ancestor's that hands it down.
      const names = [property, ...shorthandsOf(property), ...(LONGHANDS[property] ?? [])]
      for (let node: Element | null = element; node; node = INHERITED.has(property) ? node.parentElement : null) {
        const style = (node as HTMLElement).style
        if (style && names.some((p) => style.getPropertyValue(p) !== "" && !/^(?:inherit|unset|revert)$/i.test(style.getPropertyValue(p).trim()))) return true
      }
      return false
    },
    unreadable: () => index?.unreadable ?? [],
    isStep: (name: string) => {
            return index ? isScaleStep(index, name) : false
    },
    measure: (name: string) => index?.measure(name),
    inlineText: (property: string) => {
      const style = (element as HTMLElement).style
      const name = [property, ...shorthandsOf(property)].find((p) => style?.getPropertyValue(p))
      return name ? `${name}: ${style.getPropertyValue(name)}` : undefined
    },
    // The elements sharing its tag and every class: the instances one source edit to a shared class or component
    // changes, while the page showed the one.
    instances: (() => {
      try {
        return doc.querySelectorAll(element.localName + [...element.classList].map((c) => `.${CSS.escape(c)}`).join("")).length
      } catch {
        return 1
      }
    })(),
    uses: (name: string) => {
            return index ? reachOf(index, name) : undefined
    },
    linked: (() => {
            // Each property tried once a pick: the probe recalculates style.
      const asked = new Map<string, ReturnType<typeof linkFor>>()
      return (property: string, kind: "length" | "color") => {
        const key = `${property}|${kind}`
        if (index && !asked.has(key)) asked.set(key, linkFor(element, property, index, kind))
        const link = asked.get(key)
        if (!link) return undefined
        // Set where it's defined, by the defining rule's own selector: `.dark` on <html> in dark mode, not :root, so the
        // agent edits the definition the page was showing; :root, or the element's, when none says.
        const target = link.selector ?? (link.on === doc.documentElement ? ":root" : selectorFor(link.on))
        return { name: link.name, target, k: link.k, offset: link.offset, ...(link.media ? { media: true } : {}), ...(link.alias ? { alias: link.alias } : {}), ...(link.unthemed ? { unthemed: link.unthemed } : {}), ...(link.sheet ? { sheet: link.sheet } : {}), ...(link.alsoIn ? { alsoIn: link.alsoIn } : {}), ...(link.raw ? { raw: link.raw } : {}) }
      }
    })(),
  }
  return snap
}

/** The declaration from a snapshot taken at rest. */
function declarationAtRest(element: Element, options: DeclareFromOptions, snap: StyleSnapshot): Declaration {
  const doc = element.ownerDocument
  const color: ColorReader = (text) => {
    const read = readColor(doc, text)
    return "value" in read ? read.value : undefined
  }
  return declarationFrom(snap, options.target ?? selectorFor(element), options.panel ?? nameFor(element), color, options)
}
