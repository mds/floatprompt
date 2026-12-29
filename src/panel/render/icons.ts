// Every icon the panel draws. Icons are drawn, never typed: Lucide's own drawings at the sizes the
// component files name, and FloatPrompt's small marks (the chevron, the plus, play and pause) drawn to their ink.

import {
  ALargeSmall,
  Activity,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpDown,
  ArrowUpRight,
  Blend,
  CaseLower,
  CaseSensitive,
  CaseUpper,
  ChevronRight,
  ChevronsRightLeft,
  Clock,
  Columns3,
  Crosshair,
  Droplet,
  EyeClosed,
  Focus,
  Globe,
  Grid2x2,
  Grid3x3,
  Hourglass,
  Italic,
  Layers,
  LayoutGrid,
  LocateFixed,
  Lock,
  LockOpen,
  MessageCircle,
  Minus,
  Monitor,
  Moon,
  MoveHorizontal,
  MoveVertical,
  PanelTopBottomDashed,
  Pipette,
  RotateCw,
  Rows3,
  RulerDimensionLine,
  Scaling,
  Scan,
  SeparatorHorizontal,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Spline,
  SquareDashed,
  SquareSquare,
  Strikethrough,
  Sun,
  Target,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  TextAlignStart,
  Timer,
  Trash2,
  Underline,
  Undo2,
  UnfoldHorizontal,
  X,
} from "lucide"
import { attr } from "./html.ts"

type IconNode = Array<[tag: string, attrs: Record<string, string | number | undefined>]>

/** A Lucide drawing at a size and stroke, hidden from screen readers: its words name the control. */
export function lucide(node: IconNode, size: number, stroke: number, className = "", inset = 0): string {
  const children = node
    .map(([tag, attrs]) => {
      const ve = attrs.stroke === "none" ? "" : attr("vector-effect", "non-scaling-stroke")
      return `<${tag}${Object.entries(attrs).map(([k, v]) => (v === undefined ? "" : attr(k, String(v)))).join("")}${ve}></${tag}>`
    })
    .join("")
  const viewBox = inset ? `${-inset} ${-inset} ${24 + 2 * inset} ${24 + 2 * inset}` : "0 0 24 24"
  return `<svg xmlns="http://www.w3.org/2000/svg"${className ? attr("class", className) : ""} data-fp-icon="stroke" width="${size}" height="${size}" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${children}</svg>`
}

/** Icons a declaration can name for an option (tabs or a choice), by Lucide name. Text alignment's names come from
 * chooseControl (TEXT_ALIGN_ICONS). */
