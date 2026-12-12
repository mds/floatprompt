// Generates docs/CODE-MAP.md from src/ file headers and enforces documentation + repository hygiene invariants:
// 1. Every source file in src/ (except generated files and synced src/floatprompt.js) has a top purpose comment.
// 2. Every exported runtime function/class in published entrypoints has a doc comment.
// 3. Browser/TypeScript hazard sites (@ts-ignore/@ts-expect-error, globalThis writes, history patches,
//    execCommand, inline !important) have an inline or nearby comment explaining why.
// 4. Repository hygiene: docs/ only allows ARCHITECTURE.md and CODE-MAP.md, and explorations/ must never be tracked.
// Run `node scripts/code-map.mjs` to write docs/CODE-MAP.md, or `--check` in lint/CI to fail on drift.

import { execFileSync } from "node:child_process"
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const srcDir = path.join(root, "src")
const mapPath = path.join(root, "docs", "CODE-MAP.md")
const checkOnly = process.argv.includes("--check")

const PUBLIC_ENTRIES = new Set([
  "src/index.ts",
  "src/react.ts",
  "src/next.ts",
  "src/vite.ts",
  "src/vue.ts",
  "src/svelte.svelte.ts",
  "src/solid.ts",
  "src/panel/index.ts",
  "src/panel/auto.ts",
])

