// Each control's markup: UI SDK's parts, named, with FloatPrompt's own classes and state attributes for the stylesheet.
// Composable markup helpers live in src/panel/primitives/; behavioral rules live in skills/floatprompt-ui/rules.md.
//
// A row carries data-depth (its nesting, for the label column) and data-tone: "closed" for a band that reads closed in
// the line model (a switch row, a hint, a notice), "open" for rows of controls.

import type {
  ChoiceControl,
  ChoiceOption,
  ColorControl,
  Control,
  GroupControl,
  GroupFields,
  ImageControl,
  NumberControl,
  PadControl,
  PlainValue,
  PlaybackControl,
  SelectControl,
  SidesMode,
  SliderControl,
  SpringControl,
  SwitchGroupControl,
  TabsControl,
} from "../types.ts"
import { optionLabel, optionValue } from "../code-values.ts"
import { axisPercent, padAxes } from "../pad.ts"
import { springCodeValue, springGraphMetrics, springMode, springReadout } from "../spring.ts"
import { snapAt } from "../snaps.ts"
import { COMPACT_CAP, TABS_FULL_MAX_LABEL_CHARS, TABS_MAX_LABEL_CHARS } from "../choose-control.ts"
import {
  actionButtonMarkup,
  coordinatePairMarkup,
  controlRowMarkup,
  disclosureRowMarkup,
  iconActionMarkup,
  optionListMarkup,
  optionRowMarkup,
  segmentedItemMarkup,
  segmentedMarkup,
  sliderMarkup,
  swatchEdge,
  swatchMarkup,
  thumbnailMarkup,
  tip,
} from "../primitives/index.ts"
import { colorPickerMarkup } from "./color-picker.ts"
import { attr, esc, flag } from "./html.ts"
import { CLOSE_ICON, EYE_CLOSED, EYE_OPEN, INDIVIDUAL_CORNERS, PAUSE, PLAY, PLUS, RADIUS_ICON, SECTION_RESET_ICON, SIDES_ALL, SIDES_AXES, SIDES_EACH, chevron, labelIcon, optionIcon, tabIcon } from "./icons.ts"
import { borderMarkup, gradientMarkup, shadowsMarkup, tokenMarkup } from "./rich-controls.ts"
import { roomBounds } from "./room.ts"

export { swatchEdge }

/** What the markup needs to know about where a control sits. */
export interface Place {
  depth: number
  sliderIcons?: boolean
  /** Omit section-reset icons inside built-in Settings sections. */
  noReset?: boolean
  /** True when this control is the sole child inside its group or chevron well. */
  solo?: boolean
  /** Reports what couldn't be drawn, in plain words. */
  problem: (message: string) => void
  /** Renders an optional scoped Versions section at the top of a group when `versions: true` or `presets` is set. */
  versionsForGroup?: (
    group: { id?: string; label?: string; versions?: boolean; presets?: Record<string, Record<string, PlainValue>>; controls: Control[] },
    depth: number,
  ) => string
}

const labelInner = (label: string): string => `<span class="floatprompt-labeltext">${esc(label)}</span>`

/**
 * A row's label. With help, or the reason a row is dimmed, the label's words are a tooltip's trigger,
 * inside the label part, which still names the control: UI SDK's field, select and slider labels name their
 * control. Otherwise a cut label keeps its full
 * words as its title: the one title FloatPrompt writes. `part` picks the element: UI SDK's field label inside
 * a floatprompt-field, or a plain span beside parts that name themselves.
 */
function label(c: Control, part: "field" | "span" | "select" | "scrub"): string {
  const text = c.label ?? ""
  const help = c.help ?? c.reason
  if (help) {
    const helpTip = tip(`<button type="button" class="floatprompt-tiplabel${part === "span" ? " floatprompt-label" : ""}">${labelInner(text)}</button>`, help)
    switch (part) {
      case "field":
        return `<floatprompt-field-label class="floatprompt-label">${helpTip}</floatprompt-field-label>`
      case "select":
        return `<floatprompt-select-label class="floatprompt-label">${helpTip}</floatprompt-select-label>`
      case "scrub":
        return `<floatprompt-number-input-scrub-area class="floatprompt-label floatprompt-scrub">${helpTip}</floatprompt-number-input-scrub-area>`
      default:
        // A part that names itself: with help, the label is the tooltip's trigger alone.
        return helpTip
    }
  }
  const words = esc(text)
  switch (part) {
    case "field":
      return `<floatprompt-field-label class="floatprompt-label" title="${words}">${labelInner(text)}</floatprompt-field-label>`
    case "select":
      return `<floatprompt-select-label class="floatprompt-label" title="${words}">${labelInner(text)}</floatprompt-select-label>`
    case "scrub":
      return `<floatprompt-number-input-scrub-area class="floatprompt-label floatprompt-scrub" title="${words}">${labelInner(text)}</floatprompt-number-input-scrub-area>`
    default:
      return `<span class="floatprompt-label" title="${words}" aria-hidden="true">${labelInner(text)}</span>`
  }
}

/** Which label part each type's row draws, as each control's markup below picks it. */
const LABEL_PART: Partial<Record<Control["type"], "field" | "span" | "select" | "scrub">> = {
  slider: "field",
  switch: "field",
  choice: "field",
  text: "field",
  textarea: "field",
  number: "scrub",
  select: "select",
}

/**
 * A row's label without any dimmed reason: used when a control's target element appears after initial render.
 */
export const plainLabel = (c: Control): string => label({ ...c, reason: undefined } as Control, LABEL_PART[c.type] ?? "span")

/** The attributes every row shares: its depth, its tone, dimmed, and a held look for reference pages. */
const rowAttrs = (c: Control, place: Place, tone: "open" | "closed" = "open", extra = ""): string =>
  `${attr("data-depth", place.depth)}${attr("data-tone", tone)}${flag("data-dimmed", c.reason)}${c.state ? attr("data-force", c.state) : ""}${c.source ? attr("data-review-loc", c.source) : ""}${extra}`

