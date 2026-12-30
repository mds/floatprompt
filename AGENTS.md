# FloatPrompt (`floatprompt` repo)

This repository is the open-source MIT source of truth for the `floatprompt` npm package (the live visual design tools and dev-page bridge for local development pages).

## Required for every FloatPrompt UI change

1. Identify the existing pattern in the [gallery](playground/gallery.html) and trace it to the [UI skill](skills/floatprompt-ui/SKILL.md), [renderer](src/panel/render/) or [primitive](src/panel/primitives/). This includes demos, examples and prototypes.
2. Reuse that implementation. Configure the declaration and wire the value. Never build a lookalike, override control internals with local CSS or JS, hide the readout with local styles, replace the grip or intercept standard input behavior. A stepped slider uses `min`, `max` and `step` with the standard `slider`. For a visual scale use `startIcon` and `endIcon` with `showValue: false` as in the gallery’s Thumbnail size slider.
3. If no pattern fits, identify what is missing. An explicitly requested new pattern belongs in the shared library with a gallery example and tests. Never fork a primitive in one consumer.
4. Verify the rendered result against the reference, including hover, focus, dragging, keyboard and exact entry where applicable. Report which primitive you reused.

## Shift left: structural fixes, never one-offs

Push invariants down from prose into runtime, tokens, CSS, schema, and `npx floatprompt check --fix` so broken states become structurally impossible rather than relying on agents or consumers to remember extra instructions.

1. **Fix the class of bug, not one page.** When an issue appears on a demo, exploration, or consumer site, ask what whole class of pages or declarations can trigger it and fix the shared mechanism in `floatprompt` once (for example: framing all non-backdrop `position: fixed` and `sticky` chrome in `page-room.ts`, making `.floatprompt-end` non-wrapping in `04-primitives.css`, auto-widening overflowing solo choices in `controls.ts`, or supporting `inset` shadows in `tokens/build.mjs`). Never ship a one-off CSS tweak in one consumer page when the package itself should handle it.
2. **Prefer runtime enforcement over prose rules.** If the runtime can guarantee a layout, token, or rendering invariant deterministically without guessing user intent, enforce it in code. Reserve `SKILL.md` and `rules.md` for genuine judgment calls, and pair any author-supplied requirement (like `swatch` on keyword-valued backdrop presets) with a `checkRules` linter check in `src/panel/cli.ts`.
3. **Lock it in with a regression test.** Every structural fix gets a unit or Playwright test covering the failure mode and its edge cases so the bug class stays closed.

Start here when orienting to the codebase:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): 2-minute overview of entry points, lazy panel loading, core flows, and critical runtime invariants.
- [docs/CODE-MAP.md](docs/CODE-MAP.md): auto-generated index of every source file in `src/` and what it owns.
- [CONTRIBUTING.md](CONTRIBUTING.md): contribution scope, generated-file rules, and PR expectations.

## Repository layout and boundaries

- `docs/` holds only [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/CODE-MAP.md](docs/CODE-MAP.md) (`npm run lint:docs` enforces this automatically).
- `explorations/` is gitignored and never committed.
- Never hand-edit generated or synced files: `src/floatprompt.js`, `src/panel/generated/`, `src/panel/vendor/`, and `docs/CODE-MAP.md`.

## Naming and copy rules

- Both products share the **FloatPrompt** name: the open-source `floatprompt` npm package (this repo) and the **FloatPrompt Mac app** (`https://floatprompt.com`).
- Install and code names: `floatprompt`, `npx floatprompt`, `<FloatPrompt />`, `useFloatPrompt`, `?float=hide`, `?float`.
- The ghost is FloatPrompt's logo, with no name of its own.
- Always refer to the products as "the `floatprompt` package" and "the FloatPrompt Mac app". Never claim the Mac app is open source (only the npm package and panel are open source).
- Never mention Figma in package copy, README, or consumer skill docs.
- Consumer skill name: `floatprompt-ui` (`skills/floatprompt-ui/SKILL.md`). The Mac app skill is `floatprompt-mac`.
- Never use em dashes in UI copy, labels, comments, or docs.

## Architecture (edit in this order)

