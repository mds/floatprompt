# Build a FloatPrompt

How to pick every control, write a clean declaration, bind it to CSS or framework state, and verify it works. For panel-level rules and thresholds, see [../rules.md](../rules.md).

## 1. Pick the right control

Run `npx floatprompt choose <value>` for any single value, or `npx floatprompt section <name>` for a canonical section blueprint (`typography`, `spacing`, `layout`, `auto-layout`, `corners`, `fill`, `stroke`, `effects`, `transform`, `focal-point`, `motion`, `tokens`, `view`, `navigation`, `variants`, `content`). Follow the first-match-wins router in [../rules.md](../rules.md):

| The person wants to adjust | Use `type` | Constraints and gotchas |
|---|---|---|
| A length, size, radius, opacity, duration, angle, ratio, or font weight (`100`-`900` with named `snaps`) | `slider` | Set realistic `min`, `max`, `step`, and `unit`. Add `tokens` or `snaps` (`[{ value, name, css }]`) for named steps inside the bar (e.g. `Regular` 400, `Semibold` 600, `Bold` 700), `sides` for all-around padding/margin or corner radius + `Smoothing`, or `startIcon`/`endIcon` + `showValue: false` for visual scales. |
| A coupled 2D X/Y spatial coordinate (focal point, light position, 2D tilt/rotate, pan) | `pad` | Value is `{ x, y }`. Set axis ranges with `{ min, max, step, unit, label }` or DialKit tuples `[value, min, max, step?]`. Use paired `slider`s (not `pad`) for independent `Column gap` / `Row gap`. |
| A spring physics curve or cubic-bezier easing (Motion or CSS transitions) | `spring` | Unified Time (`visualDuration`, `bounce`), Physics (`stiffness`, `damping`, `mass`), and Cubic (`duration`, `curve: [x1, y1, x2, y2]`) curve editor (`type: "easing"` expands to Cubic mode). Outputs Motion-ready objects and binds CSS `linear(...)` / `cubic-bezier(...)` automatically. |
| An exact discrete count or unbounded number (columns, z-index, repeat count) | `number` | Use when exact typing matters more than continuous scrubbing. |
| An on/off boolean (badge visible, sticky header, wrap) | `switch` | Never a 2-option "On / Off" `tabs` or `choice`. |
| Exactly 2 short text options (each `<= 9` chars, e.g. Cozy / Tight, Row / Column) | `tabs` | Keep each label `<= 9` characters so it fits a 68px tab button. Longer labels (`> 9` chars) must use `choice`. Never 3+ text options side by side. |
| 2 to 5 icon-only options (Align, Case, Decoration, Style, Sizing, Viewport, Mode, Grid) | `tabs` (with `icons`) | Every option must have an icon from `OPTION_ICONS` or safe inline `<svg>` (up to `ICON_TABS_MAX = 5`). |
| 2 long options (`> 9` chars), 3 to 6 text options, icon pickers (6+ icons), or thumbnail preset strips | `choice` | Vertical list. Supports `swatch`, `desc`, `end`, `thumb` (`layout: "strip"` for thumbnail previews), `icon` (automatic icon tile grid when every option has `icon` only), and `disabled`. Never `layout: "scroll"`. |
| Font families, or 7+ plain text options when a `slider` (with `snaps`), `tabs`, or collapsed chevron well + `choice` will not fit | `select` | Native-style dropdown popup; supports option `groups` and `faces`. Avoid dropdowns whenever a slider with snaps or a collapsed chevron well + `choice` works instead. Never use `select` for icon pickers. |
| Any single color (`#hex`, `#RRGGBBAA`, `rgb`, `hsl`, `oklch`, CSS var) | `color` | Built-in color picker popover (WCAG AA/AAA contrast bar + curve + autocorrect, HSB/Hex/RGB/HSL/CSS inputs, Hue + Opacity sliders, eyedropper). Pass project color variables in `tokens` for swatches. |
| Linear or radial multi-stop gradient | `gradient` | Linear/Radial selector, flip & 90deg rotate, draggable color stops, per-stop percentage/color list. |
| CSS `box-shadow` stack (1+ drop/inner layers) | `shadows` | Always use `shadows` for CSS `box-shadow` (never a `switchgroup` with manual sliders). Drop/Inner layers, `+` add, per-layer eye toggle, remove, X/Y offset fields, Blur and Spread sliders, color picker. |
| CSS `border` / stroke (uniform or per-side) | `border` | Always use `border` for CSS borders (never a `switchgroup` or separate Width/Style/Color rows). Uniform (`mode: "all"`) or per-side (`mode: "sides"`), Solid/Dashed/Dotted style, color picker. |
| Strict pick from named CSS design tokens | `token` | Inline collapsible categorized CSS variable picker with swatches and resolved values; binds as `var(--name)` when wired to `target` + a standard CSS `property`. |
| Short single-line copy (headline, CTA label, badge text) | `text` | Put in `Content`, separate from `Typography` styling. Never use for colors, lengths, numbers, or booleans. |
| Multi-line copy (subhead, paragraph, bio) | `textarea` | Stacks label above growing field (up to 5 lines). Set `full: true` only when it sits alone directly under its own heading. |
| Image or texture picker with built-in `+` file upload | `image` | Preset swatches plus built-in `+` file picker. |
| Play, pause, and scrub a timeline or animation | `playback` | `subscribe()` fires live on every frame while playing. |
| Open another view, screen, or exploration round | `action` (`layout: "navigation"`) | Optional `compact: true` and `thumb` (`url`, `{ color }`, or `{ src, crop: "auto" }`). Never use `choice` for navigation. |
| Trigger a one-shot dev action (Replay entrance, Seed items) | `action` | Wire `onAction: async (id) => ...` in `floatPrompt()` options; returning a Promise shows a built-in spinner. |
| Collapsible section of related rows (Content, Hover, Hero) | `group` | Max depth 2: top-level group -> chevron well -> rows. Never nest a well inside a well. |
| Optional custom feature that turns off completely (Backdrop blur, Outer glow, Hover lift) | `switchgroup` | Heading switch shows/hides child rows and stores a boolean at `values[id]`. Never use purely to collapse rows, and never use for CSS `box-shadow` or `border`. |
| Search/filter bar for huge panels (25+ controls) | `filter` | Omit below 25 controls: FloatPrompt puts Filter in `Settings -> Header -> Filter` and auto-enables it at 25+. |

