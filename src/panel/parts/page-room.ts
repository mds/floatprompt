// Room for a docked panel and Grid rulers: the page's <html> is padded by the docked panel's width and (when Rulers
// are on) the top/left ruler size, so the page lays out beside them without being covered. Top-pinned fixed and sticky
// headers are shifted via a second constructed stylesheet driven by the same `--fp-canvas-*` tokens, so inline styles
// are never touched, 60fps dock slides update in pure CSS without rescanning the DOM, and removing the sheets puts the
// page back cleanly. Elements fixed to the window can also read `--fp-canvas-top`, `--fp-canvas-left`,
// `--fp-canvas-right`, `--fp-dock-left`, `--fp-dock-right`, `--fp-ruler-top`, and `--fp-ruler-left`.

export type RoomSide = "left" | "right"

/** Below this window width a docked panel covers the page: there isn't enough left to lay out beside it. */
const NARROWEST = 520
const ROOM_ATTR = "data-fp-room"
const PROBE_ATTR = "data-fp-room-probe"
const IGNORE_ATTR = "data-fp-room-ignore"
const TOP_PIN_MAX = 120
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "TEMPLATE", "SVG", "HEAD"])

const round = (n: number): number => Math.round(n * 100) / 100

// !important so FloatPrompt's temporary room holds over the page's own stylesheet rules, whatever set them.
const imp = (prop: string, value: string): string => `${prop}:${value}!important`

const isOwnNode = (el: Element): boolean =>
  el.hasAttribute("data-floatprompt") ||
  el.hasAttribute("data-floatprompt-overlay") ||
  el.localName.startsWith("floatprompt-")

interface ActiveInsets {
  dockLeft: number
  dockRight: number
  rulerTop: number
  rulerLeft: number
  canvasTop: number
  canvasLeft: number
  canvasRight: number
}

interface Room {
  sheet: CSSStyleSheet
  pinnedSheet: CSSStyleSheet
  /** The launcher making dock room. A redraw hands the room to the next one without the page moving in between. */
  owner?: Element
  side: RoomSide
  px: number
  /** The overlay making ruler room (top and left). */
  rulerOwner?: Element
  rulerTop: number
  rulerLeft: number
  /** The page's own padding on each side before FloatPrompt added room. */
  top: number
  left: number
  right: number
  /** Last CSS text written to `sheet` and `pinnedSheet`, avoiding redundant style invalidations. */
  css: string
  pinnedCss: string
  /** Last boolean active-axis mask (`top|left|right`) scanned for pinned headers. */
  scanMask: string
  /** Elements currently tagged with `ROOM_ATTR`. */
  tracked: Element[]
  /** True while FloatPrompt dispatches its own synthetic `resize` so our resize listener ignores it. */
  telling: boolean
  observer?: MutationObserver
  bodyAttrObserver?: MutationObserver
  rescanTimer?: number
  resizeFrame?: number
  onResize?: () => void
}

// Shared on globalThis so a second panel chunk or a hot reload finds the room already made.
const KEY = "__floatpromptPageRoom__"
const shared = globalThis as Record<string, unknown>
const rooms = (shared[KEY] ??= new WeakMap<Document, Room>()) as WeakMap<Document, Room>

/** Overlays and page scripts that place things by hand measure again, as they do when the window changes size. */
function tellPage(win: Window, room?: Room): void {
  if (room) room.telling = true
  try {
    win.dispatchEvent(new Event("resize"))
  } finally {
    if (room) room.telling = false
  }
}

function computeInsets(doc: Document, room: Room): ActiveInsets {
  const dockActive = room.px > 0 && doc.documentElement.clientWidth >= NARROWEST
  const dockLeft = dockActive && room.side === "left" ? room.px : 0
  const dockRight = dockActive && room.side === "right" ? room.px : 0
  const rulerTop = room.rulerTop > 0 ? room.rulerTop : 0
  const rulerLeft = room.rulerLeft > 0 ? room.rulerLeft : 0
  return {
    dockLeft,
    dockRight,
    rulerTop,
    rulerLeft,
    canvasTop: rulerTop,
    canvasLeft: dockLeft + rulerLeft,
    canvasRight: dockRight,
  }
}