/** A CSS color or gradient written as one: a hex, color function, or CSS gradient. */
const isColorWord = (text: string): boolean =>
  /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text) ||
  /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|(?:repeating-)?(?:linear|radial|conic)-gradient)\(/i.test(text)

/** A swatch: 12px, 3px corners, adaptive inner edge when blending into the field. */
const swatch = (color: string): string => swatchMarkup(color, { shape: "square", mode: "data" })

/**
 * The token a value is, by name without its dashes, in the field: `space-4`. Decoration: the
 * row's name carries it for assistive tech.
 */
const tokenChip = (token: string | undefined): string => (token ? `<span class="floatprompt-token" aria-hidden="true">${esc(token.replace(/^--/, ""))}</span>` : "")

/** The project's value a slider sits on, by name, kept current by panel.ts as it moves. */
const snapChip = (c: SliderControl): string => {
  const on = snapAt(c.snaps, c.value)
  return `<span class="floatprompt-token" data-snaps aria-hidden="true">${esc(on?.name ?? "")}</span>`
}

/** Whether a sided slider has all four sides (top, right, bottom, left) so X/Y paired mode applies. */
function hasAllFourSides(c: SliderControl): boolean {
  const base = c.id ?? ""
  const ids = new Set((c.sides ?? []).map((s) => s.id))
  return ["top", "right", "bottom", "left"].every((side) => ids.has(`${base}-${side}`))
}

/** Resolves a sided slider's initial mode, honoring sidesMode and falling back to sidesOpen. */
function resolveSidesMode(c: SliderControl): SidesMode {
  const hasAxes = hasAllFourSides(c)
  if (c.sidesMode === "all" || c.sidesMode === "sides") return c.sidesMode
  if (c.sidesMode === "axes") return hasAxes ? "axes" : "sides"
  return c.sidesOpen ? "sides" : "all"
}

/** Standard two-column icon-tabs row (All, X/Y, Each side) for a sided slider, aligned with Align. */
function sidesModeRow(c: SliderControl, place: Place): string {
  const hasAxes = hasAllFourSides(c)
  const mode = resolveSidesMode(c)
  const name = sidesName(c)
  const item = (value: SidesMode, labelText: string, tipText: string, icon: string) =>
    segmentedItemMarkup({ value, contentHtml: icon, tipText, ariaLabel: `${name}: ${labelText}` })
  const fake = { type: "tabs", label: "Sides" } as Control
  const seg = segmentedMarkup({
    label: `${name} mode`,
    value: mode,
    className: "floatprompt-sidesmode",
    attrs: attr("data-for", c.id ?? ""),
    itemsHtml: `${item("all", "all sides", "All sides", SIDES_ALL)}${hasAxes ? item("axes", "horizontal and vertical", "Horizontal and vertical", SIDES_AXES) : ""}${item("sides", "each side", "Each side", SIDES_EACH)}`,
  })
  return `<div class="floatprompt-row"${rowAttrs(fake, place, "open")}>${label(fake, "span")}${seg}</div>`
}

/** A paired X or Y slider row (not in FloatStore; live-drives left+right or top+bottom). */
/** Pixels are implied across numeric readouts; keep non-px units visible. */
const displayUnit = (u?: string): string => (!u || u === "px" ? "" : u)

function axisSlider(c: SliderControl, axis: "x" | "y", value: number, place: Place): string {
  const { min, max } = roomBounds(c.min, c.max, value)
  const center = min < 0 && max > 0
  const axisLabel = axis === "x" ? "X" : "Y"
  const fake = { type: "slider", label: axisLabel, min, max, value } as SliderControl
  const sl = sliderMarkup({
    value,
    min,
    max,
    step: stepHolding(c.step ?? 1, value, min),
    disabled: Boolean(c.reason),
    centerZero: center,
    attrs: `${attr("data-axis", axis)}${attr("data-base", c.id ?? "")}`,
  })
  return `<floatprompt-field class="floatprompt-row"${rowAttrs(fake, place, "open")}>${label(fake, "field")}${sl}</floatprompt-field>`
}

// Slider field holding the fill bar, scrub grip, and value. Units stay hidden visually on sliders so every readout
// aligns flush right. `end` holds an optional trailing toggle (such as Increments lock).
/** Whether a sided slider holds the 4 individual corner radii (compact inline break-apart toggle). */
function hasCornerSides(c: SliderControl): boolean {
  return Boolean(c.sides?.some((s) => s.id === "border-top-left-radius"))
}

export function slider(c: SliderControl, place: Place, end = ""): string {
  const value =
    c.state === "typing"
      ? `<span class="floatprompt-typed">${esc(c.typed ?? c.value)}</span>`
      : `<floatprompt-slider-value></floatprompt-slider-value>`
  const { min, max } = roomBounds(c.min, c.max, c.value)
  const center = min < 0 && max > 0
  const isCornerRadius = c.property === "border-radius" || c.id === "border-radius"
  const cornerSides = hasCornerSides(c)
  const icon = isCornerRadius ? RADIUS_ICON : place.sliderIcons ? labelIcon(c.label ?? "") : undefined
  const chipHtml = c.token
    ? tokenChip(c.token)
    : c.snaps?.length
      ? snapChip(c)
      : icon && !c.startIcon
        ? `<span class="floatprompt-slider-icon" aria-hidden="true">${icon}</span>`
        : ""
  const cornerToggle =
    !end && cornerSides
      ? iconActionMarkup({
          toggle: true,
          icon: INDIVIDUAL_CORNERS,
          label: "Individual corners",
          pressed: c.sidesOpen === true,
          boxClass: "floatprompt-sidestoggle-box",
          boxAttrs: attr("data-sides-toggle", ""),
          buttonClass: "floatprompt-sidestoggle",
        })
      : end
  const sl = sliderMarkup({
    id: c.id ?? "",
    value: c.value,
    min,
    max,
    step: stepHolding(c.step ?? 1, c.value, min),
    disabled: Boolean(c.reason),
    centerZero: center,
    startIcon: c.startIcon,
    endIcon: c.endIcon,
    showValue: c.showValue,
    chipHtml,
    valueHtml: cornerSides ? `${value}<span class="floatprompt-mixed">Mixed</span>` : value,
  })
  const row = `<floatprompt-field class="floatprompt-row"${rowAttrs(c, place, "open", cornerToggle ? attr("data-sides", "") : "")}>${label(c, "field")}${sl}${cornerToggle}</floatprompt-field>`
  if (!c.sides?.length) return row
  const base = c.id ?? ""
  if (cornerSides) {
    const open = c.sidesOpen === true
    const sidesBox = `<div class="floatprompt-sides"${flag("hidden", !open)}>${c.sides.map((s) => slider(s, place)).join("")}</div>`
    return `<div class="floatprompt-sideset"${attr("data-depth", place.depth)}${attr("data-sides-mode", open ? "sides" : "all")}${attr("data-base", base)}${flag("data-token-all", Boolean(c.token))} data-corner-sides data-tone="open"><div class="floatprompt-sides-all">${row}</div>${sidesBox}</div>`
  }
  const mode = resolveSidesMode(c)
  const hasAxes = hasAllFourSides(c)
  const leftVal = c.sides.find((s) => s.id === `${base}-left`)?.value ?? c.value
  const topVal = c.sides.find((s) => s.id === `${base}-top`)?.value ?? c.value
  const modeSwitch = sidesModeRow(c, place)
  const allBox = `<div class="floatprompt-sides-all"${flag("hidden", mode !== "all")}>${row}</div>`
  const axesBox = hasAxes
    ? `<div class="floatprompt-sides-axes"${flag("hidden", mode !== "axes")}>${axisSlider(c, "x", leftVal, place)}${axisSlider(c, "y", topVal, place)}</div>`
    : ""
  const sidesBox = `<div class="floatprompt-sides"${flag("hidden", mode !== "sides")}>${c.sides.map((s) => slider(s, place)).join("")}</div>`
  return `<div class="floatprompt-sideset"${attr("data-depth", place.depth)}${attr("data-sides-mode", mode)}${attr("data-base", base)}${flag("data-token-all", Boolean(c.token))} data-tone="open">${modeSwitch}${allBox}${axesBox}${sidesBox}</div>`
}

// Number control: the label is the drag handle; the value sits right.
function number(c: NumberControl, place: Place): string {
  const unit = displayUnit(c.unit)
  return `<div class="floatprompt-row"${rowAttrs(c, place)}><floatprompt-number-input${attr("data-id", c.id ?? "")}${attr("default-value", c.value)}${c.min !== undefined ? attr("min", c.min) : ""}${c.max !== undefined ? attr("max", c.max) : ""}${attr("step", stepHolding(c.step ?? 1, c.value, c.min ?? 0))}>${label(c, "scrub")}<floatprompt-number-input-group class="floatprompt-field floatprompt-numberfield"><floatprompt-number-input-control><input${attr("aria-label", c.label ?? "")} inputmode="decimal" /></floatprompt-number-input-control>${unit ? `<span class="floatprompt-unit">${esc(unit)}</span>` : ""}</floatprompt-number-input-group></floatprompt-number-input></div>`
}

// Switch control: a 24 by 12 track at the row's right end, its knob's center on the icon line when on.
const switchPart = (id: string, on: boolean, extra = ""): string =>
  `<floatprompt-switch${attr("data-id", id)}${flag("default-checked", on)}${extra}><floatprompt-switch-thumb></floatprompt-switch-thumb></floatprompt-switch>`

/** Section-level compare eye toggle wrapped in a tooltip, shown beside section reset while values differ from code. */
function sectionEyeMarkup(name: string | undefined, always = false): string {
  const words = name ? `Hide changes in ${name}` : "Hide changes in section"
  return `<span class="floatprompt-eyewrap"${flag("hidden", !always)}${flag("data-always-reset", always)}>${iconActionMarkup({
    toggle: true,
    icon: `${EYE_OPEN}${EYE_CLOSED}`,
    label: words,
    boxClass: "floatprompt-eyebox",
    boxAttrs: ' data-eye="section"',
    buttonClass: "floatprompt-resetbtn floatprompt-eyebtn",
  })}</span>`
}

/** A section reset, or a host action in the same slot for views with their own reset behavior. */
function sectionResetMarkup(name: string | undefined, reset?: GroupFields["reset"]): string {
  const custom = typeof reset === "object" ? reset : undefined
  const words = custom?.label ?? (name ? `Reset ${name}` : "Reset section")
  return `<span class="floatprompt-resetwrap"${flag("hidden", !reset)}${flag("data-always-reset", reset === true)}${flag("data-reset-action", custom)}>${iconActionMarkup({
    icon: SECTION_RESET_ICON,
    label: words,
    boxClass: "floatprompt-reset",
    boxAttrs: custom ? attr("data-action", custom.action) : "",
  })}</span>`
}

function switchRow(c: Control & { value: boolean }, place: Place, heading = false): string {
  const sw = switchPart(c.id ?? "", c.value, flag("disabled", c.reason))
  const end = heading && !place.noReset ? `<span class="floatprompt-switchend">${sectionEyeMarkup(c.label)}${sectionResetMarkup(c.label)}${sw}</span>` : sw
  return `<floatprompt-field class="floatprompt-row"${attr("data-row", "switch")}${rowAttrs(c, place, "closed", heading ? attr("data-heading", "") : "")}>${label(c, "field")}${end}</floatprompt-field>`
}

// Tabs control: two short words, or options that are icons, side by side. Each item's value is its option's value (a CSS
// keyword where its words differ); its words, or its icon's accessible name, are the option's label.
// If any non-icon tab label exceeds TABS_MAX_LABEL_CHARS (9 chars, or 15 when full-width), automatically render as a
// vertical choice list so long labels never clip inside a compact tab button.
function tabs(c: TabsControl, place: Place): string {
  const allIcons =
    c.options.length > 0 &&
    c.options.every((o) => {
      const value = optionValue(o) ?? ""
      const words = optionLabel(o)
      const iconName = c.icons?.[value] ?? c.icons?.[words]
      return Boolean(iconName && tabIcon(iconName))
    })
  const maxChars = c.full ? TABS_FULL_MAX_LABEL_CHARS : TABS_MAX_LABEL_CHARS
  if (!allIcons && c.options.some((o) => optionLabel(o).length > maxChars)) {
    const asChoice: ChoiceControl = c.full
      ? { ...c, type: "choice", label: undefined, name: c.label }
      : { ...c, type: "choice" }
    return choice(asChoice, place)
  }
  const items = c.options
    .map((o) => {
      const value = optionValue(o) ?? ""
      const words = optionLabel(o)
      const iconName = c.icons?.[value] ?? c.icons?.[words]
      const icon = iconName ? tabIcon(iconName) : undefined
      if (iconName && !icon) place.problem(`"${c.label}": the icon "${iconName}" isn't one FloatPrompt draws, so ${words} shows its word.`)
      return icon
        ? segmentedItemMarkup({ value, contentHtml: icon, tipText: words, ariaLabel: words })
        : segmentedItemMarkup({ value, contentHtml: esc(words) })
    })
    .join("")
  const seg = segmentedMarkup({
    id: c.id ?? "",
    label: c.label ?? "",
    value: c.value,
    disabled: Boolean(c.reason),
    itemsHtml: items,
  })
  return `<div class="floatprompt-row"${rowAttrs(c, place, "open", flag("data-full", c.full))}>${c.full ? "" : label(c, "span")}${seg}</div>`
}

/**
 * Accessible name for a value's sides toggle: its property in words (Padding, Margin) when its row is labeled All, or
 * its own label otherwise.
 */
const sidesName = (c: { id?: string; label?: string; property?: string }): string => {
  const raw = c.property && !c.property.startsWith("--") ? c.property : c.id
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1).replace(/-/g, " ") : (c.label ?? "Value")
}