**When to use what:**
- **Zero-config vs custom controls:** Use zero-config design tools + Target (on by default on local dev pages) for ad-hoc visual tweaking of existing DOM styles. Use custom `useFloatPrompt` / `floatPrompt()` for component props, layout variants, motion curves, or persistent token panels.
- **`shadows` / `border` vs `switchgroup`:** Always use `shadows` (in `Effects`) for CSS `box-shadow` and `border` (in `Stroke`) for CSS `border`. Reserve `switchgroup` for custom toggleable features like `Backdrop blur`, `Outer glow`, or `Hover lift`.
- **`token` vs `color`/`slider` + `tokens`:** Use `token` to constrain selection strictly to named CSS variables. Use `color` or `slider` with `tokens: { ... }` for free picking/scrubbing plus project token snapping.
- **`action` (`navigation`) vs `choice` (`strip`) vs `image`:** Use `action` (`layout: "navigation"`) to open another screen/round, `choice` (`layout: "strip"`) to choose a visual preset by thumbnail, and `image` when the user needs built-in `+` file upload.

**Rare/internal types (omit from normal panels unless explicitly requested):** `readonly`, `mixed`, `note`, `hint`, and `notice`. FloatPrompt warns on prose notes/hints and uneditable readouts during `npx floatprompt check`.

## 2. Control declaration cards

Every control accepts: `id` (implicit when using an object map), `label` (plain words), `value` (current default read from code), `source` (`"path/to/file:line"`), and optional live CSS binding (`target`, `property`).

### `slider`
```json
{
  "type": "slider",
  "label": "Padding",
  "value": 24,
  "min": 0,
  "max": 96,
  "step": 1,
  "unit": "px",
  "target": ".card",
  "property": "padding",
  "tokens": { "--space-4": 16, "--space-6": 24, "--space-8": 32 },
  "source": "src/card.css:8"
}
```
- For a visual scale, set `startIcon` and `endIcon` using the same icons as tabs. Either icon is optional. A token or snap label occupies the start slot when present. The number stays visible by default. Set `showValue` to `false` to show just the icons and fill. Press Enter on the focused slider or double-click the right icon for exact entry.

```json
{
  "type": "slider",
  "label": "Thumbnail size",
  "value": 4,
  "min": 1,
  "max": 7,
  "step": 1,
  "startIcon": "size-sm",
  "endIcon": "size-lg",
  "showValue": false
}
```

