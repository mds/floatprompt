// Canonical FloatPrompt UI component routing and section blueprints: one source of truth for deterministic
// component selection, CLI section/catalog output, and skill parity tests. Imported only by CLI and tests so browser
// bundles add zero bytes.

import { CHOICE_MAX_OPTIONS, FONT_WEIGHT_SNAPS, ICON_TABS_MAX, TABS_MAX_LABEL_CHARS, TABS_OPTION_COUNT } from "./choose-control.ts"
import type { Control, SliderControl, TopGroup } from "./types.ts"

const SIDES = ["top", "right", "bottom", "left"] as const
const CORNERS = [
  ["top-left", "Top left"],
  ["top-right", "Top right"],
  ["bottom-right", "Bottom right"],
  ["bottom-left", "Bottom left"],
] as const

const optWords = (pairs: ReadonlyArray<readonly [string, string]>) => pairs.map(([label, value]) => ({ label, value }))
const iconTabs = (label: string, value: string, items: ReadonlyArray<readonly [string, string, string]>): Control => ({
  type: "tabs",
  label,
  value,
  options: items.map(([l, v]) => ({ label: l, value: v })),
  icons: Object.fromEntries(items.map(([, v, icon]) => [v, icon])),
})
const padXY = (label: string, min: number, max: number, unit: string, value: number, invertY?: boolean): Control => ({
  type: "pad",
  label,
  value: { x: value, y: value },
  ...(invertY ? { invertY: true } : {}),
  x: { label: "X", min, max, step: 1, unit },
  y: { label: "Y", min, max, step: 1, unit },
})
const sidedSpacing = (prop: "padding" | "margin", label: string, value: number, min: number, sidesMode: "all" | "axes" | "sides"): SliderControl => ({
  type: "slider",
  label,
  property: prop,
  value,
  min,
  max: 64,
  step: 1,
  unit: "px",
  sidesMode,
  sidesOpen: false,
  sides: SIDES.map((s) => ({ id: `${prop}-${s}`, type: "slider", label: s[0]!.toUpperCase() + s.slice(1), value, min, max: 64, unit: "px" })),
})
const sidedRadius = (value = 16): SliderControl => ({
  type: "slider",
  label: "Radius",
  property: "border-radius",
  value,
  min: 0,
  max: 48,
  step: 1,
  unit: "px",
  sidesOpen: false,
  sides: [
    ...CORNERS.map(([k, l]): SliderControl => ({ id: `border-${k}-radius`, type: "slider", label: l, value, min: 0, max: 48, unit: "px" })),
    { id: "corner-shape", type: "slider", label: "Smoothing", value: 0, min: 0, max: 100, unit: "%" },
  ],
})

/** Built-in option icon names (parity-checked against OPTION_ICONS without bundling Lucide into cli.js). */
export const KNOWN_OPTION_ICONS: ReadonlySet<string> = new Set(
  "align-start align-center align-end align-justify deco-none deco-underline deco-strike case-none case-upper case-lower case-title style-normal style-italic sizing-fill sizing-hug sizing-fixed grid-2x2 grid-3x3 columns-3 rows-3 layout-grid grid-lines hash columns-open dot-grid frame-cross cols-lines rows-lines square-dashed ruler-dimension-line scan panel-top-bottom-dashed crosshair target locate-fixed focus globe pipette monitor smartphone sun moon clock activity spline layers blend droplet lock lock-open sliders square scaling rotate-cw trash timer size-sm size-md size-lg".split(" "),
)

