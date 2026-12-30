# Deterministic Component & Section Router

One canonical lookup for every FloatPrompt UI component, section archetype, and threshold. Match top-to-bottom (first match wins) instead of guessing, or run `npx floatprompt section <name>`, `npx floatprompt choose <value>`, and `npx floatprompt catalog` to pull exact JSON directly from the package.

## 1. First-match-wins Component Router

Always reuse the complete FloatPrompt UI primitive. Never redraw a control, restyle its internals, hide its readout with CSS, or replace its input behavior.

| # | If you need... | Always generate | Key shape | Never substitute |
|---:|---|---|---|---|
| 1 | Grid, Rulers, X-Ray, Comments, Target, Filter (25+), Settings, Reset, Compare, or Copy | **Built-in (do not declare)** | `header: true`, `pick: true`, `foot: { count: 0 }` | Custom Reset, Theme, Size, Grid, Comment, or Settings sections |
| 2 | Named snapshots, saved variations, or presets (panel-wide or per-group) | **Built-in Versions** | `versions: true` and/or `presets: { ... }` (root or on a `TopGroup`) | Ad-hoc Version `select` or Save `action` |
| 3 | Responsive media-query breakpoints with separate saved values (`Desktop` / `Mobile`) | **Built-in Modes** | Root `modes: { Desktop: "(min-width: 768px)", Mobile: "(max-width: 767px)" }` | Custom `Viewport` `tabs` when each breakpoint stores separate values |
| 4 | CSS `box-shadow` (one or more drop or inner shadow layers) | `shadows` | `value: "0px 2px 6px 0px #0000001A"` | `switchgroup` with manual Offset/Blur/Spread sliders |
| 5 | CSS `border` or stroke (uniform or per-side widths, style, color) | `border` | `value: "1px solid #..."` (`mode: "all"`) or `"0px 0px 1px 0px dashed #..."` (`mode: "sides"`) | `switchgroup` or separate Width/Style/Color rows |
| 6 | Linear or radial multi-stop CSS gradient | `gradient` | `value: "linear-gradient(...)"`, `open?: boolean` | `text` or two separate `color` pickers |
| 7 | Strict selection from named CSS design tokens (writes `var(--name)`) | `token` | `value: "--space-4"`, `tokens: [{ name, value, group, swatch? }]` | Plain `select` or `choice` of variable names |
| 8 | Single solid or translucent color (free pick + optional project swatches) | `color` | `value: "#..."`, `alpha?`, `tokens?: { ... }` | `text` |
| 9 | Spring physics (Time default, Physics when stiffness/damping/mass named) or cubic-bezier easing curve | `spring` | Time (`visualDuration`, `bounce`), Physics (`mode: "physics"`, `stiffness`, `damping`, `mass`), or Cubic (`mode: "cubic"`, `duration`, `curve`) | `text`, `choice`, or loose stiffness/damping sliders |
| 10 | Timeline play, pause, and scrub | `playback` | `value`, `max` | `slider` plus Play `action` |
| 11 | Coupled 2D X/Y spatial coordinate (focal point, 2D tilt/rotate, light pos, background pos, pan) | `pad` | `value: { x, y }`, `x: { min, max, step, unit, label }`, `y: { ... }`, `invertY?` | Two separate X and Y sliders |
| 12 | All-around `padding` or `margin` (linked all, X/Y axes, or per-side) | `slider` (`sides`) | `property: "padding" \| "margin"`, `sidesMode: "all" \| "axes" \| "sides"`, `sidesOpen: false`, 4 side sliders in `sides` | Four flat Top/Right/Bottom/Left sliders |
| 13 | Corner radius with individual corners and optional `corner-shape` smoothing | `slider` (`sides`) | `property: "border-radius"`, `sidesOpen: false`, 4 corner sliders + optional `corner-shape` (`Smoothing`, 0-100%) | Four flat corner sliders |
| 14 | Visual stepped scale where icons say more than numbers (thumbnail size, brightness) | `slider` (icon scale) | `startIcon`, `endIcon`, `showValue: false`, `min`, `max`, `step` | Custom `tabs`, `choice`, or bespoke track |
| 15 | Bounded continuous visual value (size, gap, opacity, angle, duration, speed, scale, skew, or font weight 100-900 with named snaps: `step: 10` for variable fonts, `step: 100` for static) | `slider` | `value`, `min`, `max`, `step`, `unit`, optional `tokens` / `snaps` | `select` dropdown, `number`, or `text` |
| 16 | Exact discrete integer or unbounded count (`Columns`, `z-index`, repeat count) | `number` | `value`, `min?`, `max?`, `step: 1` | `text` |
| 17 | Single on/off boolean | `switch` | `value: boolean` | 2-item "On / Off" `tabs` or `choice` |
| 18 | Optional custom multi-knob feature that turns completely off (backdrop blur, outer glow, hover lift) | `switchgroup` | `value: boolean`, `controls: { ... }` (drop well name from child labels) | Chevron `group` + separate `switch` |
| 19 | Open or navigate to another view, screen, or exploration round | `action` (`navigation`) | `layout: "navigation"`, `compact: true` for lists of 3+ items (omit for 1-2 featured rows), `thumb?: url \| { src, crop: "auto" } \| { color }` | `choice` (choice sets a value; navigation opens a view) |
| 20 | One-shot trigger (`Replay entrance`, `Simulate`, `Fit view`) | `action` | `label` (wire `onAction`; optional `pending: true`); or group `reset: { action, label }` | `switch` |
| 21 | 2 to 5 icon-only options (Align, Case, Decoration, Style, Sizing, Viewport, Mode, Grid) | `tabs` (`icons`) | `options` + `icons: { [value]: iconName \| svg }` (max 5) | Text `tabs` or `choice` |
| 22 | Icon picker (6+ icons, or icon selection) | `choice` (icon grid) | `icon` on every option, no `desc`/`end`/`thumb`/`swatch` (add `layout: "compact"` for icon + label rows) | `select` or text-only `choice` |
| 23 | Pick one visual preset, cover, or style by thumbnail preview | `choice` (`strip`) | `layout: "strip"`, `thumb` on every option | `image` upload control or plain `choice` |
| 24 | Pick or upload a background image or texture (with built-in `+` file picker) | `image` | `images: [...]`, `value: index` | `text` URL input |
| 25 | Exactly 2 short plain text options (each `<= 9` chars) | `tabs` | `options` (2 items, labels `<= 9` chars) | Vertical `choice` or `select` |
| 26 | 2 long text options (`> 9` chars), 3 to 6 text options (including `Small`/`Medium`/`Large`), or any rich list (`desc`, `swatch`, `end`) | `choice` (in chevron `group`) | Wrap every 3+ vertical `choice` list alongside siblings in its own collapsible chevron `group` (runtime auto-folds bare 3+ choices automatically). Omit `label` and pass `id` + `name` inside the well when the well title already names the list; compact choices stay on the `108px` right spine (`<= 14` combined chars for `label` + `end`), while solo unlabeled choices with `desc` or longer `label` + `end` expand to full well width automatically so text never wraps or truncates. For gradient, backdrop, palette, or theme presets, pass `swatch` (CSS color or CSS gradient) on every option so each row shows a 12px preview square. Never `layout: "scroll"`; icon grids & `strip` stay compact | Bare vertical list alongside siblings, 3+ text `tabs`, text-only backdrop/gradient lists without `swatch`, or `select` (for `<= 6`) |
| 27 | Font families, or 7+ plain text options when a `slider` (with `snaps`), `tabs`, or collapsed chevron well + `choice` will not fit | `select` | `options` or `groups` (+ `faces` for fonts) | `choice` or `text` |
| 28 | Short single-line copy (headline, badge, button text) | `text` | `value: string` | `textarea` |
| 29 | Multi-line copy (subhead, paragraph, description) | `textarea` | `value: string` (`full: true` only when alone under heading) | `text` |

