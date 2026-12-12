// Emits TypeScript declaration files (.d.ts) into dist/ using the package's tsconfig.build.json and rewrites relative
// `.ts` specifiers to `.js` so strict downstream TypeScript projects resolve every export cleanly under any version.

import { execFileSync } from "node:child_process"
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const tscBin = join(repoRoot, "node_modules", ".bin", process.platform === "win32" ? "tsc.cmd" : "tsc")

const RELATIVE_TS = /((?:from|import)\s*\(?["'])(\.\.?\/[^"']+?)\.ts(["']\)?)/g

function rewriteDir(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) rewriteDir(full)
    else if (entry.endsWith(".d.ts") || entry.endsWith(".d.mts")) {
      const before = readFileSync(full, "utf8")
      const after = before.replace(RELATIVE_TS, "$1$2.js$3")
      if (after !== before) writeFileSync(full, after)
    }
  }
}

export function emitTypes(pkgRoot) {
  const dir = resolve(pkgRoot)
  const generatedTypesDir = join(dir, "dist", "panel", "generated")
  rmSync(generatedTypesDir, { recursive: true, force: true })
  execFileSync(tscBin, ["-p", join(dir, "tsconfig.build.json")], { cwd: dir, stdio: "inherit" })
  rmSync(generatedTypesDir, { recursive: true, force: true })
  rewriteDir(join(dir, "dist"))
}
