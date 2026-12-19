// Resolves which page CSS custom properties feed a computed property by asking the browser directly rather than
// re-implementing CSS resolution. One pass over stylesheets collects candidate tokens per property, then briefly probes
// each on the element to observe exact dependency ratios.
// to two test values, the element's computed property read, and put back, all in one synchronous step, so nothing
// paints. When the property follows, the browser's own cascade (layers, @supports, @container, nesting, !important,
// :where()) has said so, and the two readings give how: `value = token * k + offset`, so Tailwind's
// `calc(var(--spacing) * 4)` reads as k 4 and shadcn's `calc(var(--radius) - 4px)` as offset -4. Walking up with the
// same test finds the element that defines it, where a change to it belongs.

import { LONGHANDS, moduleClass, PART, settersOf, shorthandsOf } from "./css-shorthands.ts"
import { tokenPx } from "./lengths.ts"
import { lightDarkParts } from "./token-format.ts"
import type { RuleRef } from "./types.ts"

/** A property's link to a token. */
export interface TokenLink {
  /** The token, `--card-pad`. */
  name: string
  /** The element that defines it for this element: a change to the token goes here (`:root` when it's the root). */
  on: Element
  /** The selector of the rule that defines it there, when one does (`[data-theme="brand"]`): what the report names. */
  selector?: string
  /** `value = token * k + offset`, in px for a length. 1 and 0 for a token used as it is. */
  k: number
  offset: number
  /** The token is redefined in a media query: the value stays the element's own (declareFrom says why). */
  media?: boolean
  /** The token the element's rule names, when the one found is a token it's built on. */
  alias?: string
  /**
   * A theme the page is in (a selector on <html> that defines other tokens, `.dark`) that doesn't define this one: a
   * change on :root changes the other theme too.
   */
  unthemed?: string
  /** The stylesheet the defining rule is in. */
  sheet?: string
  /** The definition as written there. */
  raw?: string
  /** Other rules that define it, which a change where it's defined leaves as they are (`.dark` for a light edit). */
  alsoIn?: string[]
}

/** One declaration's rule, as the index keeps it. */
export interface IndexedRule {
  rule: CSSStyleRule
  /** Its selector, resolved against the rules it's nested in (`.card { & .title {…} }` is `:is(.card) .title`). */
  selector: string
  sheet: string
  context: string[]
  /** The tokens its value names. */
  tokens: string[]
  /** The value as written. */
  value: string
}

/** What one pass over the page's rules found. */
export interface TokenIndex {
  /** Each token's own declarations, and whether one sits in a media query (one inline value would flatten them). */
  defs: Map<string, { raws: string[]; selectors: string[]; sheets: string[]; inMedia: boolean }>
  /**
   * Each property's style rules, by the name written (a shorthand under its own): the rule, its selector resolved
   * against the rules it's nested in, its stylesheet and context, and the tokens its value names.
   */
  rules: Map<string, IndexedRule[]>
  /**
   * The rules that name each token, a token's reach. A token another token's definition names counts that one's
   * rules too (reachOf), since a change to it changes theirs.
   */
  users: Map<string, Set<CSSRule>>
  /** The stylesheets the page has that FloatPrompt can't read (another origin's), by address: they may set any value. */
  unreadable: string[]
  /** Every style rule whose selector has an interaction state (`:hover`), with its resolved selector. */
  states: Array<{ rule: CSSStyleRule; selector: string }>
  /** A token's value as one number to order a scale by: a length in px, a color's lightness; none for anything else. */
  measure: (name: string) => number | undefined
}

