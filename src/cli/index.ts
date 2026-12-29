// Unified `floatprompt` CLI:
//   floatprompt init [-y] [--dry-run] [--dir <path>] [--no-install]
//   floatprompt remove [-y] [--dry-run] [--dir <path>] [--no-uninstall]
//   floatprompt check <build-dir | declaration.json> [--root <dir>] [--fix]
//   floatprompt choose <value> [--property p] [--options a,b,c] [--unit u] [--label words] [--exact]
//   floatprompt section [name] [--json]
//   floatprompt catalog [--json]
//   floatprompt read <floatdata.json | capture-dir | copied.txt>

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { run as runPanelCli } from "../panel/cli.ts"
import { runInit, runRemove } from "./init.ts"

// data-floatprompt-private is a valid annotation in the host app, including in production.
const BUILD_MARKERS = /FloatPrompt page client|__floatpromptClient|data-floatprompt(?![\w-])|floatprompt\.global(?:\.min)?\.js|\/floatprompt\/src\/floatprompt\.js|\/@floatprompt\/(?:panel|floatprompt)\.js/
const MAC_APP_COMMANDS = new Set(["event", "at", "view", "find", "app", "pull", "schema"])

const HELP = `floatprompt: live design tools and agent bridge for your local dev pages.

Commands:
  floatprompt init [-y] [--dry-run]      Install floatprompt (-D), wire the dev hook, write AGENTS.md brief, and install the skill.
  floatprompt remove [-y] [--dry-run]    Remove FloatPrompt hook, AGENTS.md brief, installed skill, and package dependency.
  floatprompt check <build-dir>          Scan production assets for FloatPrompt client or panel code.
  floatprompt check <file.json> [--fix]  Validate (or --fix normalize) a FloatPrompt declaration JSON file.
  floatprompt choose <value> [flags]     Pick the right control type for a value and print declaration JSON.
  floatprompt section [name] [--json]    Print a canonical section blueprint JSON (or list all sections).
  floatprompt catalog [--json]           Print the deterministic Need -> Component -> Section catalog.
  floatprompt read <file | capture-dir>  Print changed values and comments with exact file:line locations.
`

const INIT_HELP = `floatprompt init: install floatprompt (-D), wire the dev hook, write AGENTS.md brief, and install the skill.

Usage:
  floatprompt init [-y] [--dry-run] [--dir <path>] [--no-install]

Options:
  -y, --yes       Accept defaults without prompting.
  --dry-run       Show planned changes without modifying any files.
  --dir <path>    Target project directory (defaults to current working directory).
  --no-install    Skip running the package manager install step.
  -h, --help      Show this help message and exit.
`

const REMOVE_HELP = `floatprompt remove: undo floatprompt init (unwire hook, remove AGENTS.md brief and skill, uninstall package).

Usage:
  floatprompt remove [-y] [--dry-run] [--dir <path>] [--no-uninstall]

Options:
  -y, --yes         Confirm removal without prompting.
  --dry-run         Show planned removals without modifying any files.
  --dir <path>      Target project directory (defaults to current working directory).
  --no-uninstall    Skip running the package manager uninstall step.
  -h, --help        Show this help message and exit.
`

const CHECK_HELP = `floatprompt check: verify a production build directory or validate a declaration JSON file.

Usage:
  floatprompt check <build-dir>
  floatprompt check <declaration.json> [--root <dir>] [--fix]

Options:
  --root <dir>    Repository root for resolving source "file:line" paths (declaration checks only).
  --fix           Auto-heal and normalize a declaration JSON file in place.
  -h, --help      Show this help message and exit.
`

function runPanel(argv: string[], cwd: string): { code: number; out: string; err: string } {
  let out = ""
  let err = ""
  const code = runPanelCli(argv, {
    cwd,
    out: (s) => { out += `${s}\n` },
    err: (s) => { err += `${s}\n` },
  })
  return { code, out, err }
}