- For pixel spacing driven by `panel.subscribe`, give each slider its CSS `property` (for example `column-gap` or `row-gap`) and `unit: "px"`. The Global Increments setting uses the property to snap drags and arrow keys. Leave `target` out for a callback-only control. Exact entry remains available.
- Numeric short form allowed inside `groups`: `"radius": [12, 0, 48]` or `[12, 0, 48, 2]` (`[value, min, max, step?]`). Never put a unit string inside the tuple (use a full `slider` object when setting `unit`).
- **Sided spacing (`padding` / `margin`):** attach `sides` as an array of 2 to 4 side slider objects (`[{ "id": "pad-top", "type": "slider", "label": "Top", ... }, ...]`) to enable All / X-Y / Each side modes.
- With `labels: "icons"`, known slider properties keep their text labels. The icon sits inside the field at the leading edge. Tokens and snap names take priority.
- **Corner radius with individual corners + `Smoothing` (`corner-shape`):** attach `sides` with 4 corner sliders (`border-top-left-radius`, `border-top-right-radius`, `border-bottom-right-radius`, `border-bottom-left-radius`) plus an optional 5th `Smoothing` slider (`property: "corner-shape"`, `min: 0`, `max: 100`, `unit: "%"`, mapping `0%` -> `round`, `60%` -> `squircle`, `100%` -> `superellipse(4)`). The Radius field reads **Mixed** whenever the four corners differ, even with the individual fields closed. Typing or scrubbing Radius sets all four corners and leaves Smoothing alone. The pink toggle shows or hides the individual fields without changing any values.
- Every child slider in `sides` also exposes its live value as a flat key on `panel.values[sideId]`.
- Never map a `0` value to an unrelated `:root` zero variable in `tokens`.

### `number`
```json
{ "type": "number", "label": "Columns", "value": 3, "min": 1, "max": 6, "step": 1, "target": ".grid", "property": "--cols", "source": "src/grid.css:4" }
```

### `switch`
```json
{ "type": "switch", "label": "Badge", "value": true, "source": "src/card.tsx:18" }
```

### `tabs`
```json
{
  "type": "tabs",
  "label": "Density",
  "value": "cozy",
  "options": [
    { "label": "Cozy", "value": "cozy" },
    { "label": "Tight", "value": "tight" }
  ],
  "source": "src/layout.tsx:12"
}
```
- **Constraint:** Exactly 2 short text options (`<= 9` characters each; longer labels must use `choice`, and FloatPrompt auto-stacks long text `tabs` vertically at runtime). Up to **5 options** (`ICON_TABS_MAX = 5`) when every option has an icon via `icons: { left: "align-start", center: "align-center", right: "align-end" }`.

### `choice`
```json
{
  "type": "choice",
  "label": "Hero",
  "value": "split",
  "options": [
    { "label": "Split", "value": "split", "desc": "Copy left, art right" },
    { "label": "Centered", "value": "centered", "desc": "Single column, no art" },
    { "label": "Stacked", "value": "stacked", "desc": "Banner above copy" }
  ],
  "source": "src/hero.tsx:9"
}
```
- **Constraint:** 3 to 6 text options, or 2 text options when either label exceeds 9 characters or carries rich parts (`desc`, `swatch`, `thumb`, `end`). Never 2 short plain labels (use `tabs`) and never 7+ plain text labels (use `select`). Never set `layout: "scroll"`.
- **Independent collapsible well on the `108px` right spine:** Whenever a 3+ vertical `choice` list sits alongside sibling controls, wrap it in its own collapsible chevron well (`type: "group"`). Inside its own chevron well, omit `label` and pass `id` + `name` so the well heading is the only title; FloatPrompt locks every `choice` onto the `108px` right spine automatically and auto-folds bare 3+ choices at runtime.
- **Clean, short option naming:** Use short, plain 1-to-2 word labels (`Standard`, `Save 25%`, `Inline`, `Stacked`) that fit cleanly on the right-hand spine. Never prefix options with letters, numbers, or colons (`A: ...`, `B: ...`, `1. ...`). Put short secondary qualifiers in `"end"` (right-aligned quiet note) or `"desc"` (second line) only when they fit without crowding.
- **Icon pickers:** Always pass `icon` (a built-in name from `OPTION_ICONS` below or a safe inline `<svg>`) on every option instead of text-only names. When every option in a `choice` has `icon` and no `desc`/`end`/`thumb`/`swatch`, FloatPrompt automatically renders a compact icon-only tile grid with tooltips (ideal for 6+ icons or any icon picker).
- **Visual fill & gradient presets:** Whenever a `choice` picks between visual fills (gradients, backdrops, themes, color palettes, surface tones), pass `swatch` (a CSS color `"#F6F5F2"` or CSS gradient `"linear-gradient(135deg, #9be7ff, #ffc2dc)"`) on every option so each row shows a 12px preview square beside its label.
- Options also support `desc` (second line), `end` (right-aligned quiet note), `thumb`, `icon`, and `disabled`.

### `select`
```json
{
  "type": "select",
  "label": "Font",
  "value": "Inter",
  "options": ["Inter", "Geist", "Sohne", "Newsreader", "IBM Plex Sans", "Plus Jakarta Sans", "System"],
  "target": ":root",
  "property": "--font-sans",
  "source": "src/tokens.css:3"
}
```

