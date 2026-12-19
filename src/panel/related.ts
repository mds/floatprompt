// Matches declared controls that affect a picked element:
// 1. Controls whose CSS custom property (`property: "--foo"`) is referenced by rules or inline styles on the picked
//    element or its descendants (including variable alias chains).
// 2. Controls (or groups) whose explicit `target` selector matches the picked element or a descendant inside it.
// Matched controls are surfaced as proxy rows inside the picked element's panel so adjusting them routes directly
// back to the declared scope (live preview, subscribe callbacks, single Values count, clean FloatData, Cmd-Z undo).

import { isOwn } from "./bind.ts"
import { listControls, VALUE_TYPES } from "./render/model.ts"
import type { FloatStore } from "./store.ts"
import type { Control, ControlSet, Declaration, SwitchControl, TopGroup } from "./types.ts"

/** Internal id prefix for declared controls mirrored inside a picked element's panel. */
export const DECLARED_PROXY = "__fp_declared__:"

export const proxyId = (id: string): string => `${DECLARED_PROXY}${id}`

export const declaredIdOf = (id: string | undefined): string | undefined =>
  typeof id === "string" && id.startsWith(DECLARED_PROXY) ? id.slice(DECLARED_PROXY.length) : undefined

/** Internal id prefix for modified picked-element controls promoted into the main panel. */
export const PICKED_PROXY = "__fp_picked__:"
const PICKED_PROXY_SEP = "::"

export const pickedProxyId = (scope: string, id: string): string => `${PICKED_PROXY}${encodeURIComponent(scope)}${PICKED_PROXY_SEP}${id}`

export function pickedProxyOf(id: string | undefined): { scope: string; id: string } | undefined {
  if (typeof id !== "string" || !id.startsWith(PICKED_PROXY)) return undefined
  const rest = id.slice(PICKED_PROXY.length)
  const sep = rest.indexOf(PICKED_PROXY_SEP)
  if (sep < 0) return undefined
  try {
    return { scope: decodeURIComponent(rest.slice(0, sep)), id: rest.slice(sep + PICKED_PROXY_SEP.length) }
  } catch {
    return undefined
  }
}

export const isProxyId = (id: string | undefined): boolean => Boolean(declaredIdOf(id) || pickedProxyOf(id))

const ROOT_SELECTOR = /^(:root|html|body|\*)$/i
const VAR_REF = /var\(\s*(--[A-Za-z0-9_-]+)/g
const PSEUDO = /::?(?:before|after|first-line|first-letter|placeholder|backdrop|selection|marker|hover|focus|focus-visible|focus-within|active|visited)\b/gi
const MAX_SUBTREE = 250

function extractVars(cssText: string, into: Set<string>): void {
  if (!cssText.includes("var(")) return
  VAR_REF.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = VAR_REF.exec(cssText)) !== null) {
    if (m[1]) into.add(m[1])
  }
}

function stripPseudos(selectorText: string): string {
  return selectorText
    .split(",")
    .map((part) => part.replace(PSEUDO, "").trim())
    .filter(Boolean)
    .join(", ")
}

function isFloatPromptRule(selectorText: string): boolean {
  return selectorText.includes("data-floatprompt") || selectorText.includes("floatprompt-")
}

function collectSubtree(element: Element): Element[] {
  const out: Element[] = [element]
  const stack: Element[] = [element]
  while (stack.length && out.length < MAX_SUBTREE) {
    const cur = stack.pop()!
    for (let i = cur.children.length - 1; i >= 0; i--) {
      const child = cur.children[i]!
      if (isOwn(child)) continue
      out.push(child)
      if (out.length >= MAX_SUBTREE) break
      stack.push(child)
    }
  }
  return out
}

function safeMatches(el: Element, selector: string): boolean {
  try {
    return el.matches(selector)
  } catch {
    return false
  }
}

function matchesSubtree(selector: string, element: Element): boolean {
  const sel = selector.trim()
  if (!sel || ROOT_SELECTOR.test(sel)) return false
  try {
    return element.matches(sel) || element.querySelector(sel) !== null
  } catch {
    return false
  }
}

/**
 * Collects every CSS custom property (`--name`) referenced by inline styles or matching stylesheet rules on `element`
 * or its descendants, following up to 3 hops of `:root` / element variable aliases (`--a: var(--b)`).
 */