function checkProductionBuild(resolved: string, label: string): { code: number; out: string; err: string } {
  const hits: string[] = []
  const errors: string[] = []
  const visited = new Set<string>()
  let scanned = 0
  let rootReal: string
  try {
    rootReal = fs.realpathSync(resolved)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { code: 2, out: "", err: `Cannot verify ${label}: ${reason}\n` }
  }
  visited.add(rootReal)

  const walk = (dir: string) => {
    const inNext = path.basename(dir) === ".next"
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch (error) {
      const rel = path.relative(resolved, dir) || "."
      const reason = error instanceof Error ? error.message : String(error)
      errors.push(`${rel}: ${reason}`)
      return
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      let stat: fs.Stats
      try {
        stat = fs.statSync(full)
      } catch (error) {
        const rel = path.relative(resolved, full) || entry.name
        const reason = error instanceof Error ? error.message : String(error)
        errors.push(`${rel}: ${reason}`)
        continue
      }
      if (stat.isDirectory()) {
        if (entry.name === "node_modules") continue
        if (inNext && (entry.name === "dev" || entry.name === "cache")) continue
        let real: string
        try {
          real = fs.realpathSync(full)
        } catch (error) {
          const rel = path.relative(resolved, full) || entry.name
          const reason = error instanceof Error ? error.message : String(error)
          errors.push(`${rel}: ${reason}`)
          continue
        }
        if (visited.has(real)) continue
        visited.add(real)
        walk(full)
        continue
      }
      if (!stat.isFile()) continue
      if (!/\.(m?js|cjs|html?|css)$/.test(entry.name)) continue
      let content: string
      try {
        content = fs.readFileSync(full, "utf8")
      } catch (error) {
        const rel = path.relative(resolved, full) || entry.name
        const reason = error instanceof Error ? error.message : String(error)
        errors.push(`${rel}: ${reason}`)
        continue
      }
      scanned++
      if (BUILD_MARKERS.test(content)) hits.push(path.relative(resolved, full))
    }
  }
  walk(resolved)
  if (hits.length) {
    return { code: 1, out: "", err: `FloatPrompt's page client is in this build:\n  ${hits.join("\n  ")}\n` }
  }
  if (errors.length) {
    return { code: 2, out: "", err: `Cannot verify ${label}: unreadable build entries:\n  ${errors.join("\n  ")}\n` }
  }
  if (scanned === 0) {
    return { code: 2, out: "", err: `Cannot verify ${label}: no built JS, HTML, or CSS files found.\n` }
  }
  return { code: 0, out: `No FloatPrompt page client in ${label}.\n`, err: "" }
}

