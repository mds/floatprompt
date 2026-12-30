// The declaration's types, written by hand to match declaration.schema.json. The schema is the contract; the schema
// tests check that what chooseControl returns validates against it.

import type { Via } from "./token-format.ts"

export type ControlType =
  | "slider"
  | "number"
  | "switch"
  | "tabs"
  | "choice"
  | "select"
  | "color"
  | "text"
  | "textarea"
  | "filter"
  | "image"
  | "playback"
  | "pad"
  | "spring"
  | "gradient"
  | "shadows"
  | "border"
  | "token"
  | "group"
  | "switchgroup"
  | "action"
  | "readonly"
  | "mixed"
  | "note"
  | "hint"
  | "notice"

/** A coupled 2D `{ x, y }` pair for a slider pad control. */
export interface PadValue {
  x: number
  y: number
}

export type SpringMode = "time" | "physics" | "cubic"

/** Motion/DialKit Time spring value (`visualDuration` in seconds, `bounce` in 0..0.95). */
export interface SpringTimeValue {
  type: "spring"
  visualDuration: number
  bounce: number
}

/** Motion/DialKit Physics spring value (`stiffness`, `damping`, `mass`). */
export interface SpringPhysicsValue {
  type: "spring"
  stiffness: number
  damping: number
  mass: number
}

/** CSS/Motion cubic-bezier easing value (`duration` in seconds, `curve: [x1, y1, x2, y2]`). */
export interface CubicEasingValue {
  type: "cubic"
  duration: number
  curve: [number, number, number, number]
}

/** A spring or cubic-bezier motion curve value. */
export type SpringValue = SpringTimeValue | SpringPhysicsValue | CubicEasingValue

/** A value as the code writes it. */
export type PlainValue = number | string | boolean | PadValue | SpringValue

/** A style rule a value comes from: its selector, its stylesheet (a file's path, or `<style> 2`), the elements it styles. */
export interface RuleRef {
  selector: string
  sheet: string
  uses: number
  /** The at-rules it sits in, outermost first: `@media (min-width: 600px)`, `@layer base`. */
  context?: string[]
  /** A CSS Modules class's own name and module, as the source writes it (`card` in Card). */
  local?: string
  module?: string
  /** Other rules that set some of a shorthand's sides over it (`.px-6` over `.p-4`'s left and right). */
  others?: string[]
  /** The declaration as written (`2rem`, `var(--x)`). */
  raw?: string
  /** Set on an ancestor, which the element inherits from (a paragraph's color from its card). */
  inherited?: boolean
  /** Rules match and set it, but which one the element follows couldn't be confirmed: this one, the last declared. */
  uncertain?: boolean
  /** The rule is a utility class the element has (`text-white`, `md:p-8`): change the className, never the rule. */
  utilityClass?: string
}

/** A value of the project's own a slider settles on: where, its name in the field, and the CSS written for it. */
export interface Snap {
  /** A length's step in the control's unit, or a color's hex. */
  value: number | string
  name: string
  css: string
}

