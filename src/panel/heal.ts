// Runtime auto-healing for declarations: keeps FloatPrompt resilient without giving up its opinionated control rules. Common authoring slips (3+ text tabs -> choice, 7+ options -> select,
// missing slider min/max -> inferred bounds, DialKit `default` -> `value`, invalid extra keys, or a single broken
// control) are healed or isolated into a single-row notice with a console warning instead of bricking the whole panel.
// `checkDeclaration()`, `npx floatprompt check`, and `{ strict: true }` remain strict.

import { chooseControl, ICON_TABS_MAX, TABS_OPTION_COUNT } from "./choose-control.ts"
import { optionValue } from "./code-values.ts"
import { checkDeclaration } from "./validate.ts"
import type { Control, Declaration } from "./types.ts"

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

const ROOT_KEYS = new Set([
  "$schema",
  "panel",
  "controls",
  "top",
  "groups",
  "rows",
  "foot",
  "presets",
  "modes",
  "labels",
  "header",
  "grid",
  "motion",
  "versions",
  "pick",
  "picked",
  "same",
  "status",
  "notice",
  "noticeDismissed",
  "corner",
  "simple",
  "pill",
])

/** Valid control keys per type (in addition to shared ControlBase keys) for stripping unknown extra properties. */
const BASE_CONTROL_KEYS = new Set([
  "type",
  "id",
  "label",
  "source",
  "target",
  "property",
  "rule",
  "tokenRaw",
  "tokenAlias",
  "tokenMedia",
  "element",
  "tokenSheet",
  "tokenAlso",
  "tokenUnthemed",
  "inline",
  "instances",
  "fromBrowser",
  "tokenUses",
  "via",
  "token",
  "unit",
  "help",
  "reason",
  "state",
])

const TYPE_EXTRA_KEYS: Record<string, Set<string>> = {
  slider: new Set(["value", "min", "max", "step", "startIcon", "endIcon", "showValue", "marks", "snap", "snaps", "scale", "presets", "typed", "tokens", "sides", "sidesOpen", "sidesMode"]),
  number: new Set(["value", "min", "max", "step", "tokens"]),
  switch: new Set(["value"]),
  tabs: new Set(["value", "options", "icons", "full"]),
  choice: new Set(["value", "options", "name", "layout", "cap"]),
  select: new Set(["value", "options", "groups", "faces"]),
  color: new Set(["value", "alpha", "tokens", "snaps", "follows", "swatchOf", "expr"]),
  text: new Set(["value", "full"]),
  textarea: new Set(["value", "full"]),
  filter: new Set(["value", "count"]),
  image: new Set(["value", "images"]),
  playback: new Set(["value", "max"]),
  pad: new Set(["value", "x", "y", "min", "max", "step", "labels", "full", "invertY"]),
  spring: new Set(["value", "mode", "visualDuration", "bounce", "stiffness", "damping", "mass", "duration", "curve", "open"]),
  gradient: new Set(["value", "open"]),
  shadows: new Set(["value"]),
  border: new Set(["value", "mode"]),
  token: new Set(["value", "tokens", "open"]),
  group: new Set(["controls", "open", "changed", "reset", "versions", "presets"]),
  switchgroup: new Set(["value", "controls"]),
  action: new Set(["pending", "layout", "thumb", "compact"]),
  readonly: new Set(["value"]),
  mixed: new Set([]),
  note: new Set(["text"]),
  hint: new Set(["text"]),
  notice: new Set(["text", "detail"]),
}

const OPTION_TYPES = new Set(["tabs", "choice", "select"])

/** Extracts the first selectable option's value from an options array. */
function firstOptionValue(options: unknown[]): string | undefined {
  for (const o of options) {
    if (typeof o === "string") return o
    if (isObj(o)) {
      const val = optionValue(o as { label?: string; value?: string; heading?: string })
      if (val !== undefined) return val
    }
  }
  return undefined
}