// Vertical choice list; when every option is an icon (no desc/end/thumb/swatch), renders an icon-only tile grid with
// tooltips instead of a list of text names.
function option(o: ChoiceOption, place: Place, owner: string, iconOnly = false): string {
  if (typeof o === "object" && "heading" in o) return `<div class="floatprompt-choicehead">${esc(o.heading)}</div>`
  const opt = typeof o === "string" ? { label: o } : o
  let lead = ""
  if (opt.icon) {
    lead = optionIcon(opt.icon) ?? ""
    if (!lead) place.problem(`"${owner}": the icon "${opt.icon}" isn't one FloatPrompt draws, so ${opt.label} shows only its name.`)
  }
  if (iconOnly && lead) {
    const tile = `<label class="floatprompt-option floatprompt-icontile"${attr("aria-label", opt.label)}${flag("data-ruled-out", opt.disabled)}><floatprompt-radio${attr("value", opt.value ?? opt.label)}${flag("disabled", opt.disabled)}><floatprompt-radio-indicator></floatprompt-radio-indicator></floatprompt-radio>${lead}</label>`
    return tip(tile, opt.label)
  }
  // Color-valued options automatically display a leading color swatch even when the declaration omits `swatch`.
  const own = opt.swatch ?? (!opt.icon && !opt.thumb && isColorWord(String(opt.value ?? "")) ? String(opt.value) : undefined)
  if (own) lead = swatch(own) + lead
  if (opt.thumb) lead = thumbnailMarkup(opt.thumb) + lead
  return optionRowMarkup({
    value: opt.value ?? opt.label,
    label: opt.label,
    desc: opt.desc,
    leadHtml: lead,
    endHtml: opt.end ? `<span class="floatprompt-end">${esc(opt.end)}</span>` : "",
    disabled: Boolean(opt.disabled),
    thumb: Boolean(opt.thumb),
  })
}

