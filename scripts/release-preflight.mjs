// Release preflight checks: version/tag consistency, clean git tree, dist/ artifacts, release attestation, and optional npm registry check.
// Flags:
//   --allow-dirty        Skip the clean git working tree requirement.
//   --check-registry     Confirm package.json version is not already published on npm.
//   --check-attestation  Require and verify release-attestation.json against current listener and git tree.

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const args = new Set(process.argv.slice(2))
const allowedFlags = new Set(["--allow-dirty", "--check-registry", "--check-attestation"])
const unknownFlags = [...args].filter((a) => !allowedFlags.has(a))

if (unknownFlags.length > 0) {
  console.error(`Unknown flag(s): ${unknownFlags.join(", ")}. Allowed: --allow-dirty, --check-registry, --check-attestation`)
  process.exit(1)
}

const allowDirty = args.has("--allow-dirty")
const checkRegistry = args.has("--check-registry")
const requireAttestation = args.has("--check-attestation")

const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
const version = pkg.version
const tag = pkg.publishConfig?.tag
const failures = []

// 1. Version vs publishConfig.tag
const isPrerelease = /-(?:alpha|beta|rc)(?:\.|$)|^\d+\.\d+\.\d+-/.test(version)
if (isPrerelease) {
  if (!tag || tag === "latest") {
    failures.push(`Prerelease version "${version}" must set a non-latest publishConfig.tag (got ${JSON.stringify(tag ?? "unset")}).`)
  }
} else if (tag !== undefined && tag !== "latest") {
  failures.push(`Stable version "${version}" must set publishConfig.tag to "latest" or omit it (got ${JSON.stringify(tag)}).`)
}

// 2. Clean git working tree (unless --allow-dirty)
let gitNote = "skipped (--allow-dirty)"
if (!allowDirty) {
  try {
    const status = execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }).trim()
    if (status.length > 0) {
      const lines = status.split("\n")
      failures.push(`Git working tree is dirty (${lines.length} change(s)). Commit/stash or pass --allow-dirty:\n  ${lines.slice(0, 10).join("\n  ")}`)
      gitNote = `dirty (${lines.length})`
    } else {
      gitNote = "clean"
    }
  } catch (err) {
    failures.push(`Unable to read git status: ${err instanceof Error ? err.message : String(err)}`)
    gitNote = "error"
  }
}

// 3. dist/ exists and forbidden generated .d.ts is absent
const distDir = path.join(root, "dist")
if (!existsSync(distDir) || !statSync(distDir).isDirectory() || readdirSync(distDir).length === 0) {
  failures.push("dist/ directory is missing or empty (run npm run build first).")
}

const forbiddenDts = path.join(root, "dist/panel/generated/declaration-validator.d.ts")
if (existsSync(forbiddenDts)) {
  failures.push("Forbidden generated file exists: dist/panel/generated/declaration-validator.d.ts")
}

// 4. Release attestation check (when FLOATPROMPT_VERIFICATION or release-attestation.json is present, or --check-attestation is passed)
const supplied = process.env.FLOATPROMPT_VERIFICATION
const attestationPath = path.join(root, "release-attestation.json")
const attestationSource = supplied ? "FLOATPROMPT_VERIFICATION" : "release-attestation.json"
let attestationNote = "absent (optional)"
if (supplied || existsSync(attestationPath) || requireAttestation) {
  if (!supplied && !existsSync(attestationPath)) {
    failures.push("Missing release-attestation.json (or set FLOATPROMPT_VERIFICATION; run node scripts/release-local.mjs first).")
    attestationNote = "missing"
  } else {
    try {
      const att = JSON.parse(supplied || readFileSync(attestationPath, "utf8"))
      if (att.schema !== "floatprompt-release-attestation/1" || att.package !== pkg.name || att.version !== version) {
        failures.push(`${attestationSource} does not identify this package and version.`)
      }
      const checks = att.checks
      if (checks?.listenerEquality !== true || checks.sharedPanelClass !== true ||
          checks.bridgeVersion !== true || checks.commentTokenHooks !== true ||
          checks.packageCheck !== "passed" || checks.frameworks !== "passed" || checks.macProofs !== "passed") {
        failures.push(`Incomplete verification in ${attestationSource}. Run all package, framework and Mac checks.`)
      }
      const clientBuf = readFileSync(path.join(root, "src/floatprompt.js"))
      const clientSha = createHash("sha256").update(clientBuf).digest("hex")
      const clientBuild = /build ([0-9a-f]{12})/.exec(clientBuf.toString("utf8"))?.[1] ?? null
      const headTree = execFileSync("git", ["rev-parse", "HEAD^{tree}"], { cwd: root, encoding: "utf8" }).trim()
      if (att.listenerSha256 !== clientSha) {
        failures.push(`${attestationSource} listenerSha256 (${att.listenerSha256}) does not match src/floatprompt.js (${clientSha}).`)
      }
      if (!clientBuild || att.listenerBuild !== clientBuild) {
        failures.push(`${attestationSource} listenerBuild (${att.listenerBuild}) does not match src/floatprompt.js (${clientBuild}).`)
      }
      if (att.treeHash !== headTree) {
        failures.push(`${attestationSource} treeHash (${att.treeHash}) does not match HEAD tree (${headTree}).`)
      }
      attestationNote = `ok (build ${att.listenerBuild ?? "unknown"})`
    } catch (err) {
      failures.push(`Invalid ${attestationSource}: ${err instanceof Error ? err.message : String(err)}`)
      attestationNote = "invalid"
    }
  }
}

// 5. Optional npm registry check
let registryNote = "skipped"
if (checkRegistry) {
  const spec = `${pkg.name}@${version}`
  try {
    const out = execFileSync("npm", ["view", spec, "version"], { cwd: root, encoding: "utf8", stdio: "pipe" }).trim()
    if (out === version || out.length > 0) {
      failures.push(`${spec} is already published on npm (registry returned "${out}"). Bump version before publishing.`)
      registryNote = `already published (${out})`
    } else {
      registryNote = "unpublished"
    }
  } catch (err) {
    const stderr = String(err?.stderr ?? "")
    const stdout = String(err?.stdout ?? "")
    const combined = `${stdout}\n${stderr}`
    if (/\bE404\b|\b404\b|Not Found/i.test(combined)) {
      registryNote = "unpublished (E404)"
    } else {
      failures.push(`npm view ${spec} failed unexpectedly: ${combined.trim() || (err instanceof Error ? err.message : String(err))}`)
      registryNote = "error"
    }
  }
}

if (failures.length > 0) {
  console.error("Release preflight failed:")
  for (const msg of failures) console.error(`  - ${msg}`)
  process.exit(1)
}

console.log(
  `Release preflight passed: ${pkg.name}@${version} (tag=${tag ?? "latest"}, git=${gitNote}, dist=ok, attestation=${attestationNote}, registry=${registryNote}).`,
)