### `color`
```json
{
  "type": "color",
  "label": "Accent",
  "value": "#3D5AFE",
  "target": ":root",
  "property": "--accent",
  "tokens": { "--accent": "#3D5AFE", "--ink": "#17171A", "--paper": "#F6F5F2" },
  "source": "src/tokens.css:6"
}
```
- Supports opaque (`#RRGGBB`) and translucent (`#RRGGBBAA`) colors with Hue + Opacity sliders, HSB/Hex/RGB/HSL/CSS format switching, live WCAG AA/AAA contrast ratio + 2D boundary curve + one-click autocorrect, and screen eyedropper.

### `text` and `textarea`
```json
{ "type": "text", "label": "Title", "value": "Notes that stay put", "source": "src/hero.tsx:22" }
```
```json
{ "type": "textarea", "label": "Subhead", "value": "Write it once, find it anywhere.", "source": "src/hero.tsx:24" }
```
- **Constraint:** Put copy fields in their own top-level `Content` group separate from `Typography` styling. Only set `full: true` when the field sits alone directly under its own heading.

### `image`
```json
{ "type": "image", "label": "Hero art", "value": 0, "images": ["#3D5AFE", "#A78BFA", "#EF4444", "#10B981"], "source": "src/hero.tsx:30" }
```

### `playback`
```json
{ "type": "playback", "label": "Scrub", "value": 0, "max": 2.4, "source": "src/motion.ts:14" }
```