/** Fields every control can carry. */
export interface ControlBase {
  /** The FloatValue's id. In a controls object the key is the id. */
  id?: string
  /** The row's label, in the person's own words. With no label, the key is the label. */
  label?: string
  /** Where the value lives: file:line, or the element and CSS property it binds to. */
  source?: string
  /**
   * A CSS selector for the element this value binds to. With `property`, the value reaches the page live, and a
   * slider, number, color or text written with no value has its value read from the page before it draws.
   */
  target?: string
  /** The CSS property or CSS variable this value sets on its target. */
  property?: string
  /**
   * The page's token this value comes from, a CSS variable (`--card-pad`), when the element's own rule sets it with
   * `var()`: the value then sets that token on `:root`, so everything using it changes, and the panel shows its name.
   */
  token?: string
  /**
   * How the value reaches its token, when it isn't the token's own form (token-format.ts): a color token's form
   * (`oklch`, bare HSL channels), a length token's unit, and the offset of a derived one (shadcn's
   * `calc(var(--radius) - 2px)`), so the panel shows the element's own value and the token keeps its form.
   */
  via?: Via
  /** How many of the page's rules use the token: a change to it changes all of them. */
  tokenUses?: number
  /** The token's text when the panel read it: the code's own form, for the record. */
  tokenRaw?: string
  /** The token the element's own rule names, when the one set is a token it's built on (`--radius-lg` on `--radius`). */
  tokenAlias?: string
  /** A token the value follows that changes in a media query, so it was left alone and the value is the element's own. */
  tokenMedia?: string
  /** A theme the page is in that doesn't define the token (`.dark`): a change to it changes the other theme too. */
  tokenUnthemed?: string
  /** The stylesheet the token's definition is in. */
  tokenSheet?: string
  /** For a token control, the element it was picked from (its own `target` is where the token is defined). */
  element?: string
  /** Other rules that define the token, which a change where it's defined leaves as they are (`.dark`). */
  tokenAlso?: string[]
  /** The element's own inline declaration (`margin-left: 12px`, a JSX style prop). */
  inline?: string
  /** How many elements share the element's tag and classes, when more than the ones edited: what a source edit changes. */
  instances?: number
  /**
   * No rule FloatPrompt can read and no inline style sets it: the browser's own default (`true`), or, when the page has
   * stylesheets FloatPrompt can't read, maybe one of those (`"unreadable"`).
   */
  fromBrowser?: true | "unreadable"
  /**
   * The style rule the element's value comes from, as the browser says (token-probe.ts, ruleFor): its selector, its
   * stylesheet, and how many elements it styles. What the agent changes in source.
   */
  rule?: RuleRef
  /** The value's CSS unit, like px, rem, ms or deg. Empty for a unitless value. */
  unit?: string
  /** One short line of help, in a tooltip on the label. */
  help?: string
  /** Why the row is dimmed: a value the page can't reach. */
  reason?: string
  /** Holds the row in one look, for a reference page. */
  state?: "hover" | "dragging" | "typing" | "focus"
}

/** How an all-around slider's sides are grouped in the panel and on page grips. */
export type SidesMode = "all" | "axes" | "sides"

export interface SliderControl extends ControlBase {
  type: "slider"
  value: number
  min: number
  max: number
  step?: number
  /** Optional endpoint icons from the same set as icon tabs. Tokens and snap labels take the start slot. */
  startIcon?: string
  endIcon?: string
  /** Show the numeric readout by default. Exact entry and the accessible value are always available. */
  showValue?: boolean
  marks?: number[]
  snap?: number[]
  scale?: "linear" | "log"
  presets?: number[]
  typed?: string | number
  /** The site's tokens on this value's scale, by name, in the control's unit. A hint, never required. */
  tokens?: Record<string, number>
  /**
   * Project scale steps the slider snaps gently toward: a drag within 2px lands on the step and writes its native CSS
   * token (`var(--space-6)`) or scale expression (`calc(var(--spacing) * 6)`), displaying its name in the field.
   * Between steps, raw pixel values move freely.
   */
  snaps?: Snap[]
  /**
   * Each side of an all-around value, as its own sliders: padding's Top, Right, Bottom and
   * Left. The slider sets every side; a toggle at its row's end shows them.
   */
  sides?: SliderControl[]
  /** The sides show from the start, as they do when the page's sides differ. */
  sidesOpen?: boolean
  /** Initial grouping for sides: all four linked ("all"), horizontal/vertical pairs ("axes"), or each side ("sides"). */
  sidesMode?: SidesMode
}

export interface NumberControl extends ControlBase {
  type: "number"
  value: number
  min?: number
  max?: number
  step?: number
  /** The site's tokens on this value's scale, by name, in the control's unit. A hint, never required. */
  tokens?: Record<string, number>
}

