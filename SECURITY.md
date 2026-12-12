# Security Policy

## Supported versions

Security fixes apply to the current `2.x` release line of the `floatprompt` npm package.

| Version | Supported |
| --- | --- |
| 2.x | Yes |
| <= 1.2.0 | No (unrelated legacy package, now at `mds/floatdoc`) |

## Reporting a vulnerability

Please do **not** open a public GitHub issue for a security vulnerability.

Report vulnerabilities privately through GitHub Private Vulnerability Reporting:
- [Open a private security advisory](https://github.com/mds/floatprompt/security/advisories/new)

Include:
- The affected `floatprompt` version and framework/bundler environment.
- Clear steps to reproduce or a minimal proof of concept.
- Potential impact (for example production bundle leakage, XSS, prompt injection in Copy output, or host-gating bypass).

Reports are reviewed as promptly as possible by the maintainer, with no fixed SLA guaranteed.

## Scope

- **In scope here:** the `floatprompt` npm package (`dist/`, `bin/`, framework adapters, local dev panel, CLI, and `src/floatprompt.js` dev-page bridge behavior).
- **FloatPrompt Mac app:** security reports or support questions for the FloatPrompt Mac app go to [floatprompt.com/support](https://floatprompt.com/support).

## Security design notes

- The `production` export condition resolves framework adapters to no-ops. Use `npx floatprompt check <build-dir>` to scan built assets for known panel and bridge markers.
- Unknown runtime environments fail closed and are treated as production.
- In development, design tools are restricted to local dev addresses (`localhost`, `127.0.0.1`, `0.0.0.0`, `[::1]`, `*.localhost`) in the top frame (`anyHost: false`, `inFrame: false` by default).
- The local page bridge (`src/floatprompt.js`) talks only to `127.0.0.1` and can be unavailable without affecting the editor.