/** Whether every option in a tabs control has a matching icon in `icons`. */
function hasAllIcons(options: unknown[], icons: unknown): boolean {
  if (!isObj(icons) || !options.length) return false
  return options.every((o) => {
    const val = typeof o === "string" ? o : isObj(o) ? optionValue(o as { label?: string; value?: string; heading?: string }) : undefined
    return val !== undefined && typeof icons[val] === "string" && (icons[val] as string).length > 0
  })
}

/** Strips unknown keys that would fail `additionalProperties: false` on a control, noting what was removed. */
function stripUnknownKeys(c: Record<string, unknown>, path: string, heals: string[]): void {
  const type = typeof c.type === "string" ? c.type : undefined
  if (!type || !(type in TYPE_EXTRA_KEYS)) return
  const allowed = TYPE_EXTRA_KEYS[type]!
  for (const k of Object.keys(c)) {
    if (!BASE_CONTROL_KEYS.has(k) && !allowed.has(k)) {
      delete c[k]
      heals.push(`${path}: ignored unsupported property "${k}" on ${type}.`)
    }
  }
}

const TOP_GROUP_KEYS = new Set(["type", "id", "label", "controls", "open", "changed", "reset", "target", "source", "help"])
const CHOICE_LAYOUTS = new Set(["compact", "scroll", "strip", "icons"])

