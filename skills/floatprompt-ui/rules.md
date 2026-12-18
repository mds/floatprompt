# Decision rules and thresholds

Every rule that decides when a feature shows up, which control wins, and how a panel stays clean. Follow these thresholds literally instead of guessing. `npx floatprompt check <declaration.json>` validates them automatically and warns on violations.

## 1. Panel-level features and built-ins

- **Settings -> Header toggles (`Grid`, `Comments`, `Filter`, `Versions`):**
  - **Grid** (`Settings -> Header -> Grid`): **ON by default** (shows the `Grid` icon in the header; turning it off hides the header icon and closes any active grid overlay).
  - **Comments** (`Settings -> Header -> Comments`): **ON by default** (shows the `Comment` icon in the header; turning it off hides the header icon and exits comment mode).
  - **Filter** (`Settings -> Header -> Filter`): **OFF by default** on normal panels, **auto-ON at 25+ controls** (~2x a full scroll window), and manually toggleable anytime in **Settings -> Header -> Filter** (saved per origin). When visible, `Filter` pins directly under the header above `Grid` and `Comments`. Omit `{ "type": "filter" }` on panels with fewer than 25 controls.
  - **Versions** (`Settings -> Header -> Versions`): **OFF by default**, **auto-ON when `versions: true` or `presets: { ... }` is declared**, and toggleable anytime in **Settings -> Header -> Versions** (set `versions: false` to omit).
- **Target / Pick (`pick: true`):**
  - **Include** by default on any panel customizing a web page or component DOM (pink hover/selection outlines, live padding/margin grips, `Edit all instances`, and click-to-edit controls).
  - Inside Target mode, `Layout` holds 3-icon `Sizing` (Fill/Hug/Fixed), `Width`, `Max width`, `Height`, and `Radius` (with inline individual corners and `Smoothing` / `corner-shape`).
  - Edited picked elements automatically promote into collapsible top-level sections stacked newest-first above declared sections (showing only changed properties, with full sided `Padding` / `Margin` controls).
  - When `Settings -> Increments -> Scope` is set to `Per element`, a per-element `Increments` step slider appears at the top of the picked element (hidden under default `Global` scope).
  - **Omit** `pick: true` only on non-DOM panels (for example WebGL shaders, audio synths, pure data widgets).
- **Initial open rows:**
  - Open only the group(s) the person asked about, capped at **~8 visible rows** on load (typically 1-2 top-level groups open).
  - Start every other group and well collapsed (`open: false`).
- **Built-in sections and tools (never duplicate):**
  - **Grid, Rulers & X-Ray**: top-level layout guide section toggled from the header `Grid` icon; includes `Page` CSS grid detection, `Grid` / `Columns` / `Rows`, color picker with custom alpha, visibility eyeball, `100px`-tick `Rulers` (on by default with magnetic snapping to edges, baselines, gap midpoints, and centers, with guides measured from the top-left of the viewport), and **X-Ray** wireframe mode (`Grid -> X-Ray` or `Shift+O`). Opt out via `grid: false` on the declaration root.
  - **Comments**: toggled from the header `Comment` icon; supports point pins, marquee areas, text-selection quotes, collapsible `Comments` list right under `Filter` / `Grid`, pin visibility eyeball, clear-all, and Copy review output.
  - **Motion**: dynamically appears when CSS `@keyframes`, WAAPI `el.animate()`, playing `<video>`, or GSAP timelines are detected on the page; provides Play/Pause, seek scrubber, time readout, and `Speed` without touching `FloatData`. Skipped if `motion: false` or if the panel declares its own `Motion` group or `playback` control.
  - **Versions**: collapsible `Versions` section with `+` save icon, active row highlight, live switching without remounting, double-click rename, `x` delete on user-saved versions, and per-page `localStorage` persistence. Never invent an ad-hoc `Version` select dropdown or `New version` button.
  - **Per-section Compare eye & Reset**: automatic 14px compare eye and reset icons beside any dirty group or `switchgroup` heading.
  - **Footer**: `Settings` toggle on the left; `Matches code` / `N changed`, compare eye and `Reset` icons when changed, and primary **Copy** on the right.
  - **Settings**: inline bottom drawer above the footbar containing collapsible `Appearance` (`Mode`, `Size`: Small / Medium / Large), `Increments` (`Scope`: Per element / Global, `Step`), and `Header` (`Grid`, `Comments`, `Filter`, `Versions`).
  - **Native docking**: dragging the header to the left or right viewport edge docks the panel over the page. Page content, the grid and guides stay put when you move or resize the panel.
  - Never declare your own Reset button, Compare toggle, Theme/Size switcher, Grid overlay, Comment tool, Version switcher, or Settings/Appearance group.

