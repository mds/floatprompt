// Room for a docked panel: the page's <html> is padded by the panel's width, so the page lays out beside it.
// The padding lives in its own constructed stylesheet. The page's inline styles are never touched, and removing the
// sheet puts the page back exactly. Elements fixed to the window can read `--fp-dock-left` and `--fp-dock-right`.

export type RoomSide = "left" | "right"

/** Below this window width a docked panel covers the page: there isn't enough left to lay out beside it. */
const NARROWEST = 520

interface Room {
  sheet: CSSStyleSheet
  /** The launcher making room. A redraw hands the room to the next one without the page moving in between. */
  owner: Element
  side: RoomSide
  px: number
  /** The page's own padding on each side. */
  left: number
  right: number
}

// Shared on globalThis so a second panel chunk or a hot reload finds the room already made.
const KEY = "__floatpromptPageRoom__"
const shared = globalThis as Record<string, unknown>
const rooms = (shared[KEY] ??= new WeakMap<Document, Room>()) as WeakMap<Document, Room>

/** Overlays and page scripts that place things by hand measure again, as they do when the window changes size. */
const tellPage = (win: Window) => win.dispatchEvent(new Event("resize"))

/** Pads the page by `px` on `side`. Zero gives the room back. */
export function makeRoom(owner: Element, side: RoomSide, px: number): void {
  const doc = owner.ownerDocument
  const win = doc.defaultView
  if (!win) return
  const width = Math.round(px * 100) / 100
  if (width <= 0 || doc.documentElement.clientWidth < NARROWEST) return clearRoom(owner)
  let room = rooms.get(doc)
  if (!room) {
    if (!Array.isArray(doc.adoptedStyleSheets) || typeof win.CSSStyleSheet !== "function") return
    const own = win.getComputedStyle(doc.documentElement)
    room = { sheet: new win.CSSStyleSheet(), owner, side, px: 0, left: parseFloat(own.paddingLeft) || 0, right: parseFloat(own.paddingRight) || 0 }
    rooms.set(doc, room)
  }
  room.owner = owner
  const adopted = doc.adoptedStyleSheets.includes(room.sheet)
  if (adopted && room.side === side && room.px === width) return
  room.side = side
  room.px = width
  // !important so the room holds over the page's own <html> padding, whatever set it.
  room.sheet.replaceSync(
    `html{box-sizing:border-box!important;padding-${side}:${room[side] + width}px!important;--fp-dock-left:${side === "left" ? width : 0}px;--fp-dock-right:${side === "right" ? width : 0}px}`,
  )
  if (!adopted) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, room.sheet]
  tellPage(win)
}

/** Gives the page its full width back, unless another launcher has taken over the room. */
export function clearRoom(owner: Element): void {
  const doc = owner.ownerDocument
  const room = rooms.get(doc)
  if (!room || (room.owner !== owner && room.owner.isConnected)) return
  rooms.delete(doc)
  doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((sheet) => sheet !== room.sheet)
  if (doc.defaultView) tellPage(doc.defaultView)
}