export function referencedVars(element: Element, doc: Document): Set<string> {
  const used = new Set<string>()
  const varDeps = new Map<string, Set<string>>()
  const subtree = collectSubtree(element)
  const win = doc.defaultView

  for (const el of subtree) {
    const inline = el.getAttribute("style")
    if (inline) extractVars(inline, used)
  }

  const recordCustomPropDeps = (style: CSSStyleDeclaration) => {
    for (let i = 0; i < style.length; i++) {
      const prop = style.item(i)
      if (!prop.startsWith("--")) continue
      const val = style.getPropertyValue(prop)
      if (!val.includes("var(")) continue
      let deps = varDeps.get(prop)
      if (!deps) {
        deps = new Set<string>()
        varDeps.set(prop, deps)
      }
      extractVars(val, deps)
    }
  }

  const walkRules = (rules: CSSRuleList | undefined) => {
    if (!rules) return
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i]!
      if ("selectorText" in rule && typeof (rule as CSSStyleRule).selectorText === "string") {
        const styleRule = rule as CSSStyleRule
        const rawSel = styleRule.selectorText
        if (isFloatPromptRule(rawSel)) continue
        const cssText = styleRule.style?.cssText ?? ""
        if (cssText.includes("var(")) {
          if (ROOT_SELECTOR.test(rawSel.trim())) {
            recordCustomPropDeps(styleRule.style)
          } else {
            const cleanSel = stripPseudos(rawSel)
            if (cleanSel && subtree.some((node) => safeMatches(node, cleanSel))) {
              extractVars(cssText, used)
              recordCustomPropDeps(styleRule.style)
            }
          }
        }
        // CSS nesting: a style rule may carry nested cssRules.
        if ("cssRules" in styleRule && styleRule.cssRules?.length) walkRules(styleRule.cssRules)
        continue
      }
      if ("conditionText" in rule && "cssRules" in rule) {
        const cond = (rule as CSSConditionRule).conditionText
        if (rule.type === 4 /* MEDIA_RULE */ && win?.matchMedia) {
          if (!win.matchMedia(cond).matches) continue
        } else if (rule.type === 12 /* SUPPORTS_RULE */ && typeof win?.CSS?.supports === "function") {
          if (!win.CSS.supports(cond)) continue
        }
        walkRules((rule as unknown as { cssRules?: CSSRuleList }).cssRules)
        continue
      }
      if ("cssRules" in rule) {
        walkRules((rule as unknown as { cssRules?: CSSRuleList }).cssRules)
      }
    }
  }

  const sheets: CSSStyleSheet[] = []
  try {
    for (let i = 0; i < doc.styleSheets.length; i++) sheets.push(doc.styleSheets[i]!)
  } catch {
    // Unreadable styleSheets list.
  }
  if (Array.isArray(doc.adoptedStyleSheets)) {
    for (const s of doc.adoptedStyleSheets) sheets.push(s)
  }

  for (const sheet of sheets) {
    let rules: CSSRuleList | undefined
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    walkRules(rules)
  }

  // Follow up to 3 hops of variable aliases (`--card-bg: var(--surface)`).
  for (let hop = 0; hop < 3; hop++) {
    const before = used.size
    for (const name of [...used]) {
      const deps = varDeps.get(name)
      if (deps) for (const d of deps) used.add(d)
    }
    if (used.size === before) break
  }

  return used
}

interface MatchedEntry {
  control: Control
  subLabel?: string
}

function cloneAsProxy(c: Control, declaredStore: FloatStore): Control | undefined {
  if (!c.id || !VALUE_TYPES.has(c.type)) return undefined
  if (c.type === "color" && (c.follows || c.expr)) return undefined
  const dv = declaredStore.get(c.id)
  if (!dv) return undefined
  const clone: Record<string, unknown> = { ...c, id: proxyId(c.id), value: dv.page }
  delete clone.target
  delete clone.property
  delete clone.sides
  delete clone.controls
  if (c.type === "switchgroup") {
    const sw: SwitchControl = {
      type: "switch",
      id: proxyId(c.id),
      label: c.label ?? c.id,
      value: Boolean(dv.page),
      ...(c.help ? { help: c.help } : {}),
      ...(c.source ? { source: c.source } : {}),
    }
    return sw
  }
  return clone as unknown as Control
}

function controlMatches(c: Control, inheritedTarget: string | undefined, element: Element, usedVars: Set<string>): boolean {
  const prop = typeof c.property === "string" ? c.property.trim() : ""
  if (prop.startsWith("--") && usedVars.has(prop)) return true
  const effTarget = c.target ?? inheritedTarget
  if (typeof effTarget === "string" && matchesSubtree(effTarget, element)) return true
  return false
}

