// Runtime auto-healing for declarations: keeps FloatPrompt resilient without giving up its opinionated control rules. Common authoring slips (3+ text tabs -> choice, 7+ options -> select,
// missing slider min/max -> inferred bounds, DialKit `default` -> `value`, invalid extra keys, or a single broken
// control) are healed or isolated into a single-row notice with a console warning instead of bricking the whole panel.
// `checkDeclaration()`, `npx floatprompt check`, and `{ strict: true }` remain strict.

import {
  CHOICE_MAX_OPTIONS,
  chooseControl,
  FONT_WEIGHT_SNAPS,
  ICON_TABS_MAX,
  TABS_FULL_MAX_LABEL_CHARS,
  TABS_MAX_LABEL_CHARS,
  TABS_OPTION_COUNT,
} from "./choose-control.ts"
import { optionLabel, optionValue, slug } from "./code-values.ts"
import { checkDeclaration } from "./validate.ts"
import type { Declaration } from "./types.ts"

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

const TOP_GROUP_KEYS = new Set(["type", "id", "label", "controls", "open", "changed", "reset", "versions", "presets", "target", "source", "help"])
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

  // Expand legacy `type: "easing"` directly in healDeclaration too (migrating array cubic value -> curve).
  if (c.type === "easing") {
    c.type = "spring"
    if (c.mode === undefined) c.mode = "cubic"
    if (Array.isArray(c.value) && c.value.length === 4 && c.value.every((n) => typeof n === "number")) {
      if (c.curve === undefined) c.curve = c.value
      delete c.value
    }
    heals.push(`${path}: mapped "easing" to cubic spring.`)
  }

  // Infer layout: "navigation" when action carries thumb or compact.
  if (c.type === "action" && (c.thumb !== undefined || c.compact !== undefined) && c.layout === undefined) {
    c.layout = "navigation"
    heals.push(`${path}: inferred layout: "navigation" on action with preview.`)
  }

  // Normalize option controls: tabs with 3+ text items -> choice (or select if 7+), icon tabs > 5 -> choice (preserving icons).
  if (c.type === "tabs" && Array.isArray(c.options)) {
    const iconTabs = hasAllIcons(c.options, c.icons)
    const maxTabs = iconTabs ? ICON_TABS_MAX : TABS_OPTION_COUNT
    if (c.options.length > maxTabs) {
      const optCount = c.options.length
      const nextType = iconTabs ? "choice" : optCount > CHOICE_MAX_OPTIONS ? "select" : "choice"
      c.type = nextType
      if (iconTabs && isObj(c.icons)) {
        const iconMap = c.icons as Record<string, string>
        c.options = c.options.map((o) => {
          const val = typeof o === "string" ? o : isObj(o) ? optionValue(o as { label?: string; value?: string }) : undefined
          const icon = val !== undefined ? iconMap[val] : undefined
          if (!icon) return o
          return typeof o === "string" ? { label: o, value: o, icon } : { ...(o as Record<string, unknown>), icon }
        })
      }
      delete c.icons
      heals.push(`${path}: ${optCount} options exceed ${iconTabs ? "icon" : "text"} tabs limit (${maxTabs}); rendered as ${nextType}.`)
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
    if (Array.isArray(c.options) && c.options.length > CHOICE_MAX_OPTIONS) {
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
    if (Array.isArray(c.sides)) {
      c.sides = c.sides.map((side, idx) => healControl(side, `${path}/sides/${idx}`, undefined, heals, false))
    } else if (c.sides === true) {
      const baseId = typeof c.id === "string" && c.id ? c.id : (key ?? slug(typeof c.label === "string" ? c.label : "side"))
      const prop = typeof c.property === "string" ? c.property.trim().toLowerCase() : ""
      const isCorner = prop === "border-radius" || (typeof c.label === "string" && /radius|corner/i.test(c.label))
      const defs = isCorner
        ? [
            ["top-left", "Top left"],
            ["top-right", "Top right"],
            ["bottom-right", "Bottom right"],
            ["bottom-left", "Bottom left"],
          ]
        : [
            ["top", "Top"],
            ["right", "Right"],
            ["bottom", "Bottom"],
            ["left", "Left"],
          ]
      c.sides = defs.map(([suffix, sideLabel]) => ({
        id: `${baseId}-${suffix}`,
        type: "slider",
        label: sideLabel,
        value: typeof c.value === "number" ? c.value : 0,
        min: typeof c.min === "number" ? c.min : 0,
        max: typeof c.max === "number" ? c.max : 64,
        ...(typeof c.step === "number" ? { step: c.step } : {}),
        ...(typeof c.unit === "string" ? { unit: c.unit } : {}),
      }))
      heals.push(`${path}: expanded boolean sides: true into 4 side sliders.`)
    } else if (c.sides !== undefined) {
      delete c.sides
      heals.push(`${path}: removed invalid non-array sides.`)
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

  // Heal spring shorthand slips (e.g. numeric `value: 0.3`, array cubic `value`, `duration` in Time mode, or bounce >= 1).
  if (c.type === "spring") {
    if (Array.isArray(c.value) && c.value.length === 4 && c.value.every((n) => typeof n === "number")) {
      if (c.mode === undefined) c.mode = "cubic"
      if (c.curve === undefined) c.curve = c.value
      delete c.value
      heals.push(`${path}: moved 4-number spring value into cubic curve.`)
    }
    if (c.mode !== "cubic" && typeof c.duration === "number" && c.duration > 0 && c.visualDuration === undefined) {
      c.visualDuration = c.duration
      delete c.duration
      heals.push(`${path}: mapped spring duration to visualDuration.`)
    }
    if (typeof c.value === "number" && Number.isFinite(c.value) && c.value > 0) {
      c.value = { type: "spring", visualDuration: c.value, bounce: typeof c.bounce === "number" ? Math.min(0.95, Math.max(-0.95, c.bounce)) : 0.2 }
      heals.push(`${path}: converted numeric spring value to Time spring object.`)
    }
    if (isObj(c.value) && typeof c.value.bounce === "number" && (c.value.bounce >= 1 || c.value.bounce < -1)) {
      c.value = { ...c.value, bounce: Math.min(0.95, Math.max(-0.95, c.value.bounce)) }
      heals.push(`${path}: clamped spring value.bounce to ${String((c.value as Record<string, unknown>).bounce)}.`)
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

const COLOR_TEXT_RE = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgba?|hsla?|oklch)\([^)]+\))$/i
const COLOR_ALPHA_RE = /^(?:#(?:[0-9a-f]{4}|[0-9a-f]{8})|(?:rgba|hsla)\(|oklch\([^)]*\/[^)]*\))/i
const GRADIENT_TEXT_RE = /^(?:linear|radial)-gradient\(/i
const BORDER_TEXT_RE = /^(?:\d+(?:\.\d+)?px\s+){1,4}(?:solid|dashed|dotted)\s+\S/i
const OPTION_PREFIX_RE = /^(?:[A-Za-z0-9]{1,2}\s*[:.)]\s+|Option\s+\d+\s*:\s*)/i

function isHeadingOption(o: unknown): boolean {
  return isObj(o) && "heading" in o
}

function isRichOption(o: unknown): boolean {
  return (
    isObj(o) &&
    Boolean(o.desc || o.thumb || o.swatch || o.end || o.icon || o.disabled)
  )
}

function isIconOnlyChoice(c: Record<string, unknown>, nonHeading: unknown[]): boolean {
  if (c.layout === "icons") return true
  return (
    nonHeading.length > 0 &&
    nonHeading.every((o) => isObj(o) && typeof o.icon === "string" && o.icon.trim().length > 0 && !o.desc && !o.end && !o.thumb && !o.swatch)
  )
}

function optLabelText(o: unknown): string {
  if (typeof o === "string") return o
  if (isObj(o)) return optionLabel(o as { label?: string; heading?: string })
  return ""
}

function isOnOffOptions(nonHeading: unknown[]): boolean {
  if (nonHeading.length !== 2) return false
  const sorted = nonHeading.map((o) => optLabelText(o).trim().toLowerCase()).sort()
  return (sorted[0] === "off" && sorted[1] === "on") || (sorted[0] === "false" && sorted[1] === "true")
}

function tryChooseShadow(value: string): boolean {
  try {
    return chooseControl(value).type === "shadows"
  } catch {
    return false
  }
}

function tryChooseBorderMode(value: string): "all" | "sides" {
  try {
    const picked = chooseControl(value, { property: "border" })
    if (picked.type === "border" && picked.mode === "sides") return "sides"
  } catch {
    /* default to all */
  }
  return "all"
}

/** Normalizes one control into its deterministic canonical FloatPrompt control type without changing its id or value semantics. */
function normalizeControl(raw: unknown, path: string, key: string | undefined, changes: string[]): unknown {
  if (!isObj(raw)) return raw
  const c: Record<string, unknown> = { ...raw }

  // Recurse into nested groups / switchgroups first.
  if ((c.type === "group" || c.type === "switchgroup") && c.controls !== undefined) {
    c.controls = normalizeControlSet(c.controls, `${path}/controls`, changes, false)
    return c
  }

  // Upgrade sloppy `text` controls carrying CSS colors, gradients, shadows, or borders.
  if (c.type === "text" && typeof c.value === "string") {
    const v = c.value.trim()
    const prop = typeof c.property === "string" ? c.property.trim().toLowerCase() : ""
    if (v && prop !== "content") {
      if (COLOR_TEXT_RE.test(v)) {
        c.type = "color"
        delete c.full
        if (COLOR_ALPHA_RE.test(v)) c.alpha = true
        changes.push(`${path}: upgraded text color "${v}" to color control.`)
      } else if (GRADIENT_TEXT_RE.test(v)) {
        c.type = "gradient"
        delete c.full
        changes.push(`${path}: upgraded text gradient to gradient control.`)
      } else if (v.toLowerCase() !== "none" && (prop === "box-shadow" || tryChooseShadow(v))) {
        c.type = "shadows"
        delete c.full
        changes.push(`${path}: upgraded text shadow to shadows control.`)
      } else if (v.toLowerCase() !== "none" && (prop === "border" || BORDER_TEXT_RE.test(v))) {
        c.type = "border"
        c.mode = tryChooseBorderMode(v)
        delete c.full
        changes.push(`${path}: upgraded text border to border control.`)
      }
    }
  }

  // Upgrade 2-option On/Off or True/False tabs/choice to switch.
  if ((c.type === "tabs" || c.type === "choice") && Array.isArray(c.options)) {
    const nonHeading = c.options.filter((o) => !isHeadingOption(o))
    const iconOnly = c.type === "tabs" ? hasAllIcons(c.options, c.icons) : isIconOnlyChoice(c, nonHeading)
    const hasRich = nonHeading.some(isRichOption)
    if (!iconOnly && !hasRich && nonHeading.length === c.options.length && isOnOffOptions(nonHeading)) {
      const cur = String(c.value ?? "").trim().toLowerCase()
      c.type = "switch"
      c.value = cur === "on" || cur === "true"
      if (!c.label) c.label = typeof c.name === "string" && c.name ? c.name : key
      delete c.options
      delete c.icons
      delete c.full
      delete c.layout
      delete c.cap
      delete c.name
      changes.push(`${path}: upgraded On/Off options to switch.`)
      return c
    }
  }

  // Upgrade tabs with 2 long plain labels (> 9 chars, or > 15 when full) to choice.
  if (c.type === "tabs" && Array.isArray(c.options) && !hasAllIcons(c.options, c.icons)) {
    const maxChars = c.full === true ? TABS_FULL_MAX_LABEL_CHARS : TABS_MAX_LABEL_CHARS
    if (c.options.length === TABS_OPTION_COUNT && c.options.some((o) => optLabelText(o).length > maxChars)) {
      c.type = "choice"
      delete c.icons
      delete c.full
      changes.push(`${path}: upgraded long-label tabs to vertical choice list.`)
    }
  }

  // Normalize choice controls: strip repetitive A:/1. prefixes (preserving values), promote 2 short plain options to tabs, or 7+ plain to select.
  if (c.type === "choice" && Array.isArray(c.options)) {
    const nonHeading = c.options.filter((o) => !isHeadingOption(o))
    const iconOnly = isIconOnlyChoice(c, nonHeading)
    const hasRich = nonHeading.some(isRichOption)

    if (!iconOnly && nonHeading.length >= 2) {
      const prefixedCount = nonHeading.filter((o) => OPTION_PREFIX_RE.test(optLabelText(o).trim())).length
      if (prefixedCount >= 2) {
        let stripped = 0
        const cleanedOptions = c.options.map((o) => {
          if (isHeadingOption(o)) return o
          const rawLabel = optLabelText(o).trim()
          if (!OPTION_PREFIX_RE.test(rawLabel)) return o
          const nextLabel = rawLabel.replace(OPTION_PREFIX_RE, "").trim()
          if (!nextLabel) return o
          stripped++
          if (typeof o === "string") return { label: nextLabel, value: o }
          const obj = o as Record<string, unknown>
          return { ...obj, label: nextLabel, value: obj.value ?? rawLabel }
        })
        if (stripped > 0) {
          c.options = cleanedOptions
          changes.push(`${path}: stripped repetitive letter/number prefixes from choice option labels.`)
        }
      }
    }

    const updatedOptions = c.options as unknown[]
    const updatedNonHeading = updatedOptions.filter((o) => !isHeadingOption(o))
    const hasHeading = updatedNonHeading.length !== updatedOptions.length
    if (!iconOnly && !hasRich && !hasHeading && c.layout !== "strip" && c.layout !== "scroll") {
      if (
        updatedNonHeading.length === TABS_OPTION_COUNT &&
        updatedNonHeading.every((o) => optLabelText(o).length <= TABS_MAX_LABEL_CHARS)
      ) {
        c.type = "tabs"
        if (!c.label) c.label = typeof c.name === "string" && c.name ? c.name : key
        delete c.layout
        delete c.cap
        delete c.name
        changes.push(`${path}: upgraded 2-option short choice to tabs.`)
      } else if (updatedNonHeading.length > CHOICE_MAX_OPTIONS) {
        c.type = "select"
        if (!c.label) c.label = typeof c.name === "string" && c.name ? c.name : key
        delete c.layout
        delete c.cap
        delete c.name
        changes.push(`${path}: upgraded ${updatedNonHeading.length}-option choice to select.`)
      }
    }
  }

  // Attach named weight snaps to 100-900 font-weight sliders so users see [Semibold 600] instead of raw numbers.
  if (c.type === "slider" && !Array.isArray(c.snaps)) {
    const isFontWeight =
      (typeof c.property === "string" && c.property.trim().toLowerCase() === "font-weight") ||
      (typeof c.label === "string" && /^(?:font\s+)?weight$/i.test(c.label.trim()) && c.min === 100 && c.max === 900)
    if (isFontWeight) {
      c.snaps = FONT_WEIGHT_SNAPS.map((s) => ({ ...s }))
      changes.push(`${path}: attached named weight snaps to font-weight slider.`)
    }
  }

  return c
}

function isAutoFoldableChoice(node: unknown): node is Record<string, unknown> {
  if (!isObj(node) || node.type !== "choice" || !Array.isArray(node.options)) return false
  if (node.layout === "strip" || node.layout === "scroll" || node.layout === "icons") return false
  const nonHeading = node.options.filter((o) => !isHeadingOption(o))
  if (nonHeading.length < 3) return false
  if (isIconOnlyChoice(node, nonHeading)) return false
  return true
}

function wrapChoiceAsWell(c: Record<string, unknown>, key: string | undefined, open: boolean): Record<string, unknown> {
  const wellLabel =
    (typeof c.label === "string" && c.label.trim()) ||
    (typeof c.name === "string" && c.name.trim()) ||
    key ||
    "Options"
  const inner: Record<string, unknown> = {
    ...c,
    id: typeof c.id === "string" && c.id ? c.id : (key ?? slug(wellLabel)),
    name: wellLabel,
  }
  delete inner.label
  return {
    type: "group",
    label: wellLabel,
    open,
    controls: [inner],
  }
}

function normalizeControlSet(set: unknown, path: string, changes: string[], autoFoldChoices: boolean): unknown {
  if (Array.isArray(set)) {
    const normalized = set.map((item, i) => normalizeControl(item, `${path}/${i}`, undefined, changes))
    if (!autoFoldChoices || normalized.length <= 1) return normalized
    let folded = 0
    return normalized.map((item, i) => {
      if (!isAutoFoldableChoice(item)) return item
      const well = wrapChoiceAsWell(item, undefined, folded === 0)
      folded++
      changes.push(`${path}/${i}: auto-folded vertical choice "${String(well.label)}" into a collapsible chevron well.`)
      return well
    })
  }
  if (isObj(set)) {
    const entries = Object.entries(set).map(([k, v]) => [k, normalizeControl(v, `${path}/${k}`, k, changes)] as const)
    if (!autoFoldChoices || entries.length <= 1) return Object.fromEntries(entries)
    const usedKeys = new Set(entries.map(([k]) => k))
    const out: Record<string, unknown> = {}
    let folded = 0
    for (const [k, v] of entries) {
      if (!isAutoFoldableChoice(v)) {
        out[k] = v
        continue
      }
      const well = wrapChoiceAsWell(v, k, folded === 0)
      folded++
      let wellKey = `${k}Well`
      if (usedKeys.has(wellKey)) wellKey = `${k}_well`
      usedKeys.add(wellKey)
      out[wellKey] = well
      changes.push(`${path}/${k}: auto-folded vertical choice "${String(well.label)}" into a collapsible chevron well.`)
    }
    return out
  }
  return set
}

export interface NormalizeResult {
  declaration: Declaration
  changes: string[]
}

export interface NormalizeOptions {
  /** Also wrap bare root controls/rows into a collapsible TopGroup (used by `floatprompt check --fix`). */
  wrapBareRoot?: boolean
}

/**
 * Deterministically normalizes a valid declaration at runtime (and in `floatprompt check --fix`):
 * - Upgrades sloppy `text` colors/gradients/shadows/borders to typed controls
 * - Upgrades On/Off options to `switch`, 2 short plain choices to `tabs`, 2 long plain tabs to `choice`, 7+ plain choices to `select`
 * - Attaches named weight snaps to 100-900 font-weight sliders
 * - Strips repetitive letter/number option prefixes while preserving option values
 * - Auto-folds bare 3+ vertical choice lists inside multi-control top groups into collapsible chevron wells on the right control spine
 */
export function normalizeDeclaration(declaration: Declaration, options: NormalizeOptions = {}): NormalizeResult {
  const changes: string[] = []
  if (!isObj(declaration)) return { declaration, changes }
  const src = declaration as unknown as Record<string, unknown>
  const out: Record<string, unknown> = { ...src }
  // Target-mode picked elements already nest every TopGroup as a depth-1 well under the element heading.
  const canAutoFold = !src.picked

  if ("controls" in out) {
    if (isObj(out.controls)) {
      const next: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(out.controls)) {
        if (isObj(v) && v.type === "group" && v.controls !== undefined) {
          next[k] = { ...v, controls: normalizeControlSet(v.controls, `/controls/${k}/controls`, changes, canAutoFold) }
        } else {
          next[k] = normalizeControl(v, `/controls/${k}`, k, changes)
        }
      }
      out.controls = next
    } else if (Array.isArray(out.controls)) {
      out.controls = out.controls.map((v, i) => {
        if (isObj(v) && v.type === "group" && v.controls !== undefined) {
          return { ...v, controls: normalizeControlSet(v.controls, `/controls/${i}/controls`, changes, canAutoFold) }
        }
        return normalizeControl(v, `/controls/${i}`, undefined, changes)
      })
    }
  }

  for (const key of ["top", "rows"] as const) {
    if (Array.isArray(out[key])) out[key] = normalizeControlSet(out[key], `/${key}`, changes, false)
  }

  if (Array.isArray(out.groups)) {
    out.groups = out.groups.map((g, i) => {
      if (!isObj(g)) return g
      if (!("controls" in g)) return g
      return {
        ...g,
        controls: normalizeControlSet(g.controls, `/groups/${i}/controls`, changes, canAutoFold),
      }
    })
  }

  // Optional canonical group wrapping for `check --fix`: move bare root controls into a named collapsible TopGroup.
  if (options.wrapBareRoot && isObj(out.controls)) {
    const entries = Object.entries(out.controls)
    const bareEntries = entries.filter(([, v]) => isObj(v) && v.type !== "group" && v.type !== "filter")
    if (bareEntries.length > 0) {
      const groupEntries = entries.filter(([, v]) => isObj(v) && v.type === "group")
      const keepTop = entries.filter(([, v]) => isObj(v) && v.type === "filter")
      const bareGroupLabel = typeof out.panel === "string" && out.panel.trim() ? out.panel.trim() : "Controls"
      const bareControls = normalizeControlSet(Object.fromEntries(bareEntries), "/groups/0/controls", changes, canAutoFold)
      const promotedGroups: unknown[] = [
        { label: bareGroupLabel, open: true, controls: bareControls },
        ...groupEntries.map(([, v]) => v),
        ...(Array.isArray(out.groups) ? out.groups : []),
      ]
      out.groups = promotedGroups
      if (keepTop.length > 0) {
        out.controls = Object.fromEntries(keepTop)
      } else {
        delete out.controls
      }
      changes.push(`/controls: wrapped bare root controls into collapsible group "${bareGroupLabel}".`)
    }
  }

  return { declaration: out as unknown as Declaration, changes }
}