function buildHtmlCss(room: Room, insets: ActiveInsets, zeroVars = false): string {
  const decls = [imp("box-sizing", "border-box")]
  if (insets.rulerTop > 0) decls.push(imp("padding-top", `${round(room.top + insets.rulerTop)}px`))
  if (insets.canvasLeft > 0) decls.push(imp("padding-left", `${round(room.left + insets.canvasLeft)}px`))
  if (insets.canvasRight > 0) decls.push(imp("padding-right", `${round(room.right + insets.canvasRight)}px`))
  decls.push(
    `--fp-dock-left:${zeroVars ? 0 : insets.dockLeft}px`,
    `--fp-dock-right:${zeroVars ? 0 : insets.dockRight}px`,
    `--fp-ruler-top:${zeroVars ? 0 : insets.rulerTop}px`,
    `--fp-ruler-left:${zeroVars ? 0 : insets.rulerLeft}px`,
    `--fp-canvas-top:${zeroVars ? 0 : insets.canvasTop}px`,
    `--fp-canvas-left:${zeroVars ? 0 : insets.canvasLeft}px`,
    `--fp-canvas-right:${zeroVars ? 0 : insets.canvasRight}px`,
  )
  return `html{${decls.join(";")}}`
}

function hasScrollAncestor(el: Element, doc: Document, win: Window): boolean {
  for (let p = el.parentElement; p && p !== doc.body && p !== doc.documentElement; p = p.parentElement) {
    const oy = win.getComputedStyle(p).overflowY
    if (oy === "auto" || oy === "scroll" || oy === "overlay") return true
  }
  return false
}

function hasFixedContainingAncestor(el: Element, doc: Document, win: Window): boolean {
  for (let p = el.parentElement; p && p !== doc.documentElement; p = p.parentElement) {
    const cs = win.getComputedStyle(p)
    if (
      cs.transform !== "none" ||
      (cs.translate && cs.translate !== "none") ||
      (cs.scale && cs.scale !== "none") ||
      (cs.rotate && cs.rotate !== "none") ||
      cs.filter !== "none" ||
      cs.perspective !== "none" ||
      (cs.backdropFilter && cs.backdropFilter !== "none") ||
      cs.contain.includes("paint") ||
      cs.contain.includes("layout") ||
      cs.contain.includes("strict") ||
      cs.contain.includes("content") ||
      cs.willChange.includes("transform")
    ) return true
  }
  return false
}

function collectPinnedCandidates(doc: Document, win: Window): Array<{ el: Element; pos: "fixed" | "sticky" }> {
  const body = doc.body
  if (!body) return []
  const out: Array<{ el: Element; pos: "fixed" | "sticky" }> = []
  const stack: Array<{ el: Element; inFixed: boolean }> = []
  for (let child = body.lastElementChild; child; child = child.previousElementSibling) {
    stack.push({ el: child, inFixed: false })
  }
  while (stack.length > 0) {
    const { el, inFixed } = stack.pop()!
    if (SKIP_TAGS.has(el.tagName) || isOwnNode(el) || el.hasAttribute(IGNORE_ATTR)) continue
    const cs = win.getComputedStyle(el)
    if (cs.display === "none") continue
    const isFixed = cs.position === "fixed"
    // Always descend into fixed subtrees because a nested position:fixed element without a transformed ancestor
    // still anchors to the viewport (e.g. a fixed brand logo nested inside a fixed sidebar).
    if (isFixed || (!inFixed && cs.position === "sticky")) {
      if (cs.visibility !== "hidden") out.push({ el, pos: cs.position as "fixed" | "sticky" })
    }
    const nextInFixed = inFixed || isFixed
    for (let child = el.lastElementChild; child; child = child.previousElementSibling) {
      stack.push({ el: child, inFixed: nextInFixed })
    }
  }
  return out
}

function clearTracked(room: Room): void {
  for (const el of room.tracked) el.removeAttribute(ROOM_ATTR)
  room.tracked = []
}