## 2. Canonical Section Archetypes

Run `npx floatprompt section <id>` to print any section's exact `TopGroup` JSON. Include only the rows the user asked for, keeping this exact section name and internal order.

### Visual / CSS sections (in canonical top-to-bottom order)

| Section `id` | Label | When to generate | Canonical controls inside |
|---|---|---|---|
| `content` | `Content` | Text copy fields (never mix copy into `Typography`) | `Headline` (`text`), `Summary` (`textarea`) |
| `layout` | `Layout` | Box sizing, columns, corner radius, and flex/grid properties | `Sizing` (3-icon `tabs`), `Width`, `Max width`, `Height` (`slider`), `Columns` (`number`), `Radius` (4-corner + `Smoothing` `slider`), plus flex controls when mixed with box sizing |
| `auto-layout` | `Auto Layout` | Exclusively flex/grid container controls (use `Layout` when mixed with box sizing/radius) | `Direction` (`tabs`), `Justify` (collapsed chevron well + `choice`), `Align` (collapsed chevron well + `choice`), `Gap` (`slider`), `Wrap items` (`switch`), `Clip overflow` (`switch`) |
| `corners` | `Corners` | Exclusively corner radius and smoothing (otherwise put `Radius` inside `Layout`) | `Radius` (4-corner + `Smoothing` sided `slider`) |
| `spacing` | `Spacing` | Padding, margin, and gap | Flat sided `Padding` (`slider`), flat sided `Margin` (`slider`), `Gap` (`slider`) (no extra chevron well around a sided slider) |
| `typography` | `Typography` | Font, weight, size, line height, letter spacing, alignment, case, decoration, style, color | `Font` (`select` w/ `groups` + `faces`), `Weight` (`100`-`900` `slider` with named `snaps` `Thin`..`Black`; `step: 10` for variable fonts, `step: 100` for static), `Size`, `Line height`, `Letter` (`slider`), `Align`, `Case`, `Decoration`, `Style` (icon `tabs`), `Color` (`color`) |
| `fill` | `Fill` | Solid colors, alpha tints, gradients, and background media | `color` (with `tokens`), alpha `color`, `gradient`, `image` |
| `stroke` | `Stroke` | CSS border / stroke | `Border` (`type: "border"`, `mode: "all"` or `"sides"`) |
| `effects` | `Effects` | CSS shadows, opacity, and custom toggleable visual effects | `Shadows` (`type: "shadows"`), `Opacity` (`slider`), custom toggleable effects as `switchgroup`s (`Backdrop blur`, `Outer glow`, `Hover lift`) |
| `transform` | `Transform` | 2D rotation/tilt, scale, and skew | `Rotate` (`pad` X/Y deg), `Scale` (`slider` x), `Skew X` (`slider` deg) |
| `focal-point` | `Focal Point` | Single 2D screen-space coordinate (focal point, gradient origin, light position) | `Position` (`pad` with `invertY: true`) |
| `motion` | `Motion` | Custom JS playback timelines, speed, spring/easing curves, replay triggers | `Timeline` (`playback`), `Speed` (`slider` x), named `spring` curve(s), `Replay` (`action`) |
| `tokens` | `Design Tokens` | Strict selection from categorized CSS custom properties | Inline `token` pickers (`Color` open, `Spacing` and `Radius` collapsed) |

