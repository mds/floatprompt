// The floating launcher: hosts a panel with a header as FloatPrompt's corner ghost using UI SDK's popover:
//
//   floatprompt-move [data-floatprompt="launcher"]       where it sits: one corner, 16px in, dragged or keyed (move.ts)
//     floatprompt-popover modal="false" dismissible="false"     only the ghost closes it: not Escape, an outside press or focus
//       floatprompt-popover-trigger.floatprompt-chip            the ghost, outside the content, drawing the closed chip
//       floatprompt-popover-content inline keep-mounted         the [data-floatprompt] root itself, so its rules keep working
//
// The content's own close transition is its clip down to the chip, so UI SDK keeps it shown until that ends. The corner
// is remembered per origin under the page client's storage key and values so the ghost never jumps between them.

import { PANEL_UI_CLASS } from "../gate.ts"
import { defineMove, isCorner, MOVE_TAG, OPEN_ROOM, type Corner, type DockFloat, type DockSide, type DockState, type MovePlace, type MoveSize, type PinX, type PinY } from "../parts/move.ts"
import { defineUiElements } from "../parts/ui.ts"
import { chipMarkup } from "./header.ts"
import { attr, fragment } from "./html.ts"

/** Shared storage key for the corner indicator position (matches the page client). */
export const CORNER_KEY = "floatprompt:indicator-corner"
/** The page client's words for each corner. */
export const CORNER_WORDS: Record<Corner, string> = { tl: "top-left", tr: "top-right", br: "bottom-right", bl: "bottom-left" }
/** The page client's default, with nothing stored. */
export const DEFAULT_CORNER: Corner = "bl"

const fromWords = (words: string | null | undefined): Corner | undefined =>
  (Object.keys(CORNER_WORDS) as Corner[]).find((c) => CORNER_WORDS[c] === words)

/** The corner stored for this origin, if there is one and storage is on. */
export function storedCorner(win: Window | null | undefined): Corner | undefined {
  try {
    return fromWords(win?.localStorage.getItem(CORNER_KEY))
  } catch {
    return undefined
  }
}

/** Keeps the corner for this origin, as the page client does. Storage that's off is harmless: it starts from the default. */
export function storeCorner(win: Window | null | undefined, corner: Corner): void {
  try {
    win?.localStorage.setItem(CORNER_KEY, CORNER_WORDS[corner])
  } catch {
    // Storage is off.
  }
}

/** FloatPrompt's own key for where the launcher rests from its corner (free mode). The page client keeps corners only. */
export const PLACE_KEY = "floatprompt:launcher-place"

/** Where a freely moved launcher was left on this origin: its offset from the top-left inset plus any pinned edges. */
export function storedPlace(win: Window | null | undefined): { x: number; y: number; pinX?: PinX; pinY?: PinY } | undefined {
  try {
    const place = JSON.parse(win?.localStorage.getItem(PLACE_KEY) ?? "null") as Partial<MovePlace> | null
    if (place && Number.isFinite(place.x) && Number.isFinite(place.y)) {
      const pinX = place.pinX === "left" || place.pinX === "right" ? place.pinX : undefined
      const pinY = place.pinY === "top" || place.pinY === "bottom" ? place.pinY : undefined
      return { x: place.x as number, y: place.y as number, ...(pinX ? { pinX } : {}), ...(pinY ? { pinY } : {}) }
    }
  } catch {
    // Storage is off, or holds something else.
  }
  return undefined
}

/** Keeps where a launcher rests (and any pinned edges), for this origin. */
export function storePlace(win: Window | null | undefined, place: MovePlace): void {
  try {
    const saved = {
      x: Math.round(place.x),
      y: Math.round(place.y),
      ...(place.pinX ? { pinX: place.pinX } : {}),
      ...(place.pinY ? { pinY: place.pinY } : {}),
    }
    win?.localStorage.setItem(PLACE_KEY, JSON.stringify(saved))
  } catch {
    // Storage is off.
  }
}

/** FloatPrompt's key for the open panel's size set by hand (its edges, or dragged past the window's foot). */
export const SIZE_KEY = "floatprompt:launcher-size"

/** The size the person left the open panel at on this origin; none when nothing's kept. */
export function storedSize(win: Window | null | undefined): MoveSize | undefined {
  try {
    const size = JSON.parse(win?.localStorage.getItem(SIZE_KEY) ?? "null") as Partial<MoveSize> | null
    // Ignore persisted heights shorter than OPEN_ROOM so a tiny collapsed/empty view never locks future panels small.
    if (size && Number.isFinite(size.width) && Number.isFinite(size.height)) {
      const height = (size.height as number) < OPEN_ROOM ? 0 : (size.height as number)
      return { width: size.width as number, height, ...(size.sized === true && height > 0 ? { sized: true } : {}) }
    }
  } catch {
    // Storage is off, or holds something else.
  }
  return undefined
}