export interface SwitchControl extends ControlBase {
  type: "switch"
  value: boolean
}

/**
 * An option's words and, where they differ, the value the page needs: `{ label: "Space between", value:
 * "space-between" }`. The store, the page and FloatData hold the value; people see the label.
 */
export interface OptionWords {
  label: string
  /** The value this option sets, when it isn't its label: a CSS keyword, for one. */
  value?: string
}

export interface TabsControl extends ControlBase {
  type: "tabs"
  /** Exactly two options (shortened to fit), or up to five options that are icons. */
  options: Array<string | OptionWords>
  /** The chosen option's value (its label when it has no value). */
  value: string
  /** A Lucide icon name for each option, by its value, which makes these icon tabs. */
  icons?: Record<string, string>
  full?: boolean
}

/** An image URL, a preview framed around its artwork, or a solid color. */
export type Thumb = string | { src: string; crop: "auto" } | { color: string; light?: boolean }

export interface ChoiceOptionObject {
  label: string
  /** The value this option sets, when it isn't its label: a CSS keyword, for one. */
  value?: string
  desc?: string
  thumb?: Thumb
  swatch?: string
  icon?: string
  end?: string
  disabled?: boolean
}

export interface ChoiceHeading {
  heading: string
}

export type ChoiceOption = string | ChoiceOptionObject | ChoiceHeading

export interface ChoiceControl extends ControlBase {
  type: "choice"
  options: ChoiceOption[]
  /** The chosen option's value (its label when it has no value). */
  value: string
  name?: string
  layout?: "compact" | "scroll" | "strip" | "icons"
  cap?: number
}

export interface SelectGroup {
  label: string
  options: Array<string | OptionWords>
}

export interface SelectControl extends ControlBase {
  type: "select"
  options?: Array<string | OptionWords>
  groups?: SelectGroup[]
  value: string
  faces?: Record<string, string>
}

export interface ColorControl extends ControlBase {
  type: "color"
  value?: string
  alpha?: boolean
  follows?: string
  swatchOf?: string
  expr?: string
  /**
   * The project's palette the color settles on: picked or typed onto one of its tokens' colors, it's
   * written `var(--blue-9)`, its name in the field. Any other color is written as it is.
   */
  snaps?: Snap[]
  /** The site's color tokens, by name: the picker offers them as swatches. A custom color is always allowed. */
  tokens?: Record<string, string>
}

export interface TextControl extends ControlBase {
  type: "text" | "textarea"
  value: string
  /** The row's full width, no label column; the label stays the field's name. */
  full?: boolean
}

export interface FilterControl extends ControlBase {
  type: "filter"
  value?: string
  count?: string
}

export interface ImageControl extends ControlBase {
  type: "image"
  images: string[]
  value?: number | string
}

export interface PlaybackControl extends ControlBase {
  type: "playback"
  value: number
  max: number
}

/** DialKit-compatible axis tuple: `[value, min, max]` or `[value, min, max, step]`. */
export type PadAxisTuple = [number, number, number] | [number, number, number, number]

export interface PadAxis {
  value?: number
  min?: number
  max?: number
  step?: number
  unit?: string
  label?: string
}

export interface PadControl extends ControlBase {
  type: "pad"
  value?: PadValue
  x?: PadAxis | PadAxisTuple
  y?: PadAxis | PadAxisTuple
  min?: number
  max?: number
  step?: number
  unit?: string
  labels?: { x?: string; y?: string }
  full?: boolean
  invertY?: boolean
}

export interface SpringControl extends ControlBase {
  type: "spring"
  value?: SpringValue
  mode?: SpringMode
  visualDuration?: number
  bounce?: number
  stiffness?: number
  damping?: number
  mass?: number
  duration?: number
  curve?: [number, number, number, number]
  open?: boolean
}