/** Max combined character budget that fits cleanly inside the 108px right-spine choice column at Small scale. */
const CHOICE_SPINE_CHAR_LIMIT = 14

function optionOverflowsSpine(o: ChoiceOption): boolean {
  if (typeof o === "string") return o.length > CHOICE_SPINE_CHAR_LIMIT
  if ("heading" in o) return false
  if (o.desc) return true
  const leadChars = o.swatch || o.icon ? 3 : o.thumb ? 5 : 0
  const endChars = o.end ? o.end.length + 2 : 0
  return o.label.length + leadChars + endChars > CHOICE_SPINE_CHAR_LIMIT
}

function choice(c: ChoiceControl, place: Place): string {
  const hasLabel = Boolean(c.label)
  const name = c.label ?? c.name ?? c.id ?? ""
  const listName = c.name ?? name
  const nonHeading = c.options.filter((o): o is Exclude<ChoiceOption, { heading: string }> => typeof o === "string" || !("heading" in o))
  const allIconsOnly =
    nonHeading.length > 0 &&
    nonHeading.every((o) => typeof o === "object" && Boolean(o.icon) && !o.desc && !o.end && !o.thumb && !o.swatch)
  const iconOnly = c.layout === "icons" || (!c.layout && allIconsOnly)
  const layout = iconOnly ? "icons" : c.layout === "scroll" ? undefined : c.layout
  // A compact list caps at six and a half rows to start, a scrolling one at three and a half.
  const cap = c.cap ?? (c.layout === "compact" ? COMPACT_CAP : c.layout === "scroll" ? 3.5 : undefined)
  const count = nonHeading.length
  const capped = !iconOnly && cap !== undefined && count > cap
  const group = optionListMarkup({
    id: c.id ?? "",
    label: name,
    value: c.value,
    layout,
    disabled: Boolean(c.reason),
    itemsHtml: c.options.map((o) => option(o, place, name, iconOnly)).join(""),
  })
  const scrolls = capped || layout === "strip"
  const body = scrolls
    ? `<floatprompt-scroll-area class="floatprompt-scroll"${capped ? attr("data-cap", cap) : ""}${flag("data-strip", layout === "strip")}><floatprompt-scroll-area-viewport${attr("aria-label", listName)}><floatprompt-scroll-area-content>${group}</floatprompt-scroll-area-content></floatprompt-scroll-area-viewport></floatprompt-scroll-area>`
    : group
  const edge = capped ? `<floatprompt-sizer class="floatprompt-sizer"${attr("aria-label", `${listName}: list height`)}></floatprompt-sizer>` : ""
  // An unlabeled choice alone inside its own well expands to full well width when any option would truncate in 108px
  // (long label + end note or two-line desc), instead of crushing text beside empty space. Compact choices and choices
  // sharing a well with sibling controls stay locked on the 108px right spine.
  const fullChoice = !hasLabel && Boolean(place.solo) && !iconOnly && layout !== "strip" && nonHeading.some(optionOverflowsSpine)
  const tag = hasLabel ? "floatprompt-field" : "div"
  const lead = fullChoice ? "" : hasLabel ? label(c, "field") : `<span class="floatprompt-label" aria-hidden="true"></span>`
  return `<${tag} class="floatprompt-row"${rowAttrs(c, place, "open", `${attr("data-align", "top")}${flag("data-full", fullChoice)}${flag("data-sized", capped)}`)}>${lead}${body}${edge}</${tag}>`
}

