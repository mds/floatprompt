// Anchoring, persistence, and DOM re-attachment for page comments (selectors, text quotes, and area boxes).

import { isOwn } from "./bind.ts"
import { isPageComment, type CommentRect, type PageComment } from "./comment-data.ts"
import { selectorFor } from "./declare-from.ts"
import { identifyFloatPromptElement, SOURCE_LOCATION, type FloatPromptIdentity, type FloatPromptPage } from "./floatprompt.ts"

export interface StoredComment extends PageComment {
  signature: string
}

/** Query strings (including ?float) and document fragments don't divide reviews. Hash routes do. */
export function reviewPage(location: Location): string {
  const hashRoute = /^#!?\//.test(location.hash) ? location.hash.replace(/[?&].*$/, "") : ""
  return location.href.replace(/[?#].*$/, "") + hashRoute
}

// Shared across HMR and duplicate module evaluations so failed-storage fallbacks stay consistent per document.
const MEMORY_KEY = Symbol.for("floatprompt:comments:memory")
const memory: WeakMap<Document, Map<string, StoredComment[]>> =
  ((globalThis as Record<symbol, unknown>)[MEMORY_KEY] as WeakMap<Document, Map<string, StoredComment[]>> | undefined) ??
  (((globalThis as Record<symbol, unknown>)[MEMORY_KEY] = new WeakMap<Document, Map<string, StoredComment[]>>()) as WeakMap<
    Document,
    Map<string, StoredComment[]>
  >)
const keyFor = (page: string) => "floatprompt:comments:1:" + page

export function loadComments(doc: Document, page: string): StoredComment[] {
  let fallback = memory.get(doc)
  if (!fallback) memory.set(doc, fallback = new Map())
  try {
    const raw = doc.defaultView!.localStorage.getItem(keyFor(page))
    // A failed write stays authoritative in this tab.
    if (fallback.has(page)) return fallback.get(page)!
    const parsed: unknown = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) return parsed.filter((c) => isPageComment(c) && c.page === page && typeof (c as StoredComment).signature === "string") as StoredComment[]
  } catch { /* Private browsing or unavailable storage. */ }
  return fallback.get(page) ?? []
}

export function keepComments(doc: Document, page: string, comments: StoredComment[]): void {
  try {
    const storage = doc.defaultView!.localStorage
    if (comments.length) storage.setItem(keyFor(page), JSON.stringify(comments))
    else storage.removeItem(keyFor(page))
    memory.get(doc)?.delete(page)
  } catch {
    memory.get(doc)?.set(page, comments)
  }
}

export const isCommentsKey = (key: string | null, page: string) => key === null || key === keyFor(page)

const ordinal = /:nth-of-type\(\d+\)/g

/** Remember a short fingerprint, never the page's field values. A repeated card's parent distinguishes
 * identical buttons. Stable ids and data-floatid survive changes to the element's words. */
function signature(el: Element, selector: string): string {
  const chain = selector.split(" > ")
  let node: Element | null = el
  const parts = []
  for (let i = chain.length - 1; i >= 0 && node; i--, node = node.parentElement) {
    if (i !== chain.length - 1 && !chain[i]?.includes(":nth-of-type(")) continue
    if (node.id || node.hasAttribute("data-floatid")) parts.push(node.id, node.getAttribute("data-floatid"))
    else if (node !== el.ownerDocument.body && node !== el.ownerDocument.documentElement) {
      parts.push(node.localName, node.getAttribute("aria-label"), node.getAttribute("name"))
      if (!node.matches("input,textarea,select,[contenteditable]")) parts.push(node.textContent?.trim().slice(0, 256))
    }
  }
  let hash = 2166136261
  for (const c of parts.join("|")) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
  return hash.toString(36)
}

const FORM_CONTROL = "input,textarea,select,[contenteditable]"

function visibleSnippet(el: Element): string | undefined {
  if (el.matches(FORM_CONTROL) || el.closest(FORM_CONTROL)) return undefined
  const raw = (el.textContent ?? "").replace(/\s+/g, " ").trim()
  if (!raw) return undefined
  return raw.length > 80 ? `${raw.slice(0, 79)}…` : raw
}

function accessibleLabel(el: Element, text?: string): string | undefined {
  const raw = el.getAttribute("aria-label")?.replace(/\s+/g, " ").trim()
  if (!raw || raw === text) return undefined
  return raw.length > 80 ? `${raw.slice(0, 79)}…` : raw
}

export function roundRect(r: DOMRect): CommentRect {
  return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }
}