### App, prototype & exploration sections

Use plain domain nouns (`View`, `Navigation`, `Variants`, or the component's own name like `Card` or `Capsule`) for app-specific behavior, applying the exact same Component Router inside. When mixing Visual and App sections in one panel, put the primary App/Component section first, supporting Visual sections in canonical order (`Content` through `Design Tokens`), and `Navigation` last unless Navigation is the primary ask:

| Section `id` | Label | When to generate | Canonical controls inside |
|---|---|---|---|
| `view` | `View` | Canvas, gallery, or light-table controls | `View` (`tabs`), `Thumbnail size` (icon-scale `slider` with `startIcon`/`endIcon`/`showValue: false`), paired `Column gap` & `Row gap` (`slider` with CSS `property` so Global Increments snaps them, never `pad`), `Zoom` (`slider` %), `Position` (`pad`), `reset: { action: "fitView", label: "Fit view" }` |
| `navigation` | `Navigation` | Opening screens, states, or exploration rounds | `action` rows with `layout: "navigation"`, `compact: true`, optional `thumb` (`{ src, crop: "auto" }` for screenshots), optional `reset: { action, label }` |
| `variants` | `Variants` | Prototype state and variant switching (rename to component name when tuning one thing, e.g. `Capsule`) | Mode `tabs`, variant `choice`, boolean `switch` toggles, one-shot `action` triggers |

## 3. Panel-level built-ins and thresholds

- **Settings -> Header toggles:** `Grid` ON by default; `Comments` ON by default; `Filter` OFF by default and **auto-ON at 25+ controls** (omit `{ "type": "filter" }` below 25); `Versions` OFF by default and **auto-ON when `versions: true` or `presets` is declared** (or per-group `versions: true` / `presets`).
- **Target / Pick (`pick: true`):** Include on web/DOM panels; omit (or pass explicit `pick: false` with `useFloatPrompt` / `createFloatPrompt`) on non-DOM canvases/widgets. Edited picked elements promote above declared groups automatically.
- **Panel chrome vs component props:** Never recreate FloatPrompt's built-in `Reset`, `Theme`, `Size`, `Grid`, `Comments`, or `Settings`. A *component-under-test* variant (such as `Capsule size` or a component's own `Surface` light/dark preview) is allowed only when explicitly tuning the component itself, never the panel.
- **Built-in Motion:** Auto-appears when CSS `@keyframes`, WAAPI, playing `<video>`, or GSAP timelines exist on the page. Skipped if `motion: false` or when the panel declares its own `Motion` group or `playback` control.
- **Initial open rows:** Open only the group(s) the user asked about, capped around **8 visible rows** on load. Start secondary groups and wells collapsed (`open: false`).
- **Tie-breakers (eliminate ambiguity):**
  - **Avoid `select` dropdowns whenever possible:** Prefer a `slider` (with `snaps` to call out named steps like `Regular` / `Semibold` / `Bold` inside the bar), `tabs`, or a collapsed chevron well (`group`, `open: false`) with a `choice` list. Reserve `select` for font families (`groups`/`faces`) and flat lists of `7+` plain text options.
  - **Built-in vs custom domain icons:** Use a built-in `OPTION_ICONS` name whenever it matches the concept directly. When no built-in icon matches a custom domain concept (for example `Flat` / `Elevated` / `Glass`), pass a minimal 2-to-3 stroke inline `<svg viewBox="0 0 24 24">...</svg>` instead of misusing an unrelated built-in name.
  - **Spring mode:** Default to **Time** (`visualDuration`, `bounce`). Use **Physics** (`mode: "physics"`, `stiffness`, `damping`, `mass`) only when stiffness/damping/mass are explicitly requested. Use **Cubic** (`mode: "cubic"`, `duration`, `curve`) for CSS `cubic-bezier(...)` easings.
  - **3-option sizes (`Small`/`Medium`/`Large`):** Use `choice` for plain text size options; use `size-sm`/`size-md`/`size-lg` icon `tabs` only when icon-only buttons are requested, or `slider` with `startIcon`/`endIcon` + `showValue: false` for continuous visual scales.
  - **Icon grids & thumbnail strips:** `choice` icon grids (`icon` on all options) and horizontal `layout: "strip"` pickers stay compact and do not need a closed chevron well wrapper. Use `layout: "compact"` on an icon `choice` when you want icon + label rows instead of an icon tile grid.
  - **`snaps` vs `tokens` vs `token`:** Use `token` to restrict selection strictly to named CSS variables; use `slider` or `color` with `tokens: { ... }` for free picking plus swatches/snapping; use `snaps: [{ value, name, css }]` for magnetic scale stops with custom CSS expressions.
  - **Navigation thumbnails:** Set `compact: true` (14x14 preview) for compact lists of 3+ rounds/screens; omit `compact` (24x24 preview) for 1-2 featured destination rows.
