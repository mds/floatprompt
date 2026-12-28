# FloatPrompt Architecture

A 2-minute orientation to how `floatprompt` works from package import to live DOM editing, Copy output, and verification.
For a complete index of all source files and their responsibilities, see [CODE-MAP.md](CODE-MAP.md).

## 1. Entry Points, Lazy Panel Loading & Production Stripping

- **Production builds** use the `production` export condition for the root, framework, `/auto` and `/panel` entries. These modules return code values and omit the editor and page client. The `/vite` plugin runs only in development by default. Custom bundlers need the production condition, and plain HTML builds must leave out the development scripts.
- **Lazy dev boot flow:**
  1. Entry modules (`dist/index.js`, `dist/react.js`, `dist/next.js`, `dist/vue.js`, `dist/svelte.svelte.js`, `dist/solid.js`) statically import only the lightweight `dist/runtime.js` (`src/panel/runtime.ts`: environment/host gate, visibility toggle, code-value extraction, and spring helpers). Neither `dist/auto.js` nor `dist/panel.js` is statically imported by any entry module.
  2. In development, `src/index.ts`, `src/react.ts`, `src/next.ts`, and `src/vite.ts` load the local page bridge (`src/floatprompt.js`, which talks only to `127.0.0.1` for the FloatPrompt Mac app) and install the `Cmd+Shift+F` / `Ctrl+Shift+F` visibility shortcut; the Vue, Svelte, and Solid adapters (`src/vue.ts`, `src/svelte.svelte.ts`, `src/solid.ts`) also install `Cmd+Shift+F` / `Ctrl+Shift+F` via `mountLazyAdapter`.
  3. `src/panel/gate.ts` fails closed in production or unknown environments. In development, it opens by default on local dev addresses (`localhost`, `0.0.0.0`, `127.x.x.x`, `[::1]`, `*.localhost`) in the top frame (`anyHost: false` and `inFrame: false` by default). Hide and show state is stored per site in `localStorage` via `Cmd+Shift+F` / `Ctrl+Shift+F`, or once-per-load `?float=hide` / `?float` URL params (never mutating location or history).
  4. Only when the gate is open do the entries dynamically import `dist/zero-config.js` (for `<FloatPrompt />` / root `import "floatprompt"`) or `dist/auto.js` -> `dist/panel.js` (for custom `useFloatPrompt()` / `floatPrompt()` declarations).
  5. If the app mounts an explicit `useFloatPrompt()` / `floatPrompt()` declaration, `src/panel/index.ts` tears down any auto-mounted zero-config panel (`globalThis.__floatpromptAutoPanel`) so only one floating host exists.
- **Framework adapters:** `src/react.ts`, `src/next.ts`, `src/vue.ts`, `src/svelte.svelte.ts`, and `src/solid.ts` return synchronous code values from `dist/runtime.js` during SSR or while hidden, and share the Vite plugin’s editor when available. Otherwise they load `dist/auto.js` when the gate is open. The adapters default floating panels to `header: true, pick: true, foot: { count: 0 }`.

## 2. Declaration -> Schema -> Render -> UI SDK Lifecycle

1. **Short-form expansion & validation:** `floatPrompt()` expands DialKit-style shorthands (`src/panel/choose-control.ts`), checks against the compiled standalone validator (`src/panel/generated/declaration-validator.js`, generated from `src/panel/declaration.schema.json`), and auto-heals common authoring slips (`src/panel/heal.ts`) unless `strict: true`.
2. **Unified ledger & shared host:** `src/panel/ledger.ts` owns all declared and picked-element values, history/undo, reset, and version snapshots. Multiple floating panels without an explicit `root` aggregate automatically into one `SharedHost` (`src/panel/host.ts`).
3. **Composable markup & custom elements:** `src/panel/render/panel.ts`, `controls.ts`, `rich-controls.ts`, and `header.ts` compose HTML from `src/panel/primitives/` (`control-row.ts`, `scrub-slider.ts`, `segmented.ts`, `option-list.ts`, `swatch.ts`, `disclosure.ts`, `tooltip.ts`). Custom elements `<floatprompt-*>` are registered once in `src/panel/parts/ui.ts` on top of `@ui-sdk/core` and `@ui-sdk/web`.
4. **Scoped styles:** `src/panel/styles/adopt.ts` concatenates `tokens/dist/tokens.css` plus the 7 ordered CSS layers (`00-derived.css` through `06-overlays.css`) into one `CSSStyleSheet` adopted onto the document or ShadowRoot (with a `<style>` fallback when `adoptedStyleSheets` is unavailable).

## 3. Live Page Editing -> `FloatData` -> Copy & CLI

