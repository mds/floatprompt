# Changelog

All notable changes to the `floatprompt` npm package are documented in this file.

## 2.1.0

### Highlights
- **Agent ownership & live panel bridge:** added `PageBridge` live panel bridge, `setControl` and `addControl` APIs, `manualRevision` guards so user tweaks win over agent updates, `revertEffect`, tool & version metadata, comment updates, and lossless `FloatData` export.
- **FloatPrompt UI skill & controls:** renamed the canonical skill to `skills/floatprompt-ui/SKILL.md` (keeping `./skills/floatprompt-panel/SKILL.md` as a compatibility export) and expanded shared UI controls.
- **Smaller Mac bridge client & faster UI:** synced the Layer 2 dev-page client (`d3ed6e9ae67a`, 133 KB smaller), sped up page grid detection on pages with many panels, and fixed Target mode `exitTarget` unpick and panel rendering performance.

## 2.0.0

First release of the FloatPrompt visual design panel and dev-page bridge. Versions <=1.2.0 were an unrelated tool, now at [github.com/mds/floatdoc](https://github.com/mds/floatdoc).

### Highlights
- **On-by-default local dev design tools:** click any element on `localhost` to adjust spacing, typography, color, layout, and copy live, drop comments and text highlights, check grids and magnetic rulers, scrub animations, and Copy exact changes in your own classes and tokens at the right `file:line`.
- **Clean visibility controls:** hide or show any time with the panel's Hide button, `Cmd+Shift+F` (`Ctrl+Shift+F`), `?float=hide`, or `?float` (remembered per site in `localStorage` without mutating history).
- **Lazy loading.** Hidden tools skip the panel download. The `production` export condition excludes the editor and Mac bridge.
- **Custom design controls:** add sliders, toggles, color pickers, 2D pads, gradients, shadows, borders, tokens, and spring curves with `useFloatPrompt` (React, Next.js, Vue), `createFloatPrompt` (Svelte 5, Solid), or `floatPrompt` (vanilla ESM / plain HTML).
- **Unified CLI:** `npx floatprompt init -y`, `remove`, `read`, `check`, and `choose`.
- **Local Mac app bridge:** `src/floatprompt.js` talks only to `127.0.0.1` so captures from the FloatPrompt Mac app include the live component, file, and tweaked values.

### Dependency notes
- `@ui-sdk/core` and `@ui-sdk/web` are pinned to `0.1.0-beta.19` (Apache-2.0) to keep the tested UI behavior consistent across installs.