## 2. When to use what

**Reuse the complete primitive.** A custom control means a built-in control bound to a project value. Preserve the rendered parts, styling, accessibility, keyboard handling and exact entry. For seven size levels, declare `{ type: "slider", label: "Thumbnail size", min: 1, max: 7, step: 1, value: 4, startIcon: "size-sm", endIcon: "size-lg", showValue: false }` inside a group. Map the level to layout in the application. Use the slider’s own endpoint icons and readout setting. Never draw a separate track, grip or scale marks.

- **Zero-config design tools + Target vs custom `useFloatPrompt` / `floatPrompt()`:**
  - Start with zero-config (`<FloatPrompt />` or Vite plugin) for ad-hoc visual tweaking of existing DOM styles, spacing, typography, copy, comments, and rulers.
  - Add custom controls (`useFloatPrompt` / `floatPrompt()`) only when the user asks for persistent controls for component state, props, layout variants, motion springs/timelines, or design-token experiments.
- **`shadows` / `border` rich controls vs `switchgroup` + manual sliders:**
  - Use `shadows` when editing full CSS `box-shadow` stacks (multiple drop/inner layers, per-layer eye toggle, color).
  - Use `border` when editing a CSS border with uniform or per-side widths, style (`solid`/`dashed`/`dotted`), and color.
  - Use `switchgroup` + manual sliders when toggling a custom component feature with 2-3 bespoke knobs (for example a custom glow effect or hover lift).
- **`token` control vs `color` / `slider` with `tokens` prop:**
  - Use `token` when the value must choose strictly from a named design-token list (emits `--name` and binds as `var(--name)` on standard CSS properties).
  - Use `color` or `slider` with `tokens: { ... }` when you want free picking or scrubbing plus snapping and swatches for project tokens.
- **CSS binding (`target` + `property`) vs JS state (`useFloatPrompt` / `subscribe`):**
  - Use `target` + `property` for pure CSS updates with zero glue code (FloatPrompt writes live inline styles and restores them on Reset/destroy).
  - Use JS state (`useFloatPrompt` / `createFloatPrompt` / `panel.subscribe`) when values drive markup, layout variants, JS physics, or conditional rendering.
  - **Important `switchgroup` caveat:** toggling a `switchgroup` off hides its child rows and updates `values.<switchgroupId>` to `false`, but does **not** automatically disable child `target` + `property` CSS bindings. Read `values.<switchgroupId>` in JS whenever toggling CSS on/off matters.
  - **`slider.sides` flat keys:** every side/corner child slider inside `sides: [...]` also stores its live value as a flat key on `values[sideId]` alongside the parent slider `values[id]`.

## 3. Canonical control decision table

Run `npx floatprompt choose <value>` first when unsure. Otherwise match the value shape to the exact `type` below (see [references/build-panel.md](references/build-panel.md) for JSON shapes):