function scanPinnedHeaders(doc: Document, win: Window, room: Room, insets: ActiveInsets): void {
  const hasTop = insets.canvasTop > 0
  const hasLeft = insets.canvasLeft > 0
  const hasRight = insets.canvasRight > 0
  room.scanMask = `${hasTop ? 1 : 0}${hasLeft ? 1 : 0}${hasRight ? 1 : 0}`

  clearTracked(room)
  room.pinnedSheet.disabled = true
  room.pinnedSheet.replaceSync("")

  const candidates = collectPinnedCandidates(doc, win)
  if (candidates.length === 0) {
    room.pinnedCss = ""
    room.pinnedSheet.disabled = false
    return
  }

  // Probe baseline (vars = 0) vs active vars while keeping <html> padding unchanged so body width never fluctuates.
  const varsZeroCss = buildHtmlCss(room, insets, true)
  const varsActiveCss = buildHtmlCss(room, insets, false)
  for (const c of candidates) c.el.setAttribute(PROBE_ATTR, "")
  room.pinnedSheet.replaceSync(`[${PROBE_ATTR}]{${imp("transition", "none")}}`)
  room.pinnedSheet.disabled = false

  room.sheet.replaceSync(varsZeroCss)
  const vw = doc.documentElement.clientWidth
  const vh = win.innerHeight
  const baselines = candidates.map(({ el, pos }) => {
    const cs = win.getComputedStyle(el)
    return {
      el,
      pos,
      rect: el.getBoundingClientRect(),
      top: parseFloat(cs.top),
      left: parseFloat(cs.left),
      right: parseFloat(cs.right),
      maxWidth: parseFloat(cs.maxWidth),
    }
  })

  room.sheet.replaceSync(varsActiveCss)
  room.css = varsActiveCss
  const rules: string[] = []
  let nextId = 0

  for (const base of baselines) {
    const csNow = win.getComputedStyle(base.el)
    const rectNow = base.el.getBoundingClientRect()
    const topNow = parseFloat(csNow.top)
    const leftNow = parseFloat(csNow.left)
    const rightNow = parseFloat(csNow.right)

    const ownsTop =
      (Number.isFinite(base.top) && Number.isFinite(topNow) && Math.abs(topNow - base.top) > 0.5) ||
      Math.abs(rectNow.top - base.rect.top) > 0.5
    const ownsX =
      (Number.isFinite(base.left) && Number.isFinite(leftNow) && Math.abs(leftNow - base.left) > 0.5) ||
      (Number.isFinite(base.right) && Number.isFinite(rightNow) && Math.abs(rightNow - base.right) > 0.5) ||
      Math.abs(rectNow.width - base.rect.width) > 0.5

    const decls: string[] = []

    if (base.pos === "sticky") {
      if (
        hasTop &&
        !ownsTop &&
        Number.isFinite(base.top) &&
        base.top >= 0 &&
        base.top < TOP_PIN_MAX &&
        !hasScrollAncestor(base.el, doc, win)
      ) {
        decls.push(imp("top", `calc(${round(base.top)}px + var(--fp-canvas-top))`))
      }
    } else {
      const { rect } = base
      const isFullBackdrop = rect.width >= vw - 2 && rect.height >= vh - 2
      const isFixedItem =
        rect.width > 0 &&
        rect.height > 0 &&
        !isFullBackdrop &&
        !hasFixedContainingAncestor(base.el, doc, win)
      if (isFixedItem) {
        // Vertical (top): only elements pinned near the top edge move down for the top ruler.
        const isTopPinned =
          rect.top >= -2 &&
          rect.top < TOP_PIN_MAX &&
          (rect.height < vh * 0.5 || rect.width < vw * 0.5)
        if (isTopPinned && hasTop && !ownsTop && Number.isFinite(base.top) && base.top >= 0) {
          decls.push(imp("top", `calc(${round(base.top)}px + var(--fp-canvas-top))`))
        }
        // Horizontal (left/right/width): docked panels and the vertical ruler span the full viewport height,
        // so top, middle, and bottom fixed elements all clear the horizontal canvas insets.
        if ((hasLeft || hasRight) && !ownsX) {
          const gapLeft = Math.max(0, round(rect.left))
          const gapRight = Math.max(0, round(vw - rect.right))
          const maxW =
            Number.isFinite(base.maxWidth) && base.maxWidth > 0
              ? `min(${round(base.maxWidth)}px, calc(100% - var(--fp-canvas-left) - var(--fp-canvas-right)))`
              : "calc(100% - var(--fp-canvas-left) - var(--fp-canvas-right))"
          if (gapLeft <= 64 && gapRight <= 64 && rect.width >= vw * 0.6) {
            // Full-width or symmetric edge-inset bar (top navbars, bottom docks/footers, width: 100vw).
            decls.push(
              imp("left", `calc(${gapLeft}px + var(--fp-canvas-left))`),
              imp("right", `calc(${gapRight}px + var(--fp-canvas-right))`),
              imp("width", "auto"),
              imp("max-width", maxW),
            )
          } else if (Math.abs((rect.left + rect.right) / 2 - vw / 2) <= 2 && gapLeft > 2 && gapRight > 2) {
            // Horizontally centered floating pill or max-width bar.
            if (Number.isFinite(base.left) && Math.abs(base.left - vw / 2) <= 2) {
              decls.push(
                imp("left", "calc(50% + (var(--fp-canvas-left) - var(--fp-canvas-right)) / 2)"),
                imp("max-width", maxW),
              )
            } else if (
              Number.isFinite(base.left) &&
              Number.isFinite(base.right) &&
              base.left < rect.left - 2 &&
              base.right < vw - rect.right - 2
            ) {
              decls.push(
                imp("left", `calc(${round(base.left)}px + var(--fp-canvas-left))`),
                imp("right", `calc(${round(base.right)}px + var(--fp-canvas-right))`),
                imp("max-width", maxW),
              )
            } else {
              decls.push(
                imp("left", `calc(${gapLeft}px + (var(--fp-canvas-left) - var(--fp-canvas-right)) / 2)`),
                imp("max-width", maxW),
              )
            }
          } else if (gapLeft <= gapRight) {
            const leftPx = Number.isFinite(base.left) && Math.abs(base.left - rect.left) <= rect.width * 0.5 ? round(base.left) : gapLeft
            decls.push(imp("left", `calc(${leftPx}px + var(--fp-canvas-left))`), imp("right", "auto"))
          } else {
            const rightPx = Number.isFinite(base.right) && Math.abs(base.right - (vw - rect.right)) <= rect.width * 0.5 ? round(base.right) : gapRight
            decls.push(imp("right", `calc(${rightPx}px + var(--fp-canvas-right))`), imp("left", "auto"))
          }
        }
      }
    }

    if (decls.length > 0) {
      const id = String(nextId++)
      base.el.setAttribute(ROOM_ATTR, id)
      room.tracked.push(base.el)
      rules.push(`[${ROOM_ATTR}="${id}"]{${decls.join(";")}}`)
    }
  }

  for (const c of candidates) c.el.removeAttribute(PROBE_ATTR)
  const pinnedCss = rules.join("")
  room.pinnedCss = pinnedCss
  room.pinnedSheet.replaceSync(pinnedCss)
  room.pinnedSheet.disabled = false
}

