// The `floatprompt` command (plain Node, no network, so an agent runs a rule
// instead of remembering it). bin/floatprompt.mjs runs main() from the build (dist/cli.js); the tests call run().
//
//   floatprompt check <declaration.json> [--root <dir>]
//   floatprompt choose <value> [--property <p>] [--options <a,b,c>] [--unit <u>] [--label <words>] [--exact]
//   floatprompt section [name] [--json]
//   floatprompt catalog [--json]
//   floatprompt read <floatdata.json | capture folder>
//
// Exit codes, the same for every command: 0 done (a check with warnings is still 0), 1 the input is wrong (a
// declaration that doesn't pass, a value no control fits, a file that isn't floatdata/1), 2 the command was used wrong
// or a file couldn't be read.
//
// Everything a command reads is data: a declaration, a value or a record is read and reported, never run.

import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, join, resolve } from "node:path"
import {
  CHOICE_MAX_OPTIONS,
  chooseControl,
  ChooseControlError,
  TABS_FULL_MAX_LABEL_CHARS,
  TABS_MAX_LABEL_CHARS,
  type ChooseControlHints,
} from "./choose-control.ts"
import { isReviewComment, REVIEW_SCHEMA, type ReviewComment } from "./comment-data.ts"
import { COPY_HEADER, FLOATDATA_SCHEMA, type FloatData } from "./floatdata.ts"
import { healDeclaration, normalizeDeclaration } from "./heal.ts"
import { COMPONENT_PATTERNS, formatCatalogText, KNOWN_OPTION_ICONS, listSectionIds, resolveSection, SECTION_ARCHETYPES, THRESHOLDS } from "./patterns.ts"
import { recordWords } from "./report.ts"

export { recordWords, valueWords } from "./report.ts"
import { expandShortForms } from "./render/model.ts"
import type { Declaration } from "./types.ts"
import { checkDeclaration } from "./validate.ts"
import schema from "./declaration.schema.json" with { type: "json" }

/** Where a command writes, so the tests hear it. */
export interface CliIo {
  cwd: string
  out: (line: string) => void
  err: (line: string) => void
}

export const EXIT = { done: 0, wrong: 1, usage: 2 } as const

export const USAGE = `floatprompt: FloatPrompt's commands for agents. Plain Node, no network.

  floatprompt check <declaration.json> [--root <dir>] [--fix]
      Checks a declaration against FloatPrompt's schema, says plainly what's wrong, and checks that every
      source "file:line" is in this repo (a missing file or line is a warning, not a failure). Pass --fix
      to auto-heal and normalize the file in place into canonical groups, chevron wells, and control types.

  floatprompt choose <value> [--property <p>] [--options <a,b,c>] [--unit <u>] [--label <words>] [--exact]
      Prints the control chooseControl picks for a value, as JSON. A value that reads as JSON is JSON
      (24, true, [24, 0, 64]); anything else is words (16px, #3d5afe, ease-out).

  floatprompt section [name] [--json]
      Prints the canonical TopGroup JSON blueprint for a section (typography, spacing, layout, auto-layout,
      corners, fill, stroke, effects, transform, focal-point, motion, tokens, view, navigation, variants,
      content). Omit name to list all canonical sections.

  floatprompt catalog [--json]
      Prints the deterministic Need -> Component -> Section routing table and thresholds.

  floatprompt read <floatdata.json | capture folder>
      Prints the values set as default (what an agent may write into source) and, apart from them, the
      experiments, from a floatdata/1 record, a FloatPrompt capture folder's floatdata.json, or Copy values' text.

Exit codes: 0 done (warnings included), 1 the input is wrong, 2 the command was used wrong or a file couldn't be read.`

/** Runs one command. Returns its exit code. */
export function run(argv: readonly string[], io: CliIo): number {
  const [command, ...rest] = argv
  if (!command || command === "help" || command === "--help" || command === "-h") {
    io.out(USAGE)
    return command ? EXIT.done : EXIT.usage
  }
  const args = parseArgs(rest, command === "choose")
  if ("error" in args) return usage(io, args.error)
  switch (command) {
    case "check":
      return check(args, io)
    case "choose":
      return choose(args, io)
    case "section":
      return sectionCmd(args, io)
    case "catalog":
      return catalogCmd(args, io)
    case "read":
      return read(args, io)
    default:
      return usage(io, `There's no command "${command}".`)
  }
}

/** Runs the command line and exits with its code. */
export function main(argv: readonly string[] = process.argv.slice(2)): void {
  process.exitCode = run(argv, { cwd: process.cwd(), out: (l) => process.stdout.write(`${l}\n`), err: (l) => process.stderr.write(`${l}\n`) })
}

interface Args {
  positional: string[]
  flags: Record<string, string | true>
}

const FLAGS_WITH_VALUES = new Set(["root", "property", "options", "unit", "label"])
const FLAGS_ALONE = new Set(["exact", "json", "fix"])