export interface GradientControl extends ControlBase {
  type: "gradient"
  value: string
  open?: boolean
}

export interface ShadowsControl extends ControlBase {
  type: "shadows"
  value: string
}

export interface BorderControl extends ControlBase {
  type: "border"
  value: string
  mode?: "all" | "sides"
}

export interface TokenOption {
  name: string
  value: string
  group?: string
  swatch?: string
}

export interface TokenControl extends ControlBase {
  type: "token"
  value: string
  tokens: TokenOption[]
  open?: boolean
}

export interface GroupFields {
  controls: ControlSet
  open?: boolean
  changed?: number
  /** A custom action uses the section reset icon and delegates to onAction. */
  reset?: boolean | { action: string; label: string }
  /** Shows a scoped collapsible Versions section inside this group, tracking only this group's controls. */
  versions?: boolean
  /** Named locked preset versions scoped to this group's control IDs (auto-enables versions inside the group). */
  presets?: Record<string, Record<string, PlainValue>>
}

export interface GroupControl extends ControlBase, GroupFields {
  type: "group"
}

export interface SwitchGroupControl extends ControlBase {
  type: "switchgroup"
  value: boolean
  controls: ControlSet
}

export interface ActionControl extends ControlBase {
  type: "action"
  pending?: boolean
  /** A destination row with a trailing chevron. */
  layout?: "navigation"
  /** Use the standard compact row with a 14px square preview. */
  compact?: boolean
  /** A square navigation preview, supplied as an image URL or color. */
  thumb?: Thumb
}

export interface ReadonlyControl extends ControlBase {
  type: "readonly"
  value: string | number
}

export interface MixedControl extends ControlBase {
  type: "mixed"
}

export interface NoteControl extends ControlBase {
  type: "note"
  text: string
}

export interface HintControl extends ControlBase {
  type: "hint"
  text?: string
}

export interface NoticeText {
  text: string
  detail?: string
}

export interface NoticeControl extends ControlBase, NoticeText {
  type: "notice"
}

export type Control =
  | SliderControl
  | NumberControl
  | SwitchControl
  | TabsControl
  | ChoiceControl
  | SelectControl
  | ColorControl
  | TextControl
  | FilterControl
  | ImageControl
  | PlaybackControl
  | PadControl
  | SpringControl
  | GradientControl
  | ShadowsControl
  | BorderControl
  | TokenControl
  | GroupControl
  | SwitchGroupControl
  | ActionControl
  | ReadonlyControl
  | MixedControl
  | NoteControl
  | HintControl
  | NoticeControl

/** Controls as an object keyed by id, or as a list. */
export type ControlSet = Record<string, Control> | Control[]

/** A top-level group. Its type can be left out. */
export interface TopGroup extends GroupFields {
  type?: "group"
  id?: string
  label: string
  target?: string
  source?: string
  help?: string
}

export interface Foot {
  count?: number
  copied?: boolean
  status?: string
  notice?: NoticeText
  buttons?: boolean
}

export interface Declaration {
  $schema?: string
  panel?: string
  controls?: ControlSet
  top?: Control[]
  groups?: TopGroup[]
  rows?: Control[]
  foot?: Foot
  presets?: Record<string, Record<string, PlainValue>>
  modes?: Record<string, string>
  labels?: "cut" | "wrap" | "fit" | "icons"
  header?: boolean
  /** Draws the built-in Grid layout guide section at the top of the panel. Set false to omit it. */
  grid?: boolean
  /** Dynamically adds a built-in Motion section when page animations, videos, or GSAP are detected. Set false to omit it. */
  motion?: boolean
  /** Shows the built-in collapsible Versions section (auto-enabled when presets are declared, or toggleable anytime in Settings). Set false to omit it. */
  versions?: boolean
  /**
   * Draws Pick element as the panel's first row: press it, click an element on the page, and the panel's contents
   * become that element's panel (declareFrom). Escape or the button again stops. Pointer-only for now.
   */
  pick?: boolean
  /** The picked element's name, its tag and id or classes: the heading over the element's own groups. */
  picked?: string
  /** How many elements are like the picked one, and whether its values change them all or it alone. */
  same?: { count: number; on: boolean }
  /** Runtime-only promoted sections for previously edited picked elements, stacked above declared groups. */
  promoted?: Array<TopGroup & { scope: string }>
  /** Runtime-only declared sections pushed down beneath an active picked element. */
  below?: { top?: Control[]; controls?: ControlSet; groups?: TopGroup[]; rows?: Control[] }
  status?: "connected" | "recording" | "off" | "missing" | "update" | "hidden"
  notice?: "pill"
  noticeDismissed?: boolean
  corner?: "tl" | "tr" | "br" | "bl"
  simple?: boolean
  pill?: boolean
}

