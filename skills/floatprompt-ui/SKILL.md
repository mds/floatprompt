---
name: floatprompt-ui
description: "Use for FloatPrompt UI, the floatprompt npm package's design tools on local dev pages (on by default in development; hide and show with ?float=hide and ?float): installing with npx floatprompt init -y, applying text that starts with 'Edited with FloatPrompt' at exact file:line, and adding custom design controls (useFloatPrompt). Not for FloatPrompt Mac app captures (capture.md), app settings, or a page that won't connect to the app: use floatprompt-mac."
---

# Build with FloatPrompt UI

**Mandatory for every FloatPrompt control, including prototypes and demos.** Reuse an existing FloatPrompt UI primitive. Identify the matching [control](rules.md) before coding. Configure its declaration and bind its value. Never redraw a control, restyle its internals, hide its readout with CSS or replace its input behavior. Use the built-in `slider` options `startIcon`, `endIcon` and `showValue` for visual scales. If a capability is missing, describe the gap and propose a shared addition. Verify appearance and interaction against the built-in control.

The FloatPrompt panel gives local dev pages live design tools: click any element to adjust spacing, type, color, layout, and copy live, drop comments and text highlights, check grid, rulers, and X-Ray wireframes, or wire custom sliders and motion controls with `useFloatPrompt`. Adjust until it looks right, then click **Copy** (or record with the FloatPrompt Mac app) so your agent writes the exact changes once at the right `file:line`.

Design tools are **on by default in development** on local addresses (`localhost`, `127.0.0.1`, `*.localhost`). The `production` export condition excludes the editor and bridge. Hide or show any time with `Cmd+Shift+F` (`Ctrl+Shift+F`), `?float=hide`, or `?float`.

> FloatPrompt draws its design tools under `[data-floatprompt]` on local dev pages. They aren't part of the app. For screenshots or DOM checks, open the page with `?float=hide` in your own browser. Never write `?float` into code, links or tests.

## Quick start (zero-config, no pre-wiring)

1. Run `npx floatprompt init -y` (installs `floatprompt` as a devDependency, wires a detected entry or prints manual instructions, writes a short `AGENTS.md` brief and updates `CLAUDE.md` when it does not already reference `AGENTS.md`, and installs this skill).
   - Manual hook equivalents: `<FloatPrompt />` from `floatprompt/next` (Next.js App Router and Pages Router) or `floatprompt/react`, `floatprompt()` from `floatprompt/vite`, `import "floatprompt"`, or, in development HTML only, load `src/floatprompt.js` then `dist/floatprompt.global.js` from the installed package followed by `FloatPrompt.floatPrompt("page", { header: true, pick: true, foot: { count: 0 }, controls: {} })`.
2. Restart your dev server if it was already running, then open the local dev URL (for example `http://localhost:3000`). Design tools appear automatically; hide or show with `?float=hide` and `?float`.
3. Use built-in **Target** (click any element to edit spacing, type, fill, stroke, radius, and text live), **Comments** (pins, area marquee, text highlight), **Grid, Rulers & X-Ray** (`Shift+O`), and **Copy**.

## CLI commands

- `npx floatprompt init -y` installs `floatprompt -D`, wires the dev hook, writes the `AGENTS.md` brief, and installs this skill.
- `npx floatprompt remove -y` cleanly undoes `init`.
- `npx floatprompt read <floatdata.json | capture-dir | copied.txt>` prints changed values and comments with exact `file:line`, CSS tokens, or utility classes before editing source.
- `npx floatprompt choose <value> [--property p] [--options a,b,c] [--unit u] [--label words] [--exact]` picks the right control type for custom controls and emits JSON.
- `npx floatprompt check <declaration.json | build-dir> [--root <dir>]` validates a declaration JSON against schema, `source` lines, and [rules.md](rules.md), or verifies a production build directory contains zero FloatPrompt code.

## Pick your path

1. **Apply copied edits or comments to source**: read [references/apply-values.md](references/apply-values.md). Apply pasted chat text starting with `Edited with FloatPrompt` directly at each `file:line`. If `setAsDefault` contains values, apply only the latest default for each listed control. Otherwise, apply each `changed: true` value. For a Mac capture, read `capture.md` first. For saved `floatdata.json` files, run `npx floatprompt read <path>`.
2. **Help the user decide what custom knobs to expose**: follow [setup.md](setup.md).
3. **Add custom controls (springs, states, tokens, variants)**: read [rules.md](rules.md), [references/build-panel.md](references/build-panel.md), and [organizing.md](organizing.md).
4. **Hit a FloatPrompt bug**: work around it and follow [references/report-a-bug.md](references/report-a-bug.md).

