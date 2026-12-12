# FloatPrompt Playground

Two standalone HTML pages for trying and inspecting the FloatPrompt panel locally without setting up a framework app:

- `playground/index.html`: live landing page wired with `dist/floatprompt.global.js` for testing Target mode, spacing grips, Comments, Grid/Rulers/X-Ray, and Copy.
- `playground/gallery.html`: single-pane specimen wall mounting every control type and visual state (used by `test/browser/gallery-contracts.spec.ts`).

## Run locally

1. Build the package bundles:
   ```sh
   npm run build
   ```
2. Serve the repository root over `localhost` (not `file://`):
   ```sh
   python3 -m http.server 4173
   ```
   Or with Node:
   ```sh
   npx serve -l 4173 .
   ```
3. Open in your browser:
   - `http://localhost:4173/playground/`
   - `http://localhost:4173/playground/gallery.html`

Design tools open automatically on `localhost`. Hide or show them any time with **Hide tools** in Settings, `Cmd+Shift+F` (`Ctrl+Shift+F`), `?float=hide`, or `?float`.

To rebuild automatically while editing `src/` or `tokens/`, run `npm run watch` in a second terminal and reload the page.