function parseArgs(argv: readonly string[], allowCssToken = false): Args | { error: string } {
  const out: Args = { positional: [], flags: {} }
  let afterDashDash = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? ""
    if (afterDashDash) {
      out.positional.push(arg)
      continue
    }
    if (arg === "--") {
      afterDashDash = true
      continue
    }
    if (!arg.startsWith("--")) {
      out.positional.push(arg)
      continue
    }
    const [name = "", inline] = arg.slice(2).split(/=(.*)/s)
    if (FLAGS_ALONE.has(name)) out.flags[name] = true
    else if (FLAGS_WITH_VALUES.has(name)) {
      const value = inline ?? argv[++i]
      if (value === undefined) return { error: `--${name} needs a value.` }
      out.flags[name] = value
    } else if (allowCssToken && inline === undefined && out.positional.length === 0 && /^--[A-Za-z0-9_-]+$/.test(arg)) {
      // Allow bare CSS custom property tokens like `floatprompt choose --space-4 --options --space-2,--space-4`.
      out.positional.push(arg)
    } else return { error: `There's no option --${name}.` }
  }
  return out
}

function usage(io: CliIo, message: string): number {
  io.err(`${message}\n\n${USAGE}`)
  return EXIT.usage
}

/** A file's text, or the words for why it couldn't be read. */
function readText(path: string): { text: string } | { error: string } {
  try {
    return { text: readFileSync(path, "utf8") }
  } catch {
    return { error: `Couldn't read ${path}.` }
  }
}

// check

/** The folder a source's file is looked for from: the nearest folder with a .git, or where the command runs. */
export function repoRoot(from: string): string {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return dir
    if (dirname(dir) === dir) return resolve(from)
  }
}

/** Every `source` in a declaration, with where it sits. */
export function sourcesIn(value: unknown, path = ""): Array<{ path: string; source: string }> {
  if (Array.isArray(value)) return value.flatMap((v, i) => sourcesIn(v, `${path}/${i}`))
  if (typeof value !== "object" || value === null) return []
  return Object.entries(value).flatMap(([key, v]) =>
    key === "source" && typeof v === "string" ? [{ path: path || "/", source: v }] : sourcesIn(v, `${path}/${key}`),
  )
}

/** One source checked against the repo: nothing when it's there, or a warning in plain words. */
export function checkSource(source: string, root: string): string | undefined {
  const m = /^(.+?):(\d+)(?::\d+)?$/.exec(source.trim())
  if (!m?.[1] || !m[2]) return `"${source}" isn't a file:line, so it wasn't checked.`
  const file = isAbsolute(m[1]) ? m[1] : join(root, m[1])
  const line = Number(m[2])
  let isFile = false
  try {
    isFile = statSync(file).isFile()
  } catch {
    isFile = false
  }
  if (!isFile) return `${m[1]} isn't in this repo (looked in ${root}).`
  const lines = readFileSync(file, "utf8").split("\n").length
  if (line < 1 || line > lines) return `${m[1]} has ${lines} lines, so line ${line} isn't there.`
  return undefined
}

/** The value at a JSON pointer like /controls/radius, or nothing. */
function at(value: unknown, pointer: string): unknown {
  let node = value
  for (const key of pointer.split("/").slice(1)) {
    if (typeof node !== "object" || node === null) return undefined
    node = (node as Record<string, unknown>)[key.replace(/~1/g, "/").replace(/~0/g, "~")]
  }
  return node
}

/** The fields a control of a type takes, from the schema: every control's, and its own type's. */
function fieldsOf(type: unknown): Set<string> {
  const defs = schema.$defs as Record<string, { properties?: Record<string, unknown> }>
  const own = type === "textarea" ? "text" : type === "group" ? "groupFields" : String(type)
  return new Set([...Object.keys(defs.control?.properties ?? {}), ...Object.keys(defs[own]?.properties ?? {}), ...(type === "group" ? ["controls"] : [])])
}

/**
 * The schema's problems, plainly: the lines that only repeat another (an if/then that failed because of a problem
 * already listed, a field "unevaluated" only because its control failed, a short form's shape reported once per
 * type) are left out, and a field a control doesn't take is named as such.
 */