## Built-ins (never duplicate; see [rules.md](rules.md))

- **Target**: click any element for live spacing grips, `Edit all instances`, `Layout` (`Sizing`, `Max width`, `Radius` + `Smoothing`), and promoted changed rows.
- **Comments**: pins, area marquee, text-selection quotes, visibility toggle, and Copy output.
- **Grid / Rulers / X-Ray** (`Shift+O`) includes pixel, column, row and CSS grid overlays, `100px` magnetic rulers, and an X-Ray wireframe view. When a page layout is detected, switching on **Page** reveals its grid even if the overlay was hidden. Switch it off to return to your custom grid. Docking overlays the page. Rulers measure from the top-left of the viewport, so a guide at X 300 stays at 300px as the panel moves or changes width.
- **Motion**: auto-detected scrubber and `Speed` for CSS animations, WAAPI, video, and GSAP.
- **Versions**: collapsible named snapshots at the panel root (`versions: true` / `presets: { ... }`, or via `Settings -> Header -> Versions`), or scoped inside individual groups (`groups: [{ label: "Paper", versions: true, presets: { ... } }]`) and per-panel when multiple `useFloatPrompt()` calls merge into one floating host.
- **Settings**: inline drawer with `Appearance`, `Increments`, and `Header` (`Grid`, `Comments`, `Filter` auto-on at 25+ controls, `Versions`).
- **Compare eye, Reset, Copy**: per-section and footer compare eye, `Reset`, and single-action **Copy** button.

## Rules for custom controls

- **Zero-config first.** Do not pre-wire custom controls unless the user asks for specific knobs (for example motion springs, component variants, or token presets). Target mode already edits any element on the page with zero declarations.
- **Only what was asked for.** Add controls only for values the user named or agreed to. Never add "while I'm here" controls.
- **Pick controls from what the value is, not how it is stored.** Run `npx floatprompt choose` when unsure, or use the canonical decision table in [rules.md](rules.md):
  - boolean -> `switch`
  - 2 short text options (`<= 9` chars) -> `tabs`
  - 2 to 5 icon-only options -> `tabs` with `icons`
  - icon pickers (or 6+ icon options) -> `choice` with `icon` on every option
  - 2 longer text options (`> 9` chars) or 3 to 6 text options -> `choice`
  - 7+ text options or font families -> `select`
  - coupled 2D X/Y pairs -> `pad`
- **Framework hooks vs standalone `floatPrompt()`.** `useFloatPrompt` (`floatprompt/react`, `floatprompt/next`, `floatprompt/vue`) and `createFloatPrompt` (`floatprompt/svelte`, `floatprompt/solid`) auto-add floating-panel defaults (`header: true`, `pick: true`, `foot: { count: 0 }`). Standalone `floatPrompt()` calls must pass them explicitly.
- **Plain words, real source lines, flat live keys.** Label controls in plain words ("Corner radius", not `borderRadius`). Never use em dashes in labels or copy. Set `source: "path/to/file:line"`. `values[id]` is always flat, even inside `groups`, wells, `switchgroup`, or `slider.sides`.

## Never

- Never use `text` for a color, length, number, or boolean.
- Never place bare controls at the panel root (`top`, `controls`, or `rows` outside `groups`): every control must live inside a named collapsible group in `groups`.
- Never put 3+ text labels or labels longer than 9 characters in `tabs` (use `choice`).
- Never nest a well inside another well, or wrap a single row in its own collapsible group.
- Never declare `{ "type": "filter" }` under 25 controls (FloatPrompt auto-enables Filter at 25+).
- Never write `?float` into application code, links, or tests, and never ship FloatPrompt in production builds.
- Never read compiled `dist/*.js` to figure out the API: use this skill, `dist/*.d.ts`, and `declaration.schema.json`.

## Prove it before handing over

1. **Validate custom declarations:** run `npx floatprompt check <declaration.json> [--root <dir>]` and clear all errors/warnings.
2. **Verify live dev page:** open the local dev URL (add `?float` only if previously hidden), confirm Target/Comments/controls update the page with zero console errors.
3. **Verify hidden mode:** load with `?float=hide` and confirm zero `[data-floatprompt]` DOM renders.
4. **Verify production build:** run `npx floatprompt check <build-dir>` to scan for panel and bridge markers. Set the `production` export condition in custom bundlers and exclude plain HTML dev scripts.