const EX_SHADOWS: Control = { type: "shadows", label: "Shadows", value: "0px 2px 6px 0px #0000001F, 0px 14px 32px -4px #00000040", property: "box-shadow" }
const EX_BORDER: Control = { type: "border", label: "Border", value: "1px solid #FFFFFF24", mode: "all", property: "border" }
const EX_GRADIENT: Control = { type: "gradient", label: "Gradient", value: "linear-gradient(135deg, #9BE7FF 0%, #F0BDF5 50%, #FFD6C2 100%)", open: false }
const EX_ACCENT: Control = { type: "color", label: "Accent", value: "#3D5AFE", tokens: { "--accent": "#3D5AFE", "--ink": "#17171A", "--paper": "#F6F5F2" } }
const EX_SPRING: Control = { type: "spring", label: "Entrance", open: false, visualDuration: 0.3, bounce: 0.2 }
const EX_PLAYBACK: Control = { type: "playback", label: "Timeline", value: 0, max: 2.4 }
const EX_FOCAL = padXY("Position", 0, 100, "%", 50, true)
const EX_PADDING = sidedSpacing("padding", "Padding", 20, 0, "all")
const EX_RADIUS = sidedRadius(16)
const EX_THUMB_SLIDER: Control = { type: "slider", label: "Thumbnail size", value: 4, min: 1, max: 7, step: 1, startIcon: "size-sm", endIcon: "size-lg", showValue: false }
const EX_GAP: Control = { type: "slider", label: "Gap", value: 16, min: 0, max: 64, step: 1, unit: "px", property: "gap" }
const EX_COLS: Control = { type: "number", label: "Columns", value: 3, min: 1, max: 6, step: 1 }
const EX_WRAP: Control = { type: "switch", label: "Wrap items", value: false }
const EX_BLUR: Control = {
  type: "switchgroup",
  label: "Backdrop blur",
  value: false,
  controls: {
    blurAmount: { type: "slider", label: "Blur", value: 16, min: 0, max: 48, step: 1, unit: "px" },
    saturate: { type: "slider", label: "Saturate", value: 140, min: 50, max: 200, step: 1, unit: "%" },
  },
}
const EX_NAV: Control = { type: "action", layout: "navigation", compact: true, label: "Overview", thumb: { color: "#9BE7FF" } }
const EX_REPLAY: Control = { type: "action", label: "Replay entrance" }
const EX_ALIGN = iconTabs("Align", "left", [["Left", "left", "align-start"], ["Center", "center", "align-center"], ["Right", "right", "align-end"]])
const EX_IMAGE: Control = { type: "image", label: "Image", value: 0, images: ["#9BE7FF", "#D2C4FF", "#FFD6C2"] }
const EX_DENSITY: Control = { type: "tabs", label: "Density", value: "cozy", options: optWords([["Cozy", "cozy"], ["Tight", "tight"]]) }
const EX_WEIGHT: Control = { type: "slider", label: "Weight", value: 600, min: 100, max: 900, step: 10, property: "font-weight", snaps: FONT_WEIGHT_SNAPS }
const EX_FONT_SELECT: Control = {
  type: "select",
  label: "Font",
  value: "Inter, sans-serif",
  faces: { "Inter, sans-serif": "Inter, sans-serif", "Georgia, serif": "Georgia, serif", "ui-monospace, monospace": "ui-monospace, monospace" },
  groups: [
    { label: "Sans-serif", options: optWords([["Inter", "Inter, sans-serif"], ["System UI", "system-ui, sans-serif"]]) },
    { label: "Serif", options: optWords([["Georgia", "Georgia, serif"]]) },
    { label: "Monospace", options: optWords([["SF Mono", "ui-monospace, monospace"]]) },
  ],
}
const EX_SPACE_TOK: Control = {
  type: "token",
  label: "Spacing",
  value: "--space-4",
  tokens: [{ name: "--space-2", value: "8px", group: "Spacing" }, { name: "--space-4", value: "16px", group: "Spacing" }, { name: "--space-6", value: "24px", group: "Spacing" }],
}
const EX_JUSTIFY_OPTS = optWords([["Start", "flex-start"], ["Center", "center"], ["End", "flex-end"], ["Space between", "space-between"]])
const EX_ALIGN_ITEMS_OPTS = optWords([["Start", "flex-start"], ["Center", "center"], ["End", "flex-end"], ["Stretch", "stretch"]])

const EX_HEADLINE: Control = { type: "text", label: "Headline", value: "Quiet tools for loud ideas." }
const EX_SUMMARY: Control = { type: "textarea", label: "Summary", value: "Adjust values live, then copy exact changes." }