export function plainProblems(declaration: unknown, problems: readonly string[]): string[] {
  const split = (p: string) => {
    const i = p.indexOf(": ")
    return i < 0 ? { path: "", what: p } : { path: p.slice(0, i), what: p.slice(i + 2) }
  }
  const parts = problems.map(split)
  const others = (path: string, self: string) => parts.some((q) => q.path === path && q.what !== self && !/^must (?:be object|match ")|^must NOT have unevaluated/.test(q.what))
  const out: string[] = []
  for (const { path, what } of parts) {
    if (/^must match "(?:then|else|if)" schema$/.test(what)) continue
    if (what === "must be object" && others(path, what)) continue
    const extra = /^must NOT have unevaluated properties \((.+)\)$/.exec(what)
    let line = `${path}: ${what}`
    if (extra?.[1]) {
      const node = at(declaration, path) as { type?: unknown } | undefined
      if (fieldsOf(node?.type).has(extra[1])) {
        // The field is the control's own, so it's "unevaluated" only because the control failed: here, or in a part.
        if (others(path, what) || parts.some((q) => q.path.startsWith(`${path}/`))) continue
      } else line = `${path}: a ${String(node?.type ?? "control")} has no field "${extra[1]}".`
    }
    if (!out.includes(line)) out.push(line)
  }
  return out
}

/** One rule warning on a valid declaration (skills/floatprompt-ui/rules.md). */
export interface RuleWarning {
  path: string
  words: string
}

/**
 * Checks a schema-valid declaration against FloatPrompt's skill thresholds (skills/floatprompt-ui/rules.md).
 * Returns plain-English warnings (never blocks drawing, same as missing source lines).
 */
export function checkRules(declaration: unknown): RuleWarning[] {
  if (typeof declaration !== "object" || declaration === null) return []
  const d = declaration as Record<string, unknown>
  const warnings: RuleWarning[] = []
  const warn = (path: string, words: string) => warnings.push({ path, words })

  let leafControls = 0
  let topGroups = 0
  let initialOpenRows = 0
  let hasFilter = false

  const entriesOf = (controls: unknown, basePath: string): Array<{ key: string; path: string; node: Record<string, unknown> }> => {
    if (Array.isArray(controls)) {
      return controls
        .map((node, i) => ({ key: String(i), path: `${basePath}/${i}`, node }))
        .filter((e): e is { key: string; path: string; node: Record<string, unknown> } => typeof e.node === "object" && e.node !== null)
    }
    if (typeof controls === "object" && controls !== null) {
      return Object.entries(controls as Record<string, unknown>)
        .map(([key, node]) => ({ key, path: `${basePath}/${key}`, node }))
        .filter((e): e is { key: string; path: string; node: Record<string, unknown> } => typeof e.node === "object" && e.node !== null)
    }
    return []
  }

  const checkCopy = (path: string, text: unknown) => {
    if (typeof text === "string" && text.includes("\u2014")) warn(path, "Remove em dashes from panel copy (FloatPrompt rules.md).")
  }

  const checkOptionCopy = (path: string, options: unknown) => {
    if (!Array.isArray(options)) return
    for (const o of options) {
      if (typeof o === "string") checkCopy(path, o)
      else if (typeof o === "object" && o !== null) {
        const obj = o as Record<string, unknown>
        checkCopy(path, obj.label)
        checkCopy(path, obj.desc)
        checkCopy(path, obj.heading)
      }
    }
  }

  const BUILTIN_LABELS = new Set(["reset", "theme", "appearance", "settings", "set as default"])

  const walk = (controls: unknown, basePath: string, depth: number, ancestorOpen: boolean, parentWellLabel?: string) => {
    const items = entriesOf(controls, basePath)
    const nonGroupItems = items.filter((i) => i.node.type !== "group")
    const hasMixedFull = nonGroupItems.length > 1 && nonGroupItems.some((i) => (i.node.type === "text" || i.node.type === "textarea") && i.node.full === true)
    if (hasMixedFull) {
      for (const item of nonGroupItems) {
        if ((item.node.type === "text" || item.node.type === "textarea") && item.node.full === true) {
          warn(item.path, "Only use full: true when the field sits alone under its own heading (FloatPrompt rules.md).")
        }
      }
    }

    for (const { path, node } of items) {
      const type = String(node.type ?? "")
      const label = typeof node.label === "string" ? node.label : ""
      checkCopy(path, label)
      checkCopy(path, node.help)
      checkCopy(path, node.text)
      checkCopy(path, node.detail)
      checkCopy(path, node.hint)
      checkCopy(path, node.note)
      checkOptionCopy(path, node.options)
      if (Array.isArray(node.groups)) {
        for (const g of node.groups) {
          if (typeof g === "object" && g !== null) {
            const gn = g as Record<string, unknown>
            checkCopy(path, gn.label)
            checkOptionCopy(path, gn.options)
          }
        }
      }

      if (type === "filter") {
        hasFilter = true
        continue
      }

      const isRecoveryNotice =
        type === "notice" &&
        typeof node.text === "string" &&
        node.text.startsWith('Skipped "') &&
        typeof node.detail === "string"
      if (!isRecoveryNotice && (type === "note" || type === "hint" || type === "notice" || node.note !== undefined || node.hint !== undefined)) {
        warn(path, "Omit prose notes and hints from normal panels unless explicitly requested (FloatPrompt rules.md).")
      }
      if (type === "readonly" || node.readonly === true || node.follows !== undefined || node.expr !== undefined) {
        warn(path, "Omit uneditable readout fields (readonly, follows, expr) from normal panels unless requested (FloatPrompt rules.md).")
      }
      if (label && BUILTIN_LABELS.has(label.trim().toLowerCase())) {
        warn(path, `"${label}" is built into FloatPrompt. Do not duplicate built-in Reset, Theme, Settings, or Set as default controls.`)
      }

      if (type === "group") {
        if (depth === 0) topGroups++
        if (depth >= 2) warn(path, "No well inside a well: keep groups at most two levels deep (top group -> well -> rows).")
        const open = node.open !== false
        if (ancestorOpen) initialOpenRows++
        const childItems = entriesOf(node.controls, `${path}/controls`)
        if (depth === 1 && childItems.length === 1) {
          const only = childItems[0]!.node
          const onlyType = String(only.type ?? "")
          const isAllowedSingle =
            onlyType === "switchgroup" ||
            (onlyType === "slider" && Array.isArray(only.sides) && only.sides.length > 0) ||
            (onlyType === "choice" && Array.isArray(only.options) && only.options.length >= 2)
          if (!isAllowedSingle) {
            warn(path, "Single-row chevron well: remove the well wrapper and move the row up into its parent group.")
          }
        }
        walk(node.controls, `${path}/controls`, depth + 1, ancestorOpen && open, label)
        continue
      }

      if (type === "switchgroup") {
        if (depth >= 2) warn(path, "No well inside a well: keep groups and switchgroups at most two levels deep (top group -> well -> rows).")
        const lowerSw = label.trim().toLowerCase()
        if (lowerSw === "shadow" || lowerSw === "shadows" || lowerSw === "box shadow") {
          warn(path, 'Use built-in type: "shadows" for CSS box-shadow instead of a switchgroup with manual sliders.')
        } else if (lowerSw === "border" || lowerSw === "stroke") {
          warn(path, 'Use built-in type: "border" for CSS borders instead of a switchgroup.')
        }
        leafControls++
        if (ancestorOpen) initialOpenRows++
        walk(node.controls, `${path}/controls`, depth + 1, ancestorOpen && node.value === true, label)
        continue
      }

      if (parentWellLabel && label) {
        const wellWord = parentWellLabel.trim().toLowerCase()
        const lowerLabel = label.trim().toLowerCase()
        if (wellWord.length >= 3 && lowerLabel.startsWith(`${wellWord} `) && lowerLabel.length > wellWord.length + 1) {
          warn(path, `Drop repeated group or well name "${parentWellLabel}" from child label "${label}".`)
        }
      }

      if (parentWellLabel && parentWellLabel.trim().toLowerCase() === "typography" && (type === "text" || type === "textarea")) {
        warn(path, "Keep copy fields (text/textarea) in their own Content group or well separate from Typography styling.")
      }

      if (type === "text" && typeof node.value === "string") {
        const v = node.value.trim()
        const prop = typeof node.property === "string" ? node.property.trim().toLowerCase() : ""
        if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) || /^(?:rgba?|hsla?|oklch)\(/i.test(v)) {
          warn(path, 'Never use type: "text" for a color value; use type: "color".')
        } else if (/^(?:linear|radial)-gradient\(/i.test(v)) {
          warn(path, 'Never use type: "text" for a gradient; use type: "gradient".')
        } else if (v && v.toLowerCase() !== "none" && (prop === "box-shadow" || (() => { try { return chooseControl(v).type === "shadows" } catch { return false } })())) {
          warn(path, 'Never use type: "text" for a box-shadow; use type: "shadows".')
        } else if (v && v.toLowerCase() !== "none" && (prop === "border" || /^(?:\d+(?:\.\d+)?px\s+){1,4}(?:solid|dashed|dotted)\s+\S/i.test(v))) {
          warn(path, 'Never use type: "text" for a border; use type: "border".')
        } else if (/^-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|deg|ms|s|%)$/i.test(v)) {
          warn(path, 'Never use type: "text" for a length or numeric value; use type: "slider" or "number".')
        }
      }

      const checkIconName = (iconName: unknown) => {
        if (typeof iconName !== "string") return
        const t = iconName.trim()
        if (!t || t.startsWith("<svg")) return
        if (!KNOWN_OPTION_ICONS.has(t)) {
          warn(path, `Unknown built-in icon "${t}". Use a verified OPTION_ICONS name or inline <svg>.`)
        }
      }

      if (type === "slider") {
        checkIconName(node.startIcon)
        checkIconName(node.endIcon)
        const isFontWeight =
          (typeof node.property === "string" && node.property.trim().toLowerCase() === "font-weight") ||
          (typeof node.label === "string" && /^(?:font\s+)?weight$/i.test(node.label.trim()) && node.min === 100 && node.max === 900)
        if (isFontWeight && !Array.isArray(node.snaps)) {
          warn(path, "Attach named weight snaps (Thin..Black) to 100-900 font-weight sliders so users see named weights in the bar.")
        }
      }

      leafControls++
      if (ancestorOpen) initialOpenRows++

      const optLabelOf = (o: unknown): string =>
        typeof o === "string" ? o : typeof o === "object" && o !== null && typeof (o as { label?: unknown }).label === "string" ? (o as { label: string }).label : ""
      const optIsRich = (o: unknown): boolean =>
        typeof o === "object" &&
        o !== null &&
        Boolean((o as Record<string, unknown>).desc || (o as Record<string, unknown>).thumb || (o as Record<string, unknown>).swatch || (o as Record<string, unknown>).end || (o as Record<string, unknown>).disabled)
      const isOnOffPair = (opts: unknown[]): boolean => {
        if (opts.length !== 2) return false
        const lower = opts.map((o) => optLabelOf(o).trim().toLowerCase()).sort()
        return (lower[0] === "off" && lower[1] === "on") || (lower[0] === "false" && lower[1] === "true")
      }

      const isIconPickerLabel = (text: unknown): boolean =>
        typeof text === "string" && /(?:^|\s)icons?$/i.test(text.trim())
      const isVisualSwatchLabel = (text: unknown): boolean =>
        typeof text === "string" && /\b(?:backdrop|background|gradient|palette|theme|surface|tint|swatch(?:es)?)\b/i.test(text.trim())
      const isVisualFillWord = (text: string): boolean =>
        /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text) ||
        /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|(?:repeating-)?(?:linear|radial|conic)-gradient)\(/i.test(text)
      const optHasIcon = (o: unknown): boolean =>
        typeof o === "object" && o !== null && typeof (o as Record<string, unknown>).icon === "string" && ((o as Record<string, unknown>).icon as string).trim().length > 0
      const optHasVisual = (o: unknown): boolean => {
        if (typeof o === "string") return isVisualFillWord(o.trim())
        if (typeof o !== "object" || o === null) return false
        const obj = o as Record<string, unknown>
        if (obj.swatch || obj.thumb) return true
        return typeof obj.value === "string" && isVisualFillWord(obj.value.trim())
      }

      if (type === "choice") {
        if (node.layout === "scroll") {
          warn(path, 'Avoid layout: "scroll" on choice lists. Wrap tall lists in a collapsible chevron well instead.')
        }
        const rawOpts = Array.isArray(node.options) ? node.options : []
        const isHeading = (o: unknown): boolean => typeof o === "object" && o !== null && "heading" in (o as Record<string, unknown>)
        const opts = rawOpts.filter((o) => !isHeading(o))
        for (const o of opts) if (typeof o === "object" && o !== null) checkIconName((o as Record<string, unknown>).icon)
        const hasHeading = opts.length !== rawOpts.length
        const allIcons = opts.length > 0 && opts.every(optHasIcon)
        const anyRich = opts.some(optIsRich)
        const anyVisual = opts.some(optHasVisual)
        if (isOnOffPair(opts)) {
          warn(path, 'Use type: "switch" instead of a 2-option On/Off choice.')
        }
        if (isIconPickerLabel(node.label) && opts.length > 0 && !allIcons) {
          warn(path, 'Icon selection controls must pass an "icon" (icon name or inline <svg>) on every option so FloatPrompt renders the actual icons instead of text names.')
        }
        const visualNamed =
          isVisualSwatchLabel(node.label) ||
          isVisualSwatchLabel(node.name) ||
          (!node.label && isVisualSwatchLabel(parentWellLabel))
        if (visualNamed && opts.length > 0 && !anyVisual && !allIcons) {
          warn(path, 'Visual fill choices (backdrops, gradients, palettes, themes) should pass a "swatch" (CSS color or gradient) on each option so each row shows a preview square.')
        }
        if (!allIcons) {
          for (const o of opts) {
            const optText = optLabelOf(o).trim()
            if (/^[A-Za-z0-9]{1,2}\s*[:.)]\s+/.test(optText) || /^option\s+\d+\s*:/i.test(optText) || optText.includes(":")) {
              warn(
                path,
                `Avoid letter/number prefixes and colons in option label "${optText}". Use plain short names and put extra detail in "end" or "desc".`,
              )
              break
            }
          }
          const fitsTabs = !hasHeading && opts.length === 2 && !anyRich && opts.every((o) => optLabelOf(o).length <= TABS_MAX_LABEL_CHARS)
          if (fitsTabs) warn(path, 'A 2-option choice with short labels should use type: "tabs" instead of a vertical list.')
          else if (opts.length > CHOICE_MAX_OPTIONS && !anyRich) {
            warn(path, `A ${opts.length}-option choice should use type: "select" (dropdown) for ${CHOICE_MAX_OPTIONS + 1}+ options.`)
          } else if (opts.length >= 3 && depth === 1 && items.length > 1 && node.layout !== "strip" && !d.picked) {
            warn(
              path,
              `Every vertical choice list alongside sibling controls should live in its own collapsible chevron well (type: "group") so it collapses independently.`,
            )
          }
          const onFixedSpine = Boolean(label) || items.length > 1
          if (onFixedSpine && node.layout !== "strip") {
            const overflowOpt = opts.find((o) => {
              const obj = typeof o === "object" && o !== null ? (o as Record<string, unknown>) : undefined
              const leadChars = obj?.swatch || obj?.icon ? 3 : obj?.thumb ? 5 : 0
              const endStr = typeof obj?.end === "string" ? obj.end : ""
              const endChars = endStr ? endStr.length + 2 : 0
              return optLabelOf(o).trim().length + leadChars + endChars > 14
            })
            if (overflowOpt) {
              warn(
                path,
                `Option "${optLabelOf(overflowOpt).trim()}" will truncate on the 108px right spine. Shorten the label/end note or move this choice into its own unlabeled collapsible well.`,
              )
            }
          }
        }
      }

      if (type === "select" && isIconPickerLabel(node.label)) {
        warn(path, 'Use type: "choice" (or "tabs" for 2-5) with "icon" on every option for icon pickers so FloatPrompt renders the actual icons instead of text names.')
      }

      if (type === "tabs") {
        const opts = Array.isArray(node.options) ? node.options : []
        if (typeof node.icons === "object" && node.icons !== null) {
          for (const iconVal of Object.values(node.icons as Record<string, unknown>)) checkIconName(iconVal)
        }
        const allIcons =
          (typeof node.icons === "object" && node.icons !== null && Object.keys(node.icons as Record<string, unknown>).length >= opts.length) ||
          (opts.length > 0 && opts.every((o) => typeof o === "object" && o !== null && "icon" in (o as Record<string, unknown>)))
        if (!allIcons && isOnOffPair(opts)) {
          warn(path, 'Use type: "switch" instead of a 2-option On/Off tabs control.')
        }
        if (opts.length >= 3 && !allIcons) warn(path, "Never put 3 or more text options side by side in tabs. Use choice (3-6) or select (7+).")
        if (!allIcons) {
          const maxChars = node.full === true ? TABS_FULL_MAX_LABEL_CHARS : TABS_MAX_LABEL_CHARS
          const tooLong = opts.map(optLabelOf).find((t) => t.length > maxChars)
          if (tooLong) {
            warn(
              path,
              `Tab label "${tooLong}" is ${tooLong.length} characters (max ${maxChars} for side-by-side tabs). Shorten the label or use type: "choice" (vertical list).`,
            )
          }
        }
      }
    }
  }

  checkCopy("/", d.panel)
  if (typeof d.foot === "object" && d.foot !== null) {
    const foot = d.foot as Record<string, unknown>
    checkCopy("/foot", foot.status)
    if (typeof foot.notice === "object" && foot.notice !== null) {
      const n = foot.notice as Record<string, unknown>
      checkCopy("/foot/notice", n.text)
      checkCopy("/foot/notice", n.detail)
    }
  }
  if (d.hint !== undefined || d.note !== undefined) {
    warn("/", "Omit top-level prose hints/notes from normal panels unless requested (FloatPrompt rules.md).")
  }
  const checkBareRoot = (set: unknown, prefix: string) => {
    const entries = Array.isArray(set) ? set : set && typeof set === "object" ? Object.values(set as Record<string, unknown>) : []
    const hasBare = entries.some((raw) => {
      if (!raw || typeof raw !== "object") return false
      const t = (raw as Record<string, unknown>).type
      return t !== "group" && t !== "filter"
    })
    if (hasBare) {
      warn(
        prefix,
        'Every control must live inside a named collapsible group in "groups" so it has a title and chevron toggle (never place bare controls at the panel root in top, controls, or rows).',
      )
    }
  }
  checkBareRoot(d.top, "/top")
  checkBareRoot(d.controls, "/controls")
  checkBareRoot(d.rows, "/rows")
  walk(d.top, "/top", 0, true)
  walk(d.controls, "/controls", 0, true)
  if (Array.isArray(d.groups)) {
    for (let i = 0; i < d.groups.length; i++) {
      const g = d.groups[i]
      if (!g || typeof g !== "object") continue
      const gn = g as Record<string, unknown>
      topGroups++
      const open = gn.open !== false
      initialOpenRows++
      const groupLabel = typeof gn.label === "string" ? gn.label : undefined
      if (groupLabel) checkCopy(`/groups/${i}`, groupLabel)
      checkCopy(`/groups/${i}`, gn.help)
      walk(gn.controls, `/groups/${i}/controls`, 1, open, groupLabel)
    }
  }
  walk(d.rows, "/rows", 0, true)

  if (hasFilter && leafControls > 0 && leafControls < 25) {
    warn("/", `Panel has ${leafControls} controls: omit { "type": "filter" } (FloatPrompt builds Filter into Settings and auto-enables it at 25+ controls).`)
  }
  if (initialOpenRows > 12) {
    warn("/", `${initialOpenRows} rows start open on load: collapse secondary groups/wells so around 8 rows start open.`)
  }

  return warnings
}