const HAZARDS = [
  { name: "ts-directive", re: /@ts-(?:ignore|expect-error)/ },
  { name: "globalThis-write", re: /\bglobalThis(?:\s+as\s+[^)]+\))?(?:\[[^\]]+\]|\.[A-Za-z_$][\w$]*)\s*=(?!=)/ },
  { name: "history-patch", re: /\bhistory\.(?:pushState|replaceState)\s*=(?!=)/ },
  { name: "execCommand", re: /\bexecCommand\s*\(/ },
  { name: "inline-important", re: /setProperty\([^)]*["']important["']\s*\)|:\s*[^;{}\/]*!important/ },
]

function walkSource(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    const rel = path.relative(root, full).split(path.sep).join("/")
    if (entry.isDirectory()) {
      if (rel === "src/panel/generated") continue
      walkSource(full, acc)
    } else if (/\.(ts|js|mjs)$/.test(entry.name)) {
      if (rel === "src/floatprompt.js") continue
      acc.push({ full, rel })
    }
  }
  return acc.sort((a, b) => a.rel.localeCompare(b.rel))
}

function extractHeader(lines) {
  let idx = 0
  while (idx < lines.length) {
    const trimmed = lines[idx].trim()
    if (!trimmed || /^["']use client["'];?$/.test(trimmed)) {
      idx++
      continue
    }
    break
  }
  if (idx >= lines.length) return ""

  const first = lines[idx].trim()
  const parts = []
  if (first.startsWith("//")) {
    while (idx < lines.length && lines[idx].trim().startsWith("//")) {
      const text = lines[idx].trim().replace(/^\/\/\s?/, "")
      if (text) parts.push(text)
      idx++
    }
  } else if (first.startsWith("/*")) {
    while (idx < lines.length) {
      const line = lines[idx].trim()
      const cleaned = line
        .replace(/^\/\*\*?\s?/, "")
        .replace(/\*\/$/, "")
        .replace(/^\*\s?/, "")
        .trim()
      if (cleaned) parts.push(cleaned)
      idx++
      if (line.includes("*/")) break
    }
  }
  return parts.join(" ").replace(/\s+/g, " ").trim()
}

function groupFor(rel) {
  if (/^src\/[^/]+$/.test(rel)) return "Entries & Framework Adapters"
  if (rel.startsWith("src/cli/")) return "CLI"
  if (rel.startsWith("src/panel/primitives/")) return "Panel Primitives"
  if (rel.startsWith("src/panel/parts/")) return "Panel UI SDK Parts"
  if (rel.startsWith("src/panel/render/")) return "Panel Render & Bindings"
  if (rel.startsWith("src/panel/styles/")) return "Panel Styles"
  if (/^src\/panel\/(pick|grips|grid|comments|comment-|motion|guides|rulers)/.test(rel)) {
    return "Panel Overlays, Picking & Comments"
  }
  return "Panel Core, Schema & State"
}

const GROUP_ORDER = [
  "Entries & Framework Adapters",
  "CLI",
  "Panel Core, Schema & State",
  "Panel Overlays, Picking & Comments",
  "Panel Render & Bindings",
  "Panel Primitives",
  "Panel UI SDK Parts",
  "Panel Styles",
]

function summarize(text) {
  const clean = text.replace(/\|/g, "\\|").replace(/\u2014/g, "-")
  if (clean.length <= 150) return clean
  const cut = clean.slice(0, 147)
  const lastSpace = cut.lastIndexOf(" ")
  return (lastSpace > 80 ? cut.slice(0, lastSpace) : cut) + "..."
}

const files = walkSource(srcDir)
const problems = []
const groups = new Map(GROUP_ORDER.map((g) => [g, []]))

for (const { full, rel } of files) {
  const source = readFileSync(full, "utf8")
  const lines = source.split("\n")
  const header = extractHeader(lines)
  if (!header) {
    problems.push(`${rel}:1 missing top-of-file purpose comment`)
  } else {
    const group = groupFor(rel)
    groups.get(group).push({ rel, loc: lines.length, summary: summarize(header) })
  }

  if (PUBLIC_ENTRIES.has(rel)) {
    for (let i = 0; i < lines.length; i++) {
      if (/^export (async )?(function|class) /.test(lines[i])) {
        const prev = (lines[i - 1] ?? "").trim()
        if (!prev.startsWith("//") && !prev.endsWith("*/")) {
          problems.push(`${rel}:${i + 1} public export missing doc comment: ${lines[i].trim().slice(0, 80)}`)
        }
      }
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const isCommentLine = /^\s*(\/\/|\/\*|\*)/.test(line)
    for (const h of HAZARDS) {
      if (isCommentLine && h.name !== "ts-directive") continue
      if (!h.re.test(line)) continue
      const hasInline =
        h.name === "ts-directive"
          ? /@ts-(?:ignore|expect-error)\s+\S/.test(line)
          : /\/\/|\/\*/.test(line)
      let hasNearby = false
      for (let k = Math.max(0, i - 5); k < i; k++) {
        if (/^\s*(\/\/|\/\*|\*)/.test(lines[k])) {
          hasNearby = true
          break
        }
      }
      if (!hasInline && !hasNearby) {
        problems.push(`${rel}:${i + 1} undocumented ${h.name} hazard: ${line.trim().slice(0, 80)}`)
      }
    }
  }
}

const md = [
  "# FloatPrompt Code Map",
  "",
  "Auto-generated from top-of-file purpose comments across `src/` (excluding generated validators and synced `src/floatprompt.js`).",
  "Do not edit by hand. Run `node scripts/code-map.mjs` to refresh, or `node scripts/code-map.mjs --check` to verify.",
  "For pipeline flows and runtime invariants, read [ARCHITECTURE.md](ARCHITECTURE.md).",
  "",
  `Total indexed source files: **${files.length}**`,
  "",
]

for (const groupName of GROUP_ORDER) {
  const entries = groups.get(groupName)
  if (!entries.length) continue
  md.push(`## ${groupName} (${entries.length})`, "")
  md.push("| File | LOC | Purpose |")
  md.push("| --- | ---: | --- |")
  for (const e of entries) {
    md.push(`| \`${e.rel}\` | ${e.loc} | ${e.summary} |`)
  }
  md.push("")
}

const ALLOWED_DOCS = new Set(["ARCHITECTURE.md", "CODE-MAP.md"])

function runRepoHygieneChecks() {
  const docsDir = path.join(root, "docs")
  if (existsSync(docsDir)) {
    for (const entry of readdirSync(docsDir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue
      if (entry.isDirectory() || !ALLOWED_DOCS.has(entry.name)) {
        problems.push(
          `docs/${entry.name} is not allowed in docs/ (expected only ARCHITECTURE.md and CODE-MAP.md)`,
        )
      }
    }
  }

  if (existsSync(path.join(root, ".git"))) {
    try {
      const trackedExplorations = execFileSync("git", ["ls-files", "explorations"], {
        cwd: root,
        encoding: "utf8",
      }).trim()
      if (trackedExplorations) {
        for (const f of trackedExplorations.split("\n")) {
          problems.push(`${f} must not be tracked in git (explorations/ is local-only)`)
        }
      }
    } catch {
      // Skip git-tracked checks when git is unavailable (for example inside an extracted tarball).
    }
  }
}

runRepoHygieneChecks()

const output = md.join("\n")

if (problems.length > 0) {
  console.error(`Documentation gate failed (${problems.length} issue${problems.length === 1 ? "" : "s"}):`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}

if (checkOnly) {
  const existing = existsSync(mapPath) ? readFileSync(mapPath, "utf8") : ""
  if (existing !== output) {
    console.error("docs/CODE-MAP.md is out of date. Run `node scripts/code-map.mjs` and commit the updated map.")
    process.exit(1)
  }
  console.log(`Code map and doc gates passed (${files.length} files indexed, 0 undocumented hazards).`)
} else {
  writeFileSync(mapPath, output)
  console.log(`Wrote docs/CODE-MAP.md (${files.length} files indexed, 0 undocumented hazards).`)
}