function collectMatched(
  set: ControlSet | undefined,
  inheritedTarget: string | undefined,
  element: Element,
  usedVars: Set<string>,
  declaredStore: FloatStore,
  subLabel?: string,
): MatchedEntry[] {
  const out: MatchedEntry[] = []
  for (const c of listControls(set)) {
    const nextTarget = c.target ?? inheritedTarget
    if (c.type === "group") {
      const nestedLabel = subLabel ? `${subLabel} ${c.label ?? ""}`.trim() : c.label
      out.push(...collectMatched(c.controls, nextTarget, element, usedVars, declaredStore, nestedLabel))
      continue
    }
    if (c.type === "switchgroup") {
      const selfHit = controlMatches(c, inheritedTarget, element, usedVars)
      const childHits = collectMatched(c.controls, nextTarget, element, usedVars, declaredStore, c.label)
      if (!selfHit && !childHits.length) continue
      const toggle = cloneAsProxy(c, declaredStore)
      if (toggle) out.push({ control: toggle })
      if (selfHit && !childHits.length) {
        // When the switchgroup itself targets the element, include all its children alongside its toggle.
        for (const child of listControls(c.controls)) {
          const cloned = cloneAsProxy(child, declaredStore)
          if (cloned) out.push({ control: cloned, ...(c.label ? { subLabel: c.label } : {}) })
        }
      } else {
        out.push(...childHits)
      }
      continue
    }
    if (!controlMatches(c, inheritedTarget, element, usedVars)) continue
    const cloned = cloneAsProxy(c, declaredStore)
    if (cloned) out.push({ control: cloned, ...(subLabel ? { subLabel } : {}) })
  }
  return out
}