const VAR = /var\(\s*(--[\w-]+)/g

/** A selector that matches through an interaction state: hover, focus, press. */
const STATE = /:(?:focus-visible|focus-within|focus|hover|active)(?![\w-])/

/** Every rule list the page has: its stylesheets, imported ones, constructed ones, never FloatPrompt's own. */
function sheetsOf(doc: Document): CSSStyleSheet[] {
  const out: CSSStyleSheet[] = []
  const add = (sheet: CSSStyleSheet) => {
    const owner = sheet.ownerNode
    if (owner && (owner as Element).closest?.("[data-floatprompt]")) return
    if ((owner as Element | null)?.hasAttribute?.("data-floatprompt-styles")) return
    // UI SDK's own styles (the panel's parts) are never the page's.
    if (/^ui-sdk-/.test((owner as Element | null)?.id ?? "")) return
    out.push(sheet)
  }
  for (const sheet of [...doc.styleSheets]) add(sheet as CSSStyleSheet)
  for (const sheet of doc.adoptedStyleSheets ?? []) add(sheet)
  return out
}

/** A token's value as one number to order a scale by, read where :root defines it: px for a length, lightness for a color. */
function measurer(doc: Document): (name: string) => number | undefined {
  const win = doc.defaultView
  if (!win) return () => undefined
  const root = win.getComputedStyle(doc.documentElement)
  const rootPx = parseFloat(root.fontSize) || 16
  let pixel: CanvasRenderingContext2D | null | undefined
  const measured = new Map<string, number | undefined>()
  return (name) => {
    if (measured.has(name)) return measured.get(name)
    const value = measure(name)
    measured.set(name, value)
    return value
  }
  function measure(name: string): number | undefined {
    // A light-dark() color measured by its light branch, the same for every step of a family.
    const whole = root.getPropertyValue(name).trim()
    const text = lightDarkParts(whole)?.[0] ?? whole
    if (!text) return undefined
    const length = tokenPx(text, rootPx)
    if (length !== undefined) return length
    // A fluid length (Open Props' `--size-fluid-3: clamp(…)`): measured as the width it gives a hidden probe, there
    // and gone in one synchronous step.
    if (/^(?:clamp|min|max|calc)\(/i.test(text) && /\d(?:px|rem|em|vw|vh|vi|vb|%)/i.test(text)) {
      const probe = doc.createElement("i")
      probe.setAttribute("data-floatprompt", "measure")
      probe.style.cssText = `position:absolute;visibility:hidden;contain:strict;width:var(${name});height:0`
      doc.documentElement.append(probe)
      let px = Number.NaN
      try {
        px = probe.getBoundingClientRect().width
      } finally {
        probe.remove()
      }
      return Number.isFinite(px) && px > 0 ? Math.round(px * 1000) / 1000 : undefined
    }
    // A color: painted as one pixel and read back, its lightness (Rec. 709 luma) the order. Bare HSL channels are
    // shadcn's, read through hsl().
    pixel ??= doc.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (!pixel) return undefined
    const paint = /^-?[\d.]+(?:deg)?\s+[\d.]+%\s+[\d.]+%/.test(text) ? `hsl(${text})` : text
    pixel.clearRect(0, 0, 1, 1)
    pixel.fillStyle = "#000"
    pixel.fillStyle = paint
    const black = pixel.fillStyle
    pixel.fillStyle = "#fff"
    pixel.fillStyle = paint
    if (black !== pixel.fillStyle) return undefined
    pixel.fillRect(0, 0, 1, 1)
    const [r = 0, g = 0, b = 0] = pixel.getImageData(0, 0, 1, 1).data
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
}

/** An at-rule's words, when it holds rules: `@media (min-width: 600px)`, `@layer base`, `@container card (…)`. */
function atRule(rule: CSSRule): string | undefined {
  const r = rule as CSSRule & { media?: MediaList; name?: string; conditionText?: string; containerName?: string }
  switch (rule.constructor.name) {
    case "CSSMediaRule":
      return `@media ${r.media?.mediaText ?? ""}`
    case "CSSLayerBlockRule":
      return `@layer ${r.name ?? ""}`.trim()
    case "CSSSupportsRule":
      return `@supports ${r.conditionText ?? ""}`
    case "CSSContainerRule":
      return `@container ${[r.containerName, r.conditionText].filter(Boolean).join(" ")}`
    default:
      return undefined
  }
}

/**
 * A stylesheet's name in the record: its file's path; Vite's dev path for the <style> it injects (the source file
 * itself, `/src/Card.module.css`); a <style>'s id; a constructed sheet as such; or where a <style> sits among the
 * page's own.
 */
function sheetNameOf(sheet: CSSStyleSheet, getPageStyles?: () => HTMLStyleElement[]): string {
  if (sheet.href) return new URL(sheet.href).pathname
  const owner = sheet.ownerNode as HTMLStyleElement | null
  if (!owner) return "a constructed stylesheet"
  const vite = owner.getAttribute("data-vite-dev-id")
  if (vite) return vite
  if (owner.id) return `<style id="${owner.id}">`
  const pageStyles =
    getPageStyles?.() ??
    [...owner.ownerDocument.querySelectorAll("style")].filter((st) => !/^ui-sdk-/.test(st.id) && !st.closest("[data-floatprompt]"))
  return `<style> ${pageStyles.indexOf(owner) + 1}`
}

/** One pass over every rule the page can read. Another origin's stylesheet can't be read and is passed over. */
export function indexTokens(doc: Document): TokenIndex {
  const defs = new Map<string, { raws: string[]; selectors: string[]; sheets: string[]; inMedia: boolean }>()
  const byProperty = new Map<string, IndexedRule[]>()
  // The selectors of the style rules a rule is nested in, innermost last (CSS nesting).
  const parents: string[] = []
  const users = new Map<string, Set<CSSRule>>()
  const unreadable: string[] = []
  const states: Array<{ rule: CSSStyleRule; selector: string }> = []
  let sheetName = ""
  // Lazily compute unnamed <style> elements at most once per indexTokens(doc) call to avoid O(S^2) DOM scans.
  let cachedPageStyles: HTMLStyleElement[] | undefined
  const getPageStyles = (): HTMLStyleElement[] => {
    if (!cachedPageStyles) {
      cachedPageStyles = [...doc.querySelectorAll("style")].filter((st) => !/^ui-sdk-/.test(st.id) && !st.closest("[data-floatprompt]"))
    }
    return cachedPageStyles
  }
  // The at-rules a rule sits in, `@media (min-width: 600px)`, `@layer base`: one rule told apart from another with the
  // same selector.
  const context: string[] = []
  const seen = new Set<CSSStyleSheet>()
  const walk = (rules: CSSRuleList, inMedia: boolean) => {
    for (const rule of [...rules]) {
      const imported = (rule as CSSImportRule).styleSheet
      if (imported) {
        read(imported, inMedia)
        continue
      }
      const style = (rule as CSSStyleRule).style
      const own = (rule as CSSStyleRule).selectorText
      const parent = parents.at(-1)
      const selector = own && parent ? (own.includes("&") ? own.replace(/&/g, `:is(${parent})`) : `:is(${parent}) ${own}`) : own
      if (style && selector && STATE.test(selector)) states.push({ rule: rule as CSSStyleRule, selector })
      if (style) {
        for (const name of [...style]) {
          const raw = style.getPropertyValue(name).trim()
          if (name.startsWith("--")) {
            const def = defs.get(name) ?? { raws: [], selectors: [], sheets: [], inMedia: false }
            def.raws.push(raw)
            // The selector resolved against the rules it's nested in, never the nested text (`& .title`).
            if (selector) {
              def.selectors.push(selector)
              def.sheets.push(sheetName)
            }
            def.inMedia ||= inMedia
            defs.set(name, def)
          }
        }
        // Every declaration as written: a shorthand set with a var() reads back empty for its sides, so its own text
        // holds the names (`gap: var(--space-4)`, `background: var(--paper)`).
        for (const part of style.cssText.split(";")) {
          const at = part.indexOf(":")
          if (at < 0) continue
          const prop = part.slice(0, at).trim()
          if (!prop || prop.startsWith("--")) continue
          if (selector) {
            const tokens = [...part.slice(at + 1).matchAll(VAR)].map((m) => m[1]).filter((t): t is string => !!t && !t.startsWith("--fp-") && !t.startsWith("--tw-"))
            const list = byProperty.get(prop) ?? []
            list.push({ rule: rule as CSSStyleRule, selector, sheet: sheetName, context: [...context], tokens, value: part.slice(at + 1).replace(/!important/i, "").trim() })
            byProperty.set(prop, list)
          }
          for (const m of part.slice(at + 1).matchAll(VAR)) {
            if (!m[1]) continue
            const set = users.get(m[1]) ?? new Set()
            set.add(rule)
            users.set(m[1], set)
          }
        }
      }
      const inner = (rule as CSSGroupingRule).cssRules
      if (inner?.length) {
        const label = atRule(rule)
        if (label) context.push(label)
        if (selector) parents.push(selector)
        walk(inner, inMedia || rule.constructor.name === "CSSMediaRule")
        if (selector) parents.pop()
        if (label) context.pop()
      }
    }
  }
  const read = (sheet: CSSStyleSheet, inMedia: boolean) => {
    if (seen.has(sheet)) return
    seen.add(sheet)
    const outer = sheetName
    sheetName = sheetNameOf(sheet, getPageStyles)
    try {
      walk(sheet.cssRules, inMedia)
    } catch (error) {
      // Another origin's stylesheet: noted, so a value no readable rule sets isn't called the browser's own default
      // when this one may set it; ignore only SecurityError, not unrelated errors.
      if ((error as Error)?.name === "SecurityError") unreadable.push(sheet.href ?? "a stylesheet")
    }
    sheetName = outer
  }
  for (const sheet of sheetsOf(doc)) read(sheet, false)
  // An element's own inline style can name tokens too; those are read where they're asked for (linkFor).
  return { defs, rules: byProperty, users, unreadable, states, measure: measurer(doc) }
}

/**
 * A step's name split at its number: the scale it's on (`--size-`, `--md-ref-palette-primary`) and whether it's an
 * alpha step (`--blue-a5`). Nothing for a name with no step number. One reading for the probe and declare-from.
 */
export function stepPrefix(name: string): { prefix: string; alpha: string } | undefined {
  const m = /^(--[\w-]*?[a-z-])(a?)\d+(?:\.\d+)?$/i.exec(name)
  return m?.[1] ? { prefix: m[1], alpha: m[2] ?? "" } : undefined
}

/**
 * Whether a token is one step of a scale: a name ending in a step number (`--size-7`, `--gray-4`, `--blue-a5`) in an
 * ordered family of three or more. A semantic token (`--card-pad`, `--text-2`, `--radius`) isn't.
 */
export function isScaleStep(index: TokenIndex, name: string): boolean {
  // Cache once per name per index to avoid repeatedly measuring the same token family during a pick.
  let seen = stepCache.get(index)
  if (!seen) stepCache.set(index, (seen = new Map()))
  const known = seen.get(name)
  if (known !== undefined) return known
  const answer = scaleStep(index, name)
  seen.set(name, answer)
  return answer
}

const stepCache = new WeakMap<TokenIndex, Map<string, boolean>>()
const rootThemesCache = new WeakMap<TokenIndex, WeakMap<Element, string[]>>()
const selectorCountCache = new WeakMap<TokenIndex, Map<string, number>>()
const STEP_NUM = /^\d+(?:\.\d+)?$/

function selectorMatchCount(index: TokenIndex, doc: Document, selector: string): number {
  let counts = selectorCountCache.get(index)
  if (!counts) selectorCountCache.set(index, (counts = new Map()))
  const cached = counts.get(selector)
  if (cached !== undefined) return cached
  let uses = 0
  try {
    uses = doc.querySelectorAll(selector).length
  } catch {
    uses = 0
  }
  counts.set(selector, uses)
  return uses
}

function rootThemesFor(index: TokenIndex, root: Element): string[] {
  let byRoot = rootThemesCache.get(index)
  if (!byRoot) rootThemesCache.set(index, (byRoot = new WeakMap()))
  let themes = byRoot.get(root)
  if (!themes) {
    const set = new Set<string>()
    for (const def of index.defs.values()) {
      for (const sel of def.selectors) {
        if (sel !== ":root" && sel !== "html" && matches(root, sel)) set.add(sel)
      }
    }
    themes = [...set]
    byRoot.set(root, themes)
  }
  return themes
}

function scaleStep(index: TokenIndex, name: string): boolean {
  // The step number at the end, after a hyphen or a letter (e.g. Material's `--md-ref-palette-primary40`).
  const step = stepPrefix(name)
  if (!step) return false
  const { prefix, alpha } = step
  // Its family: the same prefix and the same kind of step (`--blue-a5` beside `--blue-a4`, never `--blue-4`), by step.
  const matchPrefix = prefix + alpha
  const family: Array<{ t: string; n: number }> = []
  for (const t of index.defs.keys()) {
    if (!t.startsWith(matchPrefix)) continue
    const rest = t.slice(matchPrefix.length)
    if (STEP_NUM.test(rest)) family.push({ t, n: Number(rest) })
  }
  if (family.length < 3) return false
  family.sort((a, b) => a.n - b.n)
  // A scale is ordered: its lengths grow (or shrink) step by step, its colors' lightness does. Numbered slots that
  // aren't (shadcn's --chart-1..5, five unrelated colors) are tokens of their own, edited as definitions.
  const values = family.map((x) => index.measure(x.t))
  if (values.some((v) => v === undefined)) return false
  const nums = values as number[]
  const rising = nums.every((v, i) => i === 0 || v >= (nums[i - 1] as number))
  const falling = nums.every((v, i) => i === 0 || v <= (nums[i - 1] as number))
  return (rising || falling) && (nums.at(-1) as number) !== nums[0]
}

/** Whether a token is built on another, through any chain of definitions. */
function builtOn(index: TokenIndex, token: string, base: string, seen = new Set<string>()): boolean {
  if (seen.has(token)) return false
  seen.add(token)
  for (const raw of index.defs.get(token)?.raws ?? []) {
    for (const m of raw.matchAll(VAR)) if (m[1] === base || (m[1] && builtOn(index, m[1], base, seen))) return true
  }
  return false
}

/**
 * How many rules a change to a token reaches: the distinct rules that name it, and those that name a token built on it
 * (`--radius-md: calc(var(--radius) - 2px)` makes .button's rule a rule of --radius), followed to the end.
 */
export function reachOf(index: TokenIndex, name: string): number {
  const rules = new Set<CSSRule>()
  const seen = new Set<string>()
  const add = (token: string) => {
    if (seen.has(token)) return
    seen.add(token)
    for (const r of index.users.get(token) ?? []) rules.add(r)
    for (const [other, def] of index.defs) if (def.raws.some((raw) => [...raw.matchAll(VAR)].some((m) => m[1] === token))) add(other)
  }
  add(name)
  return rules.size
}

/** The tokens a property's declarations name, and the tokens those are aliases of (`--radius-lg: var(--radius)`). */
function candidates(index: TokenIndex, el: Element, property: string): { names: string[]; direct: Set<string> } {
  const names = new Set<string>()
  // Only the rules that match the element. An inherited property no rule of the element's sets comes from the
  // nearest ancestor that sets it.
  const named = (node: Element) => {
    let declared = false
    for (const p of settersOf(property)) {
      for (const r of index.rules.get(p) ?? []) {
        if (!matches(node, r.selector) || passesOn(property, r.value)) continue
        declared = true
        for (const t of r.tokens) names.add(t)
      }
    }
    const inline = (node as HTMLElement).style
    for (const p of [property, ...shorthandsOf(property)]) {
      const raw = inline?.getPropertyValue(p)
      if (!raw || passesOn(property, raw)) continue
      declared = true
      for (const m of raw.matchAll(VAR)) if (m[1] && !m[1].startsWith("--fp-")) names.add(m[1])
    }
    return declared
  }
  for (let node: Element | null = el; node; node = INHERITED.has(property) ? node.parentElement : null) if (named(node)) break
  const direct = new Set(names)
  // The tokens a token is built from after it (an alias's base, `--radius` in `calc(var(--radius) - 2px)`): a base is
  // the one to change, so what's built on it keeps following, and it's tried first.
  const out = [...names]
  for (let i = 0; i < out.length; i++) {
    for (const raw of index.defs.get(out[i] ?? "")?.raws ?? []) {
      for (const m of raw.matchAll(VAR)) if (m[1] && !m[1].startsWith("--tw-") && !out.includes(m[1])) out.push(m[1])
    }
  }
  // A step of a scale (`--gray-4`, `--size-7`) a semantic token is built on is never the one changed: rewriting a
  // step breaks the scale. The element's own token stays; a step it names itself is a scale to settle on (token-policy.ts).
  return { names: out.filter((n) => direct.has(n) || !isScaleStep(index, n)).reverse(), direct }
}

/** The properties an element inherits from its parent when nothing sets them on it. */
export const INHERITED = new Set(["color", "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "word-spacing", "text-align", "text-transform"])

/**
 * Whether a declaration hands an inherited property on from the parent rather than setting it: `inherit`, `unset`,
 * `revert`, and `currentcolor` for a color. `initial` sets it, and counts.
 */
function passesOn(property: string, value: string): boolean {
  if (!INHERITED.has(property)) return false
  const v = value.trim().toLowerCase()
  return v === "inherit" || v === "unset" || v === "revert" || v === "revert-layer" || (property === "color" && v === "currentcolor")
}

/** Whether an element matches a selector, a selector this browser can't read matching nothing. */
function matches(el: Element, selector: string): boolean {
  // At rest: an interaction state never holds (`:hover` is `:not(*)`), so a pick, made with the pointer over the
  // element, never matches its hover rules and `:not(:hover)` still does.
  try {
    return el.matches(atRest(selector))
  } catch {
    return false
  }
}

/** A selector as it reads with no interaction going on: each state pseudo-class matching nothing. */
// Match longer names first and never inside another pseudo-class (so `:focus` doesn't rewrite `:focus-visible`).
const atRest = (selector: string): string => selector.replace(/:(?:focus-visible|focus-within|focus|hover|active)(?![\w-])/g, ":not(*)")

type StyledElement = Element & ElementCSSInlineStyle

/** Cross-realm check for an Element with inline styles (supports HTML, SVG, and MathML elements). */
function isStyledElement(el: Element, win: Window): el is StyledElement {
  const El = (win as Window & typeof globalThis).Element
  return el instanceof El && "style" in el && Boolean((el as Partial<StyledElement>).style)
}

/**
 * Sets a token on an element for one reading, and puts its style attribute back exactly as it was (none, or its own
 * text byte for byte), so nothing is left behind for the page's framework or observers. The element
 * read, and the one set, run no transition or animation for the reading: a value mid-transition reads as where it
 * started.
 */
function trial<T>(node: StyledElement, name: string, value: string, read: () => T, el: StyledElement): T {
  return withTestStyle(node === el ? [node] : [node, el], () => {
    node.style.setProperty(name, value, "important")
    return read()
  })
}

/**
 * Runs a reading with each element's transitions and animations paused, then puts each style attribute back exactly as
 * it was, none or its own text byte for byte, whatever the reading set on it (the probe and the rule finder alike).
 */
function withTestStyle<T>(elements: StyledElement[], reading: () => T): T {
  const before = elements.map((n) => n.getAttribute("style"))
  for (const n of elements) {
    n.style.setProperty("transition", "none", "important")
    n.style.setProperty("animation", "none", "important")
  }
  try {
    return reading()
  } finally {
    elements.forEach((n, i) => {
      const was = before[i]
      // Read, then dropped: Chrome writes inline style changes back to the attribute lazily, and one still pending
      // would bring back an empty style attribute after it's gone. Reading it writes it now.
      if (was === null || was === undefined) {
        void n.getAttribute("style")
        n.removeAttribute("style")
      } else n.setAttribute("style", was)
    })
  }
}

const LENGTH_A = 1000
const LENGTH_B = 2000
const LENGTH_C = 5000
const COLOR_A = "rgb(1, 2, 3)"
const COLOR_B = "rgb(4, 5, 6)"
const CHANNELS = ["10 20% 30%", "200 40% 60%"] as const

/**
 * The token a property of an element comes from, when the browser says it follows one: a length linearly
 * (`value = token * k + offset`), a color as it is. Undefined when none does, when the token is redefined in a media
 * query (one value written would flatten its breakpoints), or for a token FloatPrompt can't write back as a plain value.
 */
export function linkFor(el: Element, property: string, index: TokenIndex, kind: "length" | "color"): TokenLink | undefined {
  const win = el.ownerDocument.defaultView
  if (!win || !isStyledElement(el, win)) return undefined
  // A shorthand reads back as several values when its parts differ ("10px 8px"); one of its parts is read instead,
  // and a shorthand counts as one token only when every part follows it (declareFrom, oneToken).
  const one = PART[property] ?? property
  const read = () => win.getComputedStyle(el).getPropertyValue(one).trim()
  const { names: tried, direct } = candidates(index, el, property)
  for (const name of tried) {
    // Three readings on the element itself, which restyles only it (avoiding full-page restyles on :root). Then where it's defined: the elements whose
    // value for it differs from their parent's, and the root, found by reading alone; tried from the top down with one
    // reading each, the first that reaches is it. An alias's base doesn't reach from the element (a var() in a custom
    // property is filled in where it's declared), so with none there, the definers get the full test instead.
    const chain: StyledElement[] = []
    for (let node: Element | null = el; node; node = node.parentElement) {
      if (isStyledElement(node, win)) chain.push(node)
    }
    const own = (node: Element) => win.getComputedStyle(node).getPropertyValue(name)
    const definers = chain.filter((node, i) => i > 0 && (i === chain.length - 1 || own(node) !== own(chain[i + 1] as Element))).reverse()
    type Test = { k: number; offset: number; at: string; reading: string }
    const test = (node: StyledElement): Test | undefined => {
      if (kind === "length") {
        // Near the token's value now, so the readings stay clear of the layout's limits (a flex item shrunk to its
        // container, an item's least size): a width token tried at 1000px read as the container's width.
        const now = tokenPx(own(node), parseFloat(win.getComputedStyle(el.ownerDocument.documentElement).fontSize) || 16)
        const [A, B, C] = now === undefined ? [LENGTH_A, LENGTH_B, LENGTH_C] : [now + 8, now + 16, now + 40]
        const ra = trial(node, name, `${A}px`, read, el)
        const a = parseFloat(ra)
        const b = parseFloat(trial(node, name, `${B}px`, read, el))
        if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b - a) < 1e-6) return undefined
        const k = (b - a) / (B - A)
        // A third reading: min(), max() and clamp() can look linear between two.
        const c = parseFloat(trial(node, name, `${C}px`, read, el))
        if (!Number.isFinite(c) || Math.abs(c - (a + (C - A) * k)) > 0.5) return undefined
        return { k, offset: a - A * k, at: `${A}px`, reading: ra }
      }
      // Bare HSL channels (shadcn's `222 47% 11%`, used as `hsl(var(--x))`) are tried as channels; a color as one.
      const channels = /^-?[\d.]+(?:deg)?\s+[\d.]+%\s+[\d.]+%/.test(own(node).trim())
      const [x, y] = channels ? CHANNELS : [COLOR_A, COLOR_B]
      const a = trial(node, name, x, read, el)
      const b = trial(node, name, y, read, el)
      if (channels ? a === b || !a : a !== COLOR_A || b !== COLOR_B) return undefined
      return { k: 1, offset: 0, at: x, reading: a }
    }
    const reaches = (node: StyledElement, t: Test) => {
      const r = trial(node, name, t.at, read, el)
      return kind === "length" ? Math.abs(parseFloat(r) - parseFloat(t.reading)) < 0.5 : r === t.reading
    }
    let found: { on: StyledElement; k: number; offset: number } | undefined
    const atEl = test(el)
    if (atEl) {
      found = { on: el, k: atEl.k, offset: atEl.offset }
      for (const node of definers) {
        if (reaches(node, atEl)) {
          found.on = node
          break
        }
      }
    } else {
      for (const node of definers) {
        const t = test(node)
        if (t) {
          found = { on: node, k: t.k, offset: t.offset }
          break
        }
      }
    }
    if (!found) continue
    const { on, k, offset } = found
    // Redefined in a media query: one value written would flatten its breakpoints or its color scheme, so the value
    // stays the element's own, and the panel says why.
    if (index.defs.get(name)?.inMedia) return { name, on, k, offset, media: true }
    const selector = index.defs.get(name)?.selectors.findLast((sel) => {
      try {
        return on.matches(sel)
      } catch {
        return false
      }
    })
    // The token the element's rule names, when the one changed is its base (`--radius-lg` over `--radius`), so the agent
    // sees the chain.
    const alias = direct.has(name) ? undefined : [...direct].find((d) => builtOn(index, d, name))
    const root = el.ownerDocument.documentElement
    let unthemed: string | undefined
    if (on === root) {
      const themes = rootThemesFor(index, root)
      const own = index.defs.get(name)?.selectors ?? []
      unthemed = themes.find((t) => !own.includes(t))
    }
    // Where its definition is written, and the other rules that define it, which this change leaves as they are.
    const defs = index.defs.get(name)
    const at = selector && defs ? defs.selectors.lastIndexOf(selector) : -1
    const sheet = at >= 0 ? defs?.sheets[at] : undefined
    // Its definition as written (`var(--blue-9)`, `calc(var(--radius) - 2px)`), not as computed with its var()s filled
    // in: what the source says, for the record.
    const raw = at >= 0 ? defs?.raws[at] : undefined
    const alsoIn = [...new Set((defs?.selectors ?? []).filter((sel) => sel !== selector))]
    const where = {
      name,
      on,
      ...(selector ? { selector } : {}),
      ...(alias ? { alias } : {}),
      ...(unthemed ? { unthemed } : {}),
      ...(sheet ? { sheet } : {}),
      ...(raw ? { raw } : {}),
      ...(alsoIn.length ? { alsoIn } : {}),
    }
    return kind === "color" ? { ...where, k: 1, offset: 0 } : { ...where, k: round(k), offset: round(offset) }
  }
  return undefined
}

const round = (n: number): number => Math.round(n * 1e4) / 1e4



/**
 * The style rule whose declaration the element shows for a property, asked of the browser as linkFor asks about
 * tokens: each rule that matches and declares it (or one of its shorthands) is set for a moment to a test value, last
 * first, and the first one the element follows is it. An inline style, or none matched, gives none. The rule's own
 * text is put back exactly; nothing else is touched.
 */
export function ruleFor(el: Element, property: string, index: TokenIndex, kind: "length" | "color"): RuleRef | undefined {
  const own = ownRuleFor(el, property, index, kind)
  if (own !== "none" || !INHERITED.has(property)) return own === "none" ? undefined : own
  // An inherited property nothing on the element sets: the rule on the nearest ancestor that sets it, marked as
  // inherited.
  for (let node = el.parentElement; node; node = node.parentElement) {
    const up = ownRuleFor(node, property, index, kind)
    if (up === "none") continue
    return up ? { ...up, inherited: true } : undefined
  }
  return undefined
}

/** The rule on an element itself; undefined for an inline style, "none" when nothing on it sets the property. */
function ownRuleFor(el: Element, property: string, index: TokenIndex, kind: "length" | "color"): RuleRef | undefined | "none" {
  const win = el.ownerDocument.defaultView
  if (!win || !isStyledElement(el, win)) return undefined
  // An inline style on the property, a shorthand of it, or any part of it is what the page shows, not a rule.
  const parts = LONGHANDS[property] ?? []
  if ([property, ...shorthandsOf(property), ...parts].some((p) => { const v = el.style.getPropertyValue(p); return v !== "" && !passesOn(property, v) })) return undefined
  const one = PART[property] ?? property
  const read = () => win.getComputedStyle(el).getPropertyValue(one).trim()
  const seen = new Set<CSSStyleRule>()
  const found: Array<IndexedRule & { name: string }> = []
  // A shorthand is read through one part (PART), so a rule setting only that part counts too, with its shorthands.
  for (const name of settersOf(property)) {
    for (const r of index.rules.get(name) ?? []) {
      if (seen.has(r.rule)) continue
      seen.add(r.rule)
      if (matches(el, r.selector) && !passesOn(property, r.value)) found.push({ ...r, name })
    }
  }
  // Two test values: the rule that wins is the one whose value the element follows, read as two different readings
  // (a flex item's width is shrunk to fit, so the reading needn't equal the value set).
  // Near the value it has, so neither runs into the layout's limits (a container's width, an item's least size).
  const base = parseFloat(read()) || 0
  const tests = kind === "length" ? [`${base + 7.5}px`, `${base + 13.5}px`] : ["rgb(7, 8, 9)", "rgb(10, 11, 12)"]
  const linkOf = (f: IndexedRule & { name: string }): RuleRef => {
    const uses = selectorMatchCount(index, el.ownerDocument, f.selector)
    const sel = f.rule.selectorText.trim()
    const mod = /^\.[\w-]+$/.test(sel) ? moduleClass(sel.slice(1), f.sheet) : undefined
    // The declaration as written, for its form: a line height of `2rem` is a length, `1.5` a ratio.
    const raw = (f.rule.style.getPropertyValue(f.name) || f.rule.style.getPropertyValue(property)).trim()
    return { selector: f.selector, sheet: f.sheet, uses, ...(raw ? { raw } : {}), ...(f.context.length ? { context: f.context } : {}), ...(mod ? { local: mod.local, module: mod.module } : {}) }
  }
  // One rule that matches and declares it is the one, with nothing to test (skipping expensive restyles), unless it sits
  // in an @media, @supports or @container query, which may be inactive.
  const lone = found.length === 1 ? found[0] : undefined
  if (lone && !lone.context.some((c) => /^@(?:media|supports|container)\b/.test(c))) return linkOf(lone)
  if (!found.length) return "none"
  return withTestStyle([el], () => {
    for (const f of found.reverse()) {
      // A test value a shorthand can't take on its own (`font: 7.5px` isn't a font) is set on the part read instead.
      const name = f.name === "font" ? one : f.name
      const had = f.rule.style.getPropertyValue(name)
      const priority = f.rule.style.getPropertyPriority(name)
      const prevCssText = f.rule.style.cssText
      const restoreWholeRule = prevCssText.includes("var(") || (f.name === "font" && !had)
      let shown: string[]
      try {
        shown = tests.map((t) => {
          f.rule.style.setProperty(name, t, priority)
          return read()
        })
      } finally {
        // Restore the rule's cssText verbatim when probing a longhand could have dropped a pending-substitution
        // var() shorthand (such as `font: var(--body-font)` or `padding: var(--pad)`); otherwise restore only the
        // probed property so unrelated declarations are untouched.
        if (restoreWholeRule) f.rule.style.cssText = prevCssText
        else if (had) f.rule.style.setProperty(name, had, priority)
        else f.rule.style.removeProperty(name)
      }
      if (shown[0] !== shown[1]) return linkOf(f)
    }
    // Rules match and declare it, but the test couldn't tell which one the element follows (a flex item held by its
    // container): the last declared, as a guess, marked so, never called the browser's default.
    // Only from rules whose @media and @supports hold now; one under a query that's off does nothing.
    const holds = (c: string) => {
      const media = /^@media (.+)$/.exec(c)?.[1]
      if (media) return win.matchMedia(media).matches
      const supports = /^@supports (.+)$/.exec(c)?.[1]
      if (supports) return win.CSS?.supports?.(supports) ?? true
      return true
    }
    const guess = found.find((f) => f.context.every(holds))
    return guess ? { ...linkOf(guess), uncertain: true } : undefined
  })
}


/** Whether the element or one of its ancestors matches: walked up, never a document-wide query per rule. */
function onOrAbove(el: Element, selector: string): boolean {
  for (let node: Element | null = el; node; node = node.parentElement) if (node.matches(selector)) return true
  return false
}

/**
 * Sets aside, for one synchronous reading, every rule that matches the element only through an interaction state, and
 * returns the way to put them back exactly. A pick is a click, so the pointer is over the element and its `:hover`
 * rules apply; suspending them prevents hover styles from being read as code values.
 */
export function suspendStates(el: Element, index: TokenIndex): () => void {
  const held: Array<{ rule: CSSStyleRule; text: string }> = []
  const restore = () => {
    for (const h of held) h.rule.style.cssText = h.text
  }
  try {
    // Every rule with a state selector, including token-only ones (`.btn:hover { --btn-bg: red }`),
    // matching the element now, an ancestor's state included.
    for (const r of index.states) {
      let now = false
      try {
        now = onOrAbove(el, r.selector)
      } catch {
        now = false
      }
      if (!now) continue
      // Only a rule that matches because of the state: one that matches at rest too (`.btn, .btn:hover`, or
      // `:not(:focus-visible)`) applies the same either way and stays as it is.
      let atRestToo = false
      try {
        atRestToo = onOrAbove(el, atRest(r.selector))
      } catch {
        atRestToo = false
      }
      if (atRestToo) continue
      held.push({ rule: r.rule, text: r.rule.style.cssText })
      r.rule.style.cssText = ""
    }
  } catch (error) {
    restore()
    throw error
  }
  return restore
}
