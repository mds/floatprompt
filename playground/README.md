# FloatPrompt Playground

Try the FloatPrompt panel locally without setting up a framework app.

- `playground/index.html`: live landing page wired with `dist/floatprompt.global.js` for testing Target mode, spacing grips, Comments, Grid/Rulers/X-Ray, and Copy.
- `playground/gallery.html` is the searchable visual reference for the panel, its controls and on-page tools.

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

On the landing page, design tools open automatically on `localhost`. Hide or show them any time with `Cmd+Shift+F` (`Ctrl+Shift+F`), `?float=hide`, or `?float`.

To rebuild automatically while editing `src/` or `tokens/`, run `npm run watch` in a second terminal and reload the page.

## Using the gallery

**All** shows the full gallery. Search by label, control type or state within the current view. Switch between Light and Dark and compare Small, Medium and Large. Filtering keeps your edits in place.

- [Controls](gallery.html#controls) shows the assembled panel, its individual controls, settings, pickers and versions.
- [States](gallery.html#states) holds examples such as copy feedback, connection states, disabled choices, label layouts and easing curves. Tab into the keyboard example to inspect focus and hover labels for help.
- [Canvas](gallery.html#canvas) has six live examples covering selection and spacing grips, comment pins, pixel guides, columns, rows and X-Ray. Under **Artwork**, ring opacity starts at 50% and updates all six covers together. Stroke width is local to each example. **Reset** above an example keeps the shared opacity. **Reset Artwork** returns it to 50% everywhere.

The gallery keeps settings and sample data in memory. Reloading restores the original specimens. Connection states use sample data. Their appearance follows the platform rules in the panel, so several states may look alike.

## Maintaining coverage

Add controls in `gallery.html` and state examples in `gallery-states.js`. Register live examples in `gallery.js` and configure their initial state in `gallery-scene.html`.

When adding a control type, include its rendered selector in `test/browser/gallery-reference.spec.ts`. The test compares the mounted declarations with the public schema and checks for a visible example of each type in all six theme and size combinations. The companion contract tests exercise interactions on the wall.

```sh
npx playwright test test/browser/gallery-reference.spec.ts test/browser/gallery-contracts.spec.ts test/browser/foot.spec.ts
```