function attachWatchers(doc: Document, win: Window & typeof globalThis, room: Room): void {
  if (!room.onResize) {
    room.onResize = () => {
      if (room.telling) return
      if (room.resizeFrame) win.cancelAnimationFrame(room.resizeFrame)
      room.resizeFrame = win.requestAnimationFrame(() => {
        room.resizeFrame = undefined
        if (rooms.get(doc) !== room) return
        const insets = computeInsets(doc, room)
        if (insets.canvasTop <= 0 && insets.canvasLeft <= 0 && insets.canvasRight <= 0) return
        scanPinnedHeaders(doc, win, room, insets)
      })
    }
    win.addEventListener("resize", room.onResize)
  }
  if (!room.observer && doc.body && typeof win.MutationObserver === "function") {
    const scheduleRescan = () => {
      if (room.rescanTimer) win.clearTimeout(room.rescanTimer)
      room.rescanTimer = win.setTimeout(() => {
        room.rescanTimer = undefined
        if (rooms.get(doc) !== room) return
        const insets = computeInsets(doc, room)
        if (insets.canvasTop <= 0 && insets.canvasLeft <= 0 && insets.canvasRight <= 0) return
        scanPinnedHeaders(doc, win, room, insets)
      }, 60)
    }
    const observer = new win.MutationObserver((records: MutationRecord[]) => {
      let needsRescan = false
      for (const rec of records) {
        if (rec.type === "attributes") {
          const attr = rec.attributeName ?? ""
          if (attr && !attr.startsWith("data-floatprompt") && attr !== "style" && attr !== "class") {
            needsRescan = true
            break
          }
          continue
        }
        const target = rec.target instanceof win.Element ? rec.target : undefined
        if (target && (isOwnNode(target) || target.closest("[data-floatprompt], [data-floatprompt-overlay], floatprompt-move"))) continue
        for (const node of rec.addedNodes) {
          if (node instanceof win.Element && !isOwnNode(node) && !SKIP_TAGS.has(node.tagName)) {
            needsRescan = true
            break
          }
        }
        if (needsRescan) break
      }
      if (needsRescan) scheduleRescan()
    })
    observer.observe(doc.body, { childList: true, subtree: true })
    observer.observe(doc.documentElement, { attributes: true })
    room.observer = observer

    const bodyAttrObserver = new win.MutationObserver((records: MutationRecord[]) => {
      for (const rec of records) {
        const attr = rec.attributeName ?? ""
        if (attr && !attr.startsWith("data-floatprompt") && attr !== "style") {
          scheduleRescan()
          return
        }
      }
    })
    bodyAttrObserver.observe(doc.body, { attributes: true })
    room.bodyAttrObserver = bodyAttrObserver
  }
}

