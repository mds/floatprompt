# Contributing to FloatPrompt

Thank you for your interest in contributing to the `floatprompt` npm package.

## Maintainer expectations

This repository is maintained by one person ([MDS](https://x.com/mds)). Issues and pull requests are reviewed as time allows, with no response time or merge SLA promised. For larger changes or new controls, open an issue first to confirm direction before writing code.

## Support for the FloatPrompt Mac app

This repository is only for the open-source `floatprompt` npm package and its dev-page design tools. For FloatPrompt Mac app bug reports, dictation/capture issues, or account support, use [floatprompt.com/support](https://floatprompt.com/support).

## Generated and synced files (do not edit in PRs)

Pull requests that directly edit generated or synced files cannot be accepted:

- `src/floatprompt.js`: generated from the FloatPrompt Mac app's local bridge build and synced by the maintainer.
- `src/panel/generated/`: compiled automatically from `src/panel/declaration.schema.json` during `npm run build`.
- `src/panel/vendor/`: vendored FloatPrompt brand asset, not edited in this repo.
- `docs/CODE-MAP.md`: auto-generated from `src/` file headers by `npm run docs:map`.

If your PR adds, removes, or renames files under `src/`, run `npm run docs:map` so `docs/CODE-MAP.md` stays in sync, or if you change `src/panel/declaration.schema.json`, run `npm run build` so `src/panel/generated/` matches. CI checks that generated files are never hand-edited or out of sync.

## Local development

1. Install dependencies:
   ```sh
   npm ci
   ```
2. Build and run the full local verification suite:
   ```sh
   npm run check
   ```
3. Preview controls and live picking locally in the [playground](playground/README.md).
4. Follow the architecture, token, primitive, and copy conventions in [AGENTS.md](AGENTS.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
   - Use `--fp-*` design tokens in `src/panel/styles/` (Stylelint enforces this).
   - Compose markup from `src/panel/primitives/` (`scripts/check-markup.mjs` enforces this).
   - Avoid em dashes in UI copy, labels, comments, and docs.
   - Keep `skills/floatprompt-panel/` in sync when changing public declarations or behaviors (`test/skill-parity.test.ts` enforces this).

## Pull request checklist

- `npm run check` passes cleanly.
- Browser tests pass (`npx playwright test test/browser/gallery-contracts.spec.ts test/browser/foot.spec.ts`) for UI changes.
- No generated/synced files (`src/floatprompt.js`, `src/panel/vendor/`) were hand-edited.
- Licensing: contributions are submitted under the repository's [MIT License](LICENSE). See [NOTICE](NOTICE) for trademark terms.

## Verifying a release

Anyone can run the packed consumer checks after `npm ci`, `npm run check` and `npx playwright install chromium`. Run `node scripts/test-frameworks.mjs` to install the tarball in disposable development projects, check visibility and the local connection, and scan their production builds. This step requires npm registry access.

The maintainer runs the following on a Mac with Node 24, a clean package checkout and the matching Mac app source. Install the full Chromium browser with `npx playwright install chromium` first.

```sh
node scripts/release-local.mjs --mac-repo /path/to/mac-repo
node scripts/release-preflight.mjs --check-attestation --check-registry
```

`release-local.mjs` auto-detects `PLAYWRIGHT_MODULE` from `node_modules/playwright` (set `PLAYWRIGHT_MODULE` to override it). The local check runs the package suite, framework builds and Mac browser proof. It records the verified Git tree and page client in an ignored `release-attestation.json`. Keep that file private. Dispatch the manual Release workflow (`.github/workflows/release.yml`) from branch `main`, and paste only the single line of JSON printed at the end into its `verification` field. Start with the dry run enabled. Any change to the tree requires a fresh check.