- **Grouping & nesting:**
  - Every control lives inside a named collapsible top-level group in `groups: [...]` (never bare at `top`, `controls`, or `rows`).
  - Maximum depth is **2** (`TopGroup -> well -> rows`). Never nest a well inside a well.
  - No single-row chevron well (allowed exceptions: a `switchgroup`, a sided `slider`, or a tall multi-option `choice`).
  - **Right-spine alignment & collapsible chevron wells (enforced at runtime):** Every `choice` list stays locked on the `108px` right-hand control spine automatically, even when `label` is omitted (`id` + `name` inside its own chevron well needs no filler third label). Whenever a vertical `choice` list (3+ options, excluding icon grids and horizontal `layout: "strip"`) sits alongside sibling rows inside a `TopGroup`, wrap it in its own collapsible chevron well (`type: "group"`, 1st open, 2nd+ `open: false`); the runtime auto-folds bare 3+ choices automatically while keeping `panel.values[id]` flat. When a top-level group mixes chevron wells with sibling single-row controls (`tabs`, `switch`, `slider`, `color`, `action`), you can also group those siblings into their own collapsible chevron well (e.g. `Options`) for clean visual separation.
- **Switch well vs chevron well:** Can the whole feature turn off completely? Use `switchgroup`. Only organizing/collapsing? Use `group` (`open: false`).
  - **`switchgroup` CSS caveat:** Toggling a `switchgroup` off hides its children and sets `values[id] = false`, but does not disable child `target` + `property` CSS bindings automatically. Read `values[id]` in JS when toggling CSS on/off matters.