// Select control: the field, its chevron on the icon line, and the list as wide as the panel's content.
function select(c: SelectControl, place: Place): string {
  const item = (o: string | { label: string; value?: string }) => {
    const value = optionValue(o) ?? ""
    return `<floatprompt-select-item${attr("value", value)}${c.faces ? attr("data-face", c.faces[value] ?? value) : ""}>${esc(optionLabel(o))}</floatprompt-select-item>`
  }
  const body = c.groups
    ? c.groups
        .map((g, i) => `${i ? "<floatprompt-select-separator></floatprompt-select-separator>" : ""}<floatprompt-select-group><floatprompt-select-group-label>${esc(g.label)}</floatprompt-select-group-label>${g.options.map(item).join("")}</floatprompt-select-group>`)
        .join("")
    : (c.options ?? []).map(item).join("")
  return `<div class="floatprompt-row"${rowAttrs(c, place)}><floatprompt-select${attr("data-id", c.id ?? "")}${attr("default-value", c.value)}${flag("disabled", c.reason)}>${label(c, "select")}<floatprompt-select-trigger><button type="button" class="floatprompt-field floatprompt-selectfield"><floatprompt-select-value></floatprompt-select-value><span class="floatprompt-iconbox">${chevron()}</span></button></floatprompt-select-trigger><floatprompt-select-content class="floatprompt-list" align="end">${body}</floatprompt-select-content></floatprompt-select></div>`
}

// Color control: the row's field, and the picker in a popover beside the panel.
/** The project's colors in the picker, as UI SDK's swatches, each named for its token. */
function projectColors(tokens: Record<string, string> | undefined): string {
  const entries = Object.entries(tokens ?? {})
  if (!entries.length) return ""
  const items = entries
    .map(([name, color]) => {
      const edge = swatchEdge(color)
      return `<floatprompt-color-picker-swatch-item${attr("value", color)}${edge ? attr("data-swatch-edge", edge) : ""}><button type="button"${attr("aria-label", name)}></button></floatprompt-color-picker-swatch-item>`
    })
    .join("")
  return `<floatprompt-color-picker-swatches aria-label="Project colors">${items}</floatprompt-color-picker-swatches>`
}

/** Displays hex color strings without a leading "#", leaving labels like "Light" intact. */
export const formatHex = (value: string): string => {
  const s = value.trim()
  return /^#[0-9a-f]{3,8}$/i.test(s) ? s.slice(1).toUpperCase() : value
}

function colorField(id: string, value: string, name: string, shown: string, _alpha: boolean, tokens?: Record<string, string>, token?: string, palette = false): string {
  const colorBody = token
    ? `${swatch(value)}<span class="floatprompt-hex" data-token>${esc(token.replace(/^--/, ""))}</span>`
    : `${swatch(value)}<span class="floatprompt-hex"${flag("data-live", shown === value)}>${esc(formatHex(shown))}</span>${palette ? `<span class="floatprompt-token" data-snaps aria-hidden="true"></span>` : ""}`
  const tokenItems = Object.entries(tokens ?? {}).map(([tokName, tokColor]) => ({
    name: tokName,
    value: tokColor,
    edge: swatchEdge(tokColor),
  }))
  return `<floatprompt-popover class="floatprompt-color"><floatprompt-popover-trigger><button type="button" class="floatprompt-field floatprompt-colorfield"${attr("aria-label", token ? `${name}, token ${token}` : name)}>${colorBody}</button></floatprompt-popover-trigger><floatprompt-popover-content class="floatprompt-popup" side="right" align="start"><floatprompt-popover-title class="floatprompt-hiddentitle">${esc(name)}</floatprompt-popover-title>${colorPickerMarkup({ id, name, value, swatches: projectColors(tokens), tokens: tokenItems, activeToken: token })}</floatprompt-popover-content></floatprompt-popover>`
}