function detachWatchers(win: Window, room: Room): void {
  if (room.onResize) {
    win.removeEventListener("resize", room.onResize)
    room.onResize = undefined
  }
  if (room.resizeFrame) {
    win.cancelAnimationFrame(room.resizeFrame)
    room.resizeFrame = undefined
  }
  if (room.rescanTimer) {
    win.clearTimeout(room.rescanTimer)
    room.rescanTimer = undefined
  }
  room.observer?.disconnect()
  room.observer = undefined
  room.bodyAttrObserver?.disconnect()
  room.bodyAttrObserver = undefined
}

function ensureRoom(doc: Document, win: Window & typeof globalThis): Room | undefined {
  let room = rooms.get(doc)
  if (room) return room
  if (!Array.isArray(doc.adoptedStyleSheets) || typeof win.CSSStyleSheet !== "function") return undefined
  const own = win.getComputedStyle(doc.documentElement)
  room = {
    sheet: new win.CSSStyleSheet(),
    pinnedSheet: new win.CSSStyleSheet(),
    side: "left",
    px: 0,
    rulerTop: 0,
    rulerLeft: 0,
    top: parseFloat(own.paddingTop) || 0,
    left: parseFloat(own.paddingLeft) || 0,
    right: parseFloat(own.paddingRight) || 0,
    css: "",
    pinnedCss: "",
    scanMask: "",
    tracked: [],
    telling: false,
  }
  rooms.set(doc, room)
  return room
}