- **Coupled 2D `pad` vs paired sliders:** Use `pad` strictly for spatial/visual 2D coordinates (focal point, tilt/rotate, light position, pan). Use paired `slider`s with CSS `property` (`column-gap`, `row-gap`) for independent axis spacing.

## 4. Labels, tokens, and runtime wiring

- **Plain words only:** Aim for 1 to 2 short words that fit the `72px` label column (`Corner radius`, not `borderRadius`). Drop repeated group or well names from child labels (`Width`, not `Card width`; `Blur`, not `Backdrop blur amount`).
- **Clean option names (no `A:` / `B:` / `1.` prefixes or colons):** Give `choice`, `tabs`, and `select` options short, plain 1-to-3 word names that describe the option itself (for example `Standard`, `Save 25%`, `Inline price`, `Stacked`). Never prefix options with letters, numbers, or colons (`A: ...`, `B: ...`, `1. ...`, `Option 1: ...`). Put secondary detail (prices, remaining counts, shortcuts) in `"end"` (quiet right-aligned note, e.g. `{ "label": "Free", "end": "15 left" }`) or `"desc"` (second line) instead of cramming it into `"label"`.
- **No em dashes** anywhere in labels, options, tooltips, or copy.
- **No prose clutter or uneditable rows:** Omit `note`, `hint`, `readonly`, `follows`, and `expr` unless explicitly requested. Never use `layout: "scroll"` on `choice`. Never map `0` to an unrelated `:root` zero variable.
- **Every control has a `source` (`file:line`)** pointing to where the default lives in code.
- **Flat `panel.values` keys:** Every control's live value lives on `panel.values[id]`, including controls inside `groups`, wells, `switchgroup`, and every child inside `slider.sides`.
- **Standalone vs framework hooks:** Framework hooks (`useFloatPrompt`, `createFloatPrompt`) auto-add `header: true`, `pick: true`, and `foot: { count: 0 }`. Standalone `floatPrompt()` calls must pass them explicitly.
- **Target auto-surfacing:** Set `target` on a `TopGroup` (or `target` / `--var` `property` on controls) so clicking that element in Target mode surfaces its matching declared controls automatically.