/** Standalone React fiber fallback when FloatPrompt's page client is not present on the page. */
function reactIdentity(el: Element): FloatPromptIdentity | undefined {
  const host = el as unknown as Record<string, unknown>
  const key = Object.keys(host).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"))
  if (!key) return undefined
  type Fiber = {
    type?: unknown
    return?: Fiber | null
    _debugSource?: { fileName?: unknown; lineNumber?: unknown }
    _debugOwner?: Fiber | null
  }
  let fiber = host[key] as Fiber | null | undefined
  let component = ""
  let source = ""
  for (let steps = 0; fiber && steps < 40; steps++, fiber = fiber.return) {
    if (!component) {
      const t = fiber.type as
        | (((...args: never[]) => unknown) & { displayName?: unknown; name?: unknown })
        | { displayName?: unknown; render?: { displayName?: unknown; name?: unknown } }
        | undefined
      const rawName =
        typeof t === "function"
          ? t.displayName || t.name
          : t && typeof t === "object"
            ? t.displayName || t.render?.displayName || t.render?.name
            : undefined
      if (typeof rawName === "string" && rawName.trim() && !rawName.startsWith("_")) component = rawName.trim()
    }
    if (!source && fiber._debugSource && typeof fiber._debugSource.fileName === "string" && Number.isFinite(fiber._debugSource.lineNumber)) {
      const candidate = `${fiber._debugSource.fileName}:${fiber._debugSource.lineNumber}`
      if (SOURCE_LOCATION.test(candidate)) source = candidate
    }
    if (component && source) break
  }
  if (!component && !source) return undefined
  return { ...(component ? { component } : {}), ...(source ? { source } : {}) }
}

export function targetMeta(el: Element): Pick<StoredComment, "target">["target"] {
  const selector = selectorFor(el) || el.localName
  const fromBridge = identifyFloatPromptElement(el.ownerDocument.defaultView as FloatPromptPage | null, el)
  const fromReact = !fromBridge?.component || !fromBridge?.source ? reactIdentity(el) : undefined
  const component = fromBridge?.component ?? fromReact?.component
  const source = fromBridge?.source ?? fromReact?.source
  const text = visibleSnippet(el)
  const label = accessibleLabel(el, text)
  const rect = roundRect(el.getBoundingClientRect())
  return {
    selector,
    tag: el.localName,
    ...(component ? { component } : {}),
    ...(source ? { source } : {}),
    ...(text ? { text } : {}),
    ...(label ? { label } : {}),
    ...(rect.width > 0 || rect.height > 0 ? { rect } : {}),
  }
}

export function viewportOf(win: Window | null | undefined): { width: number; height: number } | undefined {
  if (!win || !Number.isFinite(win.innerWidth) || !Number.isFinite(win.innerHeight)) return undefined
  return { width: Math.round(win.innerWidth), height: Math.round(win.innerHeight) }
}

export function anchorAt(el: Element, clientX: number, clientY: number): Pick<StoredComment, "target" | "signature" | "x" | "y" | "viewport"> {
  const target = targetMeta(el)
  const r = el.getBoundingClientRect()
  const fraction = (n: number, size: number) => Math.max(0, Math.min(1, n / (size || 1)))
  const viewport = viewportOf(el.ownerDocument.defaultView)
  return {
    target,
    signature: signature(el, target.selector),
    x: fraction(clientX - r.left, r.width),
    y: fraction(clientY - r.top, r.height),
    ...(viewport ? { viewport } : {}),
  }
}

export function anchorArea(el: Element, box: CommentRect): Pick<StoredComment, "target" | "signature" | "x" | "y" | "area" | "viewport"> {
  const target = targetMeta(el)
  const r = el.getBoundingClientRect()
  const w = r.width || 1
  const h = r.height || 1
  const clamp01 = (n: number) => Math.max(0, Math.min(1, n))
  const ax = clamp01((box.x - r.left) / w)
  const ay = clamp01((box.y - r.top) / h)
  const aw = clamp01(box.width / w)
  const ah = clamp01(box.height / h)
  const viewport = viewportOf(el.ownerDocument.defaultView)
  return {
    target,
    signature: signature(el, target.selector),
    x: clamp01(ax + aw),
    y: ay,
    area: { x: ax, y: ay, width: aw, height: ah },
    ...(viewport ? { viewport } : {}),
  }
}

export function findAnchor(doc: Document, record: StoredComment): Element | undefined {
  const selector = record.target.selector
  try {
    const candidates = [...doc.querySelectorAll(selector.replace(ordinal, ""))].filter((el) =>
      !isOwn(el) && el.localName === record.target.tag && signature(el, selector) === record.signature)
    return candidates.length === 1 ? candidates[0] : undefined
  } catch {
    return undefined
  }
}