| Value shape | Control `type` | Exact rule |
|---|---|---|
| On / off boolean | `switch` | Never a checkbox or a two-tab "On / Off". |
| 2 short text options (each `<= 9` chars) | `tabs` | Two options side by side. Never a 2-item `choice` when both labels are `<= 9` chars. Longer labels (`> 9` chars) must use `choice` (FloatPrompt also auto-stacks long text `tabs` vertically at runtime). |
| 2 to 5 icon-only options (Align, Sides, Grid type) | `tabs` (with `icons`) | Every option must have an icon (built-in name from `OPTION_ICONS` or safe inline `<svg>`). Up to 5 icons (`ICON_TABS_MAX = 5`). Never 3+ text words side by side. |
| 2 long options (`> 9` chars), 3 to 6 text options, or icon pickers (6+ icons) | `choice` | Vertical list; supports `swatch`, `desc`, `end`, `thumb`, `icon`, and `disabled`. Wrap tall lists (>3 items or with `desc`) in a chevron well (`open: false`). Never `layout: "scroll"`. When every option has `icon` and no `desc`/`end`/`thumb`/`swatch`, FloatPrompt renders an icon-only tile grid with tooltips automatically. |
| 7+ plain text options, or font families | `select` | Native-style dropdown popup; supports option `groups` and `faces`. Never use `select` for icon pickers. |
| Bounded visual range (`px`, `%`, `deg`, `s`, `ms`, `rem`, scale) | `slider` | Always give realistic `min`, `max`, `step`, and `unit`. Optional `tokens` for scale snapping. Supports `sides` for all-around spacing (`padding` / `margin`, 2-4 sides) AND corner-radius `sides` (4 corners + optional `corner-shape` `Smoothing` 0-100%). Keyboard arrows step by `1`, `Shift+Arrow` by `10`, `Option+Arrow` by fractions (`step < 1`). |
| Exact discrete count or unbounded number (columns, z-index) | `number` | Use when exact typing matters more than continuous scrubbing. |
| Color (`#hex`, `#RRGGBBAA`, `rgb`, `hsl`, `oklch`, CSS var) | `color` | Built-in color picker popover with WCAG AA/AAA contrast ratio + boundary curve + one-click autocorrect, HSB/Hex/RGB/HSL/CSS inputs, Hue + Opacity sliders, and eyedropper. Always pass project color variables in `tokens`. |
| Linear or radial multi-stop gradient | `gradient` | Linear/Radial selector, flip & 90deg rotate, draggable color stops, per-stop percentage/color list. |
| Multi-layer CSS `box-shadow` stack | `shadows` | Drop/Inner layers, `+` add, per-layer eye toggle, remove, X/Y/Blur/Spread sliders, and color picker. |
| CSS border / stroke (uniform or per-side) | `border` | Switches between uniform (`mode: "all"`) and per-side Top/Right/Bottom/Left (`mode: "sides"`), with Solid/Dashed/Dotted style and color. When bound to `property: "border"`, writes valid `border-width`, `border-style`, and `border-color` longhands automatically in `sides` mode. |
| Strict selection from named CSS design tokens | `token` | Inline collapsible categorized CSS variable picker showing swatches and resolved values. Binds as `var(--name)` when wired to `target` + a standard CSS `property`. |
| Coupled 2D X/Y pair (focal point, light position, offset) | `pad` | Value is `{ x, y }`. Set axis ranges with `{ min, max, step, unit, label }` or DialKit tuples `[value, min, max, step?]`. Hold `Shift` to lock an axis; double-click to reset. |
| Spring physics or cubic-bezier easing curve | `spring` (or `easing`) | Unified Time (`visualDuration`, `bounce`), Physics (`stiffness`, `damping`, `mass`), and Cubic (`mode: "cubic"`, `duration`, `curve: [x1, y1, x2, y2]`) editor (`type: "easing"` expands to Cubic mode). Outputs Motion-ready objects and binds CSS `linear(...)` / `cubic-bezier(...)`. |
| Short single-line text (heading, badge, label) | `text` | Two-column row, left-aligned. Never for a color, length, number, or boolean. |
| Multi-line copy (subhead, paragraph, body) | `textarea` | Renders stacked: label above growing field (up to 5 lines). Set `full: true` only when it sits alone directly under its own heading (for example `Content`). |
| Image / visual preset list with upload | `image` | Preset swatches plus built-in `+` file picker. |
| Timeline / animation scrub | `playback` | Play/pause toggle + scrub slider; `subscribe()` fires on every frame while playing. |
| Open another view | `action` with `layout: "navigation"` | Optional `thumb` shows a square preview. Use `{ src, crop: "auto" }` for artwork surrounded by empty space. Handle navigation in `onAction`. |
| One-shot dev action (Replay entrance, Seed data) | `action` | Wire `onAction: async (id) => ...`; returning a Promise shows a built-in spinner. |
| Optional feature that turns off completely | `switchgroup` | Switch in the heading shows/hides child rows and stores a boolean at `values[id]`. Never use purely to collapse rows. |
| Collapsible section of related rows | `group` | Max depth 2: top-level group -> chevron well -> rows. Never nest a well inside a well. |

## 4. Grouping and wells

- **Every control lives inside a named collapsible group (`groups: [...]`):** Never place bare ungrouped controls at the panel root (`top`, `controls`, or `rows`). Every section must have a clear title and collapsible chevron toggle (only built-in header/filter chrome sits outside a collapsible group).
- **Top-level group order:** For a single component or page-wide tokens, use canonical order: `Layout` (including sizing and `Radius`), `Spacing`, `Typography`, `Fill`, `Stroke`, `Effects`, `Motion`. Leave out empty groups; merge tiny single-control sections into a related group rather than leaving bare rows at the panel root. When a page has several distinct components/sections, [organizing.md](organizing.md) allows one top-level group per thing in page order.
- **Maximum depth = 2 (no well inside a well):** Top-level group -> chevron or switch well -> control rows. Never nest a well inside another well.
- **No single-row chevron well:** If a nested chevron well holds only 1 single-line control, remove the well wrapper and move the row up into its parent group. Merge a lone top-level row into a related collapsible group.
  - **Three allowed exceptions:**
    1. A **switch well** with one row (`Border` toggle + `Width`).
    2. A **sided slider** (`Padding` / `Margin` with `sides`, or `Radius` with individual corners and `Smoothing`).
    3. A **tall multi-option choice list** (`Hero`, `Ground`, `Card look`) so it collapses out of the way.