/** Disambiguates duplicate control labels within one flattened well using each control's nested sub-group label. */
function finalizeGroupControls(entries: MatchedEntry[]): Control[] {
  const counts = new Map<string, number>()
  for (const e of entries) {
    const label = (e.control.label ?? "").trim().toLowerCase()
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  const seenIds = new Set<string>()
  const out: Control[] = []
  for (const e of entries) {
    if (!e.control.id || seenIds.has(e.control.id)) continue
    seenIds.add(e.control.id)
    const label = (e.control.label ?? "").trim()
    if (e.subLabel && (counts.get(label.toLowerCase()) ?? 0) > 1 && !label.toLowerCase().startsWith(e.subLabel.toLowerCase())) {
      out.push({ ...e.control, label: `${e.subLabel} ${label}` } as Control)
    } else {
      out.push(e.control)
    }
  }
  return out
}

/**
 * Returns depth-1 wells of declared controls from `declared` that affect `element` (via CSS custom properties
 * referenced on `element` / its descendants, or via explicit `target` selectors matching `element` / its descendants).
 */
export function relatedDeclaredGroups(
  declared: Declaration,
  element: Element,
  doc: Document,
  declaredStore: FloatStore,
  pickedLabels: Set<string> = new Set(),
): TopGroup[] {
  const allDeclared = declaredStore.all()
  if (!allDeclared.length) return []
  if (element === doc.documentElement || element === doc.body) return []
  const hasDeclaredVar = allDeclared.some((v) => typeof v.property === "string" && v.property.trim().startsWith("--"))
  const usedVars = hasDeclaredVar ? referencedVars(element, doc) : new Set<string>()
  const rawGroups: Array<{ label: string; controls: Control[] }> = []
  const ungrouped: MatchedEntry[] = []

  // Top-level controls object: groups become wells; loose controls collect into Properties.
  for (const c of listControls(declared.controls)) {
    if (c.type === "group") {
      const hits = collectMatched(c.controls, c.target, element, usedVars, declaredStore)
      const controls = finalizeGroupControls(hits)
      if (controls.length) rawGroups.push({ label: c.label ?? "Group", controls })
    } else if (c.type === "switchgroup") {
      const hits = collectMatched([c], undefined, element, usedVars, declaredStore)
      const controls = finalizeGroupControls(hits)
      if (controls.length) rawGroups.push({ label: c.label ?? "Group", controls })
    } else {
      ungrouped.push(...collectMatched([c], undefined, element, usedVars, declaredStore))
    }
  }

  for (const g of declared.groups ?? []) {
    const hits = collectMatched(g.controls, g.target, element, usedVars, declaredStore)
    const controls = finalizeGroupControls(hits)
    if (controls.length) rawGroups.push({ label: g.label, controls })
  }

  for (const list of [declared.top, declared.rows]) {
    if (list?.length) ungrouped.push(...collectMatched(list, undefined, element, usedVars, declaredStore))
  }

  const loose = finalizeGroupControls(ungrouped)
  if (loose.length) rawGroups.push({ label: "Properties", controls: loose })
  if (!rawGroups.length) return []

  const totalRows = rawGroups.reduce((sum, g) => sum + g.controls.length, 0)
  const startOpen = rawGroups.length <= 2 && totalRows <= 8
  const usedLabels = new Set([...pickedLabels].map((l) => l.toLowerCase()))
  const panelPrefix = declared.panel?.trim() || "Panel"

  return rawGroups.map((g) => {
    let label = g.label
    if (usedLabels.has(label.toLowerCase())) label = `${panelPrefix} · ${label}`
    usedLabels.add(label.toLowerCase())
    return { label, open: startOpen, controls: g.controls }
  })
}

/** Collects the real declared control ids already surfaced inside `groups` via `__fp_declared__:`. */
export function collectDeclaredProxyIds(groups: readonly TopGroup[]): Set<string> {
  const out = new Set<string>()
  const walk = (set: ControlSet | undefined) => {
    for (const c of listControls(set)) {
      const did = declaredIdOf(c.id)
      if (did) out.add(did)
      if (c.type === "group" || c.type === "switchgroup") walk(c.controls)
    }
  }
  for (const g of groups) walk(g.controls)
  return out
}

/** Clones a declared control tree into proxy controls for sections pushed down beneath an active picked element. */
function cloneDeclaredControl(c: Control, declaredStore: FloatStore, excludeIds: ReadonlySet<string>): Control | undefined {
  if (c.type === "group") {
    const inner = listControls(c.controls)
      .map((child) => cloneDeclaredControl(child, declaredStore, excludeIds))
      .filter((x): x is Control => x !== undefined)
    if (!inner.length) return undefined
    const next: Record<string, unknown> = { ...c, controls: inner }
    delete next.target
    return next as unknown as Control
  }
  if (c.type === "switchgroup") {
    if (!c.id || excludeIds.has(c.id)) return undefined
    const dv = declaredStore.get(c.id)
    if (!dv) return undefined
    const inner = listControls(c.controls)
      .map((child) => cloneDeclaredControl(child, declaredStore, excludeIds))
      .filter((x): x is Control => x !== undefined)
    const next: Record<string, unknown> = { ...c, id: proxyId(c.id), value: Boolean(dv.page), controls: inner }
    delete next.target
    delete next.property
    return next as unknown as Control
  }
  if (c.type === "filter") return undefined
  if (!VALUE_TYPES.has(c.type)) {
    const next: Record<string, unknown> = { ...c }
    delete next.target
    return next as unknown as Control
  }
  if (!c.id || excludeIds.has(c.id)) return undefined
  if (c.type === "color" && (c.follows || c.expr)) return undefined
  const dv = declaredStore.get(c.id)
  if (!dv) return undefined
  const next: Record<string, unknown> = { ...c, id: proxyId(c.id), value: dv.page }
  delete next.target
  delete next.property
  delete next.sides
  return next as unknown as Control
}

/**
 * Builds proxied declared sections to keep visible underneath an active picked element, omitting any control already
 * surfaced inside the picked element via `relatedDeclaredGroups` so every control id stays unique.
 */
export function declaredBelowSections(
  declared: Declaration,
  declaredStore: FloatStore,
  excludeIds: ReadonlySet<string>,
): NonNullable<Declaration["below"]> | undefined {
  const cloneList = (set: ControlSet | undefined): Control[] =>
    listControls(set)
      .map((c) => cloneDeclaredControl(c, declaredStore, excludeIds))
      .filter((x): x is Control => x !== undefined)

  const top = cloneList(declared.top).filter((c) => !(c.type === "switch" && c.label === "Spacing grips"))
  const controls = cloneList(declared.controls).map((c) => (c.type === "group" ? { ...c, open: false } : c))
  const groups: TopGroup[] = []
  for (const g of declared.groups ?? []) {
    const cloned = cloneList(g.controls)
    if (!cloned.length) continue
    const next: TopGroup = { ...g, open: false, controls: cloned }
    delete next.target
    groups.push(next)
  }
  const rows = cloneList(declared.rows)
  if (!top.length && !controls.length && !groups.length && !rows.length) return undefined
  return {
    ...(top.length ? { top } : {}),
    ...(controls.length ? { controls } : {}),
    ...(groups.length ? { groups } : {}),
    ...(rows.length ? { rows } : {}),
  }
}