function check(args: Args, io: CliIo): number {
  const [file, ...extra] = args.positional
  if (!file || extra.length) return usage(io, "check takes one declaration file.")
  const root = typeof args.flags.root === "string" ? resolve(io.cwd, args.flags.root) : repoRoot(io.cwd)
  const direct = resolve(io.cwd, file)
  const path = !existsSync(direct) && typeof args.flags.root === "string" && existsSync(resolve(root, file)) ? resolve(root, file) : direct
  const read = readText(path)
  if ("error" in read) {
    io.err(read.error)
    return EXIT.usage
  }
  let declaration: unknown
  try {
    declaration = JSON.parse(read.text)
  } catch (error) {
    io.err(`${file} isn't JSON: ${error instanceof Error ? error.message : String(error)}`)
    return EXIT.usage
  }
  // The same steps floatPrompt() takes before drawing: short forms expanded, then the schema.
  const problems: string[] = []
  let targetDecl = expandShortForms(declaration, problems)
  if (args.flags.fix) {
    const healed = healDeclaration(targetDecl)
    const normalized = normalizeDeclaration(healed.declaration as Declaration, { wrapBareRoot: true })
    targetDecl = normalized.declaration
    const applied = [...healed.heals, ...normalized.changes]
    const formatted = `${JSON.stringify(targetDecl, null, 2)}\n`
    if (applied.length > 0 || formatted !== read.text) {
      writeFileSync(path, formatted, "utf8")
      io.out(applied.length ? `Normalized ${file} (${applied.length} change${applied.length === 1 ? "" : "s"}):` : `Formatted ${file}.`)
      for (const line of applied) io.out(`  ${line}`)
    }
    problems.length = 0
  }
  problems.push(...checkDeclaration(targetDecl))
  const plain = plainProblems(targetDecl, problems)
  const warnings = sourcesIn(targetDecl)
    .map(({ path: at, source }) => ({ at, words: checkSource(source, root) }))
    .filter((w): w is { at: string; words: string } => w.words !== undefined)
  const ruleWarnings = plain.length ? [] : checkRules(targetDecl)
  if (plain.length) {
    io.out(`${file} can't be drawn. Fix these and check again:`)
    for (const p of plain) io.out(`  ${p}`)
  } else io.out(`${file} is a valid FloatPrompt declaration.`)
  if (warnings.length) {
    io.out(warnings.length === 1 ? "1 source to look at:" : `${warnings.length} sources to look at:`)
    for (const w of warnings) io.out(`  ${w.at}: ${w.words}`)
  }
  if (ruleWarnings.length) {
    io.out(ruleWarnings.length === 1 ? "1 design rule to look at:" : `${ruleWarnings.length} design rules to look at:`)
    for (const w of ruleWarnings) io.out(`  ${w.path}: ${w.words}`)
  }
  return plain.length ? EXIT.wrong : EXIT.done
}