/** Shared decision thresholds enforced consistently across chooseControl, healDeclaration, checkRules, and the skill. */
export const THRESHOLDS = {
  tabsOptionCount: TABS_OPTION_COUNT,
  tabsMaxLabelChars: TABS_MAX_LABEL_CHARS,
  iconTabsMax: ICON_TABS_MAX,
  choiceMaxPlainOptions: CHOICE_MAX_OPTIONS,
  filterAutoControls: 25,
  initialOpenRowsBudget: 8,
  maxNestingDepth: 2,
} as const

/** Canonical order for visual/CSS top-level sections in a panel. */
export const CANONICAL_SECTION_ORDER = [
  "Content", "Layout", "Spacing", "Typography", "Fill", "Stroke", "Effects", "Transform", "Motion", "Design Tokens",
] as const

export interface ComponentPattern {
  readonly id: string
  readonly priority: number
  readonly need: string
  readonly controlType: string
  readonly variant?: string
  readonly neverSubstitute: string
  readonly example?: Control
}

/** First-match-wins component routing table covering every built-in tool and control in FloatPrompt UI. */
export const COMPONENT_PATTERNS: readonly ComponentPattern[] = [
  { id: "builtin-chrome", priority: 1, need: "Grid, Rulers, X-Ray, Comments, Target, Filter (25+), Settings, Reset, Compare, or Copy", controlType: "built-in", neverSubstitute: "custom Reset, Theme, Size, Grid, Comment, or Settings groups" },
  { id: "builtin-versions", priority: 2, need: "Named snapshots, saved variations, or presets (panel-wide or per-group)", controlType: "built-in", variant: "versions: true / presets", neverSubstitute: "ad-hoc Version select dropdown or Save button" },
  { id: "builtin-modes", priority: 3, need: "Responsive media-query breakpoints (e.g. Desktop / Mobile with separate saved values)", controlType: "built-in", variant: "modes: { Desktop, Mobile }", neverSubstitute: "custom Viewport tabs when each breakpoint stores separate values" },
  { id: "shadows", priority: 4, need: "CSS box-shadow (one or more drop or inner shadow layers)", controlType: "shadows", neverSubstitute: "switchgroup with manual Offset/Blur/Spread sliders", example: EX_SHADOWS },
  { id: "border", priority: 5, need: "CSS border or stroke (uniform or per-side widths, style, color)", controlType: "border", neverSubstitute: "switchgroup or three separate Width/Style/Color rows", example: EX_BORDER },
  { id: "gradient", priority: 6, need: "Linear or radial multi-stop CSS gradient", controlType: "gradient", neverSubstitute: "text input or two separate color pickers", example: EX_GRADIENT },
  { id: "token", priority: 7, need: "Strict selection from named CSS design tokens (writes var(--name))", controlType: "token", neverSubstitute: "plain select or choice list of variable names", example: EX_SPACE_TOK },
  { id: "color", priority: 8, need: "Single solid or translucent color (free pick + optional project swatches)", controlType: "color", neverSubstitute: "text input", example: EX_ACCENT },
  { id: "spring", priority: 9, need: "Spring physics (Time or Physics) or cubic-bezier easing curve", controlType: "spring", neverSubstitute: "text, choice, or loose stiffness/damping sliders", example: EX_SPRING },
  { id: "playback", priority: 10, need: "Timeline play, pause, and scrub", controlType: "playback", neverSubstitute: "slider plus separate Play action button", example: EX_PLAYBACK },
  { id: "pad", priority: 11, need: "Coupled 2D X/Y spatial coordinate (focal point, 2D tilt/rotate, light pos, pan)", controlType: "pad", neverSubstitute: "two separate X and Y sliders", example: EX_FOCAL },
  { id: "slider-sides-spacing", priority: 12, need: "All-around padding or margin (linked all, X/Y axes, or per-side)", controlType: "slider", variant: "sides (spacing)", neverSubstitute: "four separate Top/Right/Bottom/Left sliders", example: EX_PADDING },
  { id: "slider-sides-radius", priority: 13, need: "Corner radius with individual corners and optional corner-shape smoothing", controlType: "slider", variant: "sides (corners)", neverSubstitute: "four separate corner radius sliders", example: EX_RADIUS },
  { id: "slider-icon-scale", priority: 14, need: "Visual stepped scale where endpoint icons say more than numbers (thumbnail size, brightness)", controlType: "slider", variant: "startIcon / endIcon + showValue: false", neverSubstitute: "custom stepped tabs, choice list, or bespoke track", example: EX_THUMB_SLIDER },
  { id: "slider", priority: 15, need: "Bounded continuous visual value (size, gap, opacity, angle, duration, speed, scale, skew, or font weight 100-900 with named snaps)", controlType: "slider", neverSubstitute: "select dropdown, number, or text input", example: EX_GAP },
  { id: "number", priority: 16, need: "Exact discrete integer or unbounded count (columns, z-index, repeat count)", controlType: "number", neverSubstitute: "text input", example: EX_COLS },
  { id: "switch", priority: 17, need: "Single on/off boolean toggle", controlType: "switch", neverSubstitute: "2-item On/Off tabs or choice", example: EX_WRAP },
  { id: "switchgroup", priority: 18, need: "Optional custom multi-knob feature that turns completely off (backdrop blur, outer glow, hover lift)", controlType: "switchgroup", neverSubstitute: "chevron group with separate switch, or shadows/border for CSS box-shadow/border", example: EX_BLUR },
  { id: "action-navigation", priority: 19, need: "Open or navigate to another view, screen, or exploration round", controlType: "action", variant: 'layout: "navigation"', neverSubstitute: "choice list", example: EX_NAV },
  { id: "action", priority: 20, need: "One-shot trigger (Replay entrance, Simulate state, Fit view)", controlType: "action", neverSubstitute: "switch toggle", example: EX_REPLAY },
  { id: "tabs-icons", priority: 21, need: "2 to 5 icon-only options (Align, Case, Decoration, Style, Sizing, Viewport, Mode, Grid)", controlType: "tabs", variant: "icons", neverSubstitute: "text tabs or choice list", example: EX_ALIGN },
  {
    id: "choice-icons",
    priority: 22,
    need: "Icon picker (6+ icons, or icon selection list)",
    controlType: "choice",
    variant: "icon on every option",
    neverSubstitute: "select dropdown or text-only choice",
    example: {
      type: "choice",
      label: "Icon",
      value: "focus",
      options: ["focus", "target", "crosshair", "grid-2x2", "grid-3x3", "columns-3"].map((icon) => ({ label: icon, value: icon, icon })),
    },
  },
  {
    id: "choice-strip",
    priority: 23,
    need: "Pick one visual preset, cover, or style by thumbnail preview",
    controlType: "choice",
    variant: 'layout: "strip" + thumb',
    neverSubstitute: "image upload control or plain text choice",
    example: {
      type: "choice",
      label: "Cover",
      layout: "strip",
      value: "sky",
      options: [{ label: "Sky", value: "sky", thumb: { color: "#9BE7FF" } }, { label: "Lavender", value: "lavender", thumb: { color: "#D2C4FF" } }, { label: "Peach", value: "peach", thumb: { color: "#FFD6C2" } }],
    },
  },
  { id: "image", priority: 24, need: "Pick or upload a background image or texture (with built-in + file upload)", controlType: "image", neverSubstitute: "text URL input", example: EX_IMAGE },
  { id: "tabs", priority: 25, need: `Exactly ${TABS_OPTION_COUNT} short plain text options (each <= ${TABS_MAX_LABEL_CHARS} chars)`, controlType: "tabs", neverSubstitute: "vertical choice list or select dropdown", example: EX_DENSITY },
  {
    id: "choice",
    priority: 26,
    need: `2 long text options (> ${TABS_MAX_LABEL_CHARS} chars), 3 to ${CHOICE_MAX_OPTIONS} text options, or any rich list (desc, swatch for colors/gradients/backdrops/themes, end)`,
    controlType: "choice",
    variant: "inside collapsible chevron group on the 108px right spine (auto-folded at runtime when alongside siblings); pass swatch (CSS color or gradient) on visual fill presets",
    neverSubstitute: `3+ text tabs, layout: "scroll", text-only backdrop/gradient lists without swatch, or select (for <= ${CHOICE_MAX_OPTIONS})`,
    example: {
      type: "choice",
      label: "Backdrop",
      value: "holo",
      options: [
        { label: "Holo", value: "holo", swatch: "linear-gradient(135deg, #9be7ff, #d2c4ff, #ffc2dc)" },
        { label: "Sky", value: "sky", swatch: "linear-gradient(135deg, #c7e9ff, #b4d8ff, #e4ffe8)" },
        { label: "Dark", value: "dark", swatch: "linear-gradient(155deg, #10131a, #151923)" },
      ],
    },
  },
  { id: "select", priority: 27, need: `Font families, or ${CHOICE_MAX_OPTIONS + 1}+ plain text options when a slider (with snaps), tabs, or collapsed chevron well + choice will not fit`, controlType: "select", neverSubstitute: "vertical choice list or text input", example: EX_FONT_SELECT },
  { id: "text", priority: 28, need: "Short single-line copy (headline, badge, button label)", controlType: "text", neverSubstitute: "textarea, or text for color/length/number/boolean", example: EX_HEADLINE },
  { id: "textarea", priority: 29, need: "Multi-line copy (subhead, paragraph, description)", controlType: "textarea", neverSubstitute: "single-line text input", example: EX_SUMMARY },
]

