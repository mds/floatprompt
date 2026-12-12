// Interactive Comment mode overlay: pin placement, text/area dragging, popovers, and SPA route sync.

import { isOwn } from "./bind.ts"
import { anchorArea, anchorAt, findAnchor, isCommentsKey, keepComments, loadComments, reviewPage, roundRect, viewportOf, type StoredComment } from "./comment-anchors.ts"
import type { CommentRect, ReviewComment } from "./comment-data.ts"
import { cover, overlay, pickedFrom } from "./pick.ts"
import { COMMENT } from "./render/icons.ts"
import { claimPanelCommentToken, type FloatPromptPage } from "./floatprompt.ts"
import { PANEL_UI_CLASS } from "./gate.ts"
import { PANEL_SIZE_DEFAULT } from "./settings.ts"

export const COMMENTS_LAYER = "comments"
export const COMMENT_OUTLINE = "comment-outline"

type Point = { x: number; y: number }
type Draft = { record: StoredComment; field: HTMLTextAreaElement; origin: HTMLElement | null; point: Point; openedAt: number }
type DownState = { id: number; point: Point; pin?: string; mode?: "text" | "area"; startEl?: Element; captureEl?: Element; moved: boolean }

// Shared via globalThis so multiple panel chunks or HMR reloads reuse one Comments controller per document.
const REVIEWS_KEY = Symbol.for("floatprompt:comments:reviews")
const reviews: WeakMap<Document, Comments> =
  ((globalThis as Record<symbol, unknown>)[REVIEWS_KEY] as WeakMap<Document, Comments> | undefined) ??
  (((globalThis as Record<symbol, unknown>)[REVIEWS_KEY] = new WeakMap<Document, Comments>()) as WeakMap<Document, Comments>)
export function pageComments(doc: Document): Comments {
  let review = reviews.get(doc)
  if (!review) reviews.set(doc, review = new Comments(doc))
  return review
}

/** Footer-only panels share a review when another panel on the page owns the Comment tool. */
export const snapshotComments = (doc: Document): ReviewComment[] => reviews.get(doc)?.snapshot() ?? []

const stop = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation() }
const pointOf = (e: MouseEvent): Point => ({ x: e.clientX, y: e.clientY })
const moved = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) > 4
const place = (el: HTMLElement, p: Point) => { el.style.transform = `translate(${p.x}px, ${p.y}px)` }
const placeRect = (el: HTMLElement, r: CommentRect) => {
  el.style.transform = `translate(${r.x}px, ${r.y}px)`
  el.style.width = `${r.width}px`
  el.style.height = `${r.height}px`
}
const AREA_MIN = 16
const INTERACTIVE_FOR_TEXT = 'a, button, input, textarea, select, label, [role="button"], [role="link"]'

type CaretDoc = Document & {
  caretRangeFromPoint?: (x: number, y: number) => Range | null
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node | null; offset: number } | null
}

/** True when a pointer lands directly over selectable, non-interactive text characters. */
function overSelectableText(doc: Document, el: Element, point: Point): boolean {
  if (el.closest(INTERACTIVE_FOR_TEXT)) return false
  const win = doc.defaultView
  if (!win) return false
  const cs = win.getComputedStyle(el)
  if (cs.userSelect === "none" || (cs as unknown as { webkitUserSelect?: string }).webkitUserSelect === "none") return false
  const cdoc = doc as CaretDoc
  let node: Node | null = null
  let offset = 0
  if (typeof cdoc.caretRangeFromPoint === "function") {
    const r = cdoc.caretRangeFromPoint(point.x, point.y)
    if (r) { node = r.startContainer; offset = r.startOffset }
  } else if (typeof cdoc.caretPositionFromPoint === "function") {
    const pos = cdoc.caretPositionFromPoint(point.x, point.y)
    if (pos) { node = pos.offsetNode; offset = pos.offset }
  }
  if (!node || node.nodeType !== 3 || !node.textContent?.trim()) return false
  const parent = node.parentElement
  if (!parent || isOwn(parent) || parent.closest(INTERACTIVE_FOR_TEXT)) return false
  const len = node.textContent.length
  const range = doc.createRange()
  const start = Math.max(0, Math.min(len - 1, offset > 0 && offset === len ? offset - 1 : offset))
  range.setStart(node, start)
  range.setEnd(node, Math.min(len, start + 1))
  const r = range.getBoundingClientRect()
  if (!r.width && !r.height) return false
  const pad = 10
  return point.x >= r.left - pad && point.x <= r.right + pad && point.y >= r.top - pad && point.y <= r.bottom + pad
}

/** Resolves the deepest element at (x, y), piercing open ShadowRoots. */
function deepElementFromPoint(doc: Document, x: number, y: number): Element | null {
  let el = doc.elementFromPoint(x, y)
  let depth = 0
  while (el && el.shadowRoot && typeof el.shadowRoot.elementFromPoint === "function" && depth++ < 16) {
    const inner = el.shadowRoot.elementFromPoint(x, y)
    if (!inner || inner === el) break
    el = inner
  }
  return el
}

/** Finds the tightest non-own ancestor enclosing a dragged area box. */
function findAreaAnchor(doc: Document, box: CommentRect): Element {
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const hit = deepElementFromPoint(doc, cx, cy)
  let el: Element | null = hit && !isOwn(hit) ? hit : doc.body
  while (el && el !== doc.body && el !== doc.documentElement) {
    const r = el.getBoundingClientRect()
    if (r.left <= box.x + 2 && r.top <= box.y + 2 && r.right >= box.x + box.width - 2 && r.bottom >= box.y + box.height - 2) {
      return el
    }
    el = el.parentElement
  }
  return doc.body ?? doc.documentElement
}

