// Verifies `npm pack --dry-run --json --ignore-scripts` for `floatprompt`: every export target exists in the packed tarball,
// no test/playground/internal/generated files leak in, and `publishConfig.tag` matches `version` stability.

import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"

const root = fileURLToPath(new URL("..", import.meta.url))
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))

const raw = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: root, encoding: "utf8" })
const [pack] = JSON.parse(raw)
const packed = new Set(pack.files.map((f) => f.path))

const missing = []
for (const requiredFile of ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES", "README.md"]) {
  if (!packed.has(requiredFile)) missing.push(`required -> ${requiredFile}`)
}
for (const [exp, target] of Object.entries(pkg.exports)) {
  const list = typeof target === "string" ? [target] : Object.values(target)
  for (const rel of list) {
    const clean = rel.replace(/^\.\//, "")
    if (!packed.has(clean)) missing.push(`${exp} -> ${clean}`)
  }
}

const forbidden = [...packed].filter(
  (p) => /^(?:test\/|playground\/|tokens\/|scripts\/)/.test(p) ||
    p === "release-attestation.json" || p === "dist/panel/generated/declaration-validator.d.ts",
)

const tagErrors = []
const isPrerelease = /-(?:alpha|beta|rc)(?:\.|$)|^\d+\.\d+\.\d+-/.test(pkg.version)
const tag = pkg.publishConfig?.tag
if (isPrerelease) {
  if (!tag || tag === "latest") {
    tagErrors.push(`Prerelease version "${pkg.version}" must set a non-latest publishConfig.tag (got ${JSON.stringify(tag ?? "unset")}).`)
  }
} else if (tag !== undefined && tag !== "latest") {
  tagErrors.push(`Stable version "${pkg.version}" must set publishConfig.tag to "latest" or omit it (got ${JSON.stringify(tag)}).`)
}

if (missing.length || forbidden.length || tagErrors.length) {
  if (missing.length) console.error("Missing export files in tarball:\n  " + missing.join("\n  "))
  if (forbidden.length) console.error("Unexpected non-package files in tarball:\n  " + forbidden.join("\n  "))
  if (tagErrors.length) console.error("Invalid publishConfig.tag:\n  " + tagErrors.join("\n  "))
  process.exit(1)
}

console.log(`Tarball check passed: ${pack.files.length} files (${(pack.size / 1024).toFixed(1)} KB packed), every export present.`)