1. **Design tokens:** `tokens/tokens.json` (3-tier DTCG source) compiles via `npm run build:tokens` (`tokens/build.mjs`) into `tokens/dist/tokens.css` and `tokens/dist/tokens.json`. Never hardcode hex colors, spacing, radii, or shadows in panel CSS; Stylelint enforces `var(--fp-*)` tokens.
2. **Layered stylesheet:** `src/panel/styles/` has 7 ordered partials concatenated by `scripts/build.mjs`:
   - `00-derived.css` (computed vars and layout spine)
   - `01-reset.css` (scoped reset under `[data-floatprompt]`)
   - `02-surfaces.css` (panel shell, popover, dock, shadows)
   - `03-layout.css` (2-column `108px` / `120px` spine, bands, headers, footbar, sidesets)
   - `04-primitives.css` (labels, fields, sliders, switches, tabs, option lists, swatches, token pills, inputs)
   - `05-controls.css` (rich controls: color picker, gradient, shadows, border, spring, playback, settings)
   - `06-overlays.css` (pick outlines, spacing grips, grid, rulers, guides, comments)
3. **UI SDK custom elements and universal lifecycles:** `src/panel/parts/ui.ts` registers every `<floatprompt-*>` custom element backed by `@ui-sdk/core` and `@ui-sdk/web`. Universal behaviors belong here, never copy-pasted per control:
   - Every non-scrubber `<floatprompt-slider>` automatically gets thumb-over-digits dimming (`data-floatprompt-under`), `Shift`/`Option` keyboard stepping, 1000ms hover dwell before switching cursor to `text`, and double-click type-in wrapped in `<floatprompt-input>` (`src/panel/render/typing.ts`).
   - Every `<floatprompt-segmented-control>` auto-syncs its active indicator on resize (`ResizeObserver`).
   - Every `<floatprompt-collapsible>` auto-syncs its chevron path (unless `data-fp-animated-chev` is stamped).
4. **Composable primitives (`src/panel/primitives/index.ts`):** Always compose control markup from these helpers instead of writing raw HTML strings (`scripts/check-markup.mjs` blocks raw slider, tooltip, segmented-control, and swatch markup outside `src/panel/primitives/` and `src/panel/parts/ui.ts`):
   - `coordinatePairMarkup` and `bindCoordinateInput` in `coordinate-pair.ts` provide equal-width, labeled X/Y fields with scrubbing and text entry.
   - `controlRowMarkup` (`control-row.ts`): canonical 2-column row on the `108px` spine.
   - `disclosureRowMarkup`, `bindDisclosureChevron` (`disclosure.ts`): collapsible group/sub-group headers and chevron sync.
   - `actionButtonMarkup`, `iconActionMarkup` (`icon-action.ts`) provide full-width buttons, navigation rows, and compact icon buttons and toggles with tooltips.
   - `optionListMarkup`, `optionRowMarkup` (`option-list.ts`): radio/token/choice lists with optional swatches, icons, and thumbnails.
   - `sliderMarkup`, `inlineSliderRowMarkup`, `bindScrubSlider`, `bindSliderThumbUnder` (`scrub-slider.ts`): scrub sliders and thumb-over-digits dimming.
   - `segmentedMarkup`, `segmentedItemMarkup`, `syncSegmentedIndicator` (`segmented.ts`): icon and text segmented controls.
   - `swatchMarkup`, `swatchEdge` (`swatch.ts`): `square` (`12px`, `3px` radius) for raw colors; `circle` (`border-radius: var(--fp-round)`) for bound design tokens.
   - `thumbnailMarkup` and `bindThumbnail` (`thumbnail.ts`) frame image and color previews for navigation and choice rows.
   - `tokenPillMarkup` (`token-pill.ts`): bound design token pills.
   - `tip` (`tooltip.ts`): UI SDK tooltip wrapper.
5. **Render and live page binding:** `src/panel/render/` (`controls.ts`, `rich-controls.ts`, `header.ts`, `panel.ts`, `icons.ts`), `src/panel/declare-from.ts` (DOM -> panel declaration), `src/panel/bind.ts` (`PageWriter`, `corner-shape`, unclamped `width`), `src/panel/pick.ts` (`likeSelector`), `src/panel/settings.ts`.
6. **Local page bridge (`src/floatprompt.js`):** Generated from the Mac app's local bridge build and synced via `npm run sync-client`. Never hand-edit `src/floatprompt.js`.

