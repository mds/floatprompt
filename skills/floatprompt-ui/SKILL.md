---
name: floatprompt-ui
description: "Use for FloatPrompt UI, the floatprompt npm package's design tools on local dev pages (on by default in development; hide and show with ?float=hide and ?float): installing with npx floatprompt init -y, applying text that starts with 'Edited with FloatPrompt' at exact file:line, and adding custom design controls (useFloatPrompt). Not for FloatPrompt Mac app captures (capture.md), app settings, or a page that won't connect to the app: use floatprompt-mac."
---

# Build with FloatPrompt UI

**Mandatory for every FloatPrompt control, including prototypes and demos.** Reuse an existing FloatPrompt UI primitive. Match the user's need in the first-match-wins [Component & Section Router](rules.md) before coding. Configure its declaration and bind its value. Never redraw a control, restyle its internals, hide its readout with CSS, or replace its input behavior. Use `slider` with `startIcon`, `endIcon`, and `showValue: false` for visual scales. If a capability is missing, describe the gap and propose a shared addition.

Design tools are **on by default in development** on local addresses (`localhost`, `127.0.0.1`, `*.localhost`). The `production` export condition excludes the editor and bridge. Hide or show any time with `Cmd+Shift+F` (`Ctrl+Shift+F`), `?float=hide`, or `?float`.

> FloatPrompt draws its design tools under `[data-floatprompt]` on local dev pages. They aren't part of the app. For screenshots or DOM checks, open the page with `?float=hide` in your own browser. Never write `?float` into code, links, or tests.

## Quick start (zero-config, no pre-wiring)

1. Run `npx floatprompt init -y` (installs `floatprompt` as a devDependency, wires a detected entry or prints manual instructions, writes a short `AGENTS.md` brief and updates `CLAUDE.md` when needed, and installs this skill).
   - Manual hook equivalents: `<FloatPrompt />` from `floatprompt/next` or `floatprompt/react`, `floatprompt()` from `floatprompt/vite`, `import "floatprompt"`, or in dev HTML only load `src/floatprompt.js` then `dist/floatprompt.global.js` and call `FloatPrompt.floatPrompt("page", { header: true, pick: true, foot: { count: 0 }, controls: {} })`.
2. Restart the dev server if running and open the local dev URL. Built-in **Target**, **Comments**, **Grid / Rulers / X-Ray** (`Shift+O`), **Motion**, and **Copy** work immediately with zero declarations.

## CLI commands (deterministic lookup & auto-fix)

- `npx floatprompt init -y` / `remove -y`: install or cleanly remove FloatPrompt.
- `npx floatprompt section [name]`: print the exact canonical `TopGroup` JSON blueprint for a section (`typography`, `spacing`, `layout`, `auto-layout`, `corners`, `fill`, `stroke`, `effects`, `transform`, `focal-point`, `motion`, `tokens`, `view`, `navigation`, `variants`, `content`), or list all sections.
- `npx floatprompt catalog`: print the full Need -> Component -> Section router and thresholds.
- `npx floatprompt choose <value> [--property p] [--options a,b,c] [--unit u] [--label words] [--exact]`: pick the exact control JSON for a single value.
- `npx floatprompt check <declaration.json | build-dir> [--root <dir>] [--fix]`: validate a declaration (or rewrite it into canonical groups, chevron wells, and control types with `--fix`), or scan a production build directory.
- `npx floatprompt read <floatdata.json | capture-dir | copied.txt>`: print changed values and comments with exact `file:line`.

## Pick your path

1. **Apply copied edits or comments to source**: read [references/apply-values.md](references/apply-values.md). Apply pasted text starting with `Edited with FloatPrompt` directly at each `file:line`. For Mac captures, read `capture.md` first.
2. **Help the user decide what custom knobs to expose**: follow [setup.md](setup.md).
3. **Add custom controls or panel sections**: follow [rules.md](rules.md), exact JSON cards in [references/build-panel.md](references/build-panel.md), and [organizing.md](organizing.md) (or pull a blueprint with `npx floatprompt section <name>`).
4. **Hit a FloatPrompt bug**: work around it and follow [references/report-a-bug.md](references/report-a-bug.md).

## What the runtime guarantees vs what you decide

- **Enforced by runtime automatically** (and rewritten on disk by `npx floatprompt check --fix`): every vertical `choice` stays locked on the `108px` right spine (even with `name` only and no filler left label); bare `3+` vertical `choice` lists alongside siblings auto-fold into collapsible chevron wells (keeping `panel.values[id]` flat); sloppy `text` colors/gradients/shadows/borders, `On/Off` options, `2`-option short choices, `2`-option long tabs, `3+` text tabs, `7+` plain choices, and `100`-`900` font-weight sliders auto-upgrade to their canonical control types.
- **Your judgment calls (always get these right):**
  - **Zero-config first & only what was asked for.** Do not pre-wire controls unless the user asked for specific knobs.
  - **Built-ins (never duplicate):** Target, Comments, Grid/Rulers/X-Ray, auto Motion, Versions (`versions: true` / `presets`), responsive Modes (`modes`), Settings, Compare eye, Reset, Copy.
  - **Canonical groups & controls ([rules.md](rules.md)):** Put every control inside a named collapsible group in `groups: [...]`. Use `shadows` (not `switchgroup`) for `box-shadow`, `border` for CSS borders, `gradient` for gradients, `spring` for motion curves, `pad` for 2D spatial coordinates, sided `slider` for padding/margin/radius, `slider` with `snaps` for font weight (avoid `select` except for font families or 7+ plain options), `choice` with `swatch` (CSS color or gradient) on every option for backdrop/gradient/palette/theme presets, `action` (`layout: "navigation"`) for switching views, and `Content` (separate from `Typography`) for text copy.
  - **Plain words, clean options, real `source: "file:line"`.** Use plain 1-to-2 word labels (`Corner radius`, not `borderRadius`). Never prefix options with `A:`/`1.` or colons; put prices/counts in `end` or `desc`. No em dashes. `values[id]` is always flat.
  - **Framework hooks vs standalone:** `useFloatPrompt` / `createFloatPrompt` auto-add `header: true`, `pick: true`, `foot: { count: 0 }`; standalone `floatPrompt()` passes them explicitly.

## Never

- Never place bare controls at the panel root (`top`, `controls`, `rows`), nest a well inside a well, or declare `{ "type": "filter" }` (auto-on at 25+).
- Never write `?float` into application code, links, or tests, and never ship FloatPrompt in production builds.
- Never read compiled `dist/*.js` to figure out the API: use this skill, `npx floatprompt catalog`, `dist/*.d.ts`, and `declaration.schema.json`.

## Prove it before handing over

1. **Check (or normalize) declarations:** run `npx floatprompt check <declaration.json> [--root <dir>] [--fix]`.
2. **Verify live dev page:** open the local dev URL, confirm controls update the page with zero console errors.
3. **Verify hidden mode & production build:** load `?float=hide` (zero `[data-floatprompt]` DOM) and run `npx floatprompt check <build-dir>`.
