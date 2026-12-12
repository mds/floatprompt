// FloatPrompt's stylesheet on the page: tokens plus ordered CSS layers as one constructed stylesheet, appended to the
// document's adopted sheets (never replacing what the page or UI SDK put there), once per document.

/// <reference path="./raw.d.ts" />
import tokens from "../../../tokens/dist/tokens.css?raw"
import derived from "./00-derived.css?raw"
import reset from "./01-reset.css?raw"
import surfaces from "./02-surfaces.css?raw"
import layout from "./03-layout.css?raw"
import primitives from "./04-primitives.css?raw"
import controls from "./05-controls.css?raw"
import overlays from "./06-overlays.css?raw"

/** The whole stylesheet as text: the tokens first, then the ordered layers that use them. */
export const CSS_TEXT = [tokens, derived, reset, surfaces, layout, primitives, controls, overlays].join("\n")

// Shared on globalThis so duplicate panel chunks never adopt a second copy of the stylesheet per root.
const ADOPTED_KEY = "__floatpromptAdoptedSheets__"
const adopted: WeakMap<Document | ShadowRoot, CSSStyleSheet> =
  ((globalThis as Record<string, unknown>)[ADOPTED_KEY] as WeakMap<Document | ShadowRoot, CSSStyleSheet> | undefined) ??
  (((globalThis as Record<string, unknown>)[ADOPTED_KEY] = new WeakMap<Document | ShadowRoot, CSSStyleSheet>()) as WeakMap<Document | ShadowRoot, CSSStyleSheet>)

const isShadowRoot = (n: unknown): n is ShadowRoot =>
  Boolean(n && typeof n === "object" && (n as Node).nodeType === 11 && "host" in n)

/** Adds the stylesheet to a document or ShadowRoot once. A page that already links dist/floatprompt.css gets it twice, harmlessly. */
export function adoptStyles(target: Document | ShadowRoot | Node = document): CSSStyleSheet | undefined {
  const rootNode = typeof target.getRootNode === "function" ? target.getRootNode() : target
  const host: Document | ShadowRoot = isShadowRoot(rootNode)
    ? rootNode
    : (target as Node).nodeType === 9
      ? (target as Document)
      : ((target as Node).ownerDocument ?? (target as Document))
  const existing = adopted.get(host)
  if (existing) return existing
  const doc = (host as Node).nodeType === 9 ? (host as Document) : (host as ShadowRoot).ownerDocument
  const View = doc?.defaultView
  if (View && "adoptedStyleSheets" in host && typeof View.CSSStyleSheet === "function") {
    try {
      const sheet = new View.CSSStyleSheet()
      sheet.replaceSync(CSS_TEXT)
      host.adoptedStyleSheets = [...host.adoptedStyleSheets, sheet]
      adopted.set(host, sheet)
      return sheet
    } catch {
      // Fall back to a <style> element when constructed stylesheets are unsupported or throw.
    }
  }
  if (!doc) return undefined
  const container = isShadowRoot(host) ? host : (doc.head ?? doc.documentElement)
  if (!container) return undefined
  if (!container.querySelector("style[data-floatprompt-styles]")) {
    const style = doc.createElement("style")
    style.setAttribute("data-floatprompt-styles", "")
    style.textContent = CSS_TEXT
    container.append(style)
  }
  return undefined
}
