// Install the project UI skill, migrate stock panel skills, and keep local edits on refresh or removal.

import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const skill = "floatprompt-ui"
const legacy = "floatprompt-panel"
const stamp = ".floatprompt-sha256"

// Old installers didn't mark their copies. Only exact matches of known distributions are safe to retire.
const legacyHashes = new Set([
  "29de995eceecc52a66cc6bfaad37fb0638c68dd7816cf97f387bfc312cbf91e4", // npm 2.0.0
  "c61decad9ef33f8ff7b0f0c7c7d9ac9f55875a2f6e1712e4cca0f85910e90194", // final pre-rename checkout
])

// Include extra files and empty directories. Ignore checkout line endings, never follow links.
function fingerprint(dir: string, skipStamp = false): string | null {
  const hash = createHash("sha256")
  for (const name of fs.readdirSync(dir).sort()) {
    if (skipStamp && name === stamp) continue
    const file = path.join(dir, name)
    const stat = fs.lstatSync(file)
    if (stat.isDirectory()) {
      const child = fingerprint(file)
      if (!child) return null
      hash.update(name).update("/").update(child)
    } else if (stat.isFile()) {
      hash.update(name).update("\0").update(fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n"))
    } else {
      return null
    }
    hash.update("\0")
  }
  return hash.digest("hex")
}

function state(dir: string, latest?: string): "missing" | "managed" | "current" | "custom" {
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false })
  if (!stat) return "missing"
  if (!stat.isDirectory()) return "custom"
  if (path.basename(dir) === legacy) return legacyHashes.has(fingerprint(dir) ?? "") ? "managed" : "custom"
  const marker = path.join(dir, stamp)
  if (!fs.lstatSync(marker, { throwIfNoEntry: false })?.isFile()) return "custom"
  const saved = fs.readFileSync(marker, "utf8").trim()
  if (saved !== fingerprint(dir, true)) return "custom"
  return saved === latest ? "current" : "managed"
}

function pruneEmptyDir(dir: string) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir)
}

// Both commands use the same ownership checks, including when previewing changes.
function syncSkills(cwd: string, dryRun: boolean, source?: { dir: string; hash: string }): string[] {
  const actions: string[] = []
  for (const agent of [".agents", ".claude"]) {
    const home = path.join(cwd, agent)
    const parent = fs.lstatSync(home, { throwIfNoEntry: false })
    if (!parent && (agent === ".claude" || !source)) continue
    if (parent && !parent.isDirectory()) continue
    const root = path.join(home, "skills")
    const folder = fs.lstatSync(root, { throwIfNoEntry: false })
    if (folder && !folder.isDirectory()) {
      actions.push(`${path.relative(cwd, root)} (skipped, not a local folder)`)
      continue
    }

    const dest = path.join(root, skill)
    const rel = path.relative(cwd, dest)
    const current = state(dest, source?.hash)
    if (current === "custom") {
      actions.push(`${rel} (kept, customized or unmanaged)`)
    } else if (current === "current") {
      actions.push(rel + " (unchanged)")
    } else if (source) {
      if (!dryRun) {
        if (current === "managed") fs.rmSync(dest, { recursive: true })
        fs.cpSync(source.dir, dest, { recursive: true })
        fs.writeFileSync(path.join(dest, stamp), source.hash + "\n")
      }
      actions.push(dryRun ? `${rel} (would ${current === "managed" ? "refresh" : "install"})` : rel)
    } else if (current === "managed") {
      if (!dryRun) fs.rmSync(dest, { recursive: true })
      actions.push(dryRun ? `${rel} (would remove)` : rel)
    }

    const old = path.join(root, legacy)
    const previous = state(old)
    if (previous !== "missing") {
      const oldRel = path.relative(cwd, old)
      if (previous === "custom" || (source && current === "custom")) {
        actions.push(`${oldRel} (kept, customized or unmanaged skill)`)
      } else {
        if (!dryRun) fs.rmSync(old, { recursive: true })
        const action = dryRun ? (source ? "would migrate" : "would remove") : (source ? "migrated" : "removed")
        actions.push(`${oldRel} (${action})`)
      }
    }
    if (!dryRun && !source && (current === "managed" || previous === "managed")) {
      pruneEmptyDir(root)
      if (agent === ".agents") pruneEmptyDir(home)
    }
  }
  return actions
}

export function installSkills(cwd: string, packageRoot: string, dryRun: boolean): string[] {
  const source = path.join(packageRoot, "skills", skill)
  if (!fs.existsSync(path.join(source, "SKILL.md"))) return []
  const hash = fingerprint(source)
  if (!hash) throw new Error("Unexpected link or special file in the bundled FloatPrompt UI skill")
  return syncSkills(cwd, dryRun, { dir: source, hash })
}

export function removeSkills(cwd: string, dryRun: boolean): string[] {
  return syncSkills(cwd, dryRun)
}
