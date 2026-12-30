// The declaration, made ready to draw: short forms expanded, every value control given its id and label, and the
// panel's sections listed in the order they draw. Plain data, so it can be checked before anything touches the page.

import { chooseControl, ChooseControlError } from "../choose-control.ts"
import { codeValue, slug } from "../code-values.ts"
import type { Control, ControlSet, Declaration, TopGroup } from "../types.ts"

export { codeValue, slug }

/** A section of the panel: one band between lines. */
export type Section =
  | { kind: "header" }
  | { kind: "wait" }
  | { kind: "top"; controls: Control[] }
  | { kind: "group"; group: TopGroup & { controls: Control[]; picked?: boolean; promoted?: string } }
  | { kind: "rows"; controls: Control[] }
  | { kind: "foot" }

/** Control types that hold a FloatValue. */
export const VALUE_TYPES = new Set([
  "slider",
  "number",
  "switch",
  "tabs",
  "choice",
  "select",
  "color",
  "text",
  "textarea",
  "image",
  "playback",
  "pad",
  "spring",
  "gradient",
  "shadows",
  "border",
  "token",
  "switchgroup",
])

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

/**
 * Expands DialKit's short forms in a controls object before the schema sees it: `radius: [24, 0, 64]` is a slider,
 * `visible: true` a switch, `accent: "#a78bfa"` a color. chooseControl decides, from what the value is. A short form
 * chooseControl can't read is left as written, so the schema says what's wrong with it.
 */
export function expandShortForms(declaration: unknown, problems: string[]): unknown {
  if (!isPlainObject(declaration)) return declaration
  const walk = (set: unknown, path: string): unknown => {
    if (Array.isArray(set)) return set.map((c, i) => walkControl(c, `${path}/${i}`, undefined))
    if (!isPlainObject(set)) return set
    return Object.fromEntries(Object.entries(set).map(([key, c]) => [key, walkControl(c, `${path}/${key}`, key)]))
  }
  const walkControl = (c: unknown, path: string, key: string | undefined): unknown => {
    if (isPlainObject(c) && c.type === "easing") {
      const next: Record<string, unknown> = { ...c, type: "spring", mode: c.mode ?? "cubic" }
      if (Array.isArray(next.value) && next.value.length === 4 && next.value.every((n) => typeof n === "number")) {
        if (next.curve === undefined) next.curve = next.value
        delete next.value
      }
      if (key !== undefined && next.label === undefined) next.label = key
      return next
    }
    if (isPlainObject(c) && typeof c.type === "string") {
      return "controls" in c ? { ...c, controls: walk(c.controls, `${path}/controls`) } : c
    }
    if (key === undefined) return c
    try {
      return { ...chooseControl(c, { label: key }), label: key }
    } catch (error) {
      if (error instanceof ChooseControlError) problems.push(`${path}: ${error.message}`)
      return c
    }
  }
  const out: Record<string, unknown> = { ...declaration }
  if ("controls" in out) out.controls = walk(out.controls, "/controls")
  for (const key of ["top", "rows"] as const) if (Array.isArray(out[key])) out[key] = walk(out[key], `/${key}`)
  if (Array.isArray(out.groups)) {
    out.groups = out.groups.map((g, i) => (isPlainObject(g) && "controls" in g ? { ...g, controls: walk(g.controls, `/groups/${i}/controls`) } : g))
  }
  return out
}

/** A controls object or list, as a list whose controls each carry an id and a label. */
export function listControls(set: ControlSet | undefined): Control[] {
  if (!set) return []
  if (Array.isArray(set)) return set.map((c) => ({ ...c }))
  return Object.entries(set).map(([key, c]) => {
    const unlabeledChoice = c.type === "choice" && Boolean((c as { name?: string }).name) && c.label === undefined
    return { ...c, id: c.id ?? key, ...(unlabeledChoice ? {} : { label: c.label ?? key }) } as Control
  })
}

/** Fills in ids, labels and nested lists, so the renderer never guesses. */
function prepare(controls: Control[], seen: Set<string>, problems: string[], path: string): Control[] {
  const out: Control[] = []
  for (const [i, raw] of controls.entries()) {
    const c = { ...raw } as Control & { controls?: ControlSet }
    const where = `${path}/${i}`
    // A choice with only a name aligns on the right control spine without a left label; its name is for screen readers.
    if (c.label === undefined && c.id !== undefined && !(c.type === "choice" && (c as { name?: string }).name)) c.label = c.id
    if (c.type === "group" || c.type === "switchgroup") c.controls = prepare(listControls(c.controls), seen, problems, `${where}/controls`)
    if (VALUE_TYPES.has(c.type)) {
      const id = c.id ?? (c.label ? slug(c.label) : undefined)
      if (!id) {
        problems.push(`${where}: a ${c.type} needs an id or a label, so it can't be drawn.`)
        continue
      }
      if (seen.has(id)) {
        problems.push(`${where}: the id "${id}" is used twice, so the second one isn't drawn. Give each control its own id.`)
        continue
      }
      seen.add(id)
      c.id = id
    }
    if (c.label === undefined && c.type === "action") c.label = c.id ?? "Run"
    out.push(c as Control)
  }
  return out
}