// choose

/** A value as typed: JSON when it reads as JSON (24, true, [24, 0, 64], "words"), words otherwise (16px, #fff). */
export function readValue(text: string): unknown {
  const t = text.trim()
  if (/^(?:-?\d|\[|\{|"|true$|false$|null$)/.test(t)) {
    try {
      return JSON.parse(t)
    } catch {
      return text
    }
  }
  return text
}

/** Splits comma-separated options while keeping commas inside parentheses (like cubic-bezier(0.22, 1, 0.36, 1)) intact. */
function splitOptions(raw: string): string[] {
  const out: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch === "(") depth++
    else if (ch === ")" && depth > 0) depth--
    else if (ch === "," && depth === 0) {
      const part = raw.slice(start, i).trim()
      if (part) out.push(part)
      start = i + 1
    }
  }
  const last = raw.slice(start).trim()
  if (last) out.push(last)
  return out
}

function choose(args: Args, io: CliIo): number {
  const [rawText, ...extra] = args.positional
  if (extra.length) return usage(io, 'choose takes one value. Quote it when it has spaces: floatprompt choose "0 4px 16px #0003".')
  const hints: ChooseControlHints = {}
  if (typeof args.flags.property === "string") hints.property = args.flags.property
  if (typeof args.flags.unit === "string") hints.unit = args.flags.unit
  if (typeof args.flags.label === "string") hints.label = args.flags.label
  if (typeof args.flags.options === "string") hints.options = splitOptions(args.flags.options)
  if (args.flags.exact) hints.exact = true
  // Default value to the first option when --options is provided without a redundant positional value.
  const text = rawText ?? (typeof hints.options?.[0] === "string" ? hints.options[0] : undefined)
  if (text === undefined) return usage(io, 'choose takes one value. Quote it when it has spaces: floatprompt choose "0 4px 16px #0003".')
  try {
    io.out(JSON.stringify(chooseControl(readValue(text), hints), null, 2))
    return EXIT.done
  } catch (error) {
    if (!(error instanceof ChooseControlError)) throw error
    io.err(`No control fits: ${error.message}`)
    return EXIT.wrong
  }
}

// section & catalog

function sectionCmd(args: Args, io: CliIo): number {
  const [name, ...extra] = args.positional
  if (extra.length) return usage(io, "section takes at most one section name.")
  if (!name) {
    if (args.flags.json) {
      io.out(JSON.stringify(SECTION_ARCHETYPES.map(({ id, label, category, aliases, when }) => ({ id, label, category, aliases, when })), null, 2))
      return EXIT.done
    }
    io.out("Canonical FloatPrompt sections (run: floatprompt section <name>):")
    for (const s of SECTION_ARCHETYPES) {
      io.out(`  ${s.id.padEnd(13)} ${s.label.padEnd(15)} ${s.when}`)
    }
    return EXIT.done
  }
  const match = resolveSection(name)
  if (!match) {
    // Non-failing guidance: list valid section names instead of throwing a hard error.
    if (args.flags.json) {
      io.out(JSON.stringify({ found: false, query: name, available: listSectionIds() }, null, 2))
    } else {
      io.out(`No built-in section named "${name}". Available sections: ${listSectionIds().join(", ")}.`)
    }
    return EXIT.done
  }
  if (args.flags.json) {
    io.out(JSON.stringify(match, null, 2))
    return EXIT.done
  }
  io.out(JSON.stringify(match.group, null, 2))
  return EXIT.done
}

function catalogCmd(args: Args, io: CliIo): number {
  if (args.positional.length) return usage(io, "catalog takes no positional arguments.")
  if (args.flags.json) {
    io.out(JSON.stringify({ thresholds: THRESHOLDS, components: COMPONENT_PATTERNS, sections: SECTION_ARCHETYPES }, null, 2))
    return EXIT.done
  }
  io.out(formatCatalogText())
  return EXIT.done
}

// read

function sanitizeInline(value: string): string {
  if (!/[\r\n\u2028\u2029\x00-\x1f\x7f]/.test(value)) return value
  return JSON.stringify(value).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")
}

function quoteInline(value: string): string {
  return JSON.stringify(value).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function isValidFloatValue(v: unknown): boolean {
  if (!isPlainObject(v)) return false
  if (typeof v.id !== "string" || typeof v.label !== "string") return false
  if (v.group !== undefined && typeof v.group !== "string") return false
  if (v.rule !== undefined) {
    if (!isPlainObject(v.rule) || typeof v.rule.selector !== "string" || typeof v.rule.sheet !== "string") return false
    if (v.rule.context !== undefined && !Array.isArray(v.rule.context)) return false
    if (v.rule.others !== undefined && !Array.isArray(v.rule.others)) return false
  }
  if (v.utility !== undefined) {
    if (!isPlainObject(v.utility) || typeof v.utility.from !== "string" || typeof v.utility.to !== "string") return false
  }
  if (v.tokenAlso !== undefined && !Array.isArray(v.tokenAlso)) return false
  return true
}

function isValidFloatDefault(d: unknown): boolean {
  if (!isPlainObject(d)) return false
  if (typeof d.time !== "string") return false
  if (d.values !== undefined) {
    if (!Array.isArray(d.values)) return false
    if (!d.values.every((x) => isPlainObject(x) && typeof x.id === "string")) return false
  }
  return true
}

function formatViewport(vp: unknown): string | undefined {
  if (typeof vp === "string" && vp.trim()) return sanitizeInline(vp.trim())
  if (vp && typeof vp === "object") {
    const v = vp as { width?: unknown; height?: unknown }
    if (typeof v.width === "number" && Number.isFinite(v.width) && typeof v.height === "number" && Number.isFinite(v.height)) {
      return `${v.width}x${v.height}`
    }
  }
  return undefined
}

/** The records in a file's text: one floatdata/1 record, a list of them, or Copy values' text (its line, then a record). */
export function parseRecords(text: string): { records: FloatData[]; comments?: ReviewComment[]; viewport?: string } | { error: string } {
  let body = text.trim()
  if (body.startsWith(COPY_HEADER)) body = body.slice(COPY_HEADER.length).trim()
  else if (!body.startsWith("{") && !body.startsWith("[")) {
    const brace = body.indexOf("{")
    if (brace > 0 && /^(?:Edited with )?FloatPrompt/.test(body.slice(0, brace))) body = body.slice(brace)
  }
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    return { error: "This isn't JSON, or Copy values' text." }
  }
  const review = data && typeof data === "object" && "schema" in data && data.schema === REVIEW_SCHEMA ? data : undefined
  let comments: ReviewComment[] | undefined
  let viewport: string | undefined
  if (review) {
    if (!("comments" in review) || !Array.isArray(review.comments) || !review.comments.every(isReviewComment)) return { error: "The review has an invalid comment list." }
    if (!("panels" in review) || !Array.isArray(review.panels)) return { error: "The review has no panels list." }
    comments = review.comments
    if ("viewport" in review) viewport = formatViewport((review as { viewport?: unknown }).viewport)
  }
  const wrapped =
    typeof data === "object" &&
    data !== null &&
    !Array.isArray(data) &&
    (review || (data as { schema?: unknown }).schema === FLOATDATA_SCHEMA) &&
    Array.isArray((data as { panels?: unknown }).panels)
  const list = wrapped ? (data as { panels: unknown[] }).panels : Array.isArray(data) ? data : [data]
  const records: FloatData[] = []
  for (const [i, r] of list.entries()) {
    const where = list.length > 1 ? `Record ${i + 1}` : "The record"
    if (!isPlainObject(r)) return { error: `${where} isn't an object.` }
    const rec = r as Partial<FloatData>
    const recSchema = rec.schema ?? (wrapped ? FLOATDATA_SCHEMA : undefined)
    if (recSchema !== FLOATDATA_SCHEMA) return { error: `${where}'s schema is ${JSON.stringify(rec.schema)}, not "${FLOATDATA_SCHEMA}".` }
    if (!Array.isArray(rec.values)) return { error: `${where} has no values list.` }
    if (!rec.values.every(isValidFloatValue)) return { error: `${where} has an invalid values entry.` }
    if (rec.setAsDefault !== undefined) {
      if (!Array.isArray(rec.setAsDefault)) return { error: `${where}'s setAsDefault isn't a list.` }
      if (!rec.setAsDefault.every(isValidFloatDefault)) return { error: `${where} has an invalid setAsDefault entry.` }
    }
    records.push({ ...rec, schema: FLOATDATA_SCHEMA, setAsDefault: rec.setAsDefault ?? [] } as FloatData)
  }
  if (!records.length && !comments?.length) return { error: "There are no records in it." }
  const out: { records: FloatData[]; comments?: ReviewComment[]; viewport?: string } = { records }
  if (comments) out.comments = comments
  if (viewport) out.viewport = viewport
  return out
}

function read(args: Args, io: CliIo): number {
  const [given, ...extra] = args.positional
  if (!given || extra.length) return usage(io, "read takes one floatdata.json, or a capture folder.")
  let path = resolve(io.cwd, given)
  try {
    if (statSync(path).isDirectory()) {
      path = join(path, "floatdata.json")
      if (!existsSync(path)) {
        io.err(`There's no floatdata.json in ${given}. A capture includes this file only for design changes, defaults or comments.`)
        return EXIT.usage
      }
    }
  } catch {
    io.err(`Couldn't read ${given}.`)
    return EXIT.usage
  }
  const text = readText(path)
  if ("error" in text) {
    io.err(text.error)
    return EXIT.usage
  }
  const parsed = parseRecords(text.text)
  if ("error" in parsed) {
    io.err(`${given} isn't a ${FLOATDATA_SCHEMA} record. ${parsed.error}`)
    return EXIT.wrong
  }
  const pct = (n: number) => `${Math.round(n * 100)}%`
  const fallbackViewport = parsed.viewport ?? formatViewport(parsed.records[0]?.viewport)
  for (const c of parsed.comments ?? []) {
    const vp = formatViewport(c.viewport) ?? fallbackViewport
    const where = [
      c.target.component ? sanitizeInline(c.target.component) : undefined,
      c.target.source ? sanitizeInline(c.target.source) : undefined,
      c.target.label ? "label " + quoteInline(c.target.label) : undefined,
      c.target.text ? "text " + quoteInline(c.target.text) : undefined,
      `pin ${pct(c.x)}, ${pct(c.y)}`,
      c.area ? `area ${pct(c.area.x)},${pct(c.area.y)} ${pct(c.area.width)}x${pct(c.area.height)}` : undefined,
      vp ? `viewport ${vp}` : undefined,
      c.attached ? undefined : "target unavailable",
    ]
      .filter(Boolean)
      .join(", ")
    io.out(`Comment on ${sanitizeInline(c.target.selector)} at ${sanitizeInline(c.page)}${where ? ` (${where})` : ""}`)
    if (c.selectedText) io.out("  Selected text: " + quoteInline(c.selectedText))
    io.out(c.text)
  }
  parsed.records.forEach((record, i) => {
    if (i) io.out("")
    for (const line of recordWords(record)) io.out(line)
  })
  return EXIT.done
}