/** Keeps the open panel's size for this origin; its own size clears what's kept. */
export function storeSize(win: Window | null | undefined, size: MoveSize): void {
  try {
    if (!size.width && !size.height) win?.localStorage.removeItem(SIZE_KEY)
    else win?.localStorage.setItem(SIZE_KEY, JSON.stringify({ width: Math.round(size.width), height: Math.round(size.height), ...(size.sized ? { sized: true } : {}) }))
  } catch {
    // Storage is off.
  }
}

/** Clears any kept height (and stretched flag) while preserving a kept width. */
export function clearStoredHeight(win: Window | null | undefined): void {
  const kept = storedSize(win)
  if (!kept || (!kept.height && !kept.sized)) return
  storeSize(win, { width: kept.width, height: 0 })
}

/** Storage key for whether the panel was docked to the left or right edge. */
export const DOCK_KEY = "floatprompt:dock"

export function storedDock(win: Window | null | undefined): DockState | undefined {
  try {
    const raw = JSON.parse(win?.localStorage.getItem(DOCK_KEY) ?? "null") as Partial<DockState> | null
    if (!raw || (raw.side !== "left" && raw.side !== "right")) return undefined
    const f = raw.float
    const float: DockFloat | undefined =
      f && Number.isFinite(f.left) && Number.isFinite(f.top) && Number.isFinite(f.height)
        ? { left: f.left, top: f.top, height: f.height }
        : undefined
    return { side: raw.side, ...(float ? { float } : {}) }
  } catch {
    return undefined
  }
}

export function storeDock(win: Window | null | undefined, state: DockState | null): void {
  try {
    if (!state) win?.localStorage.removeItem(DOCK_KEY)
    else win?.localStorage.setItem(DOCK_KEY, JSON.stringify(state))
  } catch {
    // Storage is off.
  }
}

/** Storage key for whether the panel was left open or collapsed into its ghost chip. */
export const OPEN_KEY = "floatprompt:open"

export function storedOpen(win: Window | null | undefined): boolean | undefined {
  try {
    const kept = win?.localStorage.getItem(OPEN_KEY)
    return kept === "1" ? true : kept === "0" ? false : undefined
  } catch {
    return undefined
  }
}

export function storeOpen(win: Window | null | undefined, open: boolean): void {
  try {
    win?.localStorage.setItem(OPEN_KEY, open ? "1" : "0")
  } catch {
    // Storage is off.
  }
}

/** Where a launcher starts: where the person left it on this origin, else the declaration's corner, else bottom left. */
export function startCorner(win: Window | null | undefined, declared: unknown): Corner {
  return storedCorner(win) ?? (isCorner(declared) ? declared : DEFAULT_CORNER)
}

export interface Launcher {
  /** The floatprompt-move element: the launcher itself. */
  element: HTMLElement
  popover: HTMLElement & { api: { setOpen: (open: boolean) => boolean; isOpen: () => boolean } }
  /** The panel's root, the popover's content. */
  content: HTMLElement
  ghost: HTMLButtonElement
  corner: () => Corner
  setCorner: (corner: Corner) => boolean
  /** Puts it at an offset from its corner (re-anchoring to any pinned edges), inside the window. */
  setPlace: (place: { x: number; y: number; pinX?: PinX; pinY?: PinY }) => void
  /** Keeps it inside the window after its size changes. */
  keepInside: (fitContent?: boolean) => void
  /** Makes the open panel as tall as the window, less its inset (move.ts). */
  fillHeight: () => void
  /** Puts the open panel's own height back (move.ts). */
  ownHeight: () => void
  /** The panel is opening, shown: it fits, growing out of the chip where it was (move.ts). */
  opening: () => void
  /** The panel is closing, still shown: with no move since it opened, it clips back to where it opened from. */
  closing: () => void
  /** The close ended: it rests where it closed to. */
  closed: () => void
  /** The open panel's size set by hand, and setting it (0 for its own). */
  getSize: () => MoveSize
  setSize: (size: MoveSize) => void
  /** Docked side & remembered floating rect. */
  getDock: () => DockState | null
  setDock: (side: DockSide | null, opts?: { instant?: boolean; closed?: boolean; lastFloat?: DockFloat }) => void
  refreshDock: () => void
  /** Cancels pending mount-time animation frames. */
  stop?: () => void
}

/**
 * Draws a launcher in place of `target` and returns it, its content empty for the panel to fill. Its elements are in
 * the page before anything reads them, so UI SDK's parts are already upgraded. It's fixed at the window's top-left
 * inset; the panel puts it where it belongs before its first paint. Until its first frames are drawn it's data-instant,
 * so it shows open at once instead of growing from its chip.
 */