export interface PanelModel {
  declaration: Declaration
  sections: Section[]
}

/**
 * Lists the panel's sections in the order they draw: header, top rows, controls, groups, rows, foot. A panel that picks
 * has Select an element (or the element) first.
 */
export function buildModel(declaration: Declaration, problems: string[]): PanelModel {
  const seen = new Set<string>()
  const sections: Section[] = []
  if (declaration.header) sections.push({ kind: "header" })

  // Pick element sits in the header when a header is present; otherwise it renders as the first row.
  const top = prepare([...(declaration.pick && !declaration.header ? [PICK_ROW] : []), ...(declaration.top ?? [])], seen, problems, "/top")
  // With a header, Spacing grips is the header's icon, so its row isn't drawn.
  const topRows = declaration.header ? top.filter((c) => !isGripsRow(c)) : top
  if (topRows.length) sections.push({ kind: "top", controls: topRows })

  // Under the header (and Filter, when present) of a panel that picks: Select an element while Target waits for a pick.
  if (declaration.header && declaration.pick) sections.push({ kind: "wait" })

  const groups = (declaration.groups ?? []).map((g, i) => ({ ...g, controls: prepare(listControls(g.controls), seen, problems, `/groups/${i}/controls`) }))
  // A picked element heads its own groups: one top group named for the element, with its property groups folded inside as wells.
  if (declaration.picked && groups.length) {
    // With other elements like it, a switch first: its values change them all, or it alone.
    const same = declaration.same && declaration.same.count > 1 ? [{ type: "switch", id: SAME_ID, label: "Edit all instances", value: declaration.same.on } as Control] : []
    sections.push({ kind: "group", group: { label: declaration.picked, picked: true, controls: [...same, ...groups.map((g) => ({ ...g, type: "group" }) as Control)] } })
  }

  // Previously edited picked elements stack at the top, right above the declared sections.
  for (const [i, pg] of (declaration.promoted ?? []).entries()) {
    const controls = prepare(listControls(pg.controls), seen, problems, `/promoted/${i}/controls`)
    if (controls.length) sections.push({ kind: "group", group: { ...pg, open: pg.open ?? false, promoted: pg.scope, controls } })
  }

  const pushDeclaredBody = (
    src: { top?: Control[]; controls?: ControlSet; groups?: TopGroup[]; rows?: Control[] },
    prefix: string,
    includeGroups: boolean,
  ) => {
    if (src.top?.length) {
      const belowTop = prepare(src.top, seen, problems, `${prefix}/top`)
      if (belowTop.length) sections.push({ kind: "top", controls: belowTop })
    }
    let run: Control[] = []
    const flush = () => {
      if (run.length) sections.push({ kind: "rows", controls: run })
      run = []
    }
    for (const c of prepare(listControls(src.controls), seen, problems, `${prefix}/controls`)) {
      if (c.type === "group") {
        flush()
        sections.push({ kind: "group", group: { ...c, type: "group", label: c.label ?? "Group", controls: c.controls as Control[] } })
      } else run.push(c)
    }
    flush()
    if (includeGroups) {
      for (const [i, g] of (src.groups ?? []).entries()) {
        const controls = prepare(listControls(g.controls), seen, problems, `${prefix}/groups/${i}/controls`)
        sections.push({ kind: "group", group: { ...g, controls } })
      }
    }
    const rows = prepare(src.rows ?? [], seen, problems, `${prefix}/rows`)
    if (rows.length) sections.push({ kind: "rows", controls: rows })
  }

  if (declaration.picked) {
    if (declaration.below) pushDeclaredBody(declaration.below, "/below", true)
  } else {
    pushDeclaredBody({ controls: declaration.controls }, "", false)
    for (const g of groups) sections.push({ kind: "group", group: g })
    const rows = prepare(declaration.rows ?? [], seen, problems, "/rows")
    if (rows.length) sections.push({ kind: "rows", controls: rows })
  }
  if (declaration.foot || declaration.header) sections.push({ kind: "foot" })
  return { declaration, sections }
}

/** The picked element's All like it switch: panel state, never a value. */
export const SAME_ID = "floatprompt-same"

/** Pick element's action id: the renderer wires it to picking, not to onAction. */
export const PICK_ACTION = "floatprompt-pick"
/** The words on Pick element, and on it while picking. */
export const PICK_WORDS = { start: "Pick element", stop: "Stop picking" }
const PICK_ROW: Control = { type: "action", id: PICK_ACTION, label: PICK_WORDS.start }

/** The Spacing grips row, which the header shows as its icon. */
// Its name is how a declaration marks it: a top switch named Spacing grips.
export const isGripsRow = (c: Control): boolean => c.type === "switch" && c.label === "Spacing grips"

/** The grips switch in the declaration's top rows, if it has one. */
export const gripsControl = (declaration: Declaration): Control | undefined => declaration.top?.find(isGripsRow)
