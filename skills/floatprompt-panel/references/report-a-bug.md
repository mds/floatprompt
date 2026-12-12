# Report a FloatPrompt bug

When FloatPrompt behaves differently from its skill references or declaration schema, work around it so the user stays unblocked, then offer to draft a bug report. Never post or submit anything until the user approves the exact text.

## 1. Confirm it is FloatPrompt's bug

1. Run `npx floatprompt check <declaration.json>` and confirm the declaration passes with 0 schema errors and 0 rule warnings.
2. Re-read the relevant section of [build-panel.md](build-panel.md) or [rules.md](../rules.md). If the behavior matches what's documented, fix the app instead.
3. Reproduce it in one tiny standalone file away from the user's app (a minimal HTML page with `floatprompt.global.js`, or a single test file using only `floatprompt`), with zero private app code, product names, URLs, or secrets.
4. Check the installed version from `node_modules/floatprompt/package.json` (or the `floatprompt.global.js` version/path if using a plain script tag).

## 2. Draft the report

Keep the title to one sentence: `<control or area>: <what goes wrong>`.

Include five short sections:

```md
### Package and version

floatprompt/react 2.x.y (or floatprompt.global.js)

### Environment

Framework, bundler, and browser (e.g. Next.js 15, React 19, Chrome 131 on macOS)

### Minimal reproduction

Single HTML file or minimal declaration JSON + steps to reproduce on a local dev page.

### Expected and actual

Expected: quote the exact rule or behavior from `skills/floatprompt-panel/`.
Actual: what happens instead, including exact console or `npx floatprompt check` output.

### Checked

- `npx floatprompt check`: passed with 0 errors.
- With `?float=hide`: clean / same issue.
- Reproducible every time: yes (3/3).
```

## 3. Ask before filing and keep the workaround clean

- Show the exact title and body to the user before opening or sending any report.
- Leave a short comment next to any temporary workaround in the user's app so it can be removed once the fix ships.