export const OPTION_ICONS: Record<string, IconNode> = {
  "align-start": TextAlignStart,
  "align-center": TextAlignCenter,
  "align-end": TextAlignEnd,
  "align-justify": TextAlignJustify,
  "square-dashed": SquareDashed,
  "ruler-dimension-line": RulerDimensionLine,
  scan: Scan,
  "panel-top-bottom-dashed": PanelTopBottomDashed,
  crosshair: Crosshair,
  target: Target,
  "locate-fixed": LocateFixed,
  focus: Focus,
  globe: Globe,
  pipette: Pipette,
  // Appearance Mode & Size icons.
  monitor: Monitor,
  smartphone: Smartphone,
  sun: Sun,
  moon: Moon,
  clock: Clock,
  activity: Activity,
  spline: Spline,
  layers: Layers,
  blend: Blend,
  droplet: Droplet,
  lock: Lock,
  "lock-open": LockOpen,
  sliders: SlidersHorizontal,
  square: SquareSquare,
  scaling: Scaling,
  "rotate-cw": RotateCw,
  trash: Trash2,
  timer: Timer,
  "size-sm": [["rect", { x: 8, y: 8, width: 8, height: 8, rx: 2 }]],
  "size-md": [["rect", { x: 6, y: 6, width: 12, height: 12, rx: 2 }]],
  "size-lg": [["rect", { x: 4, y: 4, width: 16, height: 16, rx: 2 }]],
  // Layout guide modes & Grid icon variants.
  "grid-2x2": Grid2x2,
  "grid-3x3": Grid3x3,
  "columns-3": Columns3,
  "rows-3": Rows3,
  "layout-grid": LayoutGrid,
  "grid-lines": Grid2x2,
  hash: [
    ["path", { d: "M4 9h16" }],
    ["path", { d: "M4 15h16" }],
    ["path", { d: "M9 4v16" }],
    ["path", { d: "M15 4v16" }],
  ],
  "columns-open": [
    ["rect", { width: "3.5", height: "16", x: "3.5", y: "4", rx: "1" }],
    ["rect", { width: "3.5", height: "16", x: "10.25", y: "4", rx: "1" }],
    ["rect", { width: "3.5", height: "16", x: "17", y: "4", rx: "1" }],
  ],
  "dot-grid": [
    ["circle", { cx: "5.5", cy: "5.5", r: "1.6", fill: "currentColor", stroke: "none" }],
    ["circle", { cx: "12", cy: "5.5", r: "1.6", fill: "currentColor", stroke: "none" }],
    ["circle", { cx: "18.5", cy: "5.5", r: "1.6", fill: "currentColor", stroke: "none" }],
    ["circle", { cx: "5.5", cy: "12", r: "1.6", fill: "currentColor", stroke: "none" }],
    ["circle", { cx: "12", cy: "12", r: "1.6", fill: "currentColor", stroke: "none" }],
    ["circle", { cx: "18.5", cy: "12", r: "1.6", fill: "currentColor", stroke: "none" }],
    ["circle", { cx: "5.5", cy: "18.5", r: "1.6", fill: "currentColor", stroke: "none" }],
    ["circle", { cx: "12", cy: "18.5", r: "1.6", fill: "currentColor", stroke: "none" }],
    ["circle", { cx: "18.5", cy: "18.5", r: "1.6", fill: "currentColor", stroke: "none" }],
  ],
  "frame-cross": [
    ["path", { d: "M5 3H3v2" }],
    ["path", { d: "M19 3h2v2" }],
    ["path", { d: "M21 19v2h-2" }],
    ["path", { d: "M5 21H3v-2" }],
    ["path", { d: "M12 6v12" }],
    ["path", { d: "M6 12h12" }],
  ],
  "cols-lines": [
    ["path", { d: "M5 4v16" }],
    ["path", { d: "M12 4v16" }],
    ["path", { d: "M19 4v16" }],
  ],
  "rows-lines": [
    ["path", { d: "M4 5h16" }],
    ["path", { d: "M4 12h16" }],
    ["path", { d: "M4 19h16" }],
  ],
  // Typography Details & Variable icon tabs.
  "deco-none": Minus,
  "deco-underline": Underline,
  "deco-strike": Strikethrough,
  "case-none": Minus,
  "case-upper": CaseUpper,
  "case-lower": CaseLower,
  "case-title": CaseSensitive,
  "style-normal": [
    ["path", { d: "M10 4h4" }],
    ["path", { d: "M10 20h4" }],
    ["path", { d: "M12 4v16" }],
  ],
  "style-italic": Italic,
  // Layout width Sizing icon tabs (Fill, Hug, Fixed).
  "sizing-fill": MoveHorizontal,
  "sizing-hug": ChevronsRightLeft,
  "sizing-fixed": [
    ["path", { d: "M4 7v10" }],
    ["path", { d: "M20 7v10" }],
    ["path", { d: "M4 12h16" }],
  ],
}

const RADIUS_NODE: IconNode = [
  ["path", { d: "M4 10V9a5 5 0 0 1 5-5h1m4 0h1a5 5 0 0 1 5 5v1m0 4v1a5 5 0 0 1-5 5h-1m-4 0H9a5 5 0 0 1-5-5v-1" }],
]

/** The known properties' icons for the Icons label mode, at 12px with a 2 stroke. */
export const LABEL_ICONS: Record<string, IconNode> = {
  radius: RADIUS_NODE,
  "corner radius": RADIUS_NODE,
  padding: SquareSquare,
  gap: SeparatorHorizontal,
  size: ALargeSmall,
  width: MoveHorizontal,
  height: MoveVertical,
  "offset x": ArrowLeftRight,
  "offset y": ArrowUpDown,
  blur: Droplet,
  duration: Timer,
  delay: Hourglass,
  scale: Scaling,
  columns: Columns3,
  "z index": Layers,
  opacity: Blend,
}