/** Heals one control object in place (returning a new object) and recurses into nested groups/switchgroups. */
function healControl(raw: unknown, path: string, key: string | undefined, heals: string[], isolate: boolean): Record<string, unknown> | unknown {
  if (!isObj(raw)) return raw
  const c: Record<string, unknown> = { ...raw }

  // DialKit-style `default` -> `value` when `value` is omitted.
  if ("default" in c && c.value === undefined) {
    c.value = c.default
    delete c.default
    heals.push(`${path}: mapped "default" to "value".`)
  }

  // Empty string labels fail minLength: 1; fall back to key or drop.
  if (c.label === "") {
    if (key) c.label = key
    else delete c.label
  }

  // Normalize option controls: tabs with 3+ text items -> choice (or select if 7+), icon tabs > 5 -> choice/select.
  if (c.type === "tabs" && Array.isArray(c.options)) {
    const iconTabs = hasAllIcons(c.options, c.icons)
    const maxTabs = iconTabs ? ICON_TABS_MAX : TABS_OPTION_COUNT
    if (c.options.length > maxTabs) {
      const nextType = c.options.length > 6 ? "select" : "choice"
      c.type = nextType
      if (!iconTabs || nextType === "select") delete c.icons
      heals.push(`${path}: ${c.options.length} options exceed ${iconTabs ? "icon" : "text"} tabs limit (${maxTabs}); rendered as ${nextType}.`)
    } else if (c.options.length === 1) {
      c.type = "choice"
      delete c.icons
      heals.push(`${path}: 1 option isn't enough for tabs; rendered as choice.`)
    }
  }

  // `choice` with disallowed layout or 7+ plain options.
  if (c.type === "choice") {
    if (c.layout !== undefined && (typeof c.layout !== "string" || !CHOICE_LAYOUTS.has(c.layout))) {
      heals.push(`${path}: ignored unsupported choice layout "${String(c.layout)}".`)
      delete c.layout
    }
    if (Array.isArray(c.options) && c.options.length > 6) {
      const hasRich = c.options.some((o) => isObj(o) && ("swatch" in o || "thumb" in o || "desc" in o || "end" in o || "icon" in o))
      if (!hasRich) {
        c.type = "select"
        delete c.layout
        delete c.cap
        delete c.compact
        delete c.name
        heals.push(`${path}: ${c.options.length} options on choice; rendered as select.`)
      }
    }
  }

  // Fill missing `value` on option controls from the first option.
  if (typeof c.type === "string" && OPTION_TYPES.has(c.type) && Array.isArray(c.options) && c.value === undefined) {
    const first = firstOptionValue(c.options)
    if (first !== undefined) {
      c.value = first
      heals.push(`${path}: defaulted missing value to "${first}".`)
    }
  }

  // Heal sliders missing min/max or with inverted/invalid step.
  if (c.type === "slider") {
    const bound = typeof c.target === "string" && typeof c.property === "string"
    if (typeof c.value !== "number" && !bound) {
      const coerced = typeof c.value === "string" ? Number(c.value) : NaN
      c.value = Number.isFinite(coerced) ? coerced : (typeof c.min === "number" ? c.min : 0)
      heals.push(`${path}: defaulted slider value to ${String(c.value)}.`)
    }
    if (typeof c.min !== "number" || typeof c.max !== "number") {
      const probe = typeof c.value === "number" ? c.value : 0
      const inferred = chooseControl(probe, {
        ...(typeof c.unit === "string" ? { unit: c.unit } : {}),
        ...(typeof c.property === "string" ? { property: c.property } : {}),
      })
      const infMin = inferred.type === "slider" ? inferred.min : 0
      const infMax = inferred.type === "slider" ? inferred.max : Math.max(100, probe * 2 || 100)
      if (typeof c.min !== "number") c.min = Math.min(infMin, probe)
      if (typeof c.max !== "number") c.max = Math.max(infMax, probe, (c.min as number) + 1)
      heals.push(`${path}: inferred slider bounds [${String(c.min)}, ${String(c.max)}].`)
    }
    if (typeof c.min === "number" && typeof c.max === "number") {
      if (c.min > c.max) {
        const tmp = c.min
        c.min = c.max
        c.max = tmp
        heals.push(`${path}: swapped inverted slider min/max.`)
      } else if (c.min === c.max) {
        c.max = c.min + 100
        heals.push(`${path}: widened equal slider min/max to [${c.min}, ${c.max}].`)
      }
    }
    if (typeof c.step === "number" && !(c.step > 0)) {
      delete c.step
      heals.push(`${path}: removed non-positive slider step.`)
    }
  }

  // Heal switch / switchgroup missing boolean value.
  if (c.type === "switch" || c.type === "switchgroup") {
    if (typeof c.value !== "boolean") {
      c.value = c.value === "true" || c.value === 1
      heals.push(`${path}: coerced ${c.type} value to ${String(c.value)}.`)
    }
  }

  // Heal text / textarea missing string value (when not bound to page).
  if ((c.type === "text" || c.type === "textarea") && typeof c.value !== "string") {
    const bound = typeof c.target === "string" && typeof c.property === "string"
    if (!bound) {
      c.value = c.value === undefined || c.value === null ? "" : String(c.value)
      heals.push(`${path}: defaulted ${c.type} value to string.`)
    }
  }

  // Heal number missing numeric value (when not bound to page).
  if (c.type === "number" && typeof c.value !== "number") {
    const bound = typeof c.target === "string" && typeof c.property === "string"
    if (!bound) {
      const coerced = typeof c.value === "string" ? Number(c.value) : NaN
      c.value = Number.isFinite(coerced) ? coerced : (typeof c.min === "number" ? c.min : 0)
      heals.push(`${path}: defaulted number value to ${String(c.value)}.`)
    }
  }

  // Heal spring shorthand slips (e.g. numeric `value: 0.3` or bounce >= 1).
  if (c.type === "spring") {
    if (typeof c.value === "number" && Number.isFinite(c.value) && c.value > 0) {
      c.value = { type: "spring", visualDuration: c.value, bounce: typeof c.bounce === "number" ? Math.min(0.95, Math.max(-0.95, c.bounce)) : 0.2 }
      heals.push(`${path}: converted numeric spring value to Time spring object.`)
    }
    if (typeof c.bounce === "number" && (c.bounce >= 1 || c.bounce < -1)) {
      c.bounce = Math.min(0.95, Math.max(-0.95, c.bounce))
      heals.push(`${path}: clamped spring bounce to ${String(c.bounce)}.`)
    }
    if (typeof c.visualDuration === "number" && c.visualDuration <= 0) {
      c.visualDuration = 0.3
      heals.push(`${path}: defaulted non-positive spring visualDuration to 0.3.`)
    }
  }

  // Recurse into nested groups / switchgroups.
  if ((c.type === "group" || c.type === "switchgroup") && c.controls !== undefined) {
    c.controls = healControlSet(c.controls, `${path}/controls`, heals, isolate)
  }

  stripUnknownKeys(c, path, heals)
  return c
}

