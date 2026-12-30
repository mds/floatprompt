# FloatPrompt Code Map

Auto-generated from top-of-file purpose comments across `src/` (excluding generated validators and synced `src/floatprompt.js`).
Do not edit by hand. Run `node scripts/code-map.mjs` to refresh, or `node scripts/code-map.mjs --check` to verify.
For pipeline flows and runtime invariants, read [ARCHITECTURE.md](ARCHITECTURE.md).

Total indexed source files: **105**

## Entries & Framework Adapters (12)

| File | LOC | Purpose |
| --- | ---: | --- |
| `src/index.ts` | 147 | floatprompt: starts the silent page client in dev, and lazy-loads the design tools on local dev pages. Production builds resolve to ./noop.js (0... |
| `src/next.ts` | 13 | floatprompt/next: the same React tools for the Next.js App and Pages Routers, behind a client boundary. |
| `src/noop.ts` | 28 | Production no-op for `floatprompt`: bundles zero client or panel code while preserving every exported type/symbol. |
| `src/react-noop.ts` | 21 | Production no-op for floatprompt/react and floatprompt/next. |
| `src/react.ts` | 293 | floatprompt/react: <FloatPrompt /> (zero-config page client + live design tools) and useFloatPrompt() for custom controls. Production builds... |
| `src/solid-noop.ts` | 14 | Production no-op for floatprompt/solid. |
| `src/solid.ts` | 28 | floatprompt/solid: createFloatPrompt() for Solid. Production builds resolve to ./solid-noop.js. Imports only the lightweight runtime (gate + code... |
| `src/svelte-noop.ts` | 12 | Production no-op for floatprompt/svelte. |
| `src/svelte.svelte.ts` | 24 | floatprompt/svelte: createFloatPrompt() for Svelte 5 ($state). Production builds resolve to ./svelte-noop.js. Imports only the lightweight runtime... |
| `src/vite.ts` | 168 | floatprompt/vite: Vite plugin that injects the silent page client in dev and lazy-loads the live design tools on local dev pages (on by default;... |
| `src/vue-noop.ts` | 14 | Production no-op for floatprompt/vue. |
| `src/vue.ts` | 30 | floatprompt/vue: useFloatPrompt() composable for Vue 3. Production builds resolve to ./vue-noop.js. Imports only the lightweight runtime (gate +... |

## CLI (3)

| File | LOC | Purpose |
| --- | ---: | --- |
| `src/cli/index.ts` | 356 | Unified `floatprompt` CLI: floatprompt init [-y] [--dry-run] [--dir <path>] [--no-install] floatprompt remove [-y] [--dry-run] [--dir <path>]... |
| `src/cli/init.ts` | 841 | `npx floatprompt init [-y] [--dry-run] [--dir <path>] [--no-install]` `npx floatprompt remove [-y] [--dry-run] [--dir <path>] [--no-uninstall]`... |
| `src/cli/skills.ts` | 119 | Install the project UI skill, migrate stock panel skills, and keep local edits on refresh or removal. |

## Panel Core, Schema & State (41)

| File | LOC | Purpose |
| --- | ---: | --- |
| `src/panel/auto.ts` | 151 | floatprompt/auto: FloatPrompt for a dev page. floatPrompt() draws on local dev addresses in the top frame unless hidden for this site... |
| `src/panel/bind.ts` | 750 | Values that drive the page: a value binds to a CSS property on an element with `target` and `property`, or to a CSS custom property. A bound value... |
| `src/panel/choose-control.ts` | 794 | chooseControl: maps any value and hints to the right FloatPrompt control declaration, including short forms. Pick the control from what the value... |
| `src/panel/cli.ts` | 925 | The `floatprompt` command (plain Node, no network, so an agent runs a rule instead of remembering it). bin/floatprompt.mjs runs main() from the... |
| `src/panel/code-values.ts` | 141 | A declaration's code values, with nothing drawn and nothing else imported: what a panel that doesn't draw (no `?float`, or a production build)... |
| `src/panel/css-shorthands.ts` | 97 | Which CSS properties set which: one shared table for the token probe, the rule finder and the source lookup. |
| `src/panel/declare-from.ts` | 1360 | declareFrom(element): builds a panel declaration for a picked element from its computed styles, grouped like a design inspector (Content, Layout,... |
| `src/panel/floatdata.ts` | 271 | FloatData: the structured record FloatPrompt writes for coding agents and captures, the FloatDefault record saved by Set as default, and the... |
| `src/panel/floatprompt.ts` | 405 | FloatPrompt page-client bridge: a panel with a header acts as FloatPrompt's corner ghost, taking over the page client's indicator and reflecting... |
| `src/panel/gate.ts` | 298 | On-and-off gating for FloatPrompt design tools (DialKit model): - On by default in development on local addresses (localhost, 0.0.0.0, 127.x.x.x,... |
| `src/panel/global.ts` | 6 | Browser IIFE entry (dist/floatprompt.global.js): exposes the full engine on window.FloatPrompt with floatPrompt() enabled by default on local... |
| `src/panel/heal.ts` | 825 | Runtime auto-healing for declarations: keeps FloatPrompt resilient without giving up its opinionated control rules. Common authoring slips (3+... |
| `src/panel/host.ts` | 592 | Automatic multi-panel aggregation: when multiple floating panels mount on the same page without an explicit `root` (or `standalone: true`), they... |
| `src/panel/increments.ts` | 129 | Increments: the step spacing moves by, locked at 4px by default unless unlocked. Panel state kept per origin, never a FloatValue: a slider's drag,... |
| `src/panel/index.ts` | 2634 | FloatPrompt panel engine: accepts a declaration, renders UI SDK controls backed by a unified page ledger, and returns a live controller. Also... |
| `src/panel/inert.ts` | 59 | A panel that draws nothing: what floatPrompt() returns without `?float` (gate.ts) and in a production build (production.ts). It touches no page... |
| `src/panel/ledger.ts` | 1732 | One unified page ledger for FloatPrompt: holds the declared panel's values and every picked element's values together, backed by one layered... |
| `src/panel/lengths.ts` | 27 | Lengths as FloatPrompt reads them, in one place (handling uppercase units like `16PX` and scientific notation like `1e1px` consistently across... |
| `src/panel/pad.ts` | 90 | Pure 2D Pad value & axis helpers (zero DOM / UI SDK imports so production.ts stays tiny). |
| `src/panel/patterns.ts` | 548 | Canonical FloatPrompt UI component routing and section blueprints: one source of truth for deterministic component selection, CLI section/catalog... |
| `src/panel/persist.ts` | 91 | Persistence across page reloads: stores FloatValues and Set as default records per page in localStorage. Only values are stored here; panel layout... |
| `src/panel/production.ts` | 35 | FloatPrompt production entrypoint ("production" export condition of floatprompt/auto): draws nothing and bundles zero UI code. floatPrompt()... |
| `src/panel/related.ts` | 451 | Matches declared controls that affect a picked element: 1. Controls whose CSS custom property (`property: "--foo"`) is referenced by rules or... |
| `src/panel/report.ts` | 204 | The record in plain words for an agent (`floatprompt read`): what was set as default, what's still an experiment, and for each, where it lives and... |
| `src/panel/runtime.ts` | 235 | Lightweight shared runtime for entry points and framework adapters: gate checks, visibility state, code values, inert controller, and spring math.... |
| `src/panel/session.ts` | 384 | One panel's FloatData session on the page: binds values to the DOM, persists across reloads, maintains the inert state node, records Set as... |
| `src/panel/settings.ts` | 313 | Panel tool settings kept per origin, never FloatValues: Targeting overlays (grips, padding/margin, element tag, selection outline) and the page... |
| `src/panel/snaps.ts` | 12 | The project's values a control settles on (types.ts, Snap): a length's steps and tokens, a color's palette tokens. |
| `src/panel/spring.ts` | 293 | Pure spring & cubic-bezier easing helpers: zero DOM or UI SDK imports so production.ts stays tiny. Supports Motion/DialKit Time springs ({ type:... |
| `src/panel/store.ts` | 254 | Value store: holds every FloatValue for a panel in canonical FloatData shape. Framework-free EventTarget subclass so plain pages, adapters, and... |
| `src/panel/token-format.ts` | 123 | A token's own form, kept when FloatPrompt writes it back (preserving oklch gamut/precision and shadcn bare HSL channel tokens like `222 47% 11%`... |
| `src/panel/token-policy.ts` | 85 | Token policy: resolves which page CSS custom properties back a computed value and how a control binds or snaps to them. declareFrom lays controls... |
| `src/panel/token-probe.ts` | 782 | Resolves which page CSS custom properties feed a computed property by asking the browser directly rather than re-implementing CSS resolution. One... |
| `src/panel/types.ts` | 601 | The declaration's types, written by hand to match declaration.schema.json. The schema is the contract; the schema tests check that what... |
| `src/panel/utility-class.ts` | 108 | The utility class to change on an element when its value came from one (Tailwind's `.p-4`), for the agent to change the className in source rather... |
| `src/panel/validate.ts` | 46 | Checks a declaration against declaration.schema.json before anything draws, and says what's wrong in plain words. The validator is compiled from... |
| `src/panel/vendor/ghost-live.js` | 61 | Vendored animated FloatPrompt ghost mark. Wrapped as a scoped function by scripts/build.mjs (?scoped import) and driven through... |
| `src/panel/vendor/scoped.d.ts` | 20 | A script imported with ?scoped (scripts/scoped.mjs): its text wrapped in one function that takes the page globals it reads, so FloatPrompt runs it... |
| `src/panel/versions.ts` | 187 | Built-in panel Versions (named value snapshots persisted per panel per page in localStorage). Version 1 (and any declared presets) stay locked as... |
| `src/panel/watch.ts` | 244 | Page observer under an open panel: one MutationObserver scoped strictly to mutations that can move a bound value. - Elements: nodes added anywhere... |
| `src/panel/zero-config.ts` | 82 | Zero-config panel boot on local dev pages: opens FloatPrompt with Target, Comments, Grid/Rulers, Motion, and Copy even when a page declares zero... |

## Panel Overlays, Picking & Comments (7)

| File | LOC | Purpose |
| --- | ---: | --- |
| `src/panel/comment-anchors.ts` | 202 | Anchoring, persistence, and DOM re-attachment for page comments (selectors, text quotes, and area boxes). |
| `src/panel/comment-data.ts` | 86 | Schema types, validation, and copy formatting for page review comments (floatprompt-review/1). |
| `src/panel/comments.ts` | 1194 | Interactive Comment mode overlay: pin placement, text/area dragging, popovers, and SPA route sync. |
| `src/panel/grid.ts` | 1055 | Page layout guide overlay (top-level Grid section): draws a uniform viewport pixel grid ("grid"), Figma-style vertical column bands ("columns"),... |
| `src/panel/grips.ts` | 663 | On-page spacing grips for padding, margin, and flex/grid gaps. With Target on, hovering an element shows its padding and margin as interactive... |
| `src/panel/motion.ts` | 452 | Non-invasive page motion detection and playback control. Watches CSS @keyframes animations, WAAPI el.animate(), playing <video> elements, and... |
| `src/panel/pick.ts` | 638 | Element picking overlay on the page: while picking, the element under the pointer gets an aria-hidden overlay box marked data-floatprompt-overlay... |

## Panel Render & Bindings (23)

| File | LOC | Purpose |
| --- | ---: | --- |
| `src/panel/render/bands.ts` | 87 | Spacing as state: the renderer stamps each section's state, and a handful of CSS rules map each state to its spacing so no rule guesses structure... |
| `src/panel/render/bind-comments.ts` | 161 | Panel-side Comments collapsible list markup and event bindings (eye toggle, clear, copy, row focus). |
| `src/panel/render/bind-foot.ts` | 288 | Foot wiring: Values count, fold persistence, Copy, Reset, Set as default, Undo, and notices. |
| `src/panel/render/bind-groups.ts` | 291 | Groups, long-list sizer, playback, slider typing, and label column sizing. |
| `src/panel/render/bind-launcher.ts` | 449 | Header status, Get the app, Appearance theme, and launcher wiring. |
| `src/panel/render/bind-picking.ts` | 299 | Edit / Pick mode, waiting state, Spacing mode, Units/Increments, Edit all instances, and spacing band lighting. |
| `src/panel/render/bind-settings.ts` | 805 | Built-in Settings wiring: Snapping (lock, step, scope), Targeting (grips, padding, margin, element tag, outline), and page Grid overlay (regular... |
| `src/panel/render/bind-versions.ts` | 269 | Built-in collapsible Versions section: Heading "Versions" with + icon beside the chevron, borderless version list (active row filled, zero hover... |
| `src/panel/render/color-picker.ts` | 1155 | Color picker popover: WCAG contrast header with auto-fix + boundary curve canvas, 2D HSB area, existing eyedropper beside stacked Hue & Opacity... |
| `src/panel/render/controls.ts` | 738 | Each control's markup: UI SDK's parts, named, with FloatPrompt's own classes and state attributes for the stylesheet. Composable markup helpers... |
| `src/panel/render/ghost.ts` | 203 | The real ghost: FloatPrompt's own moving ghost (src/vendor/ghost-live.js, from FloatPrompt's brand assets), drawn into every [data-ghost-live]... |
| `src/panel/render/header.ts` | 644 | The header and the foot: the panel's first and last bands. |
| `src/panel/render/html.ts` | 20 | Markup helpers. Every string from a declaration is page content: escaped before it reaches the markup, never run. |
| `src/panel/render/icons.ts` | 431 | Every icon the panel draws. Icons are drawn, never typed: Lucide's own drawings at the sizes the component files name, and FloatPrompt's small... |
| `src/panel/render/launcher.ts` | 285 | The floating launcher: hosts a panel with a header as FloatPrompt's corner ghost using UI SDK's popover: floatprompt-move... |
| `src/panel/render/model.ts` | 218 | The declaration, made ready to draw: short forms expanded, every value control given its id and label, and the panel's sections listed in the... |
| `src/panel/render/pad.ts` | 213 | Interactive 2D Slider Pad wiring. |
| `src/panel/render/panel.ts` | 2222 | renderPanel: a declaration goes in, UI SDK parts come out, and every value goes into one store. State moves one way: a UI SDK change event carries... |
| `src/panel/render/registry.ts` | 614 | Control Registry: one descriptor per value control type holding its FloatValue type, storage validity check (`fits`), read fallback, DOM event... |
| `src/panel/render/rich-controls.ts` | 1227 | Four rich design-tool controls composed 100% from FloatPrompt UI SDK parts (floatprompt-*): 1. Figma-style Gradient editor (Linear / Radial... |
| `src/panel/render/room.ts` | 28 | Expands a slider's range dynamically when a value is set past its bounds (via spacing grip, typed number, or undo). UI SDK's slider clamps to its... |
| `src/panel/render/spring.ts` | 537 | Interactive Spring & Cubic-Bezier Curve Control wiring. Supports Time mode (visualDuration, bounce), Physics mode (stiffness, damping, mass), and... |
| `src/panel/render/typing.ts` | 293 | Double-click a slider's readout to type an exact value; a drag on the readout still scrubs the slider so full sliders stay draggable from their... |

## Panel Primitives (12)

| File | LOC | Purpose |
| --- | ---: | --- |
| `src/panel/primitives/control-row.ts` | 34 | Canonical 2-column 108px spine control row primitive. |
| `src/panel/primitives/coordinate-pair.ts` | 111 | Shared labeled X/Y fields for pads, curve handles and shadow offsets. |
| `src/panel/primitives/disclosure.ts` | 67 | Reusable disclosure row header markup and chevron openchange binding. |
| `src/panel/primitives/icon-action.ts` | 51 | Reusable 24px icon action button / toggle primitive for Rail 1/2/3 actions with built-in tooltip. |
| `src/panel/primitives/index.ts` | 14 | Internal FloatPrompt UI primitives: reusable builders and binders backed 100% by @ui-sdk floatprompt-* parts. |
| `src/panel/primitives/option-list.ts` | 59 | Reusable option row and option list primitives for choice lists, Design Tokens, and Color Picker Tokens tab. |
| `src/panel/primitives/scrub-slider.ts` | 174 | Reusable scrub slider primitive combining <floatprompt-slider> markup with bindTyping double-click type-in. |
| `src/panel/primitives/segmented.ts` | 59 | Reusable segmented control primitive + hidden-mount / popover-open indicator sync. |
| `src/panel/primitives/swatch.ts` | 92 | Color swatch primitive: rounded-square for raw colors, circular for design tokens, with WCAG-adaptive inner edges. |
| `src/panel/primitives/thumbnail.ts` | 100 | Shared square previews for navigation actions and choices. Only the preview's CSS crop changes. |
| `src/panel/primitives/token-pill.ts` | 22 | Bound design token stadium pill primitive: compact pill with optional 8x8 circular color swatch. |
| `src/panel/primitives/tooltip.ts` | 23 | Reusable tooltip primitive wrapping any trigger element in FloatPrompt's UI SDK tooltip parts. |

## Panel UI SDK Parts (4)

| File | LOC | Purpose |
| --- | ---: | --- |
| `src/panel/parts/move.ts` | 1807 | floatprompt-move: moving, resizing, throwing, and docking the floating launcher. UI SDK's createMove places keyed objects inside fixed `bounds`,... |
| `src/panel/parts/page-room.ts` | 558 | Room for a docked panel and Grid rulers: the page's <html> is padded by the docked panel's width and (when Rulers are on) the top/left ruler size,... |
| `src/panel/parts/sizer.ts` | 150 | floatprompt-sizer: the edge under a long list that sets the list's height (choice.md, "Long lists: compact rows"). UI SDK ships no part that grows... |
| `src/panel/parts/ui.ts` | 787 | FloatPrompt's prefixed UI SDK custom elements (`floatprompt-*`): Registers every UI SDK primitive FloatPrompt uses under `floatprompt-*` tags via... |

## Panel Styles (3)

| File | LOC | Purpose |
| --- | ---: | --- |
| `src/panel/styles/adopt.ts` | 60 | FloatPrompt's stylesheet on the page: tokens plus ordered CSS layers as one constructed stylesheet, appended to the document's adopted sheets... |
| `src/panel/styles/layers.mjs` | 13 | Single source of truth for FloatPrompt's ordered CSS layers. Used by scripts/build.mjs to concatenate dist/floatprompt.css; mirrored in adopt.ts... |
| `src/panel/styles/raw.d.ts` | 6 | A stylesheet imported as its text (the build's ?raw loader, and Vite's in the tests). |