export class Comments {
  private readonly win: Window & typeof globalThis
  private readonly layer: HTMLElement
  private readonly outline: HTMLElement
  private readonly cursor: HTMLElement
  private readonly preview: HTMLElement
  private readonly marquee: HTMLDivElement
  private readonly draftArea: HTMLDivElement
  private readonly listeners = new Set<() => void>()
  private readonly pins = new Map<string, HTMLButtonElement>()
  private readonly areas = new Map<string, HTMLDivElement>()
  private readonly targets = new Map<string, Element>()
  private readonly events: AbortController
  private readonly mutations: MutationObserver
  private readonly resize: ResizeObserver
  private readonly observed = new Set<Element>()
  private readonly missing = new Set<string>()
  private readonly morphs = new Map<string, { stop: () => void; rect: () => DOMRect }>()
  private records: StoredComment[]
  private page: string
  private draft?: Draft
  private hover?: string
  private panelHover?: string
  private shownPreview?: string
  private hoveredEl?: Element
  private shownEl?: Element
  private down?: DownState
  private ignoreClick = false
  private _pinsHidden = false
  private frame = 0
  private timer = 0
  private unhookHistory?: () => void
  active = false

  constructor(private readonly doc: Document) {
    this.win = doc.defaultView!
    this.page = reviewPage(this.win.location)
    this.records = loadComments(doc, this.page)
    this.events = new this.win.AbortController()
    claimPanelCommentToken(this.win as unknown as FloatPromptPage)
    this.layer = doc.createElement("div")
    this.layer.classList.add(PANEL_UI_CLASS)
    this.layer.dataset.floatprompt = COMMENTS_LAYER
    this.layer.setAttribute("data-floatprompt-overlay", "")
    this.outline = overlay(doc, COMMENT_OUTLINE, {})
    this.outline.remove()
    this.cursor = doc.createElement("span")
    this.cursor.className = "floatprompt-comment-cursor"
    this.cursor.innerHTML = COMMENT
    this.preview = doc.createElement("div")
    this.preview.className = "floatprompt-comment-preview"
    this.marquee = doc.createElement("div")
    this.marquee.className = "floatprompt-comment-marquee"
    this.draftArea = doc.createElement("div")
    this.draftArea.className = "floatprompt-comment-area"
    this.draftArea.setAttribute("data-highlighted", "")
    this.preview.hidden = this.cursor.hidden = this.marquee.hidden = this.draftArea.hidden = true
    this.layer.append(this.draftArea, this.marquee, this.cursor, this.preview)
    const capture = { capture: true, signal: this.events.signal }
    const passiveCapture = { capture: true, passive: true, signal: this.events.signal }
    const win = this.win
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick"] as const) {
      win.addEventListener(type, this.pointer, capture)
    }
    for (const type of ["pointermove", "pointerover", "pointercancel"] as const) {
      win.addEventListener(type, this.pointer, passiveCapture)
    }
    doc.documentElement.addEventListener("pointerleave", this.leave, { passive: true, signal: this.events.signal })
    win.addEventListener("keydown", this.key, capture)
    win.addEventListener("resize", () => {
      this.showOutline(true)
      this.schedule()
    }, passiveCapture)
    win.addEventListener("scroll", (e) => {
      if (this.draft && !(e.target instanceof win.Element && isOwn(e.target))) this.finish(false)
      this.showOutline(true)
      this.schedule()
    }, passiveCapture)
    win.addEventListener("pagehide", () => this.finish(false), capture)
    win.addEventListener("blur", () => {
      this.releaseCapture(this.down)
      this.down = undefined
      this.marquee.hidden = true
      this.finish(false)
    }, { signal: this.events.signal })
    doc.addEventListener("visibilitychange", () => { if (doc.hidden) this.finish(false) }, capture)
    win.addEventListener("popstate", this.route, capture)
    win.addEventListener("hashchange", this.route, capture)
    const history = win.history
    if (history && typeof history.pushState === "function" && typeof history.replaceState === "function") {
      const origPush = history.pushState
      const origReplace = history.replaceState
      const onRoute = () => this.route()
      const wrappedPush: History["pushState"] = function (this: History, ...args) {
        const res = origPush.apply(this, args)
        onRoute()
        return res
      }
      const wrappedReplace: History["replaceState"] = function (this: History, ...args) {
        const res = origReplace.apply(this, args)
        onRoute()
        return res
      }
      try {
        // Patch History methods to catch SPA pushState/replaceState route changes when Navigation API is absent,
        // and restore only if still pointing at our wrapper so chained routers stay intact.
        history.pushState = wrappedPush
        history.replaceState = wrappedReplace
        this.unhookHistory = () => {
          if (history.pushState === wrappedPush) history.pushState = origPush
          if (history.replaceState === wrappedReplace) history.replaceState = origReplace
        }
      } catch {
        // Host froze History methods; popstate/hashchange/navigation/interval remain active.
      }
    }
    const navigation = (win as Window & { navigation?: EventTarget }).navigation
    if (navigation) navigation.addEventListener("currententrychange", this.route, capture)
    else this.timer = win.setInterval(this.route, 500)
    win.addEventListener("storage", (e) => {
      if (isCommentsKey(e.key, this.page)) {
        const next = loadComments(this.doc, this.page)
        for (const record of next) {
          const before = this.records.find((r) => r.id === record.id)
          if (before?.target.selector !== record.target.selector || before.signature !== record.signature) this.targets.delete(record.id)
        }
        this.records = next
        this.refresh()
      }
    }, capture)
    // A page client may flush the focused draft before taking its own capture snapshot.
    doc.addEventListener("floatcommentflush", () => this.finish(true), capture)
    this.resize = new win.ResizeObserver(this.schedule)
    this.mutations = new win.MutationObserver((changes) => {
      if (changes.some((change) => {
        const el = change.target instanceof win.Element ? change.target : change.target.parentElement
        return el && !isOwn(el)
      })) this.schedule()
    })
    this.refresh()
  }

  listen(fn: () => void): () => void {
    this.listeners.add(fn)
    fn()
    return () => {
      this.listeners.delete(fn)
      if (!this.listeners.size) queueMicrotask(() => { if (!this.listeners.size) this.destroy() })
    }
  }

  private notify() { for (const fn of this.listeners) fn() }
  get items(): readonly StoredComment[] { return this.records }
  get pinsHidden(): boolean { return this._pinsHidden }
  get hoveredId(): string | undefined { return this.hover ?? this.panelHover }
  lost(id: string) { return this.missing.has(id) }
  setPinsHidden(hidden: boolean) {
    if (this._pinsHidden === hidden) return
    this._pinsHidden = hidden
    this.layer.toggleAttribute("data-pins-hidden", hidden)
    if (hidden) {
      this.hover = undefined
      this.panelHover = undefined
      if (this.shownPreview) {
        this.pins.get(this.shownPreview)?.removeAttribute("data-morphing")
        this.shownPreview = undefined
      }
      this.cancelMorph()
      this.preview.removeAttribute("data-morphing")
    }
    this.layout()
    this.notify()
  }
  highlight(id: string | undefined) {
    if (this.panelHover === id) return
    this.panelHover = id
    this.schedule()
    this.notify()
  }
  private releaseCapture(down?: DownState) {
    if (!down?.captureEl) return
    try {
      if (down.captureEl.hasPointerCapture?.(down.id)) down.captureEl.releasePointerCapture(down.id)
    } catch {}
  }

  private route = () => {
    const page = reviewPage(this.win.location)
    if (page === this.page) return
    this.finish(false)
    this.page = page
    this.targets.clear()
    this.hover = this.panelHover = undefined
    this.hoveredEl = undefined
    this.releaseCapture(this.down)
    this.down = undefined
    this.cursor.hidden = this.marquee.hidden = true
    this.showOutline()
    this.records = loadComments(this.doc, page)
    this.refresh()
  }

  syncLook(theme?: string, size?: number) {
    const look = theme === "light" ? "light" : "dark"
    this.layer.dataset.theme = look
    this.outline.dataset.theme = look
    for (const box of [this.layer, this.outline]) {
      if (!size || size === PANEL_SIZE_DEFAULT) delete box.dataset.size
      else box.dataset.size = String(size)
    }
  }

  private readPanelLook() {
    const panel = this.doc.querySelector<HTMLElement>('[data-floatprompt="launcher"], [data-floatprompt][data-header]')
    if (!panel) return
    const size = panel.dataset.size ? Number(panel.dataset.size) : undefined
    this.syncLook(panel.dataset.theme, Number.isFinite(size) ? size : undefined)
  }

  private ensureMounted() {
    this.readPanelLook()
    if (!this.layer.isConnected) (this.doc.documentElement ?? this.doc.body).append(this.layer)
    if (!this.outline.isConnected) this.layer.before(this.outline)
  }

  private showOutline(instant = false) {
    const draggingPin = Boolean(this.down?.pin && this.down.moved)
    const target = draggingPin || (this.active && !this.draft && !this.down?.pin && !this.hover) ? this.hoveredEl : undefined
    if (!target || !target.isConnected) {
      this.outline.hidden = true
      this.outline.removeAttribute("data-glide")
      this.shownEl = undefined
      return
    }
    const wasShown = !this.outline.hidden && this.shownEl !== undefined
    const same = target === this.shownEl
    if (instant || !wasShown) {
      this.outline.removeAttribute("data-glide")
      cover(this.outline, target)
    } else if (!same) {
      this.outline.setAttribute("data-glide", "")
      cover(this.outline, target)
    }
    this.shownEl = target
  }

  private leave = () => {
    this.hoveredEl = undefined
    this.cursor.hidden = true
    this.showOutline()
  }

  mode(on: boolean) {
    if (this.active === on) {
      if (!on && this.draft) {
        this.finish(false)
        this.layout()
        this.notify()
      }
      return
    }
    this.active = on
    this.releaseCapture(this.down)
    this.down = undefined
    this.hoveredEl = undefined
    this.cursor.hidden = this.marquee.hidden = true
    this.doc.documentElement.toggleAttribute("data-floatprompt-commenting", on)
    if (on) {
      this.ensureMounted()
      if (this._pinsHidden) {
        this._pinsHidden = false
        this.layer.removeAttribute("data-pins-hidden")
      }
    }
    this.showOutline()
    if (!on) this.finish(false)
    this.layout()
    this.notify()
  }

  private areaRect(record: StoredComment): CommentRect | undefined {
    if (!record.area) return undefined
    const el = this.target(record)
    if (!el || !el.getClientRects().length) return undefined
    const r = el.getBoundingClientRect()
    return {
      x: r.left + r.width * record.area.x,
      y: r.top + r.height * record.area.y,
      width: r.width * record.area.width,
      height: r.height * record.area.height,
    }
  }

  private target(record: StoredComment): Element | undefined {
    const known = this.targets.get(record.id)
    if (known?.isConnected) return known
    const found = findAnchor(this.doc, record)
    if (found) this.targets.set(record.id, found)
    return found
  }

  private position(record: StoredComment): Point | undefined {
    const el = this.target(record)
    if (!el || !el.getClientRects().length) return undefined
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width * record.x, y: r.top + r.height * record.y }
  }

  private fit(box: HTMLElement, point: Point, gap = 10) {
    const edge = 8
    const r = box.getBoundingClientRect()
    const axis = (p: number, size: number, limit: number) =>
      Math.max(edge, Math.min(limit - size - edge, p + size + gap <= limit - edge ? p + gap : p - size - gap))
    place(box, { x: axis(point.x, r.width, this.win.innerWidth), y: axis(point.y, r.height, this.win.innerHeight) })
  }

  /** Anchors the open editor tight to the click spot so the text caret starts directly beneath where the person clicked. */
  private fitEditor(box: HTMLElement, point: Point) {
    const edge = 8
    const gap = 6
    const r = box.getBoundingClientRect()
    const padX = parseFloat(this.win.getComputedStyle(box).paddingLeft) || 8
    const x = Math.max(edge, Math.min(this.win.innerWidth - r.width - edge, point.x - padX))
    const y = Math.max(edge, Math.min(this.win.innerHeight - r.height - edge, point.y + r.height + gap <= this.win.innerHeight - edge ? point.y + gap : point.y - r.height - gap))
    place(box, { x, y })
  }

  /** Anchors a blooming preview pill directly at the pin dot's origin so the circle unfolds into the pill in place. */
  private fitFromPin(box: HTMLElement, point: Point) {
    const edge = 8
    const pinSize = parseFloat(this.win.getComputedStyle(this.layer).getPropertyValue("--fp-comment-pin-size")) || 16
    const r = box.getBoundingClientRect()
    const x = Math.max(edge, Math.min(this.win.innerWidth - r.width - edge, point.x - pinSize / 2))
    const y = Math.max(edge, Math.min(this.win.innerHeight - r.height - edge, point.y - pinSize / 2))
    place(box, { x, y })
  }

  private fillPreview(container: HTMLElement, record: { text: string; selectedText?: string }) {
    container.replaceChildren()
    if (record.selectedText) {
      const quote = this.doc.createElement("span")
      quote.className = "floatprompt-comment-quote"
      quote.textContent = `“${record.selectedText}”`
      container.append(quote)
    }
    const body = this.doc.createElement("span")
    body.className = "floatprompt-comment-body"
    body.textContent = record.text
    container.append(body)
  }

  private cancelMorph(id?: string) {
    if (id !== undefined) {
      this.morphs.get(id)?.stop()
      return
    }
    for (const entry of [...this.morphs.values()]) entry.stop()
  }

  /** Morphs a pink comment pill smoothly into the saved circular pin dot at its anchor point. */
  private morphToPin(id: string, from: DOMRect, text: string, selectedText?: string) {
    const pin = this.pins.get(id)
    const record = this.records.find((r) => r.id === id)
    const point = record && this.position(record)
    if (!pin || !point || !from.width || !from.height) {
      pin?.removeAttribute("data-morphing")
      return
    }
    if (this.win.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      pin.removeAttribute("data-morphing")
      return
    }
    this.cancelMorph(id)
    const styles = this.win.getComputedStyle(this.layer)
    const pinSize = parseFloat(styles.getPropertyValue("--fp-comment-pin-size")) || 16
    const pinRadius = `${pinSize / 2}px`
    const pinStroke = styles.getPropertyValue("--fp-comment-pin-stroke").trim() || "2.5px"
    const pinInk = styles.getPropertyValue("--fp-pick-ink").trim() || "#ffffff"
    const pinShadow = styles.getPropertyValue("--fp-comment-pin-shadow").trim() || "0 2px 6px #00000038"
    const fromRadius = styles.getPropertyValue("--fp-control-radius").trim() || "6px"
    const fromShadow = styles.getPropertyValue("--fp-shadow").trim() || "0 8px 32px #0006"
    const morph = this.doc.createElement("div")
    morph.className = "floatprompt-comment-morph"
    const label = this.doc.createElement("span")
    label.className = "floatprompt-comment-morph-text"
    label.style.width = `${from.width}px`
    this.fillPreview(label, { text, ...(selectedText ? { selectedText } : {}) })
    morph.append(label)
    pin.setAttribute("data-morphing", "")
    this.layer.append(morph)
    const tx = point.x - pinSize / 2
    const ty = point.y - pinSize / 2
    const ringOff = `inset 0 0 0 0px transparent, ${fromShadow}`
    const ringOn = `inset 0 0 0 ${pinStroke} ${pinInk}, ${pinShadow}`
    const anim = morph.animate?.(
      [
        { transform: `translate(${from.left}px, ${from.top}px)`, width: `${from.width}px`, height: `${from.height}px`, borderRadius: fromRadius, boxShadow: ringOff },
        { transform: `translate(${tx}px, ${ty}px)`, width: `${pinSize}px`, height: `${pinSize}px`, borderRadius: pinRadius, boxShadow: ringOn },
      ],
      { duration: 240, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "forwards" },
    )
    const textAnim = label.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 70, easing: "ease-out", fill: "forwards" })
    const done = () => {
      if (!this.morphs.has(id)) return
      this.morphs.delete(id)
      anim?.cancel()
      textAnim?.cancel()
      morph.remove()
      if (this.shownPreview !== id) pin.removeAttribute("data-morphing")
    }
    this.morphs.set(id, { stop: done, rect: () => morph.getBoundingClientRect() })
    if (anim) anim.onfinish = done
    else done()
  }

  /** Morphs the circular pin dot smoothly into the pink comment preview pill on hover. */
  private morphFromPin(id: string, to: DOMRect, record: StoredComment, start?: DOMRect) {
    const pin = this.pins.get(id)
    const point = this.position(record)
    if (!pin || !point || !to.width || !to.height) return
    if (this.win.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
    this.cancelMorph(id)
    const styles = this.win.getComputedStyle(this.layer)
    const pinSize = parseFloat(styles.getPropertyValue("--fp-comment-pin-size")) || 16
    const pinRadius = `${pinSize / 2}px`
    const pinStroke = styles.getPropertyValue("--fp-comment-pin-stroke").trim() || "2.5px"
    const pinInk = styles.getPropertyValue("--fp-pick-ink").trim() || "#ffffff"
    const pinShadow = styles.getPropertyValue("--fp-comment-pin-shadow").trim() || "0 2px 6px #00000038"
    const toRadius = styles.getPropertyValue("--fp-control-radius").trim() || "6px"
    const toShadow = styles.getPropertyValue("--fp-shadow").trim() || "0 8px 32px #0006"
    const morph = this.doc.createElement("div")
    morph.className = "floatprompt-comment-morph"
    const label = this.doc.createElement("span")
    label.className = "floatprompt-comment-morph-text"
    label.style.width = `${to.width}px`
    this.fillPreview(label, record)
    morph.append(label)
    pin.setAttribute("data-morphing", "")
    this.preview.setAttribute("data-morphing", "")
    this.layer.append(morph)
    const sx = start ? start.left : point.x - pinSize / 2
    const sy = start ? start.top : point.y - pinSize / 2
    const sw = start && start.width ? start.width : pinSize
    const sh = start && start.height ? start.height : pinSize
    const ringOn = `inset 0 0 0 ${pinStroke} ${pinInk}, ${pinShadow}`
    const ringOff = `inset 0 0 0 0px transparent, ${toShadow}`
    const anim = morph.animate?.(
      [
        { transform: `translate(${sx}px, ${sy}px)`, width: `${sw}px`, height: `${sh}px`, borderRadius: start ? toRadius : pinRadius, boxShadow: start ? ringOff : ringOn },
        { transform: `translate(${to.left}px, ${to.top}px)`, width: `${to.width}px`, height: `${to.height}px`, borderRadius: toRadius, boxShadow: ringOff },
      ],
      { duration: 240, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "forwards" },
    )
    const textAnim = label.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 30, easing: "ease-out", fill: "both" })
    const done = () => {
      if (!this.morphs.has(id)) return
      this.morphs.delete(id)
      anim?.cancel()
      textAnim?.cancel()
      morph.remove()
      if (this.shownPreview === id) this.preview.removeAttribute("data-morphing")
    }
    this.morphs.set(id, { stop: done, rect: () => morph.getBoundingClientRect() })
    if (anim) anim.onfinish = done
    else done()
  }

  private schedule = () => {
    if (!this.frame && (this.records.length || this.draft)) this.frame = this.win.requestAnimationFrame(() => {
      this.frame = 0
      this.layout()
    })
  }

  private layout() {
    const visibleTargets = new Set<Element>()
    const highlighted = this._pinsHidden ? undefined : (this.hover ?? this.panelHover)
    let changed = false
    for (const record of this.records) {
      const pin = this.pins.get(record.id)!
      const point = this.position(record)
      if (this.missing.has(record.id) === Boolean(point)) {
        if (point) this.missing.delete(record.id)
        else this.missing.add(record.id)
        changed = true
      }
      const target = this.targets.get(record.id)
      if (target?.isConnected) visibleTargets.add(target)
      const hidePin = !point || this._pinsHidden || this.draft?.record.id === record.id
      pin.hidden = hidePin
      pin.toggleAttribute("data-highlighted", highlighted === record.id)
      if (point && !(this.down?.pin === record.id && this.down.moved)) place(pin, point)
      const areaEl = this.areas.get(record.id)
      if (areaEl) {
        const rect = this._pinsHidden ? undefined : this.areaRect(record)
        areaEl.hidden = !rect
        areaEl.toggleAttribute("data-highlighted", highlighted === record.id || this.draft?.record.id === record.id)
        if (rect) placeRect(areaEl, rect)
      }
    }
    if ((this.records.length || this.draft) && this.doc.body) visibleTargets.add(this.doc.body)
    for (const el of this.observed) if (!visibleTargets.has(el)) { this.resize.unobserve(el); this.observed.delete(el) }
    for (const el of visibleTargets) if (!this.observed.has(el)) { this.resize.observe(el); this.observed.add(el) }
    if (this.draft) {
      this.fitEditor(this.draft.field, this.position(this.draft.record) ?? this.draft.point)
      const dRect = this.draft.record.area && !this.areas.has(this.draft.record.id) ? this.areaRect(this.draft.record) : undefined
      this.draftArea.hidden = !dRect
      if (dRect) placeRect(this.draftArea, dRect)
    } else {
      this.draftArea.hidden = true
    }
    const preview = !this.draft && !this._pinsHidden && highlighted ? this.records.find((r) => r.id === highlighted) : undefined
    const point = preview && this.position(preview)
    const nextId = preview && point ? preview.id : undefined
    const prevId = this.shownPreview
    if (prevId && prevId !== nextId) {
      const prevPin = this.pins.get(prevId)
      const prevMorph = this.morphs.get(prevId)
      const fromRect = prevMorph ? prevMorph.rect() : (!this.preview.hidden ? this.preview.getBoundingClientRect() : undefined)
      this.shownPreview = nextId
      prevMorph?.stop()
      this.preview.removeAttribute("data-morphing")
      const prevRec = this.records.find((r) => r.id === prevId)
      if (prevRec && fromRect && fromRect.width && fromRect.height && !this.draft && !this._pinsHidden && !(this.down?.pin === prevId && this.down.moved)) {
        this.morphToPin(prevId, fromRect, prevRec.text, prevRec.selectedText)
      } else {
        prevPin?.removeAttribute("data-morphing")
      }
    } else {
      this.shownPreview = nextId
    }
    this.preview.hidden = !nextId
    if (preview && point && nextId) {
      this.fillPreview(this.preview, preview)
      this.fitFromPin(this.preview, point)
      const pin = this.pins.get(nextId)
      pin?.setAttribute("data-morphing", "")
      if (prevId !== nextId) {
        const existingMorph = this.morphs.get(nextId)
        const startRect = existingMorph ? existingMorph.rect() : undefined
        existingMorph?.stop()
        this.morphFromPin(nextId, this.preview.getBoundingClientRect(), preview, startRect)
      }
    }
    if (changed) this.notify()
  }

  private refresh() {
    if (this.records.length) this.ensureMounted()
    const ids = new Set(this.records.map((r) => r.id))
    for (const [id, pin] of this.pins) if (!ids.has(id)) {
      ;(pin.closest("floatprompt-button") ?? pin).remove()
      this.pins.delete(id)
      this.areas.get(id)?.remove()
      this.areas.delete(id)
      this.targets.delete(id)
      this.missing.delete(id)
    }
    for (const record of this.records) {
      let pin = this.pins.get(record.id)
      if (!pin) {
        const pinWrap = this.doc.createElement("floatprompt-button")
        pin = this.doc.createElement("button")
        pin.type = "button"
        pin.className = "floatprompt-comment-pin"
        pin.dataset.pin = record.id
        pinWrap.append(pin)
        this.pins.set(record.id, pin)
        this.layer.insertBefore(pinWrap, this.draftArea)
      }
      pin.setAttribute("aria-label", "Comment: " + record.text)
      let areaEl = this.areas.get(record.id)
      if (record.area && !areaEl) {
        areaEl = this.doc.createElement("div")
        areaEl.className = "floatprompt-comment-area"
        this.areas.set(record.id, areaEl)
        this.layer.insertBefore(areaEl, pin.closest("floatprompt-button") ?? pin)
      } else if (!record.area && areaEl) {
        areaEl.remove()
        this.areas.delete(record.id)
      }
    }
    this.mutations.disconnect()
    if ((this.records.length || this.draft) && this.doc.body) {
      this.mutations.observe(this.doc.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["class", "style", "hidden", "id", "open"],
      })
    }
    this.layout()
    this.notify()
  }

  private write(kind: "save" | "clear", record: StoredComment) {
    const stored = loadComments(this.doc, this.page)
    const next = stored.filter((r) => r.id !== record.id)
    if (kind === "save") {
      const index = stored.findIndex((r) => r.id === record.id)
      next.splice(index < 0 ? next.length : index, 0, record)
    }
    this.records = next
    keepComments(this.doc, this.page, next)
    const comment = this.export(record)
    this.refresh()
    const token = claimPanelCommentToken(this.win as unknown as FloatPromptPage)
    this.doc.dispatchEvent(
      new this.win.CustomEvent("floatcomment", {
        detail: { kind, comment, point: this.position(record), ...(token ? { token } : {}) },
      }),
    )
  }

  private export(record: StoredComment): ReviewComment {
    const { signature: _signature, ...comment } = record
    const el = this.target(record)
    const liveRect = el && el.getClientRects().length ? roundRect(el.getBoundingClientRect()) : comment.target.rect
    const viewport = viewportOf(this.win) ?? comment.viewport
    return {
      ...comment,
      target: { ...comment.target, ...(liveRect ? { rect: liveRect } : {}) },
      ...(comment.area ? { area: { ...comment.area } } : {}),
      ...(viewport ? { viewport } : {}),
      attached: Boolean(this.position(record)),
    }
  }

  snapshot(): ReviewComment[] {
    this.route()
    this.finish(false)
    return this.records.map((r) => this.export(r))
  }

  remove(id: string) {
    this.cancelMorph(id)
    if (this.draft?.record.id === id) {
      ;(this.draft.field.closest("floatprompt-textarea") ?? this.draft.field).remove()
      this.draft = undefined
    }
    if (this.hover === id) this.hover = undefined
    if (this.panelHover === id) this.panelHover = undefined
    const record = this.records.find((r) => r.id === id)
    if (record) this.write("clear", record)
  }

  clear() {
    this.shownPreview = undefined
    this.cancelMorph()
    this.preview.removeAttribute("data-morphing")
    this.finish(false)
    const records = loadComments(this.doc, this.page)
    keepComments(this.doc, this.page, [])
    this.records = []
    this.hover = this.panelHover = undefined
    this.refresh()
    const token = claimPanelCommentToken(this.win as unknown as FloatPromptPage)
    for (const record of records) {
      this.doc.dispatchEvent(
        new this.win.CustomEvent("floatcomment", {
          detail: { kind: "clear", comment: this.export(record), ...(token ? { token } : {}) },
        }),
      )
    }
  }

  edit(id: string, fallback?: Point, restoreFocus = false) {
    this.finish(false)
    const record = this.records.find((r) => r.id === id)
    if (!record) return
    if (this._pinsHidden) this.setPinsHidden(false)
    const el = this.target(record)
    const before = this.position(record)
    if (fallback && el) el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
    const point = this.position(record) ?? fallback ?? { x: 16, y: 16 }
    if (before && (before.x !== point.x || before.y !== point.y)) {
      // Let the scroll event from revealing the pin finish before starting its editor.
      this.win.requestAnimationFrame(() => {
        if (!this.events.signal.aborted && this.records.includes(record) && !this.draft) this.open(record, point, restoreFocus)
      })
    } else this.open(record, point, restoreFocus)
  }

  private open(record: StoredComment, point: Point, restoreFocus = false) {
    if (this.shownPreview) {
      this.pins.get(this.shownPreview)?.removeAttribute("data-morphing")
      this.shownPreview = undefined
    }
    this.cancelMorph(record.id)
    this.preview.removeAttribute("data-morphing")
    this.ensureMounted()
    const fieldWrap = this.doc.createElement("floatprompt-textarea")
    const field = this.doc.createElement("textarea")
    field.className = "floatprompt-comment-editor"
    field.setAttribute("aria-label", "Comment")
    field.placeholder = record.selectedText ? `Comment on “${record.selectedText.slice(0, 32)}”…` : "Add a comment…"
    field.rows = 1
    field.value = record.text
    fieldWrap.append(field)
    const origin = restoreFocus && this.doc.activeElement instanceof this.win.HTMLElement ? this.doc.activeElement : null
    this.hover = this.panelHover = undefined
    this.hoveredEl = undefined
    this.cursor.hidden = this.marquee.hidden = true
    this.draft = { record, field, origin, point, openedAt: this.win.performance.now() }
    this.showOutline()
    this.layer.append(fieldWrap)
    this.layout()
    field.focus({ preventScroll: true })
    field.setSelectionRange(field.value.length, field.value.length)
    field.addEventListener("focusin", (e) => e.stopPropagation())
    field.addEventListener("keydown", (e) => e.stopPropagation())
    field.addEventListener("keyup", (e) => e.stopPropagation())
    field.addEventListener("input", () => {
      this.schedule()
      this.doc.dispatchEvent(new this.win.Event("floatcommentactivity"))
    })
  }

  finish(restore: boolean) {
    const draft = this.draft
    if (!draft) return
    this.draft = undefined
    this.draftArea.hidden = true
    const from = draft.field.getBoundingClientRect()
    const text = draft.field.value
    ;(draft.field.closest("floatprompt-textarea") ?? draft.field).remove()
    if (draft.record.selectedText) {
      try { this.win.getSelection()?.removeAllRanges() } catch {}
    }
    if (text.trim() && text !== draft.record.text) {
      this.write("save", { ...draft.record, text, updated: new Date().toISOString() })
      this.morphToPin(draft.record.id, from, text, draft.record.selectedText)
    } else if (!text.trim() && this.records.some((r) => r.id === draft.record.id)) {
      this.remove(draft.record.id)
    } else {
      if (!draft.record.text) this.targets.delete(draft.record.id)
      this.layout()
      if (text.trim()) this.morphToPin(draft.record.id, from, text, draft.record.selectedText)
    }
    if (restore && draft.origin?.isConnected) draft.origin.focus({ preventScroll: true })
  }

  /** Closes the active comment editor without saving: drops a new draft, or reverts edits on an existing pin. */
  cancel(restore: boolean) {
    const draft = this.draft
    if (!draft) return
    this.draft = undefined
    this.draftArea.hidden = true
    const from = draft.field.getBoundingClientRect()
    ;(draft.field.closest("floatprompt-textarea") ?? draft.field).remove()
    if (draft.record.selectedText) {
      try { this.win.getSelection()?.removeAllRanges() } catch {}
    }
    const existing = this.records.find((r) => r.id === draft.record.id)
    if (!existing) this.targets.delete(draft.record.id)
    this.layout()
    if (existing) this.morphToPin(existing.id, from, existing.text, existing.selectedText)
    if (restore && draft.origin?.isConnected) draft.origin.focus({ preventScroll: true })
  }

  private nextId() {
    return this.win.crypto.randomUUID?.() ?? `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  }

  private add(el: Element, point: Point, extra?: { selectedText?: string }, restoreFocus = false) {
    const id = this.nextId()
    const record: StoredComment = {
      id,
      page: this.page,
      text: "",
      updated: "",
      ...anchorAt(el, point.x, point.y),
      ...(extra?.selectedText ? { selectedText: extra.selectedText } : {}),
    }
    this.targets.set(id, el)
    this.open(record, point, restoreFocus)
  }

  private addArea(el: Element, box: CommentRect) {
    const id = this.nextId()
    const record: StoredComment = {
      id,
      page: this.page,
      text: "",
      updated: "",
      ...anchorArea(el, box),
    }
    this.targets.set(id, el)
    this.open(record, { x: box.x + box.width, y: box.y })
  }

  private pointer = (e: MouseEvent) => {
    if (!this.active && !this.records.length && !this.draft) return
    const pathFirst = typeof e.composedPath === "function" ? e.composedPath()[0] : undefined
    const el = pathFirst instanceof this.win.Element ? pathFirst : e.target instanceof this.win.Element ? e.target : null
    if (!el) return
    const hostEl = e.target instanceof this.win.Element ? e.target : el
    const pin = el.closest<HTMLElement>(".floatprompt-comment-pin")
    const id = pin && this.layer.contains(pin) ? pin.dataset.pin : undefined
    const own = isOwn(el) || (hostEl !== el && isOwn(hostEl))
    const point = pointOf(e)
    const down = this.down
    if (e.type.startsWith("pointer") && e instanceof this.win.PointerEvent && (!e.isPrimary || (down && down.id !== e.pointerId))) return
    if (e.type === "pointermove" || e.type === "pointerover") {
      if (down?.pin) {
        if (e.type === "pointermove") {
          down.moved ||= moved(point, down.point)
          if (down.moved) {
            if (this.shownPreview) {
              this.pins.get(this.shownPreview)?.removeAttribute("data-morphing")
              this.shownPreview = undefined
            }
            this.cancelMorph(down.pin)
            this.pins.get(down.pin)?.removeAttribute("data-morphing")
            this.preview.removeAttribute("data-morphing")
            place(this.pins.get(down.pin)!, point)
            if (this.hover !== undefined) { this.hover = undefined; this.notify() }
            this.preview.hidden = true
            this.layer.toggleAttribute("data-dropping", true)
            const under = deepElementFromPoint(this.doc, point.x, point.y)
            this.layer.removeAttribute("data-dropping")
            this.hoveredEl = under && !isOwn(under) ? pickedFrom(under) : undefined
            this.showOutline()
          }
        }
        this.cursor.hidden = true
        return
      }
      if (down?.mode === "area") {
        if (e.type === "pointermove") {
          down.moved ||= moved(point, down.point)
          if (down.moved) {
            this.hoveredEl = undefined
            this.showOutline()
            this.cursor.hidden = true
            const box: CommentRect = {
              x: Math.min(down.point.x, point.x),
              y: Math.min(down.point.y, point.y),
              width: Math.abs(point.x - down.point.x),
              height: Math.abs(point.y - down.point.y),
            }
            this.marquee.hidden = false
            placeRect(this.marquee, box)
          }
        }
        return
      }
      if (down?.mode === "text") {
        if (e.type === "pointermove") {
          down.moved ||= moved(point, down.point)
          if (down.moved) {
            this.hoveredEl = undefined
            this.showOutline()
            this.cursor.hidden = true
          }
        }
        return
      }
      if (e.type === "pointermove" && down) down.moved ||= moved(point, down.point)
      if (this.hover !== id) {
        this.hover = id
        this.schedule()
        this.notify()
      }
      this.hoveredEl = this.active && !own && !id && !this.draft ? pickedFrom(el) : undefined
      this.showOutline()
      this.cursor.hidden = !this.active || own || Boolean(id || this.draft)
      if (!this.cursor.hidden) this.fit(this.cursor, point, 14)
      return
    }
    if (e.type === "pointercancel") {
      this.releaseCapture(this.down)
      this.down = undefined
      this.hoveredEl = undefined
      this.marquee.hidden = true
      this.showOutline()
      this.schedule()
      return
    }
    if (e.button !== 0) return
    if (e.type === "pointerdown") {
      this.route()
      this.ignoreClick = false
      if (id) {
        const pid = (e as PointerEvent).pointerId
        const captureEl = pin ?? el
        this.down = { id: pid, point, pin: id, captureEl, moved: false }
        try { captureEl.setPointerCapture?.(pid) } catch {}
        stop(e)
        return
      }
      if (!own && this.active) {
        if (this.draft) {
          if (this.win.performance.now() - this.draft.openedAt < 350 && !moved(point, this.draft.point)) {
            this.ignoreClick = true
            stop(e)
            return
          }
          this.finish(true)
          this.ignoreClick = true
          stop(e)
          return
        }
        const canSelectText = !e.shiftKey && overSelectableText(this.doc, el, point)
        const pid = (e as PointerEvent).pointerId
        const captureEl = !canSelectText ? el : undefined
        this.down = {
          id: pid,
          point,
          mode: canSelectText ? "text" : "area",
          startEl: el,
          ...(captureEl ? { captureEl } : {}),
          moved: false,
        }
        if (captureEl) {
          try { captureEl.setPointerCapture?.(pid) } catch {}
        }
        if (canSelectText) e.stopImmediatePropagation()
        else stop(e)
        return
      }
      if (this.draft && el !== this.draft.field && !own) {
        if (this.win.performance.now() - this.draft.openedAt < 350 && !moved(point, this.draft.point)) {
          this.ignoreClick = true
          stop(e)
          return
        }
        this.finish(false)
      }
    }
    if (e.type === "pointerup" && down) {
      this.releaseCapture(down)
      this.down = undefined
      this.marquee.hidden = true
      down.moved ||= moved(down.point, point)
      if (down.pin) {
        if (down.moved) {
          this.layer.toggleAttribute("data-dropping", true)
          const drop = deepElementFromPoint(this.doc, point.x, point.y)
          this.layer.removeAttribute("data-dropping")
          const record = this.records.find((r) => r.id === down.pin)
          if (record && drop && !isOwn(drop)) {
            const target = pickedFrom(drop)
            this.targets.set(record.id, target)
            const { area: _oldArea, ...rest } = record
            this.write("save", { ...rest, ...anchorAt(target, point.x, point.y), updated: new Date().toISOString() })
          }
          this.hoveredEl = undefined
          this.showOutline()
          this.layout()
        }
        this.ignoreClick = down.moved
        stop(e)
        return
      }
      if (down.mode === "text") {
        const sel = this.win.getSelection()
        const phrase = sel?.toString().replace(/\s+/g, " ").trim() ?? ""
        if (phrase && sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0)
          const rect = range.getBoundingClientRect()
          const common = range.commonAncestorContainer
          const rawAnchor = common instanceof this.win.Element ? common : common.parentElement
          const anchorEl = rawAnchor && !isOwn(rawAnchor) ? rawAnchor : pickedFrom(down.startEl ?? el)
          const spot = rect.width || rect.height ? { x: rect.right, y: rect.top + rect.height / 2 } : point
          this.add(anchorEl, spot, { selectedText: phrase.slice(0, 240) })
          this.ignoreClick = true
          stop(e)
          return
        }
        if (down.moved) {
          const box: CommentRect = {
            x: Math.min(down.point.x, point.x),
            y: Math.min(down.point.y, point.y),
            width: Math.abs(point.x - down.point.x),
            height: Math.abs(point.y - down.point.y),
          }
          if (box.width >= AREA_MIN && box.height >= AREA_MIN) {
            this.addArea(findAreaAnchor(this.doc, box), box)
          }
          this.ignoreClick = true
          stop(e)
          return
        }
        // Unmoved click on text falls through to click handler to place a normal point pin.
        e.stopImmediatePropagation()
        return
      }
      if (down.mode === "area") {
        if (down.moved) {
          const box: CommentRect = {
            x: Math.min(down.point.x, point.x),
            y: Math.min(down.point.y, point.y),
            width: Math.abs(point.x - down.point.x),
            height: Math.abs(point.y - down.point.y),
          }
          if (box.width >= AREA_MIN && box.height >= AREA_MIN) {
            this.addArea(findAreaAnchor(this.doc, box), box)
          }
        }
        this.ignoreClick = down.moved
        stop(e)
        return
      }
      this.ignoreClick = down.moved
      stop(e)
      return
    }
    if ((e.type === "mousedown" || e.type === "mouseup") && down?.mode === "text") {
      e.stopImmediatePropagation()
      return
    }
    if (e.type === "click" && this.ignoreClick) {
      this.ignoreClick = false
      stop(e)
      return
    }
    if (id && (e.type === "click" || e.type === "dblclick")) {
      stop(e)
      if (e.type === "click") this.edit(id)
      return
    }
    if (!own && this.active) {
      stop(e)
      if (e.type === "click") {
        if (this.draft) this.finish(true)
        else this.add(pickedFrom(el), point)
      }
    }
  }

  private key = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return
    const path = typeof e.composedPath === "function" ? e.composedPath() : []
    const first = path[0]
    const el = first instanceof this.win.Element ? first : e.target instanceof this.win.Element ? e.target : null
    if (!el) return
    const hostEl = e.target instanceof this.win.Element ? e.target : el
    const own = isOwn(el) || (hostEl !== el && isOwn(hostEl))
    const editing = this.draft && el === this.draft.field
    if (editing) {
      if (e.key === "Escape") { stop(e); this.cancel(true) }
      else if (e.key === "Enter" && !e.shiftKey) { stop(e); this.finish(true) }
      return
    }
    const pin = el.closest<HTMLElement>(".floatprompt-comment-pin")?.dataset.pin
    if (pin && e.key === "Enter") { stop(e); this.edit(pin, undefined, true); return }
    if (pin && (e.key === "Backspace" || e.key === "Delete")) { stop(e); this.remove(pin); return }
    if (e.key === "Escape" && (this.hover || this.panelHover || this.active || this.draft)) {
      if (this.draft) {
        stop(e)
        this.cancel(true)
      } else if (this.hover || this.panelHover) {
        if (this.active) stop(e)
        this.hover = this.panelHover = undefined
        if (pin) (el as HTMLElement).blur()
        this.layout()
        this.notify()
      } else {
        stop(e)
        this.mode(false)
      }
      return
    }
    const isEditableNode = (node: Element): boolean => {
      if (node.matches("input,textarea,select")) return true
      if ((node as HTMLElement).isContentEditable) return true
      const ce = node.closest("[contenteditable]")
      return Boolean(ce && ce.getAttribute("contenteditable")?.toLowerCase() !== "false")
    }
    const editable = isEditableNode(el) || path.some((n) => n instanceof this.win.Element && isEditableNode(n))
    if (this.active && e.key === "Enter" && !own && !editable) {
      stop(e)
      const r = el.getBoundingClientRect()
      this.add(el, { x: r.left + r.width / 2, y: r.top + r.height / 2 }, undefined, true)
    }
  }

  private destroy() {
    this.unhookHistory?.()
    this.unhookHistory = undefined
    this.releaseCapture(this.down)
    this.down = undefined
    this.cancelMorph()
    this.finish(false)
    this.doc.documentElement.removeAttribute("data-floatprompt-commenting")
    this.events.abort()
    this.mutations.disconnect()
    this.resize.disconnect()
    this.win.clearInterval(this.timer)
    this.win.cancelAnimationFrame(this.frame)
    this.outline.remove()
    this.layer.remove()
    reviews.delete(this.doc)
  }
}
