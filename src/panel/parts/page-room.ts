// Room for a docked panel and Grid rulers: the page's <html> is padded by the docked panel's width and (when Rulers
// are on) the top/left ruler size, so the page lays out beside them without being covered. The padding lives in its own
// constructed stylesheet: the page's inline styles are never touched, and removing the sheet puts the page back
// exactly. Elements fixed to the window can read `--fp-dock-left`, `--fp-dock-right`, `--fp-ruler-top`, and
// `--fp-ruler-left`.

export type RoomSide = "left" | "right"

/** Below this window width a docked panel covers the page: there isn't enough left to lay out beside it. */
const NARROWEST = 520

interface Room {
  sheet: CSSStyleSheet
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
  /** Last CSS text written to `sheet`, avoiding redundant style invalidations. */
  css: string
}

// Shared on globalThis so a second panel chunk or a hot reload finds the room already made.
const KEY = "__floatpromptPageRoom__"
const shared = globalThis as Record<string, unknown>
const rooms = (shared[KEY] ??= new WeakMap<Document, Room>()) as WeakMap<Document, Room>

/** Overlays and page scripts that place things by hand measure again, as they do when the window changes size. */
const tellPage = (win: Window) => win.dispatchEvent(new Event("resize"))

function ensureRoom(doc: Document, win: Window & typeof globalThis): Room | undefined {
  let room = rooms.get(doc)
  if (room) return room
  if (!Array.isArray(doc.adoptedStyleSheets) || typeof win.CSSStyleSheet !== "function") return undefined
  const own = win.getComputedStyle(doc.documentElement)
  room = {
    sheet: new win.CSSStyleSheet(),
    side: "left",
    px: 0,
    rulerTop: 0,
    rulerLeft: 0,
    top: parseFloat(own.paddingTop) || 0,
    left: parseFloat(own.paddingLeft) || 0,
    right: parseFloat(own.paddingRight) || 0,
    css: "",
  }
  rooms.set(doc, room)
  return room
}

function syncRoom(doc: Document, win: Window, room: Room): void {
  const dockActive = room.px > 0 && doc.documentElement.clientWidth >= NARROWEST
  const dockLeft = dockActive && room.side === "left" ? room.px : 0
  const dockRight = dockActive && room.side === "right" ? room.px : 0
  const rulerTop = room.rulerTop > 0 ? room.rulerTop : 0
  const rulerLeft = room.rulerLeft > 0 ? room.rulerLeft : 0

  if (dockLeft <= 0 && dockRight <= 0 && rulerTop <= 0 && rulerLeft <= 0) {
    rooms.delete(doc)
    if (doc.adoptedStyleSheets.includes(room.sheet)) {
      doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((sheet) => sheet !== room.sheet)
      tellPage(win)
    }
    return
  }

  // !important so the room holds over the page's own <html> padding, whatever set it.
  const decls = ["box-sizing:border-box!important"]
  if (rulerTop > 0) decls.push(`padding-top:${room.top + rulerTop}px!important`)
  if (dockLeft + rulerLeft > 0) decls.push(`padding-left:${room.left + dockLeft + rulerLeft}px!important`)
  if (dockRight > 0) decls.push(`padding-right:${room.right + dockRight}px!important`)
  decls.push(
    `--fp-dock-left:${dockLeft}px`,
    `--fp-dock-right:${dockRight}px`,
    `--fp-ruler-top:${rulerTop}px`,
    `--fp-ruler-left:${rulerLeft}px`,
  )
  const css = `html{${decls.join(";")}}`
  const adopted = doc.adoptedStyleSheets.includes(room.sheet)
  if (adopted && room.css === css) return
  room.css = css
  room.sheet.replaceSync(css)
  if (!adopted) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, room.sheet]
  tellPage(win)
}

/** Pads the page by `px` on `side` for a docked panel. Zero gives the dock room back. */
export function makeRoom(owner: Element, side: RoomSide, px: number): void {
  const doc = owner.ownerDocument
  const win = doc.defaultView
  if (!win) return
  const width = Math.round(px * 100) / 100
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
  const top = Math.max(0, Math.round(topPx * 100) / 100)
  const left = Math.max(0, Math.round(leftPx * 100) / 100)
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
  const dockActive = room.px > 0 && doc.documentElement.clientWidth >= NARROWEST
  const dockLeft = dockActive && room.side === "left" ? room.px : 0
  const dockRight = dockActive && room.side === "right" ? room.px : 0
  const rulerTop = room.rulerTop > 0 ? room.rulerTop : 0
  const rulerLeft = room.rulerLeft > 0 ? room.rulerLeft : 0
  return { top: rulerTop, left: dockLeft + rulerLeft, right: dockRight }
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