export function createLauncher(target: HTMLElement, theme: string, startOpen = true): Launcher {
  defineUiElements()
  defineMove()
  const closedAttrs = startOpen ? "" : " data-collapsed data-chip"
  const popoverAttrs = startOpen ? " default-open" : ""
  const contentAttrs = startOpen ? "" : " data-collapsed hidden"
  const markup =
    `<${MOVE_TAG} class="${PANEL_UI_CLASS}" data-floatprompt="launcher"${attr("data-theme", theme === "light" ? "light" : "dark")} label="FloatPrompt" data-instant${closedAttrs}>` +
    `<floatprompt-popover modal="false" dismissible="false"${popoverAttrs}>${chipMarkup()}` +
    `<floatprompt-popover-content class="${PANEL_UI_CLASS}" inline keep-mounted initial-focus="none" data-floatprompt${contentAttrs}></floatprompt-popover-content></floatprompt-popover>` +
    // The open panel's four edges and four corners, for sizing it (move.ts): hover shows the resize arrow.
    ["n", "s", "e", "w", "nw", "ne", "se", "sw"].map((edge) => `<i class="floatprompt-edge" data-resize="${edge}" aria-hidden="true"></i>`).join("") +
    // Docked panel inner edge resize strip and 1px divider.
    `<i class="floatprompt-dockedge" data-dock-resize aria-hidden="true"></i>` +
    `</${MOVE_TAG}>`
  const parts = fragment(markup)
  const element = parts.firstElementChild as HTMLElement
  target.replaceWith(parts)
  // It appears at once, as the page client's ghost does on its first show: data-instant holds FloatPrompt's own
  // transitions (its place and size, put back from storage) until that first placement has painted, two frames on.
  // UI SDK's opening on mount runs no motion of its own, so there's no UI SDK event to wait for. Every open and close
  // after that moves.
  const view = element.ownerDocument.defaultView
  let instantFrame1 = 0
  let instantFrame2 = 0
  if (view) {
    instantFrame1 = view.requestAnimationFrame(() => {
      instantFrame1 = 0
      if (!element.isConnected) return
      instantFrame2 = view.requestAnimationFrame(() => {
        instantFrame2 = 0
        if (element.isConnected) element.removeAttribute("data-instant")
      })
    })
  }
  const move = element as HTMLElement & {
    api?: {
      getCorner: () => Corner
      setCorner: (c: Corner) => boolean
      setPlace: (x: number, y: number, pins?: { pinX?: PinX; pinY?: PinY }) => void
      keepInside: (fitContent?: boolean) => void
      fillHeight: () => void
      ownHeight: () => void
      opening: () => void
      closing: () => void
      closed: () => void
      getSize: () => MoveSize
      setSize: (width: number, height: number, sized?: boolean) => void
      getDock: () => DockState | null
      setDock: (side: DockSide | null, opts?: { instant?: boolean; closed?: boolean; lastFloat?: DockFloat }) => void
      refreshDock: () => void
    }
  }
  return {
    element,
    popover: element.querySelector("floatprompt-popover") as Launcher["popover"],
    content: element.querySelector("floatprompt-popover-content") as HTMLElement,
    ghost: element.querySelector(".floatprompt-ghost") as HTMLButtonElement,
    corner: () => move.api?.getCorner?.() ?? "tl",
    setCorner: (c) => move.api?.setCorner?.(c) ?? false,
    setPlace: ({ x, y, pinX, pinY }) => move.api?.setPlace?.(x, y, pinX || pinY ? { ...(pinX ? { pinX } : {}), ...(pinY ? { pinY } : {}) } : undefined),
    keepInside: (fitContent) => move.api?.keepInside?.(fitContent),
    fillHeight: () => move.api?.fillHeight?.(),
    ownHeight: () => move.api?.ownHeight?.(),
    opening: () => move.api?.opening?.(),
    closing: () => move.api?.closing?.(),
    closed: () => move.api?.closed?.(),
    getSize: () => move.api?.getSize?.() ?? { width: 0, height: 0 },
    setSize: ({ width, height, sized }) => move.api?.setSize?.(width, height, sized),
    getDock: () => move.api?.getDock?.() ?? null,
    setDock: (side, opts) => move.api?.setDock?.(side, opts),
    refreshDock: () => move.api?.refreshDock?.(),
    stop: () => {
      if (instantFrame1) view?.cancelAnimationFrame(instantFrame1)
      if (instantFrame2) view?.cancelAnimationFrame(instantFrame2)
      instantFrame1 = 0
      instantFrame2 = 0
    },
  }
}