- **Writing to the page (`src/panel/bind.ts`):** `PageWriter` applies inline styles, CSS variables (`token`), `corner-shape`, `border` side longhands (`src/panel/css-shorthands.ts`), and `wordsOnly` text edits while preserving existing `var()` tokens and original style ordering on reset/compare.
- **Structured export (`src/panel/floatdata.ts`, `src/panel/report.ts`):** `FloatData` captures every changed control (plus picked-element selectors, React/framework fiber hints, and review comments from `src/panel/comment-data.ts`) for the Copy button (`src/panel/render/bind-foot.ts`) and for `npx floatprompt read`.
- **CLI (`src/cli/index.ts`, `src/cli/init.ts`, `src/cli/skills.ts`, `src/panel/cli.ts`):** Handles `init` (scaffolds framework adapter, `AGENTS.md` brief, and `floatprompt-ui` skill), `remove` (undoes `init`), `check` (scans build output for leaked client/panel bundles or validates a declaration JSON), `choose`, and `read`.
- **Skill upgrades.** The CLI stores a content hash in each installed `floatprompt-ui/.floatprompt-sha256`. It refreshes or removes unchanged copies and leaves local edits alone. For legacy `floatprompt-panel` folders without a marker, only known stock copies qualify for migration. Both package export paths resolve to the same skill.

## 4. Overlays, Picking, Comments & Host-Page Isolation

- **Picked elements (`src/panel/pick.ts`, `src/panel/declare-from.ts`):** Hovering and clicking (mouse or touch) pierces open Shadow DOM roots, reads computed styles and CSS custom properties (`src/panel/token-probe.ts`, `src/panel/rule-find.ts`), and synthesizes a live declaration for the picked node.
- **Overlays:** Spacing grips (`src/panel/grips.ts`), grid/X-Ray (`src/panel/grid.ts`), rulers and guides (`src/panel/grid.ts`), motion playback (`src/panel/motion.ts`), and page comments (`src/panel/comments.ts`, `src/panel/comment-anchors.ts`) all stamp `data-floatprompt` so picking and host freeze rules ignore them.
- **Launcher & docking (`src/panel/parts/move.ts`):** Handles dragging, corner settling, mobile viewport clamping, and left/right docking. Docking always narrows the page: `page-room.ts` pads `<html>` by the panel's width from its own stylesheet, never the page's inline styles, and removes it when the panel floats or closes. In windows under 520px the panel covers the page. Elements fixed to the window don't move by themselves; they can read `--fp-dock-left` and `--fp-dock-right`. The vertical ruler clears the left dock while the grid and guides stay in viewport coordinates.

## 5. Critical Runtime Invariants (Do Not Break)

These non-obvious constraints protect against regressions caught in audits and browser tests:

- **Mount floating UI on `document.documentElement`, not `document.body`:** Radix/shadcn dialogs set `body { pointer-events: none !important }` and `inert` on `body` children, and host pages apply `transform`/`zoom` to `body`. Overlays and the floating launcher live on `documentElement` with `pointer-events: auto !important` and `focusin` guards.
- **Keep `src/panel/css-shorthands.ts` and `src/panel/pad.ts` zero-dependency:** `dist/noop.js`, `dist/production.js`, and `dist/runtime.js` stay lightweight and neutral-safe. Importing UI SDK or `lucide` icons into `floatdata.ts`, `code-values.ts`, `gate.ts`, or `pad.ts` breaks the neutral build and bloats production no-ops.
- **Keep `dist/floatprompt.css` on `minifyWhitespace: true` (never `minify: true`):** Full CSS minification rewrites `--fp-copied-time: 1600ms` to `1.6s`, breaking `parseFloat()` timing reads.
- **Call `applyPauseToCurrent()` before `ensureFreezeStyle()` in `src/panel/motion.ts`:** Injecting `animation-play-state: paused !important` first makes `savedAnims` see already-paused animations and refuse to resume on Play.
- **Keep `globalThis` `Symbol.for` / `__floatprompt*` WeakMaps:** Vite HMR, zero-config handoff, and duplicate chunk evaluations rely on shared `globalThis` WeakMaps (`hosts`, `hubs`, `adopted`, `reviews`, `historyHooks`) so one document never spawns duplicate hosts or stylesheets.
- **Never hand-edit generated or synced files (`src/floatprompt.js`, `src/panel/generated/`, `src/panel/vendor/`, `docs/CODE-MAP.md`):** `src/floatprompt.js` is synced from the Mac app's bridge build via `npm run sync-client`, `src/panel/generated/declaration-validator.js` is regenerated by `scripts/build-validator.mjs` during `npm run build`, and `docs/CODE-MAP.md` is regenerated by `npm run docs:map`.
- **Keep `motionOf()` cached in `WeakMap` (`src/panel/grips.ts`):** Hovering spacing grips requires measured `data-grow` before `pointerdown`, so `motionOf()` runs once per `(element, band)` and resets on `remeasure()`.

## 6. Build & Verification Pipeline

- `npm run build` runs `tokens/build.mjs` (DTCG tokens -> CSS/JSON), `scripts/build-validator.mjs` (standalone pure-ESM AJV validator), `scripts/build.mjs` (esbuild bundles + Svelte 5 unbundled `.svelte.js` + CSS + `.d.ts` via `scripts/emit-types.mjs`).
- `npm run lint` runs Stylelint, `scripts/check-markup.mjs`, `scripts/code-map.mjs --check`, and `tsc --noEmit`.
- `npm run check` runs `build`, `lint`, `test:package`, `test:unit` (including `test/skill-parity.test.ts`), and `check:tarball`.