function color(c: ColorControl, place: Place): string {
  if (c.follows) {
    return `<div class="floatprompt-row"${rowAttrs(c, place)}>${label(c, "span")}<span class="floatprompt-field floatprompt-quiet">${c.swatchOf ? swatch(c.swatchOf) : ""}Follows ${esc(c.follows)}</span></div>`
  }
  if (c.expr) return `<div class="floatprompt-row"${rowAttrs(c, place)}>${label(c, "span")}<span class="floatprompt-readonly">${esc(c.expr)}</span></div>`
  return `<div class="floatprompt-row"${rowAttrs(c, place)}>${label(c, "span")}${colorField(c.id ?? "", c.value ?? "", c.label ?? "", c.value ?? "", c.alpha === true, c.tokens, c.token, Boolean(c.snaps?.length))}</div>`
}

// Image control: squares to pick from, and the plus that opens the file picker.
function image(c: ImageControl, place: Place): string {
  const chosen = typeof c.value === "number" ? c.value : Math.max(0, c.images.indexOf(String(c.value ?? c.images[0])))
  const squares = c.images
    .map((src, i) => {
      const edge = swatchEdge(src)
      return `<label class="floatprompt-image"${attr("data-swatch", src)}${edge ? attr("data-swatch-edge", edge) : ""}${attr("aria-label", `Image ${i + 1}`)}><floatprompt-radio${attr("value", i)}><floatprompt-radio-indicator></floatprompt-radio-indicator></floatprompt-radio></label>`
    })
    .join("")
  return `<div class="floatprompt-row"${rowAttrs(c, place)}>${label(c, "span")}<span class="floatprompt-images"><floatprompt-radio-group class="floatprompt-imageset"${attr("data-id", c.id ?? "")}${attr("aria-label", c.label ?? "")}${attr("default-value", chosen)}>${squares}</floatprompt-radio-group><floatprompt-file-input class="floatprompt-plusbox" accept="image/*"><floatprompt-file-input-trigger><button type="button" class="floatprompt-plus-button"${attr("aria-label", `${c.label}: choose a file`)}>${PLUS}</button></floatprompt-file-input-trigger></floatprompt-file-input></span></div>`
}

// Playback control: play and pause, the scrubber and the time, in one row.
function playback(c: PlaybackControl, place: Place): string {
  return `<div class="floatprompt-row floatprompt-play"${rowAttrs(c, place, "open", attr("data-full", ""))}><floatprompt-toggle><button type="button" class="floatprompt-playbutton" aria-label="Play">${PLAY}${PAUSE}</button></floatprompt-toggle><floatprompt-slider class="floatprompt-scrubber"${attr("data-id", c.id ?? "")}${attr("default-value", c.value)} min="0"${attr("max", c.max)} step="0.01"><floatprompt-slider-control><floatprompt-slider-track><floatprompt-slider-indicator></floatprompt-slider-indicator><floatprompt-slider-thumb${attr("aria-label", c.label ?? "Time")}></floatprompt-slider-thumb></floatprompt-slider-track></floatprompt-slider-control></floatprompt-slider><span class="floatprompt-time">${esc(c.value.toFixed(2))}s</span></div>`
}

// 2D slider pad: a 4-row-tall grid surface with live crosshairs and compact X/Y readout pills.
function pad(c: PadControl, place: Place): string {
  const { x, y, invertY } = padAxes(c)
  const px = axisPercent(x.value, x.min, x.max, false)
  const py = axisPercent(y.value, y.min, y.max, invertY)
  const name = c.label ?? c.id ?? "Pad"
  const padEl =
    `<div class="floatprompt-padbox"${attr("data-id", c.id ?? "")}>` +
    `<div class="floatprompt-pad" tabindex="0"${attr("aria-label", name)}${attr("aria-valuetext", `${x.label} ${x.value}${x.unit}, ${y.label} ${y.value}${y.unit}`)}${attr("data-xmin", x.min)}${attr("data-xmax", x.max)}${attr("data-xstep", x.step)}${attr("data-ymin", y.min)}${attr("data-ymax", y.max)}${attr("data-ystep", y.step)}${attr("data-xunit", x.unit)}${attr("data-yunit", y.unit)}${attr("data-xlabel", x.label)}${attr("data-ylabel", y.label)}${invertY ? attr("data-invert-y", "1") : ""} style="--fp-live-pad-x:${px}%;--fp-live-pad-y:${py}%"><span class="floatprompt-padcross" aria-hidden="true"></span><span class="floatprompt-padguide-x" aria-hidden="true"></span><span class="floatprompt-padguide-y" aria-hidden="true"></span><span class="floatprompt-padthumb" aria-hidden="true"></span></div>` +
    coordinatePairMarkup(name, x, y) +
    `</div>`
  return `<div class="floatprompt-row floatprompt-padrow"${rowAttrs(c, place, "open", `${attr("data-align", "top")}${flag("data-full", c.full)}`)}>${c.full ? "" : label(c, "span")}${padEl}</div>`
}

