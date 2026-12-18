# FloatPrompt

[![npm version](https://img.shields.io/npm/v/floatprompt)](https://www.npmjs.com/package/floatprompt)
[![MIT license](https://img.shields.io/npm/l/floatprompt)](LICENSE)

Install it and your local dev page gets design tools. Click an element, adjust spacing, type and color live, then Copy the exact changes for your coding agent, as your own Tailwind classes and tokens at the right `file:line`. Free and open source. Hide it any time with `?float=hide`.

Have your agent add sliders, toggles, and color pickers to any component with `useFloatPrompt` and adjust them live.

![Adjusting a ticket’s padding and corner radius in FloatPrompt, then copying the changes](https://raw.githubusercontent.com/mds/floatprompt/main/playground/floatprompt.gif)

## Quick start

Paste this into your coding agent (Claude Code, Codex, Cursor, or any agent):

```text
Install and set up FloatPrompt in this project.
Follow https://floatprompt.com/npm (or run `npx floatprompt init -y`), complete any setup steps it prints, and verify it works in dev.
```

Or run it yourself in the project folder containing `package.json` (Node.js 20 or newer):

```sh
npx floatprompt init -y
```

1. Restart your dev server and open the local page.
2. Click **Target**, then an element. Try changing its padding, type or color.
3. Click **Copy** and paste into your coding agent. You can review the changes before applying them.

You can use the tools without a Mac, an account or the FloatPrompt Mac app.

### What setup changes

`init` adds a dev dependency, wires a supported entry point, adds a short section to `AGENTS.md` and installs the `floatprompt-ui` skill. It updates an existing `CLAUDE.md` unless that file already references `AGENTS.md`. For a custom setup, the command prints the remaining step.

- Preview changes with `npx floatprompt init --dry-run`. Leave off `-y` to review and confirm them.
- Run `npx floatprompt remove --dry-run` to preview removal, then `npx floatprompt remove` to confirm. Edited hooks and manual imports are left in place. Check the summary to see whether the dependency was kept.

### Upgrading the agent skill

After updating the package, rerun `npx floatprompt init --dry-run` to preview the upgrade, then `npx floatprompt init`. This updates the project instructions and replaces unmodified `floatprompt-panel` installs with `floatprompt-ui`. The CLI lists any customized skill folders it leaves in place. Review those changes before retiring a custom copy.

### Hide or show the panel

The tools appear automatically in the top frame of a local development page. Toggle them with `Cmd+Shift+F` (`Ctrl+Shift+F` on Windows and Linux). You can also open the page with `?float=hide` to hide the tools or `?float` to bring them back. FloatPrompt remembers your choice per origin and leaves the URL and browser history alone. The Mac connection keeps working while hidden.

For screenshots or DOM checks, have your agent open its own browser with `?float=hide`. Never write `?float` into application code, links or tests.

### Manual setup

Install `npm install -D floatprompt` and choose one integration.

| Project | Where to add FloatPrompt |
| --- | --- |
| Next.js | Import `{ FloatPrompt }` from `"floatprompt/next"`. Render `<FloatPrompt />` inside the body in `app/layout.tsx` or next to the page component in `pages/_app.tsx`. |
| Vite | Import `{ floatprompt }` from `"floatprompt/vite"`. Add `floatprompt()` to the top-level `plugins` array in your Vite config. |
| React or React Router | Render `<FloatPrompt />` from `"floatprompt/react"` in your root component. |
| Vanilla ESM or Solid | Add `import "floatprompt"` to the client entry. |
| Nuxt | Add `import "floatprompt"` to a client plugin such as `app/plugins/floatprompt.client.ts`. |
| SvelteKit | In the root layout, use `onMount(() => { void import("floatprompt") })` with `onMount` from `"svelte"`. |

<details>
<summary>Plain HTML without a bundler</summary>

Serve the project root on localhost. Add these scripts before `</body>` in your **development HTML only**. Leave them out of deployed pages.

```html
<script src="./node_modules/floatprompt/src/floatprompt.js"></script>
<script src="./node_modules/floatprompt/dist/floatprompt.global.js"></script>
<script>
  FloatPrompt.floatPrompt("page", { header: true, pick: true, foot: { count: 0 }, controls: {} })
</script>
```

</details>

### Production builds

The Vite plugin runs only in development. Bundlers that select the `production` export condition, including Next.js and Vite, exclude the editor and Mac bridge. Custom controls still return their code values. For a custom bundler, select the `production` condition explicitly (for example `conditions: ["production"]` in esbuild). Setting `NODE_ENV` alone can leave unused chunks in the output.

After building, scan the output with `npx floatprompt check dist` or `npx floatprompt check .next`.

## Custom controls with `useFloatPrompt`

Have your agent add sliders, toggles, color pickers, 2D pads, or spring controls for component states, motion, or design tokens inside named collapsible `groups`. `useFloatPrompt` (from `floatprompt/react` or `floatprompt/next`) opens as a floating panel automatically and replaces the zero-config `<FloatPrompt />` shell on that page:

```tsx
"use client"

import { useFloatPrompt } from "floatprompt/react" // or "floatprompt/next" in Next.js App Router

export function Card() {
  const v = useFloatPrompt("Card", {
    groups: [
      {
        label: "Card",
        open: true,
        controls: {
          padding: { type: "slider", label: "Padding", value: 24, min: 0, max: 64, unit: "px" },
          radius: { type: "slider", label: "Corner radius", value: 16, min: 0, max: 32, unit: "px" },
          accent: { type: "color", label: "Accent", value: "#3d5afe" },
        },
      },
    ],
  })
  return (
    <div style={{ padding: `${v.padding}px`, borderRadius: `${v.radius}px`, background: String(v.accent) }}>
      Pro
    </div>
  )
}
```

Short-form numeric tuples `[value, min, max]` or `[value, min, max, step]` (for example `radius: [16, 0, 32]`) also work inside `groups`. Pass an explicit `slider` object when setting `unit`, `target`, `property`, or `tokens`.

Framework adapters included in the same package:
- `floatprompt/react` and `floatprompt/next` (`<FloatPrompt />`, `useFloatPrompt`)
- `floatprompt/vue` (`useFloatPrompt`)
- `floatprompt/svelte` (`createFloatPrompt`)
- `floatprompt/solid` (`createFloatPrompt`)
- `floatprompt` (`floatPrompt`, `start`)

## CLI

```sh
npx floatprompt init -y                    # Install -D, wire dev hook, write AGENTS.md brief and skill
npx floatprompt remove -y                  # Undo init cleanly (unwire hook, remove brief and skill)
npx floatprompt read <file | capture-dir>  # Print changed values and comments with exact file:line
npx floatprompt check <build-dir>          # Scan production assets for the editor and bridge
npx floatprompt check <declaration.json>   # Validate custom declarations against schema and UI rules
npx floatprompt choose <value> [flags]     # Pick the right control type for a value
```

## Without and with the Mac app

The `floatprompt` package works completely standalone (free, MIT) with any editor or coding agent.

FloatPrompt is a Mac app for talking to your coding agent while you point. Free dictation, voice captures, and voice plus visual captures during private beta. With it running, your captures of the page include the component and file you pointed at. [floatprompt.com](https://floatprompt.com)

**What the local connection does:** the dev-page bridge (`src/floatprompt.js`, generated from a closed repo and shipped here as readable MIT code) talks only to `127.0.0.1` so the Mac app can read the live element, component, and tweaked values during a capture. On a Mac, the browser may report a refused local connection if the app is closed. The tools work independently.

## Credits and license

Grateful to the tools and makers that inspired FloatPrompt:
- **Josh Puckett** for [DialKit](https://github.com/joshpuckett/dialkit)
- **Benji Taylor** for [Agentation](https://agentation.com)

Built on [UI SDK](https://github.com/vercel-labs/ui) (Apache-2.0). See [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).

MIT. The FloatPrompt™ name and ghost logo are trademarks of Studio MDS LLC and aren't covered by the license. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

Made by [MDS](https://x.com/mds)

> **Note from MDS:** I designed and directed FloatPrompt with coding agents while testing and tuning the UI live in the browser. If something reads oddly or looks off, please open an issue.