function syncRoom(doc: Document, win: Window & typeof globalThis, room: Room): void {
  const insets = computeInsets(doc, room)

  if (insets.canvasTop <= 0 && insets.canvasLeft <= 0 && insets.canvasRight <= 0) {
    detachWatchers(win, room)
    clearTracked(room)
    rooms.delete(doc)
    const hadSheet = doc.adoptedStyleSheets.includes(room.sheet) || doc.adoptedStyleSheets.includes(room.pinnedSheet)
    if (hadSheet) {
      doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((sheet) => sheet !== room.sheet && sheet !== room.pinnedSheet)
      tellPage(win)
    }
    return
  }

  const css = buildHtmlCss(room, insets)
  const adopted = doc.adoptedStyleSheets.includes(room.sheet)
  const pinnedAdopted = doc.adoptedStyleSheets.includes(room.pinnedSheet)
  const mask = `${insets.canvasTop > 0 ? 1 : 0}${insets.canvasLeft > 0 ? 1 : 0}${insets.canvasRight > 0 ? 1 : 0}`
  const needsScan = !adopted || room.scanMask !== mask || room.tracked.some((el) => !el.isConnected)

  if (adopted && pinnedAdopted && room.css === css && !needsScan) return
  room.css = css
  room.sheet.replaceSync(css)
  if (!adopted || !pinnedAdopted) {
    const next = [...doc.adoptedStyleSheets]
    if (!adopted) next.push(room.sheet)
    if (!pinnedAdopted) next.push(room.pinnedSheet)
    doc.adoptedStyleSheets = next
  }
  attachWatchers(doc, win, room)
  if (needsScan) scanPinnedHeaders(doc, win, room, insets)
  tellPage(win, room)
}

/**
 * Runs `fn` with FloatPrompt's temporary pinned-header overrides disabled synchronously so style inspection
 * (Target mode) reads an element's true unshifted CSS without changing <html> padding or flashing a frame.
 */
export function withoutPageRoom<T>(doc: Document, fn: () => T): T {
  const room = rooms.get(doc)
  if (!room || room.pinnedSheet.disabled) return fn()
  room.pinnedSheet.disabled = true
  try {
    return fn()
  } finally {
    room.pinnedSheet.disabled = false
  }
}

/** Pads the page by `px` on `side` for a docked panel. Zero gives the dock room back. */
export function makeRoom(owner: Element, side: RoomSide, px: number): void {
  const doc = owner.ownerDocument
  const win = doc.defaultView
  if (!win) return
  const width = round(px)
  if (width <= 0 || doc.documentElement.clientWidth < NARROWEST) return clearRoom(owner)
  const room = ensureRoom(doc, win)
  if (!room) return
  room.owner = owner
  room.side = side
  room.px = width
  syncRoom(doc, win, room)
}

/** Gives the docked panel's room back, unless another launcher has taken over the room. */
export function clearRoom(owner: Element): void {
  const doc = owner.ownerDocument
  const win = doc.defaultView
  const room = rooms.get(doc)
  if (!room || (room.owner && room.owner !== owner && room.owner.isConnected)) return
  room.owner = undefined
  room.px = 0
  if (win) syncRoom(doc, win, room)
}

/** Pads the page on top and left for active Grid rulers, stacking cleanly with any docked panel room. */
export function makeRulerRoom(owner: Element, topPx: number, leftPx: number): void {
  const doc = owner.ownerDocument
  const win = doc.defaultView
  if (!win) return
  const top = Math.max(0, round(topPx))
  const left = Math.max(0, round(leftPx))
  if (top <= 0 && left <= 0) return clearRulerRoom(owner)
  const room = ensureRoom(doc, win)
  if (!room) return
  room.rulerOwner = owner
  room.rulerTop = top
  room.rulerLeft = left
  syncRoom(doc, win, room)
}

/** Current FloatPrompt-reserved page insets (docked panel + active Grid rulers), in CSS px. */
export function getRoomInset(doc: Document): { top: number; left: number; right: number } {
  const room = rooms.get(doc)
  if (!room) return { top: 0, left: 0, right: 0 }
  const insets = computeInsets(doc, room)
  return { top: insets.canvasTop, left: insets.canvasLeft, right: insets.canvasRight }
}

/** Gives the Grid rulers' room back while preserving any docked panel room. */
export function clearRulerRoom(owner: Element): void {
  const doc = owner.ownerDocument
  const win = doc.defaultView
  const room = rooms.get(doc)
  if (!room || (room.rulerOwner && room.rulerOwner !== owner && room.rulerOwner.isConnected)) return
  room.rulerOwner = undefined
  room.rulerTop = 0
  room.rulerLeft = 0
  if (win) syncRoom(doc, win, room)
}
