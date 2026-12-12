#!/usr/bin/env node
// Verify the committed package tree against real consumer builds and the local Mac app source.
// Only the package tree and public client identity go into the manual release workflow.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const argv = process.argv.slice(2)

let dryRun = false
let macRepo = process.env.FLOATPROMPT_MAC
  ? path.resolve(process.env.FLOATPROMPT_MAC)
  : path.resolve(root, "../floatprompt-mac")

for (let i = 0; i < argv.length; i++) {
  const arg = argv[i]
  if (arg === "--dry-run") dryRun = true
  else if (arg === "--mac-repo") {
    const value = argv[++i]
    if (!value || value.startsWith("-")) {
      console.error("Missing path after --mac-repo. Usage: node scripts/release-local.mjs [--dry-run] [--mac-repo <path>]")
      process.exit(1)
    }
    macRepo = path.resolve(value)
  } else if (arg === "-h" || arg === "--help") {
    console.log("Usage: node scripts/release-local.mjs [--dry-run] [--mac-repo <path>]")
    process.exit(0)
  } else {
    console.error(`Unknown argument: ${arg}`)
    process.exit(1)
  }
}

const isDir = (p) => {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}
const playwrightModule = process.env.PLAYWRIGHT_MODULE
  ? path.resolve(process.env.PLAYWRIGHT_MODULE)
  : path.join(root, "node_modules/playwright")
const hasPlaywrightModule = isDir(playwrightModule)
if (!dryRun && !hasPlaywrightModule) {
  console.error(
    `Missing PLAYWRIGHT_MODULE directory: ${playwrightModule}. Run "npm ci" or set PLAYWRIGHT_MODULE to a Playwright package folder.`,
  )
  process.exit(1)
}

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex")
const git = (cwd, args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()

const pkgClientPath = path.join(root, "src/floatprompt.js")
const macClientPath = path.join(macRepo, "web/dist/client.js")

if (!existsSync(pkgClientPath)) {
  console.error(`Missing package page client: ${pkgClientPath}`)
  process.exit(1)
}
if (!existsSync(macClientPath)) {
  console.error(`Missing Mac repo page client: ${macClientPath} (set FLOATPROMPT_MAC or --mac-repo)`)
  process.exit(1)
}

const pkgClientBuf = readFileSync(pkgClientPath)
const macClientBuf = readFileSync(macClientPath)
const pkgSha = sha256(pkgClientBuf)
const macSha = sha256(macClientBuf)

if (!pkgClientBuf.equals(macClientBuf)) {
  console.error(
    `Cross-repo page client mismatch:\n  package src/floatprompt.js: ${pkgSha}\n  mac web/dist/client.js:     ${macSha}\nRun "npm run sync-client" to resync.`,
  )
  process.exit(1)
}

const pkgClientText = pkgClientBuf.toString("utf8")
const listenerBuild = /build ([0-9a-f]{12})/.exec(pkgClientText)?.[1] ?? null
if (!listenerBuild) {
  console.error("Page client build stamp missing from src/floatprompt.js")
  process.exit(1)
}

const gateSource = readFileSync(path.join(root, "src/panel/gate.ts"), "utf8")
const macPaste = readFileSync(path.join(macRepo, "Sources/FeedbackApp/CapturePaste.swift"), "utf8")
const macBridge = readFileSync(path.join(macRepo, "Sources/FeedbackCore/PageBridge.swift"), "utf8")
const contractChecks = {
  sharedPanelClass: /PANEL_UI_CLASS\s*=\s*"floatprompt-ui"/.test(gateSource) &&
    /panelLayerClass\s*=\s*"floatprompt-ui"/.test(macPaste),
  // The framework tests also check the actual wire version from the packed client.
  bridgeVersion: /protocolVersion\s*=\s*1\b/.test(macBridge),
  commentTokenHooks: pkgClientText.includes("claimCommentToken") && pkgClientText.includes("isValidCommentToken"),
  listenerEquality: true,
}

for (const [name, passed] of Object.entries(contractChecks)) {
  if (!passed) {
    console.error(`Contract check failed: ${name}`)
    process.exit(1)
  }
}

function checkedTree() {
  if (git(root, ["status", "--porcelain"])) throw new Error("Commit the package changes before verifying a release.")
  return git(root, ["rev-parse", "HEAD^{tree}"])
}

const macHasGit = existsSync(path.join(macRepo, ".git"))
const isMacClientModified = () => macHasGit && Boolean(git(macRepo, ["status", "--porcelain", "--", "web/"]))
if (isMacClientModified()) {
  console.error("Mac repo has uncommitted changes under web/ (including web/dist/client.js). Commit or clean them before verifying a release.")
  process.exit(1)
}

const treeHash = checkedTree()
const run = (cwd, command, args, extraEnv) =>
  execFileSync(command, args, { cwd, stdio: "inherit", env: extraEnv ? { ...process.env, ...extraEnv } : process.env })
run(root, "npm", ["run", "check"])
for (const script of ["check-bundle-size", "check-svelte-compile", "smoke-consumers", "test-frameworks"]) {
  run(root, process.execPath, ["scripts/" + script + ".mjs"])
}
run(macRepo, "bash", ["scripts/check.sh", "--proofs"], hasPlaywrightModule ? { PLAYWRIGHT_MODULE: playwrightModule } : undefined)
if (
  treeHash !== checkedTree() ||
  isMacClientModified() ||
  !readFileSync(macClientPath).equals(pkgClientBuf) ||
  !readFileSync(pkgClientPath).equals(pkgClientBuf)
) {
  throw new Error("Package or Mac page client changed during verification. Run again on a stable snapshot.")
}

const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
const attestation = {
  schema: "floatprompt-release-attestation/1",
  package: pkg.name,
  version: pkg.version,
  treeHash,
  listenerBuild,
  listenerSha256: pkgSha,
  checks: { ...contractChecks, packageCheck: "passed", frameworks: "passed", macProofs: "passed" },
}

if (dryRun) {
  console.log("Dry run passed for tree " + treeHash + ". No attestation written.")
} else {
  const record = {
    ...attestation,
    checkedAt: new Date().toISOString(),
    commit: git(root, ["rev-parse", "HEAD"]),
    macCommit: macHasGit ? git(macRepo, ["rev-parse", "HEAD"]) : null,
    macClientModified: false,
  }
  writeFileSync(path.join(root, "release-attestation.json"), JSON.stringify(record, null, 2) + "\n")
  console.log("Release workflow input (verification):")
  console.log(JSON.stringify(attestation))
}