const SAFE_SVG_OPEN = /^<svg\b([^<>]*)>([\s\S]*?)<\/svg>$/i
const UNSAFE_SVG_CONTENT = /<(?:script|foreignObject|style|iframe|object|embed|image|use|a)\b|\bon[a-z]+\s*=|(?:javascript|data|vbscript)\s*:/i
const UNSAFE_SVG_VAL = /(?:javascript|data|vbscript)\s*:|url\s*\(|expression\s*\(/i
const SAFE_SVG_TAGS = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "g"])
const SAFE_SVG_ATTRS = new Set([
  "d",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "width",
  "height",
  "points",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "fill-rule",
  "clip-rule",
  "transform",
  "opacity",
])
const REJECTED_SVG_ATTRS = new Set(["style", "href", "xlink:href"])
const SAFE_VIEWBOX = /^-?\d+(?:\.\d+)?(?:[\s,]+-?\d+(?:\.\d+)?){3}$/

/** Parses and re-serializes SVG child tags strictly, allowing only geometry/presentation attributes. */
function sanitizeSvgInner(inner: string): string | undefined {
  let i = 0
  const len = inner.length
  const out: string[] = []
  const stack: string[] = []
  while (i < len) {
    while (i < len && /\s/.test(inner[i]!)) i++
    if (i >= len) break
    if (inner[i] !== "<") return undefined
    const close = inner.indexOf(">", i + 1)
    if (close < 0) return undefined
    const token = inner.slice(i + 1, close)
    // Reject nested/unclosed `<` inside a tag token.
    if (token.includes("<")) return undefined
    i = close + 1
    if (token.startsWith("/")) {
      const m = /^\/([a-zA-Z]+)\s*$/.exec(token)
      if (!m) return undefined
      const tag = m[1]!.toLowerCase()
      if (!SAFE_SVG_TAGS.has(tag) || stack.pop() !== tag) return undefined
      out.push(`</${tag}>`)
      continue
    }
    const selfClosing = token.endsWith("/")
    const body = selfClosing ? token.slice(0, -1) : token
    const head = /^([a-zA-Z]+)([\s\S]*)$/.exec(body)
    if (!head) return undefined
    const tag = head[1]!.toLowerCase()
    if (!SAFE_SVG_TAGS.has(tag)) return undefined
    let rest = head[2] ?? ""
    const attrs: string[] = []
    while (rest.trim()) {
      const am = /^\s+([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')([\s\S]*)$/.exec(rest)
      if (!am) return undefined
      const key = am[1]!.toLowerCase()
      const val = (am[2] ?? am[3] ?? "").trim()
      rest = am[4] ?? ""
      if (key.startsWith("on") || REJECTED_SVG_ATTRS.has(key) || UNSAFE_SVG_VAL.test(val)) return undefined
      if (!SAFE_SVG_ATTRS.has(key)) continue
      attrs.push(attr(key, val))
    }
    if (selfClosing) {
      out.push(`<${tag}${attrs.join("")}></${tag}>`)
    } else {
      stack.push(tag)
      out.push(`<${tag}${attrs.join("")}>`)
    }
  }
  if (stack.length > 0 || out.length === 0) return undefined
  return out.join("")
}

/** Validates and normalizes an inline `<svg>` icon string so custom icons render safely at the right size. */
function safeSvgIcon(raw: string, size: number, className = ""): string | undefined {
  const trimmed = raw.trim()
  const match = SAFE_SVG_OPEN.exec(trimmed)
  if (!match || UNSAFE_SVG_CONTENT.test(trimmed)) return undefined
  const openAttrs = match[1] ?? ""
  const inner = (match[2] ?? "").trim()
  if (!inner) return undefined
  const sanitized = sanitizeSvgInner(inner)
  if (!sanitized) return undefined
  const readAttr = (name: string) => {
    const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(openAttrs)
    return (m?.[1] ?? m?.[2])?.trim()
  }
  const rawViewBox = readAttr("viewBox") ?? "0 0 24 24"
  const viewBox = SAFE_VIEWBOX.test(rawViewBox) ? rawViewBox : "0 0 24 24"
  const fill = readAttr("fill") ?? "none"
  const stroke = readAttr("stroke") ?? (fill === "none" ? "currentColor" : "none")
  const strokeWidth = readAttr("stroke-width") ?? "1.75"
  if (UNSAFE_SVG_VAL.test(fill) || UNSAFE_SVG_VAL.test(stroke) || UNSAFE_SVG_VAL.test(strokeWidth)) return undefined
  const strokeTag = stroke === "none" ? "" : ` data-fp-icon="stroke"`
  return `<svg xmlns="http://www.w3.org/2000/svg"${className ? attr("class", className) : ""}${strokeTag} width="${size}" height="${size}"${attr("viewBox", viewBox)}${attr("fill", fill)}${attr("stroke", stroke)}${attr("stroke-width", strokeWidth)} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${sanitized}</svg>`
}

/** An icon tab's drawing: 12px, stroke 2, accepting a built-in name or safe inline `<svg>`. */
export const tabIcon = (name: string): string | undefined =>
  Array.isArray(OPTION_ICONS[name]) ? lucide(OPTION_ICONS[name], 12, 2) : name.trim().startsWith("<svg") ? safeSvgIcon(name, 12) : undefined

/** A choice option's icon: 14px, stroke 1.75, as header icons draw, accepting a built-in name or safe inline `<svg>`. */
export const optionIcon = (name: string): string | undefined =>
  OPTION_ICONS[name]
    ? lucide(OPTION_ICONS[name], 14, 1.75, "floatprompt-optionicon")
    : name.trim().startsWith("<svg")
      ? safeSvgIcon(name, 14, "floatprompt-optionicon")
      : undefined

/** A label's icon for the Icons label mode, or nothing for a property with no known icon. */
export const labelIcon = (label: string): string | undefined => {
  const node = LABEL_ICONS[label.toLowerCase()]
  return node ? lucide(node, 12, 2) : undefined
}

/** Get the app's northeast arrow: the link leaves the page. */
export const NORTHEAST = lucide(ArrowUpRight, 12, 2, "floatprompt-ne")
/** The way back: southwest brings Get the app back. */
export const SOUTHWEST = lucide(ArrowDownLeft, 12, 2)
/** Header Target mode icon: Lucide focus at 14px, stroke 1.75. */
export const EDIT = lucide(Focus, 14, 1.75)
/** Header Spacing mode icon: Lucide unfold-horizontal at 14px, stroke 1.75. */
export const SPACING = lucide(UnfoldHorizontal, 14, 1.75)
/** Footer Settings toggle: Lucide sliders-horizontal at 14px, stroke 1.75, matching header modes. */
export const SLIDERS = lucide(SlidersHorizontal, 14, 1.75)
/** Header Grid toggle: Lucide grid-2x2 at 14px, stroke 1.75, matching Comment and Target. */
export const GRID_ICON = lucide(Grid2x2, 14, 1.75)
/** Footer Reset icon button: Lucide undo-2 at 14px, stroke 1.75 matching header and footer mode icons. */
export const RESET_ICON = lucide(Undo2, 14, 1.75)
/** Comment clear-all trash icon: Lucide trash-2 at 14px, stroke 1.75 matching Reset and Eye. */
export const TRASH_ICON = lucide(Trash2, 14, 1.75)
/** Trailing indicator on a navigation action. */
export const NAVIGATION_CHEVRON = lucide(ChevronRight, 12, 2, "floatprompt-navchev")

/** Section Reset icon beside a group's chevron or switch: Lucide undo-2 at 14px, stroke 1.75. */
export const SECTION_RESET_ICON = lucide(Undo2, 14, 1.75)
/**
 * Compare eye toggle beside section and footer resets:
 * open eye uses Lucide's eye outline with a solid dot iris; closed eye uses Lucide's eye-closed,
 * both at 14px / 1.75 stroke matching header, footer, and section action icons.
 */
const EYE_OPEN_NODE: IconNode = [
  ["path", { d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" }],
  ["circle", { cx: "12", cy: "12", r: "2.5", fill: "currentColor", stroke: "none" }],
]
export const EYE_OPEN = lucide(EYE_OPEN_NODE, 14, 1.75, "floatprompt-eye-open")
export const EYE_CLOSED = lucide(EyeClosed, 14, 1.75, "floatprompt-eye-closed")
/** Unified × close icon across Settings, Comments, Promoted clean rows, and Get the app: 12px with unified non-scaling stroke. */
export const CLOSE_ICON = lucide(X, 12, 1.75)
/**
 * Each-side spacing toggle: four edge bars (top, right, bottom, left) without an outer frame; pressed styling indicates
 * active state without swapping the glyph.
 */
const PADDING_BARS: IconNode = [
  ["path", { d: "M16 4H8" }],
  ["path", { d: "M20 16V8" }],
  ["path", { d: "M16 20H8" }],
  ["path", { d: "M4 16V8" }],
]
export const SIDES = lucide(PADDING_BARS, 14, 1.75)

/** 3-mode spacing icons (12px, stroke 2, matching icon tabs): square, opposite-edges, bars-wide. */
const SIDES_ALL_NODE: IconNode = [["rect", { x: "4", y: "4", width: "16", height: "16", rx: "3" }]]
const SIDES_AXES_NODE: IconNode = [
  ["path", { d: "M4 5v14" }],
  ["path", { d: "M20 5v14" }],
  ["path", { d: "M9 12h6" }],
]
export const SIDES_ALL = lucide(SIDES_ALL_NODE, 12, 2)
export const SIDES_AXES = lucide(SIDES_AXES_NODE, 12, 2)
export const SIDES_EACH = lucide(PADDING_BARS, 12, 2)
/** Quiet leading corner-radius icon inside the Radius slider. */
export const RADIUS_ICON = lucide(RADIUS_NODE, 12, 2)
export const INDIVIDUAL_CORNERS = lucide([["path", { d: "M4 9V6a2 2 0 0 1 2-2h3m6 0h3a2 2 0 0 1 2 2v3m0 6v3a2 2 0 0 1-2 2h-3m-6 0H6a2 2 0 0 1-2-2v-3" }]], 12, 2)
/** Increments lock icons: Lucide lock / lock-open at 12px, stroke 2 so the body matches neighboring small icons. */
/** Comment mode icon: Lucide message-circle optically inset to match Focus/Grid's 18/24 box and 1.75 stroke. */
export const COMMENT = lucide(MessageCircle, 14, 1.95, "", 1.5)
export const LOCKED = lucide(Lock, 12, 2, "floatprompt-locked")
export const UNLOCKED = lucide(LockOpen, 12, 2, "floatprompt-unlocked")
/** The eyedropper: Lucide's crosshair at 12px, stroke 2. */
export const EYEDROPPER = lucide(Crosshair, 12, 2)
/** Color Picker contrast settings gear: Lucide Settings at 12px. */
export const CONTRAST_SETTINGS = lucide(Settings, 12, 1.75, "floatprompt-cp-icon")
/** Gradient reverse/flip stops and rotate 90deg icons. */
export const GRAD_FLIP = lucide(ArrowLeftRight, 12, 1.75)
export const GRAD_ROTATE = lucide(RotateCw, 12, 1.75)

/** Disclosure/dropdown chevron: 8x5 with round caps and unified non-scaling stroke; `chevronPath` interpolates open (0..1). */
export const chevronPath = (open: number): string => `M0.75 ${0.75 + 3.5 * open} 4 ${4.25 - 3.5 * open} 7.25 ${0.75 + 3.5 * open}`
export const chevron = (open = 0): string =>
  `<svg class="floatprompt-chev" data-fp-icon="stroke" viewBox="0 0 8 5" aria-hidden="true"><path d="${chevronPath(open)}" fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"></path></svg>`

/** Plus icon: two 8.5px bars on a 10x10 box with round caps and unified non-scaling stroke matching CLOSE_ICON's diagonal length. */
export const PLUS = `<svg class="floatprompt-plus" data-fp-icon="stroke" viewBox="0 0 10 10" aria-hidden="true"><path d="M0.75 5h8.5M5 0.75v8.5" fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" vector-effect="non-scaling-stroke"></path></svg>`

/** Unified × close icon across Settings, Comments, and Get the app. */
export const CROSS = CLOSE_ICON

/** Play and pause, with viewBoxes cut to their ink so nothing pads them. */
export const PLAY = `<svg class="floatprompt-icon-play" viewBox="3 1.3 7.3 9.4" fill="currentColor" aria-hidden="true"><path d="M3 1.8v8.4c0 .4.4.6.7.4l6.4-4.2a.5.5 0 0 0 0-.8L3.7 1.4C3.4 1.2 3 1.4 3 1.8Z"></path></svg>`
export const PAUSE = `<svg class="floatprompt-icon-pause" viewBox="2.5 2 7 8" fill="currentColor" aria-hidden="true"><rect x="2.5" y="2" width="2.5" height="8" rx=".6"></rect><rect x="7" y="2" width="2.5" height="8" rx=".6"></rect></svg>`