export interface SectionArchetype {
  readonly id: string
  readonly aliases: readonly string[]
  readonly category: "visual" | "app"
  readonly label: string
  readonly when: string
  readonly notes: string
  readonly group: TopGroup
}

/** Canonical section blueprints matching FloatPrompt's component gallery and locked design rulings. */
export const SECTION_ARCHETYPES: readonly SectionArchetype[] = [
  {
    id: "content",
    aliases: ["copy", "text"],
    category: "visual",
    label: "Content",
    when: "Text copy fields (separate from Typography styling).",
    notes: "Set full: true on a textarea only when it sits alone under its heading.",
    group: { label: "Content", open: false, controls: { headline: EX_HEADLINE, summary: EX_SUMMARY } },
  },
  {
    id: "layout",
    aliases: ["box", "sizing", "size"],
    category: "visual",
    label: "Layout",
    when: "Box sizing, columns, corner radius, and mixed flex/grid properties.",
    notes: "Keep Radius inside Layout whenever other layout controls exist.",
    group: {
      label: "Layout",
      open: true,
      controls: {
        sizing: iconTabs("Sizing", "fill", [["Fill", "fill", "sizing-fill"], ["Hug", "hug", "sizing-hug"], ["Fixed", "fixed", "sizing-fixed"]]),
        maxWidth: { type: "slider", label: "Max width", value: 800, min: 320, max: 1440, step: 8, unit: "px", property: "max-width" },
        columns: EX_COLS,
        radius: EX_RADIUS,
      },
    },
  },
  {
    id: "auto-layout",
    aliases: ["flex", "flexbox", "stack"],
    category: "visual",
    label: "Auto Layout",
    when: "Exclusively flex or grid container properties.",
    notes: "Use Layout instead when mixing container properties with width, height, or corner radius.",
    group: {
      label: "Auto Layout",
      open: true,
      controls: {
        direction: { type: "tabs", label: "Direction", value: "row", options: optWords([["Row", "row"], ["Column", "column"]]) },
        justifyGroup: {
          type: "group",
          label: "Justify",
          open: false,
          controls: [{ type: "choice", id: "justify", name: "Justify", value: "space-between", options: EX_JUSTIFY_OPTS }],
        },
        alignGroup: {
          type: "group",
          label: "Align",
          open: false,
          controls: [{ type: "choice", id: "alignItems", name: "Align", value: "center", options: EX_ALIGN_ITEMS_OPTS }],
        },
        gap: EX_GAP,
        wrap: EX_WRAP,
        clip: { type: "switch", label: "Clip overflow", value: true },
      },
    },
  },
  {
    id: "corners",
    aliases: ["radius", "border-radius"],
    category: "visual",
    label: "Corners",
    when: "Exclusively corner radius and smoothing (otherwise put Radius inside Layout).",
    notes: "Includes 4 corner sides plus optional corner-shape Smoothing (0-100%).",
    group: { label: "Corners", open: true, controls: { radius: { ...EX_RADIUS, sidesOpen: false } } },
  },
  {
    id: "spacing",
    aliases: ["padding", "margin", "gap"],
    category: "visual",
    label: "Spacing",
    when: "Padding, margin, and gap controls.",
    notes: "Flat sided sliders for Padding and Margin inside one Spacing group (no extra chevron well).",
    group: {
      label: "Spacing",
      open: true,
      controls: { padding: EX_PADDING, margin: sidedSpacing("margin", "Margin", 0, -32, "axes"), gap: EX_GAP },
    },
  },
  {
    id: "typography",
    aliases: ["type", "font", "fonts"],
    category: "visual",
    label: "Typography",
    when: "Font, weight, size, line height, letter spacing, align, case, decoration, style, and color.",
    notes: "Use a 100-900 slider with named weight snaps (Thin..Black) for Weight. Put copy in Content.",
    group: {
      label: "Typography",
      open: false,
      controls: {
        fontFamily: EX_FONT_SELECT,
        fontWeight: EX_WEIGHT,
        fontSize: { type: "slider", label: "Size", value: 32, min: 10, max: 96, step: 1, unit: "px", property: "font-size" },
        lineHeight: { type: "slider", label: "Line height", value: 1.2, min: 0.8, max: 2.2, step: 0.02, property: "line-height" },
        letterSpacing: { type: "slider", label: "Letter", value: -0.02, min: -0.1, max: 0.2, step: 0.005, unit: "em", property: "letter-spacing" },
        textAlign: iconTabs("Align", "left", [["Left", "left", "align-start"], ["Center", "center", "align-center"], ["Right", "right", "align-end"], ["Justify", "justify", "align-justify"]]),
        textCase: iconTabs("Case", "none", [["None", "none", "case-none"], ["Upper", "uppercase", "case-upper"], ["Lower", "lowercase", "case-lower"], ["Title", "capitalize", "case-title"]]),
        textDeco: iconTabs("Decoration", "none", [["None", "none", "deco-none"], ["Underline", "underline", "deco-underline"], ["Strike", "line-through", "deco-strike"]]),
        fontStyle: iconTabs("Style", "normal", [["Normal", "normal", "style-normal"], ["Italic", "italic", "style-italic"]]),
        color: { type: "color", label: "Color", value: "#17171A" },
      },
    },
  },
  {
    id: "fill",
    aliases: ["color", "colors", "background", "gradient", "media"],
    category: "visual",
    label: "Fill",
    when: "Solid colors, alpha tints, gradients, and background media.",
    notes: "Pass project CSS color variables in tokens so the Color Picker exposes the Tokens tab.",
    group: {
      label: "Fill",
      open: false,
      controls: { accent: EX_ACCENT, tint: { type: "color", label: "Tint", value: "#F0BDF566", alpha: true }, gradient: EX_GRADIENT, backdrop: EX_IMAGE },
    },
  },
  {
    id: "stroke",
    aliases: ["border", "outline"],
    category: "visual",
    label: "Stroke",
    when: "CSS border or stroke styling (uniform or per-side).",
    notes: "Always use type: border instead of a switchgroup or separate Width/Style/Color rows.",
    group: { label: "Stroke", open: false, controls: { border: EX_BORDER } },
  },
  {
    id: "effects",
    aliases: ["shadow", "shadows", "elevation", "blur", "glow"],
    category: "visual",
    label: "Effects",
    when: "CSS box-shadow stacks, opacity, and custom toggleable visual effects (backdrop blur, outer glow).",
    notes: "Use shadows for CSS box-shadow; reserve switchgroup for custom toggleable effects.",
    group: {
      label: "Effects",
      open: false,
      controls: {
        shadows: EX_SHADOWS,
        opacity: { type: "slider", label: "Opacity", value: 100, min: 0, max: 100, step: 1, unit: "%", property: "opacity" },
        backdropBlur: EX_BLUR,
      },
    },
  },
  {
    id: "transform",
    aliases: ["rotate", "tilt", "scale", "skew"],
    category: "visual",
    label: "Transform",
    when: "2D rotation/tilt, scale, and skew transforms.",
    notes: "Use a 2D pad for coupled X/Y rotation or tilt instead of two separate sliders.",
    group: {
      label: "Transform",
      open: false,
      controls: {
        rotate: padXY("Rotate", -45, 45, "deg", 0),
        scale: { type: "slider", label: "Scale", value: 1, min: 0.25, max: 2, step: 0.05, unit: "x" },
        skewX: { type: "slider", label: "Skew X", value: 0, min: -45, max: 45, step: 1, unit: "deg" },
      },
    },
  },
  {
    id: "focal-point",
    aliases: ["focal", "position", "origin"],
    category: "visual",
    label: "Focal Point",
    when: "Single 2D screen-space coordinate (focal point, gradient center, light position).",
    notes: "Set invertY: true so dragging down increases Y in top-left screen coordinates.",
    group: { label: "Focal Point", open: true, controls: { focal: EX_FOCAL } },
  },
  {
    id: "motion",
    aliases: ["animation", "spring", "easing", "playback", "timeline"],
    category: "visual",
    label: "Motion",
    when: "Custom JS timelines, speed, spring/easing curves, and replay triggers.",
    notes: "FloatPrompt auto-detects CSS/WAAPI/video/GSAP playback; declare Motion only for custom JS motion.",
    group: {
      label: "Motion",
      open: false,
      controls: {
        timeline: EX_PLAYBACK,
        speed: { type: "slider", label: "Speed", value: 1, min: 0.1, max: 2, step: 0.1, unit: "x" },
        entrance: EX_SPRING,
        replay: EX_REPLAY,
      },
    },
  },
  {
    id: "tokens",
    aliases: ["design-tokens", "variables", "vars"],
    category: "visual",
    label: "Design Tokens",
    when: "Strict selection from categorized CSS custom properties (color, spacing, radius).",
    notes: "Open the primary token picker and leave secondary pickers collapsed.",
    group: {
      label: "Design Tokens",
      open: false,
      controls: {
        colorToken: {
          type: "token",
          label: "Color",
          value: "--sky",
          open: true,
          tokens: [
            { name: "--sky", value: "#9BE7FF", group: "Colors", swatch: "#9BE7FF" },
            { name: "--lavender", value: "#D2C4FF", group: "Colors", swatch: "#D2C4FF" },
            { name: "--blush", value: "#FFC2DC", group: "Colors", swatch: "#FFC2DC" },
          ],
        },
        spaceToken: EX_SPACE_TOK,
        radiusToken: {
          type: "token",
          label: "Radius",
          value: "--radius-md",
          tokens: [{ name: "--radius-sm", value: "6px", group: "Radius" }, { name: "--radius-md", value: "12px", group: "Radius" }, { name: "--radius-lg", value: "16px", group: "Radius" }],
        },
      },
    },
  },
  {
    id: "view",
    aliases: ["canvas", "board", "explore", "stage", "viewport"],
    category: "app",
    label: "View",
    when: "Canvas, gallery, or light-table controls (mode, thumbnail scale, column/row gaps, zoom, pan, fit view).",
    notes: "Use startIcon/endIcon + showValue: false for visual scales, paired sliders with CSS property for gaps, and reset: { action, label } for Fit view.",
    group: {
      label: "View",
      open: true,
      reset: { action: "fitView", label: "Fit view" },
      controls: {
        viewMode: { type: "tabs", label: "View", value: "grid", options: optWords([["Grid", "grid"], ["Canvas", "canvas"]]) },
        thumbnailSize: EX_THUMB_SLIDER,
        columnGap: { type: "slider", label: "Column gap", value: 16, min: 0, max: 64, step: 1, unit: "px", property: "column-gap" },
        rowGap: { type: "slider", label: "Row gap", value: 16, min: 0, max: 64, step: 1, unit: "px", property: "row-gap" },
        zoom: { type: "slider", label: "Zoom", value: 100, min: 25, max: 400, step: 1, unit: "%" },
        pan: padXY("Position", -100, 100, "%", 0),
      },
    },
  },
  {
    id: "navigation",
    aliases: ["nav", "destinations", "rounds", "screens", "routes"],
    category: "app",
    label: "Navigation",
    when: "Opening other screens, states, or exploration rounds with optional preview thumbnails.",
    notes: "Use action with layout: navigation (never choice). Use { src, crop: 'auto' } for screenshots with margins.",
    group: {
      label: "Navigation",
      open: true,
      reset: { action: "showAll", label: "Show all" },
      controls: { overview: EX_NAV, detail: { type: "action", layout: "navigation", compact: true, label: "Detail view", thumb: { color: "#D2C4FF" } } },
    },
  },
  {
    id: "variants",
    aliases: ["states", "state", "playground", "component", "prototype"],
    category: "app",
    label: "Variants",
    when: "Prototype state and variant switching (rename to the component name when tuning one thing).",
    notes: "Wrap every 3+ vertical choice list in its own collapsible chevron well and keep a short distinct 1-word label so options stay aligned on the 108px right spine; never use A:/B: prefixes or colons.",
    group: {
      label: "Variants",
      open: true,
      controls: {
        styleGroup: {
          type: "group",
          label: "Style",
          open: true,
          controls: {
            variant: {
              type: "choice",
              label: "Preset",
              value: "default",
              options: optWords([["Default", "default"], ["Muted", "muted"], ["Bold", "bold"]]),
            },
          },
        },
        density: EX_DENSITY,
        showBadge: { type: "switch", label: "Badge", value: true },
        simulate: { type: "action", label: "Simulate state" },
      },
    },
  },
]

