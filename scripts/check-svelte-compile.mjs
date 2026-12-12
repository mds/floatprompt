// Verifies dist/svelte.svelte.js compiles cleanly with Svelte 5 compileModule for both client and server targets.

import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { compileModule, VERSION } from "svelte/compiler"

const root = fileURLToPath(new URL("..", import.meta.url))
const target = path.join(root, "dist/svelte.svelte.js")

if (!existsSync(target)) {
  console.error("Svelte compile check failed: dist/svelte.svelte.js not found (run npm run build first).")
  process.exit(1)
}

const src = readFileSync(target, "utf8")
const results = {}

for (const generate of ["client", "server"]) {
  let compiled
  try {
    compiled = compileModule(src, { filename: "svelte.svelte.js", generate })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`Svelte compile check failed (${generate}): ${message}`)
    process.exit(1)
  }

  const code = compiled?.js?.code ?? ""
  if (typeof code !== "string" || code.trim().length === 0) {
    console.error(`Svelte compile check failed (${generate}): compiler emitted empty JS output.`)
    process.exit(1)
  }

  const warnings = compiled?.warnings ?? []
  if (warnings.length > 0) {
    console.error(`Svelte compile check failed (${generate}): ${warnings.length} compiler warning(s):`)
    for (const w of warnings) console.error(`  - ${w.code}: ${w.message}`)
    process.exit(1)
  }

  results[generate] = code.length
}

console.log(
  `Svelte compile check passed (svelte ${VERSION}): dist/svelte.svelte.js compiled for client (${results.client} B) and server (${results.server} B).`,
)