// Spring & cubic-bezier curve control: compact 22px row with mini live curve + summary on the spine,
// expanding inline into a Time / Physics / Cubic editor with an interactive SVG curve graph and parameter bars.
function spring(c: SpringControl, place: Place): string {
  const val = springCodeValue(c)
  const mode = springMode(val)
  const open = c.open === true
  const name = c.label ?? c.id ?? "Spring"
  const metrics = springGraphMetrics(val, 108, 100)
  const isCubic = val.type === "cubic"
  const curve = isCubic ? val.curve : ([0.22, 1, 0.36, 1] as const)
  const modeItem = (m: "time" | "physics" | "cubic", text: string, iconName: string) =>
    segmentedItemMarkup({
      value: m,
      contentHtml: tabIcon(iconName) ?? esc(text),
      tipText: text,
      ariaLabel: text,
      className: "floatprompt-springmode",
      attrs: attr("data-mode", m),
    })
  const pointRow = (point: 1 | 2) => {
    const index = (point - 1) * 2
    return controlRowMarkup({
      depth: place.depth,
      labelHtml: `<span class="floatprompt-label" aria-hidden="true"></span>`,
      controlHtml: coordinatePairMarkup(
        name,
        { label: `X${point}`, value: curve[index]! },
        { label: `Y${point}`, value: curve[index + 1]! },
        "floatprompt-springpair", "floatprompt-springcoord",
      ),
    })
  }
  const springRowHead = disclosureRowMarkup({
    name,
    open,
    rowClass: "floatprompt-springrow",
    rowAttrs: rowAttrs(c, place),
    triggerWrapClass: "floatprompt-springtrigwrap",
    triggerClass: "floatprompt-springtrig",
    nameClass: "floatprompt-springname",
    chevronClass: "floatprompt-springchev",
    ariaLabel: name,
    readoutHtml: `<span class="floatprompt-springval">${esc(springReadout(val))}</span>`,
  })
  const body =
    `<floatprompt-collapsible-panel class="floatprompt-springbody"${flag("hidden", !open)}>` +
    `<div class="floatprompt-row"${attr("data-depth", place.depth)} data-tone="open">` +
    `<span class="floatprompt-label" aria-hidden="true">Mode</span>` +
    segmentedMarkup({
      label: `${name} mode`,
      value: mode,
      className: "floatprompt-springmodes",
      itemsHtml: `${modeItem("time", "Time", "clock")}${modeItem("physics", "Physics", "activity")}${modeItem("cubic", "Cubic", "spline")}`,
    }) +
    `</div>` +
    `<div class="floatprompt-row floatprompt-springgraphrow"${attr("data-depth", place.depth)} data-tone="open" data-align="top">` +
    `<span class="floatprompt-label" aria-hidden="true"></span>` +
    `<div class="floatprompt-springgraph">` +
    `<svg class="floatprompt-springsvg" viewBox="0 0 108 100" aria-label="${esc(name)} curve">` +
    `<g class="floatprompt-springhandles"${isCubic ? "" : ' style="display:none"'}>` +
    `<line class="floatprompt-springtan" data-handle="1" x1="8" y1="${metrics.baselineY}" x2="${metrics.toX(curve[0])}" y2="${metrics.toY(curve[1])}" />` +
    `<line class="floatprompt-springtan" data-handle="2" x1="100" y1="${metrics.targetY}" x2="${metrics.toX(curve[2])}" y2="${metrics.toY(curve[3])}" />` +
    `<circle class="floatprompt-springhandle" data-handle="1" cx="${metrics.toX(curve[0])}" cy="${metrics.toY(curve[1])}" r="3.5" />` +
    `<circle class="floatprompt-springhandle" data-handle="2" cx="${metrics.toX(curve[2])}" cy="${metrics.toY(curve[3])}" r="3.5" />` +
    `</g>` +
    `<path class="floatprompt-springpath"${attr("d", metrics.d)} />` +
    `<circle class="floatprompt-springdot" cx="104" cy="${metrics.targetY}" r="2.5" />` +
    `</svg>` +
    `</div>` +
    `</div>` +
    `<div class="floatprompt-springcubic"${flag("hidden", !isCubic)}>${pointRow(1)}${pointRow(2)}</div>` +
    `<div class="floatprompt-springparams"></div>` +
    `</floatprompt-collapsible-panel>`
  return `<floatprompt-collapsible class="floatprompt-springbox"${attr("data-id", c.id ?? "")}${attr("data-depth", place.depth)} data-tone="open"${flag("default-open", open)}>${springRowHead}${body}</floatprompt-collapsible>`
}

type GroupHeading = Pick<GroupFields, "changed" | "reset" | "open"> & { label?: string }

/** A group's heading: the name, "N changed" while closed, section compare eye, section reset icon, and chevron (or x on a clean promoted element). */
function heading(g: GroupHeading, noReset = false, promoted = false): string {
  const changed = g.changed ? `<span class="floatprompt-changed">${esc(`${g.changed} changed`)}</span>` : ""
  const closeMark = promoted ? `<span class="floatprompt-promoted-close" aria-hidden="true">${CLOSE_ICON}</span>` : ""
  const eye = noReset || g.reset === false || typeof g.reset === "object" ? "" : sectionEyeMarkup(g.label, g.reset === true)
  const reset = noReset || g.reset === false ? "" : sectionResetMarkup(g.label, g.reset)
  return disclosureRowMarkup({
    name: g.label ?? "",
    open: g.open !== false,
    readoutHtml: changed,
    closeMarkHtml: closeMark,
    actionsHtml: `${eye}${reset}`,
  })
}

/**
 * A top-level group's markup, given its rows' markup. The panel's tail space is stamped by the bands. A band of the
 * panel's own (the picked element's, Appearance, Edit waiting) gives its kind and marks.
 */
export function groupMarkup(
  g: GroupHeading,
  rows: string,
  nested: boolean,
  place: Place,
  band: { kind?: string; marks?: string[]; attrs?: Record<string, string>; hidden?: boolean } = {},
): string {
  const open = g.open !== false
  const cls = nested ? "floatprompt-well" : "floatprompt-band floatprompt-group"
  const promoted = Boolean(band.attrs?.["data-promoted"])
  const extraAttrs = Object.entries(band.attrs ?? {})
    .map(([k, v]) => attr(k, v))
    .join("")
  const own = `${attr("data-kind", band.kind ?? "group")}${(band.marks ?? []).map((m) => flag(m, true)).join("")}${extraAttrs}${flag("hidden", band.hidden)}`
  return `<floatprompt-collapsible class="${cls}"${nested ? rowAttrs({ type: "group" } as Control, place, "open") : own}${flag("default-open", open)}>${heading(g, Boolean(place.noReset), promoted)}<floatprompt-collapsible-panel class="floatprompt-stack"${flag("hidden", !open)}>${rows}</floatprompt-collapsible-panel></floatprompt-collapsible>`
}