## Visual grammar

- **Shape rule:** Circular swatches = bound design tokens (`Design Tokens`, Color Picker `Tokens` tab). Rounded squares (`12px`, `3px` radius) = raw colors (`Fill`, `Border`, `Gradient`, `Shadows`, `Swatches`).
- **Icons:** Use real Lucide icons (`src/panel/render/icons.ts`, `12px` stroke `2` for tab/inline icons, `14px` stroke `1.75` for header/footer/action icons) or minimal 2-3 stroke geometric marks matching `Sides`.
- **Single-pane specimen wall:** `playground/gallery.html` mounts every control and state (tested by `test/browser/gallery-contracts.spec.ts`). Add any new control or state there and inspect Light and Dark at Small / Medium / Large. See [playground/README.md](playground/README.md).

## Checklist for adding or changing a control

1. Update `src/panel/types.ts` and `src/panel/declaration.schema.json` (build regenerates `src/panel/generated/declaration-validator.js`).
2. Compose markup from `src/panel/primitives/` and style with `--fp-*` tokens in `src/panel/styles/`.
3. Wire live DOM binding in `src/panel/bind.ts` and picked-element detection in `src/panel/declare-from.ts` if applicable.
4. Add a specimen to `playground/gallery.html` and behavioral assertions to `test/browser/gallery-contracts.spec.ts`.
5. Update `skills/floatprompt-ui/` if the consumer declaration API or built-in behavior changed (`test/skill-parity.test.ts` enforces schema, adapter, icon, primitive, and naming parity automatically).

## Documentation and comment rules

- Every file in `src/` (except generated validators and synced `src/floatprompt.js`) must open with a concise top-of-file comment explaining what it owns.
- Every exported runtime function or class in published entrypoints (`src/index.ts`, framework adapters, `src/panel/index.ts`, `src/panel/auto.ts`) must have a JSDoc comment.
- Comment **why, not what**: every `@ts-ignore`/`@ts-expect-error`, `globalThis` write, `history.pushState`/`replaceState` patch, `execCommand` fallback, and inline `!important` override must include a brief comment explaining the invariant or browser constraint. Do not add filler comments on obvious internal helpers.
- When adding, removing, or renaming files under `src/` (or updating a file's opening comment), run `npm run docs:map` to refresh `docs/CODE-MAP.md`. `npm run lint` and `.githooks/pre-commit` run `node scripts/code-map.mjs --check` to enforce these rules automatically.

## Verification commands

- `npm run check`: runs `build`, `lint:css` (Stylelint), `lint:markup` (`scripts/check-markup.mjs`), `lint:docs` (`scripts/code-map.mjs --check`), `tsc --noEmit`, `test:package`, `test:unit` (Vitest, including `test/skill-parity.test.ts`), and `check:tarball`.
- `npm run docs:map`: regenerates `docs/CODE-MAP.md` from `src/` file headers and verifies doc/hazard comment rules.
- `npm run watch`: rebuilds panel artifacts continuously on file changes during local iteration.
- `.githooks/pre-commit`: fast (<3s) pre-commit hook running `lint:css`, `lint:markup`, `lint:docs`, `test/skill-parity.test.ts`, and `test/lint.test.ts` (enable with `git config core.hooksPath .githooks`).
- `node scripts/check-bundle-size.mjs`: prints raw and gzip KB for `dist/` bundles and enforces bundle size ceilings.
- `node scripts/check-svelte-compile.mjs`: verifies `dist/svelte.svelte.js` compiles cleanly with Svelte 5 (`compileModule`) for both `client` and `server` targets.
- `node scripts/smoke-consumers.mjs`: packs a clean tarball and verifies all 10 public subpaths under strict TypeScript (`nodenext` and `bundler`) plus Node production no-op runtime behavior.
- `npx playwright test test/browser/gallery-contracts.spec.ts test/browser/foot.spec.ts`: runs gallery-wide primitive contract tests and Settings/footer browser checks.
