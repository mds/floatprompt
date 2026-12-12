// Before the browser tests: dist/ must exist, and .test-build/agent.js bundles dist/panel.js with UI SDK's agent bridge.

import { existsSync, readdirSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

/** Walks `dir` recursively to find the newest `.ts` or `.css` source file. */
function newestSourceIn(dir: string): { path: string; mtimeMs: number } | undefined {
  let newest: { path: string; mtimeMs: number } | undefined
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".css"))) {
        const mtimeMs = statSync(full).mtimeMs
        if (!newest || mtimeMs > newest.mtimeMs) newest = { path: full, mtimeMs }
      }
    }
  }
  if (existsSync(dir)) walk(dir)
  return newest
}

export default async function setup(): Promise<void> {
  const root = fileURLToPath(new URL("../../", import.meta.url))
  const at = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url))
  for (const file of ["dist/index.js", "dist/panel.js", "dist/floatprompt.global.js", "dist/floatprompt.css"]) {
    if (!existsSync(at(file))) throw new Error(`${file} is missing. Run npm run build first.`)
  }

  // Fast mtime check so stale dist/ artifacts are surfaced loudly before browser tests run.
  const distPath = at("dist/floatprompt.global.js")
  const distMtime = statSync(distPath).mtimeMs
  let newest = newestSourceIn(at("src"))
  const tokensPath = at("tokens/tokens.json")
  if (existsSync(tokensPath)) {
    const tokensMtime = statSync(tokensPath).mtimeMs
    if (!newest || tokensMtime > newest.mtimeMs) newest = { path: tokensPath, mtimeMs: tokensMtime }
  }
  if (newest && newest.mtimeMs > distMtime) {
    console.warn(
      `[floatprompt] Warning: dist/floatprompt.global.js is older than ${relative(root, newest.path)}. Run "npm run build" before trusting browser test results.`,
    )
  }

  await build({
    entryPoints: [at("test/browser/agent-entry.ts")],
    outfile: at(".test-build/agent.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    logLevel: "warning",
  })
}
