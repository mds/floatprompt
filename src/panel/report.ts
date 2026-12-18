// The record in plain words for an agent (`floatprompt read`): what was set as default, what's still an experiment,
// and for each, where it lives and what to change, its token, utility class or rule (split from cli.ts, analyzer
// round 11).

import { radiusOfCorner } from "./css-shorthands.ts"
import { FLOATDATA_SCHEMA, type FloatData, type FloatDataValue } from "./floatdata.ts"
import { isPadValue } from "./pad.ts"
import { isSpringValue, springToCss } from "./spring.ts"
import { sameValue } from "./store.ts"
import type { PlainValue } from "./types.ts"

/** A value with its unit, in the words a capture uses: 40px, #3D5AFE, on, Stack. */
export function valueWords(value: PlainValue | undefined, unit?: string): string {
  if (value === undefined) return "nothing"
  if (typeof value === "boolean") return value ? "on" : "off"
  if (typeof value === "number") return `${value}${unit ?? ""}`
  if (isPadValue(value)) return `${value.x}${unit ?? ""}, ${value.y}${unit ?? ""}`
  if (isSpringValue(value)) return springToCss(value).transition
  return String(value)
}

const nameOf = (v: FloatDataValue) => (v.group ? `${v.group} › ${v.label}` : v.label)

/** Where a value comes from, in words: the rule's selector, its stylesheet, and whether others share it. */
const ruleWords = (rule: { selector: string; sheet: string; uses: number; context?: string[]; local?: string; module?: string; others?: string[]; inherited?: boolean; uncertain?: boolean }): string => {
  const parts = [`${rule.inherited ? "inherited from" : rule.uncertain ? "probably set in" : "set in"} ${rule.selector}`]
  if (rule.local) parts.push(`the CSS Modules class ${rule.local} in ${rule.module ?? "its module"}`)
  if (rule.context?.length) parts.push(`inside ${rule.context.join(" › ")}`)
  parts.push(`(${rule.sheet})`)
  let words = parts.join(", ").replace(", (", " (")
  if (rule.uses > 1) words += `, a rule ${rule.uses} elements use`
  // An inherited value is changed on the ancestor's rule, which moves every element inside it that doesn't set its own;
  // or the element gets a value of its own.
  if (rule.inherited) words += `: change ${rule.selector}'s rule to move everything inside it that doesn't set its own, or give this element a value of its own`
  if (rule.others?.length) words += `; some sides set over it by ${rule.others.join(", ")}`
  return words
}

/**
 * Where a value went, in words, when no source line says: the elements it's on and how many, and with no rule or token
 * found, what to look for.
 */
const whereWords = (v: { target?: string; property?: string; rule?: unknown; token?: string; elements?: number; source?: string; fromBrowser?: true | "unreadable"; inline?: string }): string | undefined => {
  if (!v.target || v.source) return undefined
  const scope = v.elements && v.elements > 1 ? `applies to ${v.elements} elements matching ${v.target}` : `on ${v.target}`
  if (v.rule || v.token || v.inline) return scope
  // Nothing on the page sets it: the browser's default, so there's no line to change, only one to add.
  if (v.fromBrowser === "unreadable") return `${scope}; no stylesheet FloatPrompt can read sets it, but the page has one it can't (another origin's) that may: look there before adding a rule`
  if (v.fromBrowser) return `${scope}; the browser's default: no rule sets it, so add one where ${v.target}'s styles live`
  return `${scope}; no stylesheet rule was found for it: look for an inline style, or where ${v.target} gets its ${v.property ?? "value"}`
}