- **Switch well vs chevron well:**
  - Can the whole feature turn off completely? Use a **switch well** (`type: "switchgroup"`).
  - Is it only for collapsing/organizing? Use a **chevron well** (`type: "group"`, `open: false`). Never use a switch purely to show/hide rows.
- **Full-width choice inside a chevron well:** Pass `controls` as an array with `"id"` and `"name"` (omitting `"label"`) so the choice list spans the full panel width without repeating the well heading in the 72px label column:
  ```json
  { "type": "group", "label": "Tone", "open": false, "controls": [{ "id": "tone", "name": "Tone", "type": "choice", "value": "neutral", "options": [{ "label": "Neutral", "value": "neutral", "swatch": "#F6F5F2" }] }] }
  ```
- **Separate tools from copy:** In Typography or any mixed section, keep visual styling controls together (`Font`, `Size`, `Leading`, `Align`) and put copy fields (`Title`, `Subhead`) in their own **Content** chevron well.

## 5. Tokens, labels, and noise

- **Plain words only:** Label controls in the person's own words (`Corner radius`, not `borderRadius`). Aim for 1-2 short words that fit the 72px label column.
- **Drop repeated well names inside a well:** `Offset Y`, not `Shadow offset Y`; `Width`, not `Border width`.
- **No em dashes** in any label, option, tooltip, or UI copy.
- **No prose clutter or uneditable rows:** Omit `note`, `hint`, `readonly`, `follows`, and `expr` rows from normal panels unless specifically requested.
- **No `layout: "scroll"` on choice lists:** Collapse tall choice lists inside a chevron well instead of trapping an internal scroll window inside the scrolling panel.
- **No `0px` token snaps:** Never map a `0` value to an unrelated `:root` zero variable (like `--hero-offset: 0px`).
- **Every control has a `source` (`file:line`):** Always point to the real file and line where the default lives in code, and verify with `npx floatprompt check`.

## 6. Declaration skeleton & runtime wiring

- **Standalone `floatPrompt()` vs framework hooks:**
  - Standalone `floatPrompt("name", declaration)` calls (plain HTML or vanilla ESM) need `header: true`, `pick: true`, and `foot: { "count": 0 }` in the declaration to render a full floating panel.
  - Framework hooks (`useFloatPrompt` from `floatprompt/react`, `floatprompt/next`, `floatprompt/vue`, and `createFloatPrompt` from `floatprompt/svelte`, `floatprompt/solid`) automatically add `header: true`, `pick: true`, and `foot: { count: 0 }` whenever `header` is omitted and no `root` is passed, and cleanly replace any zero-config `<FloatPrompt />` shell on that page.
- **Canonical root shape:**
  ```json
  {
    "panel": "Landing page",
    "header": true,
    "pick": true,
    "groups": [
      {
        "label": "Effects",
        "open": false,
        "controls": {
          "shadow": {
            "type": "switchgroup",
            "label": "Shadow",
            "value": true,
            "source": "index.html:12",
            "controls": {
              "shadowBlur": { "type": "slider", "label": "Blur", "min": 0, "max": 64, "unit": "px", "target": ":root", "property": "--shadow-blur", "source": "index.html:14" }
            }
          }
        }
      }
    ],
    "foot": { "count": 0 }
  }
  ```
- **Flat `panel.values` keys:** Every control's live value lives on `panel.values[id]` as a flat key, whether inside `groups`, a chevron well, a `switchgroup` (whose own boolean lives at `panel.values[switchgroupId]`), or `slider.sides` (each side lives at `panel.values[sideId]`).
- **Live updates (`subscribe`):** `panel.subscribe(({ id, value }) => ...)` fires on every live change, including `playback` frames while Play is running.
- **Action buttons (`onAction`) & built-in Motion (`onMotion`):** Register `onAction: async (id) => { ... }` for `action` buttons (returning a Promise shows a built-in pending spinner), and optional `onMotion: ({ paused, speed }) => { ... }` to sync custom JS timer loops with the built-in `Motion` section.
- **Target/Pick auto-surfacing:** Set `target` on a top-level group (or `target` / CSS `--var` `property` on controls) so clicking that element in Target mode automatically surfaces its matching declared controls at the top of the picked-element panel.