/** A group that's on or off: a well with its switch in the heading. */
function switchGroup(c: SwitchGroupControl, rows: string, place: Place): string {
  return `<div class="floatprompt-well"${rowAttrs(c, place, "open", attr("data-switchwell", ""))}${flag("data-off", !c.value)}>${switchRow(c, place, true)}<div class="floatprompt-stack floatprompt-wellbody"${flag("hidden", !c.value)}>${rows}</div></div>`
}

/** Draws one control at a depth. Groups draw their rows one level deeper. */
export function control(c: Control, place: Place): string {
  switch (c.type) {
    case "slider":
      return slider(c, place)
    case "number":
      return number(c, place)
    case "switch":
      return switchRow(c, place)
    case "tabs":
      return tabs(c, place)
    case "choice":
      return choice(c, place)
    case "select":
      return select(c, place)
    case "color":
      return color(c, place)
    // Full width, a field's heading names it, so there's no label column; the label is still its name.
    case "text":
      return `<floatprompt-field class="floatprompt-row"${rowAttrs(c, place, "open", c.full ? attr("data-full", "") : attr("data-stacked", ""))}>${c.full ? "" : label(c, "field")}<floatprompt-input${attr("data-id", c.id ?? "")}><input${attr("value", c.value)}${c.full ? attr("aria-label", c.label ?? "") : ""} /></floatprompt-input></floatprompt-field>`
    case "textarea":
      return `<floatprompt-field class="floatprompt-row"${rowAttrs(c, place, "open", c.full ? `${attr("data-align", "top")}${attr("data-full", "")}` : attr("data-stacked", ""))}>${c.full ? "" : label(c, "field")}<floatprompt-textarea${attr("data-id", c.id ?? "")} auto-resize><textarea rows="1"${c.full ? attr("aria-label", c.label ?? "") : ""}>${esc(c.value)}</textarea></floatprompt-textarea></floatprompt-field>`
    case "filter":
      return `<div class="floatprompt-row floatprompt-filter"${rowAttrs(c, place, "closed", attr("data-full", ""))}><floatprompt-input data-filter><input type="search" aria-label="Filter controls" placeholder="Filter"${attr("value", c.value ?? "")} /></floatprompt-input><span class="floatprompt-filtercount">${esc(c.count ?? "")}</span></div>`
    case "image":
      return image(c, place)
    case "playback":
      return playback(c, place)
    case "pad":
      return pad(c, place)
    case "spring":
      return spring(c, place)
    case "gradient":
      return gradientMarkup(c, place.depth, label(c, "span"), rowAttrs(c, place))
    case "shadows":
      return shadowsMarkup(c, place.depth)
    case "border":
      return borderMarkup(c, place.depth)
    case "token":
      return tokenMarkup(c, place.depth, label(c, "span"), rowAttrs(c, place))
    case "group": {
      const childControls = (c.controls as Control[]) ?? []
      const scopedVer = place.versionsForGroup ? place.versionsForGroup({ ...c, controls: childControls }, place.depth + 1) : ""
      const inner = { ...place, depth: place.depth + 1, solo: childControls.length === 1 && !scopedVer }
      return groupMarkup(
        c as GroupControl,
        scopedVer + childControls.map((r) => control(r, inner)).join(""),
        true,
        place,
      )
    }
    case "switchgroup": {
      const childControls = (c.controls as Control[]) ?? []
      const inner = { ...place, depth: place.depth + 1, solo: childControls.length === 1 }
      return switchGroup(c, childControls.map((r) => control(r, inner)).join(""), place)
    }
    case "action":
      return actionButtonMarkup(c, place.depth, c.thumb ? thumbnailMarkup(c.thumb) : "")
    case "readonly":
      return `<div class="floatprompt-row"${rowAttrs(c, place)}>${label(c, "span")}<span class="floatprompt-readonly">${esc(c.value)}</span></div>`
    case "mixed":
      return `<div class="floatprompt-row"${rowAttrs(c, place)}>${label(c, "span")}<span class="floatprompt-field floatprompt-quiet">Mixed</span></div>`
    case "note":
      return `<div class="floatprompt-note"${attr("data-depth", place.depth)} data-tone="open">${esc(c.text)}</div>`
    case "hint":
      return `<div class="floatprompt-note floatprompt-hint"${attr("data-depth", place.depth)} data-tone="closed">${esc(c.text ?? "")}</div>`
    case "notice":
      return notice(c.text, c.detail, place.depth)
  }
}

/** A notice: what happened and what to do, with its detail in monospace. */
export const notice = (text: string, detail: string | undefined, depth: number): string =>
  `<div class="floatprompt-notice"${attr("data-depth", depth)} data-tone="closed">${esc(text)}${detail ? `<code>${esc(detail)}</code>` : ""}</div>`

/**
 * A step the code's value is on, so Reset lands on it exactly (e.g. keeping 0.625rem exact instead of rounding to a 0.25 step). The given step when the value is on it; else its half, quarter, fifth or tenth, the coarsest that
 * holds the value; else the value's own last decimal place.
 */
export function stepHolding(step: number, value: number, min = 0): number {
  const on = (s: number) => {
    const n = (value - min) / s
    return Math.abs(n - Math.round(n)) < 1e-9
  }
  if (!(step > 0) || on(step)) return step
  for (const d of [2, 4, 5, 8, 10]) if (on(step / d)) return step / d
  const places = (n: number) => (String(n).split(".")[1] ?? "").length
  return Math.min(step, 10 ** -Math.max(places(value), places(min)))
}