/** A token's reach and how the value follows it, in words. */
const tokenWords = (v: { token?: string; target?: string; tokenUses?: number; tokenAlias?: string; tokenUnthemed?: string; tokenSheet?: string; tokenAlso?: string[]; element?: string; rule?: { selector: string; sheet: string }; via?: { offset?: number } }): string | undefined => {
  if (!v.token || !v.target) return undefined
  // Its reach, scoped to where it's defined when that isn't :root, and the chain from the token the element's rule names.
  const within = v.target === ":root" ? "" : ` where ${v.target} applies`
  const reach = v.tokenUses && v.tokenUses > 1 ? `, used by ${v.tokenUses} rules: a change to it changes all of them${within}` : ""
  const chain = v.tokenAlias ? ` (the element's rule names ${v.tokenAlias}, built on it)` : ""
  const offset = v.via?.offset ? `; this element's value is the token's ${v.via.offset < 0 ? "less" : "plus"} ${Math.abs(v.via.offset)}px` : ""
  // When the active theme doesn't define the token, note that changing the base definition affects both themes.
  const theme = v.tokenUnthemed ? `; the page is in ${v.tokenUnthemed}, which doesn't define it: changing ${v.target}'s value changes the other theme too, or add it under ${v.tokenUnthemed} to change this one only` : ""
  // Where its definition is written, and the other definitions this change leaves as they are.
  const sheet = v.tokenSheet ? ` (${v.tokenSheet})` : ""
  const also = v.tokenAlso?.length ? `; also defined in ${v.tokenAlso.join(", ")}, which this change leaves as it is` : ""
  // The element it came from, and its rule that names the token.
  const from = v.element ? `; picked on ${v.element}${v.rule ? `, whose rule ${v.rule.selector} (${v.rule.sheet}) names it` : ""}` : ""
  return `the token ${v.token}, defined in ${v.target}${sheet}${chain}${reach}${offset}${theme}${also}${from}`
}

/** How far a change of the element's own goes in source, and where an inline one lives, in words. */
const instanceWords = (v: { inline?: string; instances?: number; elements?: number; token?: string }): string | undefined => {
  if (v.token) return undefined
  if (v.inline) return `set by the element's own style attribute (${v.inline}; in a component, its style prop): change it there`
  if (v.instances && v.instances > (v.elements ?? 1)) return `the page showed ${v.elements ?? 1}, but ${v.instances} elements share its classes: a source edit to a shared class or component changes them all`
  return undefined
}

/**
 * Where a changed value lives and what to change, the same for defaults and experiments: the token or the elements it's
 * on; the utility class or the CSS written; the rule unless a token or utility says it; the media query, instances, and
 * inline style.
 */
function changeWords(v: FloatDataValue, how: { defining?: boolean; own?: boolean }): string[] {
  const out: string[] = []
  const tw = tokenWords(v)
  if (tw) out.push(how.defining ? `${tw}: change its definition` : tw)
  else {
    if (how.defining && v.property && v.target) out.push(`${v.target} { ${v.property} }`)
    const where = whereWords(v)
    if (where) out.push(where)
  }
  if (v.utility && typeof v.utility === "object") out.push(utilityWords(v.utility))
  else if (v.css && !how.own) out.push(`written as ${v.css}`)
  if (v.rule && typeof v.rule === "object" && typeof v.rule.selector === "string" && !v.utility && !v.token) {
    const cls = v.rule.utilityClass ?? (isUtility(v.rule.selector) ? v.rule.selector.slice(1) : undefined)
    out.push(cls ? `from the utility class ${cls}: change the element's className, not the rule` : ruleWords(v.rule))
  }
  if (v.near) out.push(`between the steps of its scale; the nearest is ${v.near}, if the scale should be kept`)
  const media = mediaWords(v)
  if (media) out.push(media)
  const scope = instanceWords(v)
  if (scope) out.push(scope)
  return out
}

/** A utility class change in words: the classes, and the nearest step for a value between steps. */
const utilityWords = (u: { from: string; to: string; near?: string }): string =>
  `change the element's className from ${u.from} to ${u.to}${u.near ? ` (or ${u.near}, the nearest step, to keep the scale)` : ""}`

/** Whether a selector is one utility class (`.p-4`, `.-mt-2`): never a rule to edit. */
const isUtility = (selector: string): boolean => /^\.-?[a-z][a-z0-9-]*?-\d+(?:\\?\.\d+)?$/.test(selector.trim())

/** A token left alone because it changes in a media query, in words. */
const mediaWords = (v: { tokenMedia?: string }): string | undefined =>
  v.tokenMedia ? `follows ${v.tokenMedia}, which changes in a media query: keep the token; change this element's own value, or the token at each breakpoint` : undefined