### `pad`
```json
{
  "type": "pad",
  "label": "Position",
  "value": { "x": 50, "y": 50 },
  "x": { "min": 0, "max": 100, "step": 1 },
  "y": { "min": 0, "max": 100, "step": 1 },
  "unit": "%",
  "target": ".hero",
  "property": "background-position",
  "source": "src/hero.css:12"
}
```
- Pads, cubic curves and shadow offsets share two equal-width fields with axis labels above. Click a field to type, drag horizontally to scrub, or use the arrow keys. Escape cancels an edit.
- Value is always `{ x, y }` (or omit `value` to use each axis's tuple default or midpoint). Running `npx floatprompt choose '{"x":50,"y":50}' --unit "%"` also emits a `pad`.
- Configure each axis with `{ min, max, step, unit, label }` or a 3- or 4-number DialKit tuple `[value, min, max]` / `[value, min, max, step]` (never `[min, max]`). When bound to `target` + `property`, writes `${x}${unit} ${y}${unit}`.

### `spring` (and `easing`)
```json
{
  "type": "spring",
  "label": "Spring",
  "visualDuration": 0.3,
  "bounce": 0.2,
  "target": ".card",
  "property": "transition-timing-function",
  "source": "src/motion.ts:12"
}
```
- Supports Time mode (default: `visualDuration`, `bounce`), Physics mode (`mode: "physics"`, `stiffness`, `damping`, `mass`), and Cubic mode (`mode: "cubic"`, `duration`, `curve: [x1, y1, x2, y2]`; `{ "type": "easing", ... }` also expands to Cubic mode).
- In `presets`, Time/Physics values use `{ "type": "spring", "visualDuration": 0.22, "bounce": 0.35 }` or `{ "type": "spring", "stiffness": 320, "damping": 24, "mass": 1 }`, and Cubic values use `{ "type": "cubic", "duration": 0.45, "curve": [0.22, 1, 0.36, 1] }`.
- The Cubic editor groups the coordinates by control point. Each pair uses equal-width fields under the graph, with X1 and Y1 above the first pair and X2 and Y2 above the second.
- Passes straight to Motion (`transition={values.spring}` or `springToMotion(values.spring)`), and writes CSS `linear(...)` or `cubic-bezier(...)` automatically when bound to `target` + `property` (or via `springToCss(values.spring)`).

### `gradient`
```json
{
  "type": "gradient",
  "label": "Gradient",
  "value": "linear-gradient(135deg, #FF24BD 0%, #3D5AFE 100%)",
  "target": ".card",
  "property": "background-image",
  "source": "src/card.css:4"
}
```
- Linear / Radial selector, flip & 90deg rotate actions, draggable swatch pins above the bar (click bar or `+` to add stops), and a per-stop percentage + color + remove list.

### `shadows`
```json
{
  "type": "shadows",
  "label": "Shadows",
  "value": "0px 2px 6px 0px #0000001A, 0px 12px 32px -4px #00000033",
  "target": ".card",
  "property": "box-shadow",
  "source": "src/card.css:8"
}
```
- Multi-layer Drop/Inner shadow stack with `+` add, per-layer visibility eye toggle, remove, paired X/Y offset fields, Blur and Spread sliders, and color picker.

### `border`
```json
{
  "type": "border",
  "label": "Border",
  "value": "1px solid #FFFFFF24",
  "mode": "all",
  "target": ".card",
  "property": "border",
  "source": "src/card.css:12"
}
```
- Switches between uniform all-sides (`mode: "all"`, e.g. `"1px solid #FFFFFF24"`) and individual Top/Right/Bottom/Left widths (`mode: "sides"`, e.g. `"0px 0px 1px 0px dashed #FFC2DC"`) alongside Solid/Dashed/Dotted style and color picker.
- When bound to `target` + `property: "border"`, `sides` mode writes valid `border-width`, `border-style`, and `border-color` CSS longhands automatically so per-side widths render cleanly in the browser.

### `token`
```json
{
  "type": "token",
  "label": "Token",
  "value": "--space-4",
  "target": ".card",
  "property": "padding",
  "tokens": [
    { "name": "--space-2", "value": "8px", "group": "Spacing" },
    { "name": "--space-4", "value": "16px", "group": "Spacing" },
    { "name": "--accent", "value": "#3D5AFE", "group": "Colors", "swatch": "#3D5AFE" }
  ],
  "source": "src/tokens.css:4"
}
```
- Inline collapsible categorized CSS variable picker showing swatches and resolved values.
- The live value is the token name (e.g. `"--space-4"`). When bound to `target` + a standard CSS `property` (not starting with `--`), FloatPrompt automatically writes `var(--space-4)`.

### `action`
```json
{ "type": "action", "label": "Replay entrance", "source": "src/motion.ts:28" }
```

Use `layout: "navigation"` for a destination that opens on click or keyboard activation. The optional `thumb` takes an image URL, a color object, or `{ src: "/art/cover.jpg", crop: "auto" }`. A plain URL centers the image. The square is 24 × 24 by default. Set `compact: true` on a navigation action for a 14 × 14 preview. Auto crop frames color and contrast at up to 1.8× zoom. Use this for screenshots with empty margins. External or unreadable images keep the centered crop. The same options work on `choice` thumbnails. A trailing chevron appears on hover, keyboard focus and touch devices. Use `choice` when the user is setting a value.

```json
{ "type": "action", "layout": "navigation", "label": "Cover art", "thumb": "/art/cover.jpg" }
```

A group can delegate its heading’s undo button to the same `onAction` handler. For example, `reset: { action: "fitView", label: "Fit view" }` calls `onAction("fitView")` and leaves the group’s fields alone. Omit `reset` for the usual comparison and reset behavior.

### `group` (chevron well) and `switchgroup` (switch well)
```json
{
  "type": "switchgroup",
  "label": "Backdrop blur",
  "value": true,
  "source": "src/card.css:15",
  "controls": {
    "blurAmount": { "type": "slider", "label": "Blur", "value": 16, "min": 0, "max": 48, "unit": "px", "target": ":root", "property": "--card-blur", "source": "src/card.css:15" },
    "saturate": { "type": "slider", "label": "Saturate", "value": 140, "min": 50, "max": 200, "unit": "%", "target": ":root", "property": "--card-saturate", "source": "src/card.css:16" }
  }
}
```
- Drop the well name from child labels (`Blur`, not `Backdrop blur amount`).
- Max depth is 2 (top group -> well -> rows). Never nest a well inside a well.
- Use `shadows` for CSS `box-shadow` and `border` for CSS `border`; reserve `switchgroup` for custom toggleable features like `Backdrop blur`, `Outer glow`, or `Hover lift`.
- **CSS binding caveat:** Toggling a `switchgroup` off hides its child rows and sets `panel.values.<switchgroupId>` to `false`, but does not automatically disable child `target` + `property` bindings. Read `panel.values.<switchgroupId>` in JS if toggling CSS on/off matters.

## 3. Built-in icon names (`OPTION_ICONS`)

Use only these built-in icon names in `tabs.icons` or `choice` option `icon` fields (or pass a safe inline `<svg viewBox="0 0 24 24">...</svg>` with geometry tags like `<path>`, `<rect>`, `<circle>`, `<line>`, `<polyline>`, `<polygon>`, `<ellipse>`, `<g>`). Never invent unverified Lucide names.

| Category | Built-in names |
|---|---|
| Text alignment | `align-start`, `align-center`, `align-end`, `align-justify` |
| Text decoration, case & style | `deco-none`, `deco-underline`, `deco-strike`, `case-none`, `case-upper`, `case-lower`, `case-title`, `style-normal`, `style-italic` |
| Layout sizing | `sizing-fill`, `sizing-hug`, `sizing-fixed` |
| Grids & guides | `grid-2x2`, `grid-3x3`, `columns-3`, `rows-3`, `layout-grid`, `grid-lines`, `hash`, `columns-open`, `dot-grid`, `frame-cross`, `cols-lines`, `rows-lines` |
| Targeting, measure & tools | `square-dashed`, `ruler-dimension-line`, `scan`, `panel-top-bottom-dashed`, `crosshair`, `target`, `locate-fixed`, `focus`, `globe`, `pipette`, `layers`, `blend`, `droplet`, `lock`, `lock-open`, `sliders`, `square`, `scaling`, `rotate-cw`, `trash`, `timer` |
| Appearance, devices & motion | `monitor`, `smartphone`, `sun`, `moon`, `clock`, `activity`, `spline`, `size-sm`, `size-md`, `size-lg` |

## 4. Versions and presets

Set `versions: true` to show the built-in collapsible **Versions** section (starting with `Version 1` as the locked code baseline, plus `+` save, double-click rename, and `x` delete saved per page in `localStorage`). Add `presets: { ... }` to ship named locked baselines (`Default` plus each preset) supporting scalars, `PadValue` (`{ x, y }`), and `SpringValue` objects:

```json
{
  "panel": "Hero motion",
  "header": true,
  "pick": true,
  "versions": true,
  "presets": {
    "Snappy": {
      "focal": { "x": 50, "y": 35 },
      "spring": { "type": "spring", "visualDuration": 0.22, "bounce": 0.35 }
    },
    "Calm": {
      "focal": { "x": 50, "y": 50 },
      "spring": { "type": "cubic", "duration": 0.45, "curve": [0.22, 1, 0.36, 1] }
    }
  },
  "groups": [
    {
      "label": "Motion",
      "open": true,
      "controls": {
        "focal": {
          "type": "pad",
          "label": "Focal point",
          "value": { "x": 50, "y": 50 },
          "x": { "min": 0, "max": 100, "step": 1 },
          "y": { "min": 0, "max": 100, "step": 1 },
          "unit": "%",
          "target": ".hero",
          "property": "background-position",
          "source": "src/hero.css:10"
        },
        "spring": {
          "type": "spring",
          "label": "Entrance",
          "visualDuration": 0.3,
          "bounce": 0.2,
          "source": "src/hero.tsx:16"
        }
      }
    }
  ],
  "foot": { "count": 0 }
}
```

### Nested / per-group versions

Put `versions: true` or `presets: { ... }` on individual groups when working on two or more independent surfaces in one panel (for example `Magazine` and `Paper`). Each nested `Versions` section snapshots and persists only its own group's controls, so switching `Paper` never changes `Magazine`. When multiple floating `useFloatPrompt()` hooks mount on the same page with `versions: true`, `SharedHost` automatically scopes each hook's versions inside its own section.

```json
{
  "panel": "Studio",
  "header": true,
  "pick": true,
  "groups": [
    {
      "label": "Magazine",
      "open": true,
      "versions": true,
      "controls": {
        "tilt": { "type": "slider", "label": "Tilt", "value": 12, "min": 0, "max": 45, "unit": "deg", "source": "src/mag.tsx:10" }
      }
    },
    {
      "label": "Paper",
      "open": true,
      "versions": true,
      "presets": {
        "Crisp": { "damping": 0.4, "kick": 0.14 },
        "Heavy": { "damping": 0.85, "kick": 0.06 }
      },
      "controls": {
        "damping": { "type": "slider", "label": "Damping", "value": 0.4, "min": 0, "max": 1, "step": 0.05, "source": "src/paper.tsx:8" },
        "kick": { "type": "slider", "label": "Turn kick", "value": 0.14, "min": 0, "max": 0.5, "step": 0.02, "source": "src/paper.tsx:9" }
      }
    }
  ],
  "foot": { "count": 0 }
}
```

## 5. Wiring live updates

1. **Direct CSS binding (zero glue code):** Give a control `target` (CSS selector like `":root"` or `".card"`) and `property` (CSS custom property like `"--accent"` or standard property like `"padding"`). FloatPrompt updates the DOM live and restores it on Reset or destroy.
2. **Target/Pick auto-surfacing:** Adding `target` on a top-level group (e.g. `target: ".disc"`) or `property: "--var"` on controls automatically surfaces those declared controls inside the picked-element panel when the person clicks that element in Target mode (synced live with the declared scope, zero duplicate change counts).
3. **State / JS binding:** Read flat keys on `panel.values[id]` (even for controls inside `groups`, chevron wells, `switchgroup`, or `slider.sides`). Listen via `panel.subscribe(({ id, value }) => ...)`, handle `action` buttons via `onAction: async (id) => ...`, and optionally sync custom JS loops with the built-in `Motion` section via `onMotion: ({ paused, speed }) => ...`.

## 6. Framework rules

Every integration draws **by default in development** on local addresses (`localhost`, `127.0.0.1`, `*.localhost`, top frame only), hides or shows cleanly via `?float=hide` / `?float` / `Cmd+Shift+F`, and compiles to a zero-DOM no-op in production builds. Never write `?float` into code, links, or tests. No CSS import is needed; FloatPrompt injects its own scoped styles. When multiple components call `floatPrompt` / `useFloatPrompt` / `createFloatPrompt` on the same page without an explicit `root`, they automatically share one floating FloatPrompt (each component keeps its own scoped `values`, `subscribe`, and `onAction`; pass `{ standalone: true }` to opt out).

- **Standalone `floatPrompt()` defaults:** Standalone `floatPrompt("name", declaration)` calls (plain HTML or vanilla ESM) must include `header: true`, `pick: true`, and `foot: { count: 0 }` in the declaration to render a full floating panel.
- **Framework hook defaults:** `useFloatPrompt` (`floatprompt/react`, `floatprompt/next`, `floatprompt/vue`) and `createFloatPrompt` (`floatprompt/svelte`, `floatprompt/solid`) automatically add `header: true`, `pick: true`, and `foot: { count: 0 }` whenever `header` is omitted and no `root` is passed, and cleanly replace any zero-config `<FloatPrompt />` shell on that page.
- **Plain HTML (no bundler):** Load `<script src="./node_modules/floatprompt/dist/floatprompt.global.js"></script>` and call `FloatPrompt.floatPrompt("name", { header: true, pick: true, foot: { count: 0 }, groups: [...] })` (or `controls: {}` for zero-config). Serve over `http://localhost` (not `file://`).
- **ES module (Vite, Astro, esbuild):** `import { floatPrompt } from "floatprompt"`. Call `const panel = floatPrompt("name", declaration, { onAction })` with `header: true`, `pick: true`, `foot: { count: 0 }`, and clean up with `panel.destroy()` when unmounting.
- **Next.js (App Router):** `import { useFloatPrompt } from "floatprompt/next"` (and `<FloatPrompt />` from `"floatprompt/next"` in `app/layout.tsx`). Call `const values = useFloatPrompt("card", declaration, { onAction })` in a `"use client"` component. Automatically dev-gated via `NODE_ENV` and no-op in production.
- **React:** `import { useFloatPrompt } from "floatprompt/react"`. Call `const values = useFloatPrompt("card", declaration, { onAction })`. Re-renders automatically on live changes and returns code defaults when hidden or in production.
- **Vue:** `import { useFloatPrompt } from "floatprompt/vue"`. Call in `setup` / `<script setup>`; returns a `ComputedRef` (`values.radius` in templates, `values.value.radius` in script).
- **Svelte 5:** `import { createFloatPrompt } from "floatprompt/svelte"`. Call during component initialization; returns a reactive `$state` object (`values.radius`).
- **Solid:** `import { createFloatPrompt } from "floatprompt/solid"`. Returns a reactive accessor (`values().radius`); always call `values()` inside JSX or reactive getters, never save its snapshot in a plain variable.

## 7. Complete example

A clean, schema-valid, zero-warning panel declaration (`header: true`, `pick: true`, canonical group order with `Radius` in `Layout`, built-ins not duplicated, around 8 rows open on load):

<!-- parity:example -->
```json
{
  "panel": "Pricing card",
  "header": true,
  "pick": true,
  "groups": [
    {
      "label": "Content",
      "open": false,
      "controls": {
        "title": { "type": "text", "label": "Title", "value": "Notes that stay put", "source": "src/hero.tsx:22" },
        "subhead": { "type": "textarea", "label": "Subhead", "value": "Write it once, find it anywhere.", "source": "src/hero.tsx:24" }
      }
    },
    {
      "label": "Layout",
      "open": true,
      "controls": {
        "density": {
          "type": "tabs",
          "label": "Density",
          "value": "cozy",
          "options": [
            { "label": "Cozy", "value": "cozy" },
            { "label": "Tight", "value": "tight" }
          ],
          "source": "src/pricing.css:4"
        },
        "maxWidth": {
          "type": "slider",
          "label": "Max width",
          "value": 800,
          "min": 560,
          "max": 1200,
          "step": 10,
          "unit": "px",
          "target": ".pricing",
          "property": "max-width",
          "source": "src/pricing.css:6"
        },
        "radius": {
          "type": "slider",
          "label": "Corner radius",
          "value": 12,
          "min": 0,
          "max": 32,
          "step": 1,
          "unit": "px",
          "target": ".card",
          "property": "border-radius",
          "source": "src/card.css:15"
        },
        "hero": {
          "type": "group",
          "label": "Hero",
          "open": false,
          "controls": {
            "heroLayout": {
              "label": "Layout",
              "type": "choice",
              "value": "split",
              "options": [
                { "label": "Split", "value": "split", "desc": "Copy left, art right" },
                { "label": "Centered", "value": "centered", "desc": "Single column, no art" },
                { "label": "Stacked", "value": "stacked", "desc": "Banner above copy" }
              ],
              "source": "src/hero.tsx:12"
            }
          }
        }
      }
    },
    {
      "label": "Spacing",
      "open": false,
      "controls": {
        "cardPadding": {
          "type": "slider",
          "label": "Card padding",
          "value": 24,
          "min": 0,
          "max": 64,
          "step": 1,
          "unit": "px",
          "target": ".card",
          "property": "padding",
          "tokens": { "--space-4": 16, "--space-6": 24, "--space-8": 32 },
          "source": "src/card.css:14"
        }
      }
    },
    {
      "label": "Typography",
      "open": false,
      "controls": {
        "font": {
          "type": "select",
          "label": "Font",
          "value": "Inter",
          "options": ["Inter", "Geist", "Sohne", "Newsreader", "IBM Plex Sans", "Plus Jakarta Sans", "System"],
          "target": ":root",
          "property": "--font-sans",
          "source": "src/tokens.css:3"
        },
        "align": {
          "type": "tabs",
          "label": "Align",
          "value": "left",
          "options": ["left", "center", "right"],
          "icons": { "left": "align-start", "center": "align-center", "right": "align-end" },
          "target": ".hero",
          "property": "text-align",
          "source": "src/hero.css:8"
        }
      }
    },
    {
      "label": "Fill",
      "open": false,
      "controls": {
        "accent": {
          "type": "color",
          "label": "Accent",
          "value": "#3D5AFE",
          "target": ":root",
          "property": "--accent",
          "tokens": { "--accent": "#3D5AFE", "--ink": "#17171A", "--paper": "#F6F5F2" },
          "source": "src/tokens.css:6"
        },
        "heroArt": {
          "type": "image",
          "label": "Hero art",
          "value": 0,
          "images": ["#3D5AFE", "#A78BFA", "#EF4444", "#10B981"],
          "source": "src/hero.tsx:30"
        }
      }
    },
    {
      "label": "Stroke",
      "open": false,
      "controls": {
        "cardBorder": {
          "type": "border",
          "label": "Border",
          "value": "1px solid #FFFFFF24",
          "mode": "all",
          "target": ".card",
          "property": "border",
          "source": "src/card.css:20"
        }
      }
    },
    {
      "label": "Effects",
      "open": false,
      "controls": {
        "cardShadows": {
          "type": "shadows",
          "label": "Shadows",
          "value": "0px 2px 6px 0px #0000001A, 0px 12px 32px -4px #00000033",
          "target": ".card",
          "property": "box-shadow",
          "source": "src/card.css:18"
        },
        "backdropBlur": {
          "type": "switchgroup",
          "label": "Backdrop blur",
          "value": false,
          "source": "src/card.css:22",
          "controls": {
            "blurAmount": { "type": "slider", "label": "Blur", "value": 16, "min": 0, "max": 48, "unit": "px", "target": ":root", "property": "--card-blur", "source": "src/card.css:22" },
            "saturate": { "type": "slider", "label": "Saturate", "value": 140, "min": 50, "max": 200, "unit": "%", "target": ":root", "property": "--card-saturate", "source": "src/card.css:23" }
          }
        }
      }
    },
    {
      "label": "Motion",
      "open": false,
      "controls": {
        "scrub": { "type": "playback", "label": "Scrub", "value": 0, "max": 2.4, "source": "src/motion.ts:14" },
        "replay": { "type": "action", "label": "Replay entrance", "source": "src/motion.ts:28" }
      }
    }
  ],
  "foot": { "count": 0 }
}
```

## 8. Prove it before handing over

1. Run `npx floatprompt check <declaration.json> [--root <project-dir>]` and fix every schema error, missing `source` file/line, and rule warning.
2. Open the local dev page (add `?float` only if previously hidden) and test one control per group: verify the live DOM updates (check for mismatched selectors or `!important` rules blocking inline styles) and verify zero console errors.
3. Load the dev page with `?float=hide` and verify the page looks identical and mounts no `[data-floatprompt]` nodes. Never write `?float` into code, links, or tests.
4. Check every `panel.values.<id>` read in your app code against the declaration's flat control ids.