const normalizeKey = (raw: string): string => raw.trim().toLowerCase().replace(/[\s_]+/g, "-")

/** Looks up a canonical section archetype by id, label, or alias. Returns undefined if no match. */
export function resolveSection(query: string): SectionArchetype | undefined {
  const key = normalizeKey(query)
  if (!key) return undefined
  return SECTION_ARCHETYPES.find((s) => s.id === key || normalizeKey(s.label) === key || s.aliases.includes(key))
}

/** Lists all canonical section ids. */
export function listSectionIds(): string[] {
  return SECTION_ARCHETYPES.map((s) => s.id)
}

/** Formats the compact Need -> Component -> Section catalog as plain text for agents. */
export function formatCatalogText(): string {
  const lines: string[] = ["FloatPrompt UI Deterministic Catalog (first match wins)", "", "1. NEED -> COMPONENT ROUTER"]
  for (const p of COMPONENT_PATTERNS) {
    lines.push(`  ${String(p.priority).padStart(2, " ")}. ${p.need} -> ${p.variant ? `${p.controlType} (${p.variant})` : p.controlType}`)
    lines.push(`      never: ${p.neverSubstitute}`)
  }
  lines.push("", "2. CANONICAL SECTIONS (run: floatprompt section <name>)")
  for (const s of SECTION_ARCHETYPES) {
    lines.push(`  - ${s.id} ("${s.label}")${s.aliases.length ? ` [aliases: ${s.aliases.join(", ")}]` : ""}: ${s.when}`)
  }
  lines.push(
    "",
    `Thresholds: tabs=${THRESHOLDS.tabsOptionCount} text (<=${THRESHOLDS.tabsMaxLabelChars} chars) or <=${THRESHOLDS.iconTabsMax} icons; plain choice=3..${THRESHOLDS.choiceMaxPlainOptions}; select=${THRESHOLDS.choiceMaxPlainOptions + 1}+; auto-filter=${THRESHOLDS.filterAutoControls}+; open budget=~${THRESHOLDS.initialOpenRowsBudget}; max depth=${THRESHOLDS.maxNestingDepth}.`,
  )
  return lines.join("\n")
}