/** One record as plain words: the values set as default, then the experiments, then anything that went wrong. */
export function recordWords(record: FloatData): string[] {
  const lines: string[] = []
  const values = Array.isArray(record.values)
    ? record.values.filter((v): v is FloatDataValue => Boolean(v && typeof v === "object" && typeof v.id === "string"))
    : []
  const byId = new Map(values.map((v) => [v.id, v]))
  // A side that moved with its all-around value is one change (one line, not five). Handles both plain ids
  // (`padding-top`) and disambiguated picked-scope ids (`div.card::padding-top`).
  const SIDE_ID = /^((?:.*::)?(?:padding|margin))-(?:top|right|bottom|left)$/
  const folded = (v: FloatDataValue) => {
    // Keep a mode suffix separate (`padding-top@phone` folds into `padding@phone`).
    const [plain, mode] = v.id.split("@")
    const all = SIDE_ID.exec(plain ?? "")?.[1] ?? radiusOfCorner(plain ?? "")
    const lead = all ? byId.get(mode ? `${all}@${mode}` : all) : undefined
    return !!lead && lead.changed && sameValue(lead.page, v.page)
  }
  lines.push(`FloatPrompt "${record.id}" (${FLOATDATA_SCHEMA}, revision ${record.revision ?? 0})${record.address ? `, ${record.address}` : ""}`)

  // The latest Set as default for each value is what it was set to (kept for legacy or programmatic records).
  const defaults = new Map<string, { value: PlainValue; time: string }>()
  for (const d of Array.isArray(record.setAsDefault) ? record.setAsDefault : []) {
    if (!d || typeof d !== "object" || typeof d.time !== "string") continue
    for (const x of Array.isArray(d.values) ? d.values : []) {
      if (!x || typeof x !== "object" || typeof x.id !== "string") continue
      defaults.set(x.id, { value: x.value, time: d.time })
    }
  }
  // A value that couldn't reach the page is under "Couldn't reach the page", never a change.
  const experiments = values.filter((v) => v.changed && !v.error && !folded(v) && !(defaults.has(v.id) && sameValue(defaults.get(v.id)!.value, v.page)))

  const formatChanged = (v: FloatDataValue): string => {
    // A rule written in rem gets the new value in rem too.
    const page = v.tokenValue ?? `${valueWords(v.page, v.unit)}${v.ruleValue ? ` (${v.ruleValue} in the rule's own unit)` : ""}`
    const parts = [`${nameOf(v)}: on page ${page}`, `in code ${v.tokenCode ?? ((v.ruleValue || /\b(?:var|calc)\(/.test(v.rule?.raw ?? "")) && v.rule?.raw ? v.rule.raw : valueWords(v.code, v.unit))}`]
    parts.push(...changeWords(v, {}))
    const d = defaults.get(v.id)
    if (d) parts.push(`set as default at ${valueWords(d.value, v.unit)}, then moved`)
    if (v.setBy === "agent") parts.push("set by an agent")
    if (v.source) parts.push(v.source)
    return `  ${parts.join(" · ")}`
  }

  if (defaults.size) {
    lines.push("")
    lines.push("Set as default. Write these into source, exactly as set, at their source lines:")
    for (const [id, d] of defaults) {
      const lead = byId.get(id)
      if (lead && folded(lead) && defaults.has(lead.id.replace(/-(?:top|right|bottom|left)(?=@|$)/, ""))) continue
      const v = byId.get(id)
      // A token whose own form isn't the panel's: its own text, what goes into its definition.
      const own = v?.tokenValue && sameValue(d.value, v.page) ? v.tokenValue : undefined
      const parts = [`${v ? nameOf(v) : id}: ${own ?? valueWords(d.value, v?.unit)}`]
      if (v) parts.push(v.code !== undefined && sameValue(v.code, d.value) ? "already in code" : `in code ${v.tokenCode ?? valueWords(v.code, v.unit)}`)
      parts.push(`set as default at ${d.time}`)
      if (v) parts.push(...changeWords(v, { defining: true, own: Boolean(own) }))
      parts.push(v?.source ?? "no source given")
      lines.push(`  ${parts.join(" · ")}`)
    }
    lines.push("")
    if (experiments.length) {
      lines.push("Experiments. On the page, not set as default: leave them out of source unless the person's words ask for them:")
      for (const v of experiments) lines.push(formatChanged(v))
    } else lines.push("No experiments: every other value matches the code.")
  } else {
    lines.push("")
    if (experiments.length) {
      lines.push("Changed values. Apply these to source at their source lines when the person asks or pasted Copy:")
      for (const v of experiments) lines.push(formatChanged(v))
    } else {
      lines.push("Every value matches the code.")
    }
  }

  const problems = values.filter((v) => v.error)
  if (problems.length) {
    lines.push("")
    lines.push("Couldn't reach the page:")
    for (const v of problems) lines.push(`  ${nameOf(v)}: ${v.error}`)
  }
  if (record.complete === false) {
    lines.push("")
    lines.push(`${record.omitted ?? "Some"} ${record.omitted === 1 ? "value was" : "values were"} left out of this record.`)
  }
  return lines
}