export function runUnifiedCli(
  argv: string[],
  cwd = process.cwd(),
  packageRoot?: string,
  confirm?: (summary: string) => boolean,
): { code: number; out: string; err: string } {
  const [command, ...rest] = argv
  if (!command || command === "help" || command === "--help" || command === "-h") {
    return { code: 0, out: HELP, err: "" }
  }

  if (MAC_APP_COMMANDS.has(command)) {
    return {
      code: 2,
      out: "",
      err: `That's a FloatPrompt Mac app command: run ~/.floatprompt/bin/floatprompt ${command}\n`,
    }
  }

  if (command === "init" || command === "remove") {
    const init = command === "init"
    if (rest.includes("--help") || rest.includes("-h")) {
      return { code: 0, out: init ? INIT_HELP : REMOVE_HELP, err: "" }
    }
    const invalid = (message: string) => ({ code: 2, out: "", err: message + "\n" })
    let dir = cwd
    let yes = false
    let dryRun = false
    let skipManager = false
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i]
      if (arg === undefined) continue
      if (arg === "-y" || arg === "--yes") yes = true
      else if (arg === "--dry-run") dryRun = true
      else if (arg === "--no-install" || (!init && arg === "--no-uninstall")) skipManager = true
      else if (arg === "--dir") {
        const value = rest[++i]
        if (!value || value.startsWith("-")) return invalid("--dir requires a project directory.")
        dir = path.resolve(cwd, value)
      } else if (arg.startsWith("--dir=")) {
        const value = arg.slice("--dir=".length)
        if (!value) return invalid("--dir requires a project directory.")
        dir = path.resolve(cwd, value)
      } else return invalid("Unknown argument " + arg + ". Run floatprompt " + command + " --help.")
    }

    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return invalid("Project directory not found: " + dir)
    const manifest = path.join(dir, "package.json")
    if (fs.existsSync(manifest)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"))
        if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) throw new Error()
        const versions = [pkg.devDependencies?.floatprompt, pkg.dependencies?.floatprompt].filter(
          (v): v is string => typeof v === "string",
        )
        if (versions.some((v) => /^[\s~^=<>v]*1(?:\.|$)/.test(v))) {
          return invalid(
            init
              ? "This project uses floatprompt 1.x (now floatdoc). Resolve that dependency before installing the design tools."
              : "This project uses floatprompt 1.x (now floatdoc). Resolve that dependency manually instead of running floatprompt remove.",
          )
        }
        if (init && versions.some((v) => /^\s*(?:[~^=<>v\s]*2\.\d+\.\d+-|(?:beta|next|rc|alpha)\s*$)/i.test(v))) {
          return invalid("Upgrade the floatprompt prerelease to latest with your package manager, then run init again.")
        }
      } catch {
        return invalid("Cannot read a valid package.json in " + dir + ". Fix it before running " + command + ".")
      }
    } else if (init && !skipManager) {
      return invalid("No package.json in " + dir + ". Run init in your app folder or create a package.json with npm init -y first.")
    }
    const options = { cwd: dir, yes, dryRun, confirm }
    if (init) {
      const res = runInit({ ...options, noInstall: skipManager, packageRoot })
      if (res.dryRun) {
        return { code: 0, out: `${res.plan ?? ""}\nDry run: no files were changed.\n`, err: "" }
      }
      if (res.aborted) {
        return { code: 1, out: "", err: "Aborted. No files were changed.\n" }
      }
      const manual = !res.wired || res.wired.includes("manual")
      const lines = [
        manual ? "FloatPrompt needs a manual setup step:" : "FloatPrompt initialized:",
        `  package:   ${res.installed}`,
        `  hook:      ${res.wired ?? "manual (add <FloatPrompt /> or import 'floatprompt')"}`,
        `  AGENTS.md: ${res.agentsMd}`,
        ...(res.claudeMd ? [`  CLAUDE.md: ${res.claudeMd}`] : []),
        `  skill:     ${res.skills.length ? res.skills.join(", ") : "node_modules/floatprompt/skills/floatprompt-ui"}`,
        manual
          ? "  next:      add the hook above. See https://github.com/mds/floatprompt#manual-setup"
          : "  next:      restart your dev server if it was already running, then open your local dev URL (hide or show tools with ?float=hide and ?float).",
      ]
      return { code: 0, out: `${lines.join("\n")}\n`, err: "" }
    }
    const res = runRemove({ ...options, noUninstall: skipManager })
    if (res.dryRun) {
      return { code: 0, out: `${res.plan ?? ""}\nDry run: no files were changed.\n`, err: "" }
    }
    if (res.aborted) {
      return { code: 1, out: "", err: "Aborted. No files were changed.\n" }
    }
    const lines = [
      res.uninstalled.startsWith("kept") ? "FloatPrompt removal summary:" : "FloatPrompt removed:",
      `  package:   ${res.uninstalled}`,
      `  hook:      ${res.unwired ?? "none found"}`,
      `  AGENTS.md: ${res.agentsMd}`,
      ...(res.claudeMd ? [`  CLAUDE.md: ${res.claudeMd}`] : []),
      `  skill:     ${res.skills.length ? res.skills.join(", ") : "none found"}`,
    ]
    return { code: 0, out: `${lines.join("\n")}\n`, err: "" }
  }

  if (command === "check") {
    let hasRoot = false
    let hasFix = false
    let rootMissingValue = false
    const unknownFlags: string[] = []
    const positional: string[] = []
    let afterDashDash = false
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i]!
      if (afterDashDash) {
        positional.push(arg)
        continue
      }
      if (arg === "--") {
        afterDashDash = true
        continue
      }
      if (arg === "--help" || arg === "-h") {
        return { code: 0, out: CHECK_HELP, err: "" }
      }
      if (arg === "--fix") {
        hasFix = true
        continue
      }
      if (arg === "--root") {
        hasRoot = true
        if (i + 1 >= rest.length) {
          rootMissingValue = true
        } else {
          i++
        }
        continue
      }
      if (arg.startsWith("--root=")) {
        hasRoot = true
        continue
      }
      if (arg.startsWith("-") && arg !== "-") {
        unknownFlags.push(arg)
        continue
      }
      positional.push(arg)
    }
    if (unknownFlags.length > 0) {
      return { code: 2, out: "", err: `Unknown argument ${unknownFlags[0]}. Run floatprompt check --help.\n` }
    }
    if (rootMissingValue || hasRoot || hasFix) {
      return runPanel(argv, cwd)
    }
    if (positional.length > 1) {
      return { code: 2, out: "", err: "check takes a single build directory or declaration file. Run floatprompt check --help.\n" }
    }
    const target = positional[0]
    if (target && !target.toLowerCase().endsWith(".json")) {
      const full = path.resolve(cwd, target)
      let isDir = false
      try {
        isDir = fs.statSync(full).isDirectory()
      } catch {
        isDir = false
      }
      if (isDir) {
        return checkProductionBuild(full, target)
      }
    }
    return runPanel(argv, cwd)
  }

  if (command === "choose" || command === "section" || command === "catalog" || command === "read") {
    return runPanel(argv, cwd)
  }

  return { code: 2, out: "", err: `Unknown command "${command}". Run "floatprompt help" for usage.\n` }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const res = runUnifiedCli(process.argv.slice(2))
  if (res.out) process.stdout.write(res.out)
  if (res.err) process.stderr.write(res.err)
  process.exit(res.code)
}