/** One CSS variable the page sets, with its value at the element, as written. */
export interface PageToken {
  name: string
  value: string
}

/** What the rules need from the page: the element's computed styles and a few facts about it and the page. */
export interface StyleSnapshot {
  /** The computed value of a CSS property, as getComputedStyle gives it. */
  style: (property: string) => string
  /** The page's root font size in px, for rem tokens. */
  rootFontSize: number
  /** True when the element is a replaced element (svg, img, video, canvas, iframe, object, embed) that honors CSS width/height even when display is inline. */
  replaced?: boolean
  /** Whether the element holds words of its own (a text node child), so Typography belongs to it. */
  ownText: boolean
  /**
   * The element's words, when words are all it holds (no elements inside it): what Content offers to write over. Spaces
   * run together, as the page shows them.
   */
  text?: string
  /** The font families the page loads, for the font choice. */
  fonts: string[]
  /** Detected variable / OpenType capabilities of the element's active font. */
  fontCaps?: { variable?: boolean; weightVariable?: boolean; weightRange?: [number, number]; openType?: boolean }
  /** Parent container layout context, when the element sits inside a flex or grid container. */
  parent?: { flex: boolean; grid: boolean; direction?: string }
  /** Visible in-flow direct children of a flex container, for container-level Items (Hug / Fill) sizing. */
  flexChildren?: { count: number; allGrow: boolean }
  /** The page's CSS variables at the element, in the order the page sets them. */
  tokens: PageToken[]
  /**
   * The token a property comes from, as the browser says (token-probe.ts, linkFor): its name, the selector of the
   * element that defines it, and how the property follows it (`value = token * k + offset`). Without it, every value
   * is the element's own.
   */
  linked?: (property: string, kind: "length" | "color") => { name: string; target: string; k: number; offset: number; media?: boolean; alias?: string; unthemed?: string; sheet?: string; alsoIn?: string[]; raw?: string } | undefined
  /** The style rule a property comes from (token-probe.ts, ruleFor). */
  ruled?: (property: string, kind: "length" | "color") => RuleRef | undefined
  /** How many of the page's rules use a token. */
  uses?: (name: string) => number | undefined
  /**
   * Whether an inline style sets a property, a shorthand of it, or a part of it: the element's own, or, for an
   * inherited property, the nearest ancestor's that hands it down.
   */
  inline?: (property: string) => boolean
  /** The stylesheets the page has that FloatPrompt can't read, by address. */
  unreadable?: () => string[]
  /** The element's own inline declaration for a property, as written (`margin-left: 12px`), when it has one. */
  inlineText?: (property: string) => string | undefined
  /** How many elements on the page share the element's tag and classes: the instances a source edit would change. */
  instances?: number
  /** Whether a token is one step of a scale (`--size-7`): its value moves along the scale instead of redefining it. */
  isStep?: (name: string) => boolean
  /** A token's value as one number to order a scale by (px for a length, fluid ones measured; lightness for a color). */
  measure?: (name: string) => number | undefined
}