/** Validates one control in isolation; if still invalid after healing, replaces only that control with a quiet notice. */
function isolateIfInvalid(c: unknown, path: string, key: string | undefined, heals: string[]): unknown {
  if (!isObj(c)) {
    heals.push(`${path}: skipped non-object control.`)
    return { type: "notice", text: `Skipped "${key ?? path}": expected a control object.` }
  }
  const probeId = typeof c.id === "string" && c.id ? c.id : (key ?? "control")
  const errs = checkDeclaration({ controls: { [probeId]: c } })
  if (!errs.length) return c
  const label = typeof c.label === "string" && c.label ? c.label : probeId
  const reason = errs[0]!.replace(/^\/controls\/[^:/]+(?::\s*|\/)/, "")
  heals.push(`${path}: isolated invalid control "${label}" (${reason}).`)
  return {
    type: "notice",
    text: `Skipped "${label}"`,
    detail: reason,
  }
}

function healControlSet(set: unknown, path: string, heals: string[], isolate = false): unknown {
  if (Array.isArray(set)) {
    return set.map((item, i) => {
      const next = healControl(item, `${path}/${i}`, undefined, heals, isolate)
      return isolate ? isolateIfInvalid(next, `${path}/${i}`, undefined, heals) : next
    })
  }
  if (isObj(set)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(set)) {
      const next = healControl(v, `${path}/${k}`, k, heals, isolate)
      out[k] = isolate ? isolateIfInvalid(next, `${path}/${k}`, k, heals) : next
    }
    return out
  }
  return set
}

export interface HealResult {
  declaration: Declaration
  heals: string[]
  problems: string[]
}

/**
 * Auto-heals common declaration mistakes so FloatPrompt renders cleanly instead of bricking the whole panel.
 * Pass 1 fixes known authoring slips (3+ text tabs -> choice, missing slider bounds, DialKit `default`, unknown keys).
 * Pass 2 (only if schema problems still remain) isolates any remaining broken control into a single-row notice so the
 * rest of the panel still renders and works.
 */
export function healDeclaration(declaration: unknown): HealResult {
  const heals: string[] = []
  if (!isObj(declaration)) {
    return { declaration: declaration as Declaration, heals, problems: checkDeclaration(declaration) }
  }

  const runPass = (src: Record<string, unknown>, isolate: boolean): Record<string, unknown> => {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(src)) {
      if (!ROOT_KEYS.has(k)) {
        heals.push(`/${k}: ignored unknown root property "${k}".`)
        continue
      }
      out[k] = v
    }
    if ("controls" in out) out.controls = healControlSet(out.controls, "/controls", heals, isolate)
    for (const key of ["top", "rows"] as const) {
      if (Array.isArray(out[key])) out[key] = healControlSet(out[key], `/${key}`, heals, isolate)
    }
    if (Array.isArray(out.groups)) {
      out.groups = out.groups
        .filter((g, i) => {
          if (isObj(g)) return true
          heals.push(`/groups/${i}: skipped non-object group.`)
          return false
        })
        .map((g, i) => {
          const group: Record<string, unknown> = {}
          for (const [gk, gv] of Object.entries(g as Record<string, unknown>)) {
            if (!TOP_GROUP_KEYS.has(gk)) {
              heals.push(`/groups/${i}/${gk}: ignored unknown group property "${gk}".`)
              continue
            }
            group[gk] = gv
          }
          if (typeof group.label !== "string" || !group.label.trim()) {
            group.label = `Section ${i + 1}`
            heals.push(`/groups/${i}: defaulted missing group label to "${String(group.label)}".`)
          }
          if ("controls" in group) {
            group.controls = healControlSet(group.controls, `/groups/${i}/controls`, heals, isolate)
          } else {
            group.controls = {}
            heals.push(`/groups/${i}: defaulted missing group controls to {}.`)
          }
          return group
        })
    }
    return out
  }

  let next = runPass(declaration, false)
  let problems = checkDeclaration(next)
  if (problems.length) {
    next = runPass(next, true)
    problems = checkDeclaration(next)
  }
  return { declaration: next as unknown as Declaration, heals, problems }
}
