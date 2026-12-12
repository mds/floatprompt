// floatprompt-move: moving, resizing, throwing, and docking the floating launcher. UI SDK's createMove places keyed
// objects inside fixed `bounds`, landing on a `step` grid, which does not fit a launcher whose bounds track viewport
// size, snaps into corners, supports throwing, shortens near the viewport bottom, and resizes from any edge. Built from
// UI SDK's lower-level primitives: definePrimitive for state/slots, bindDrag with dragThreshold and Escape restore,
// keepFocus after keyboard moves, and createParts for the custom element.
//
// The panel keeps its ghost anchored at its top left wherever it sits. It is fixed at the viewport's top-left inset,
// carried by an (x, y) offset, and draggable by the ghost or header. Releasing inside the viewport keeps it in place;
// corners snap only within the outermost 1/8 of the viewport. The closed chip can be thrown with momentum. Alt+Arrow
// moves a focused handle to the matching viewport corner.
//
// Opening and closing preserve the chip's origin: when opened from near the bottom or right edge, the panel shifts only
// as far as needed to fit while drawing the chip at its origin (chipX, chipY) so it expands from and collapses back to
// that exact spot unless dragged in between. Dragging down past the viewport bottom shortens the scroll area.
//
// The open panel is resizable from all four edges and corners (data-resize), and remembers its resized height/width;
// double-clicking an edge resets to dynamic sizing. Extra width flows into the label column (sizechange).

import { announce, bindDrag, css, definePrimitive, dragThreshold, keepFocus, live } from "@ui-sdk/core"
import { createVelocityTracker } from "@ui-sdk/core/gesture"
import { createParts } from "@ui-sdk/web"

/** The tag, registered once. */
export const MOVE_TAG = "floatprompt-move"

export type Corner = "tl" | "tr" | "br" | "bl"
export const CORNERS: readonly Corner[] = ["tl", "tr", "br", "bl"]
export const isCorner = (value: unknown): value is Corner => CORNERS.includes(value as Corner)

/** The corner a point is nearest to, by the window's quarters. */
export const cornerAt = (x: number, y: number, width: number, height: number): Corner =>
  `${y < height / 2 ? "t" : "b"}${x < width / 2 ? "l" : "r"}` as Corner

/** Where Alt and an arrow key takes a corner: left and right change the side, up and down the edge. */
export function cornerFromKey(corner: Corner, key: string): Corner | undefined {
  const top = corner.startsWith("t")
  const left = corner.endsWith("l")
  switch (key) {
    case "ArrowLeft":
      return `${top ? "t" : "b"}l` as Corner
    case "ArrowRight":
      return `${top ? "t" : "b"}r` as Corner
    case "ArrowUp":
      return `t${left ? "l" : "r"}` as Corner
    case "ArrowDown":
      return `b${left ? "l" : "r"}` as Corner
    default:
      return undefined
  }
}


/** How fast a release has to be, in pixels a millisecond, to throw the closed chip. */
export const THROW_SPEED = 0.6

/** Minimum scrollable room kept between the pinned header and footer when dragged toward the viewport bottom. */
export const OPEN_ROOM = 200

/** Minimum width of an open panel when resized by a side edge or corner. */
export const MIN_WIDTH = 200

/** Width at or below which compact narrow-panel layout kicks in (drop "changed", allow Get the app to expand on hover). */
export const NARROW_WIDTH = 220

/** The widest an open panel gets, dragged by a side edge. */
export const MAX_WIDTH = 480

/** Where the launcher's size is: its width (0, its own), its height (0, its full height), and whether an edge drag fixed it. */
export interface MoveSize {
  width: number
  height: number
  sized?: boolean
}

/** How close to a corner a release snaps into it: this share of the window's width and height. */
export const SNAP_SHARE = 1 / 8

/** Edge-docking push, resistance, rubber-band, and undock thresholds (in viewport px). */
export const DOCK_PUSH = 40
export const DOCK_RESIST = 70
export const DOCK_RUBBER = 28
export const DOCK_TUG = 32
/** Critically damped docking & undocking (2 * sqrt(1400) ≈ 75): ~108ms to 90% with zero overshoot or bounce from any edge. */
export const DOCK_STIFFNESS = 1400
export const DOCK_DAMPING = 75
export const DOCK_SHADOW_SCALE = 0.3

export type DockSide = "left" | "right"

/** Floating rect remembered while docked, for persistence and reopen. */
export interface DockFloat {
  left: number
  top: number
  height: number
}

/** Docked state persisted across reloads and close/reopen cycles. */
export interface DockState {
  side: DockSide
  float?: DockFloat
}

const DOCK_HZ = 120
const buildSpringCurve = (k: number, c: number): number[] => {
  const sub = 4
  const dt = 1 / (DOCK_HZ * sub)
  let x = 0
  let v = 0
  const out = [0]
  for (let i = 1; i <= DOCK_HZ * 4; i++) {
    for (let s = 0; s < sub; s++) {
      v += (-k * (x - 1) - c * v) * dt
      x += v * dt
    }
    out.push(x)
    if (i > 6 && Math.abs(x - 1) < 5e-4 && Math.abs(v) < 5e-3) break
  }
  out[out.length - 1] = 1
  return out
}
/** Critically damped curve shared by docking, undocking, and settle: smooth and predictable both ways. */
const DOCK_CURVE = buildSpringCurve(DOCK_STIFFNESS, DOCK_DAMPING)
const UNDOCK_CURVE = DOCK_CURVE
const curveAt = (curve: number[], ms: number): number => {
  const f = (ms / 1000) * DOCK_HZ
  const i = Math.floor(f)
  if (i >= curve.length - 1) return 1
  if (i < 0) return 0
  return curve[i]! + (curve[i + 1]! - curve[i]!) * (f - i)
}
const dockCreep = (over: number): number => {
  if (over <= 0) return 0
  const c = Math.max(0.03, 1 - DOCK_RESIST / 100)
  return DOCK_RUBBER * (1 - 1 / ((over * c) / DOCK_RUBBER + 1))
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const clampNum = (v: number, lo: number, hi: number): number => (hi < lo ? lo : Math.min(hi, Math.max(lo, v)))
/** Viewport width below which docked panels overlay the page instead of pushing html padding to near zero. */
const NARROW_DOCK_OVERLAY_WIDTH = 520

/** Whether a point is in the snap zone of a corner: within the share of the window nearest it, on both axes. */
export function inSnapZone(corner: Corner, x: number, y: number, width: number, height: number, share = SNAP_SHARE): boolean {
  const nearSide = corner.endsWith("l") ? x <= width * share : x >= width * (1 - share)
  const nearEdge = corner.startsWith("t") ? y <= height * share : y >= height * (1 - share)
  return nearSide && nearEdge
}

interface MoveOptions {
  /** What the moving group is called, for screen readers and agents. */
  label?: string
}

/** Each corner in words, for what a keyboard move says aloud. */
const SAID_CORNERS: Record<Corner, string> = { tl: "top left", tr: "top right", br: "bottom right", bl: "bottom left" }

/** v kept between lo and hi; with no room between them (a box bigger than the space), lo: its top or left at the inset. */
const span = (lo: number, hi: number, v: number): number => (lo > hi ? lo : Math.min(hi, Math.max(lo, v)))

export type PinX = "left" | "right"
export type PinY = "top" | "bottom"

/** Where the launcher rests: the window corner its ghost is in, its offset from the top-left inset, and any pinned edges. */
export interface MovePlace {
  corner: Corner
  x: number
  y: number
  pinX?: PinX
  pinY?: PinY
}

const HANDLE = "[data-move-handle]"
const ARROWS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]

/**
 * Per-document record of the host page's pristine horizontal padding before any docked panel pushed it aside.
 * Shared across redraws (e.g. picking a new element while docked) so a newly mounted launcher never mistakes
 * the previous launcher's dock push for the page's own padding.
 */
interface SavedPagePush {
  hadStyle: boolean
  paddingShorthand: string
  paddingShorthandPriority: string
  paddingLeft: string
  paddingLeftPriority: string
  paddingRight: string
  paddingRightPriority: string
  boxSizing: string
  boxSizingPriority: string
  baseLeft: number
  baseRight: number
}
// Shared on globalThis so dock push-in state survives HMR reloads and restores original page padding on undock.
const SAVED_PAGE_PUSH_KEY = "__floatpromptSavedPagePush__"
const savedPagePush: WeakMap<Document, SavedPagePush> =
  ((globalThis as Record<string, unknown>)[SAVED_PAGE_PUSH_KEY] as WeakMap<Document, SavedPagePush> | undefined) ??
  (((globalThis as Record<string, unknown>)[SAVED_PAGE_PUSH_KEY] = new WeakMap<Document, SavedPagePush>()) as WeakMap<Document, SavedPagePush>)

export const move = definePrimitive({
  name: "floatprompt-move",
  options: {
    label: "string",
  },
  live: ["x", "y", "chipX", "chipY", "width", "height", "dockH", "dockPad", "dockRadius", "dockFilter"],
  state: (options: MoveOptions) => ({
    /** Where the launcher is now, from the top-left inset, in pixels: where it rests, or where a drag or a settle has it. */
    x: 0,
    y: 0,
    /** Where the chip is drawn from the launcher's top left: off zero only while the panel opened from somewhere else. */
    chipX: 0,
    chipY: 0,
    /** Whether the chip sits away from the launcher's top left (opening from or closing to another spot). */
    displaced: false,
    /** Whether opening from the chip's rest spot keeps the panel's top left at the chip (no shift needed). */
    inPlace: true,
    /** The window corner the ghost rests in, for FloatPrompt's page client and the controller. */
    corner: "tl" as Corner,
    /** The open panel's width and height set by hand; 0 is its own. */
    width: 0,
    height: 0,
    /** Whether height was set by dragging a top/bottom edge (holds taller-than-content room with Values at the foot). */
    sized: false,
    /** Non-live narrow flag (width <= NARROW_WIDTH) so attrs updates cleanly on drag, setSize, and double-click reset. */
    narrow: false,
    /** Active dock visual side while docked or morphing between floating and docked. */
    dockVisual: "" as "" | DockSide,
    /** True when docked, settled at rest, and not dragging. */
    dockSettled: false,
    /** True as soon as the panel is docked (even before pointer release), showing the inner vertical divider. */
    dockLine: false,
    /** Live viewport height in panel px while docked/morphing. */
    dockH: "",
    /** Live extra dock padding in panel px (0px..4px, eased with the spring). */
    dockPad: "",
    /** Live corner radius during dock morph (12px..0px). */
    dockRadius: "",
    /** Live drop-shadow filter during dock morph (100%..30% of theme shadow alpha). */
    dockFilter: "",
    dragging: false,
    settling: false,
    label: options.label ?? "FloatPrompt",
  }),
  sync: (options) => ({ label: options.label ?? "FloatPrompt" }),
  api: (context) => {
    let stop: (() => void) | undefined
    let settled: (() => void) | undefined
    let flying = 0
    /** Where it rests, from the top-left inset. */
    let home = { x: 0, y: 0 }
    /** Where the person placed it before any temporary viewport-shrink clamping. */
    let desired = { x: 0, y: 0 }
    /** Window edges the panel is anchored to (via corner snap or flush edge placement), so resizes keep it stuck there. */
    let pinX: PinX | undefined
    let pinY: PinY | undefined
    /** Where the chip rested before the panel opened, while it hasn't moved since: where it closes back to. */
    let origin: { x: number; y: number } | undefined
    /** Closing back to the origin: where it rests once the close ends. */
    let closingTo: { x: number; y: number } | undefined
    /** The window corner the launcher last snapped into, so a full-height panel tucked at bl or tr closes to that corner. */
    let tucked: Corner | undefined
    /** The open panel's full height, scrolled or not, and its width, from the last time they were measured. */
    let natural = 0
    let wide = 0
    /** Active edge-docking state. */
    let dockSide: DockSide | null = null
    let dockVisualSide: DockSide = "right"
    let resizingDock = false
    let dockP = 0
    let dockA: DockFloat | null = null
    let dockLastFloat: DockFloat | null = null
    let closedDocked: DockState | null = null
    let dockCx = 0
    let dockCy = 0
    let dockExtra = 0
    let dockMorphStop: (() => void) | undefined
    let dockSettleStop: (() => void) | undefined
    let pushDoc: Document | null = null
    let pushEl: HTMLElement | null = null
    let activePushSide: DockSide | null = null
    let activePushPx = 0
    interface DragMetricsCache {
      inset: number
      scale: number
      radius: number
      shadowAlpha: number
      dockPadMax: number
      panelW: number
      floor: number
      floorPanel: number
    }
    let dragCache: DragMetricsCache | null = null

    const root = () => {
      const el = context.element("root") as HTMLElement | undefined
      if (el) {
        pushEl = el
        pushDoc = el.ownerDocument
      }
      return el
    }
    const handle = () => root()?.querySelector<HTMLElement>(HANDLE) ?? undefined
    const view = () => root()?.ownerDocument.defaultView ?? undefined
    /** Visible viewport width excluding classic vertical scrollbars (15px on Windows/Linux/always-show macOS). */
    const viewWidth = (win: Window): number =>
      root()?.ownerDocument.documentElement.clientWidth || win.document.documentElement.clientWidth || win.innerWidth
    const parseShadowAlpha = (tok: string): number => {
      const hex = [...tok.matchAll(/#([0-9a-f]{3,8})\b/gi)].pop()?.[1] ?? ""
      if (hex.length === 4) return parseInt(hex[3]! + hex[3]!, 16) / 255
      if (hex.length === 8) return parseInt(hex.slice(6), 16) / 255
      const rgba = /rgba?\([^)]*,\s*([\d.]+)\)/.exec(tok)
      return rgba ? Number(rgba[1]) : 0.4
    }
    const insetOf = (el: Element, win: Window) => parseFloat(win.getComputedStyle(el).getPropertyValue("--fp-launcher-inset")) || 16
    const reducedMotion = (): boolean => Boolean(view()?.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
    const playSpring = (fn: (c: number) => void, done?: () => void, curve: number[] = DOCK_CURVE): (() => void) => {
      const win = view()
      if (!win || reducedMotion()) {
        fn(1)
        done?.()
        return () => undefined
      }
      const totalMs = ((curve.length - 1) / DOCK_HZ) * 1000
      const t0 = performance.now()
      let raf = 0
      let liveFlag = true
      const step = (now: number) => {
        if (!liveFlag) return
        const ms = now - t0
        fn(curveAt(curve, ms))
        if (ms >= totalMs) {
          liveFlag = false
          done?.()
        } else {
          raf = win.requestAnimationFrame(step)
        }
      }
      raf = win.requestAnimationFrame(step)
      return () => {
        liveFlag = false
        win.cancelAnimationFrame(raf)
      }
    }
    const stopDockSprings = () => {
      dockMorphStop?.()
      dockMorphStop = undefined
      dockSettleStop?.()
      dockSettleStop = undefined
    }
    /** Restores one inline style property back to its saved value and priority, or removes it when originally unset. */
    const restoreProp = (style: CSSStyleDeclaration, name: string, value: string, priority: string) => {
      if (value) style.setProperty(name, value, priority)
      else style.removeProperty(name)
    }
    /** Pushes the host page inward by `px` window pixels on `side`, cleanly restoring only pushed properties when `px === 0`. */
    const pushPage = (side: DockSide | null, px: number, fallbackDoc?: Document | null, fallbackEl?: HTMLElement | null) => {
      const el = root()
      const ownEl = el ?? fallbackEl ?? pushEl
      const doc = el?.ownerDocument ?? fallbackDoc ?? pushDoc
      const win = doc?.defaultView ?? view()
      if (!doc || !win) return
      const html = doc.documentElement
      const vw = html.clientWidth || win.innerWidth
      const narrowViewport = vw > 0 && vw < NARROW_DOCK_OVERLAY_WIDTH
      const rounded = !narrowViewport && px > 0.25 && side ? Math.round(px * 100) / 100 : 0
      if (rounded <= 0) {
        const anotherDocked =
          !narrowViewport &&
          [...doc.querySelectorAll<HTMLElement>('[data-floatprompt="launcher"][data-dock]')].some((other) => other !== ownEl)
        if (!anotherDocked) {
          const saved = savedPagePush.get(doc)
          if (saved) {
            if (/\bvar\(/i.test(saved.paddingShorthand)) {
              html.style.removeProperty("padding-left")
              html.style.removeProperty("padding-right")
              html.style.setProperty("padding", saved.paddingShorthand, saved.paddingShorthandPriority)
            } else {
              restoreProp(html.style, "padding-left", saved.paddingLeft, saved.paddingLeftPriority)
              restoreProp(html.style, "padding-right", saved.paddingRight, saved.paddingRightPriority)
            }
            restoreProp(html.style, "box-sizing", saved.boxSizing, saved.boxSizingPriority)
            html.style.removeProperty("--fp-dock-left")
            html.style.removeProperty("--fp-dock-right")
            if (html.style.length === 0 && !saved.hadStyle) {
              void html.getAttribute("style")
              html.removeAttribute("style")
            }
            savedPagePush.delete(doc)
          } else {
            html.style.removeProperty("--fp-dock-left")
            html.style.removeProperty("--fp-dock-right")
            if (html.getAttribute("style")?.trim() === "") html.removeAttribute("style")
          }
          html.removeAttribute("data-floatprompt-dock")
        }
        activePushSide = null
        activePushPx = 0
        return
      }
      pushDoc = doc
      if (ownEl) pushEl = ownEl
      let saved = savedPagePush.get(doc)
      if (!saved) {
        const cs = win.getComputedStyle(html)
        saved = {
          hadStyle: html.hasAttribute("style"),
          paddingShorthand: html.style.getPropertyValue("padding"),
          paddingShorthandPriority: html.style.getPropertyPriority("padding"),
          paddingLeft: html.style.getPropertyValue("padding-left"),
          paddingLeftPriority: html.style.getPropertyPriority("padding-left"),
          paddingRight: html.style.getPropertyValue("padding-right"),
          paddingRightPriority: html.style.getPropertyPriority("padding-right"),
          boxSizing: html.style.getPropertyValue("box-sizing"),
          boxSizingPriority: html.style.getPropertyPriority("box-sizing"),
          baseLeft: parseFloat(cs.paddingLeft) || 0,
          baseRight: parseFloat(cs.paddingRight) || 0,
        }
        savedPagePush.set(doc, saved)
        html.style.boxSizing = "border-box"
      }
      const expectedPad = `${(side === "left" ? saved.baseLeft : saved.baseRight) + rounded}px`
      const currentPad = side === "left" ? html.style.paddingLeft : html.style.paddingRight
      if (
        activePushSide === side &&
        Math.abs(activePushPx - rounded) < 0.05 &&
        currentPad === expectedPad &&
        html.getAttribute("data-floatprompt-dock") === side
      ) {
        return
      }
      activePushSide = side
      activePushPx = rounded
      html.setAttribute("data-floatprompt-dock", side!)
      if (side === "left") {
        html.style.setProperty("--fp-dock-left", `${rounded}px`)
        html.style.setProperty("--fp-dock-right", "0px")
        html.style.paddingLeft = `${saved.baseLeft + rounded}px`
        restoreProp(html.style, "padding-right", saved.paddingRight, saved.paddingRightPriority)
      } else {
        html.style.setProperty("--fp-dock-right", `${rounded}px`)
        html.style.setProperty("--fp-dock-left", "0px")
        html.style.paddingRight = `${saved.baseRight + rounded}px`
        restoreProp(html.style, "padding-left", saved.paddingLeft, saved.paddingLeftPriority)
      }
    }
    /** Tells the page the current dock state (persisted across reloads, including when closed while docked). */
    const tellDock = () => {
      const state: DockState | null = dockSide
        ? { side: dockSide, ...(dockLastFloat ? { float: { ...dockLastFloat } } : {}) }
        : closedDocked
          ? { side: closedDocked.side, ...(closedDocked.float ? { float: { ...closedDocked.float } } : {}) }
          : null
      root()?.dispatchEvent(new CustomEvent<DockState | null>("dockchange", { detail: state }))
    }
    /** Current UI zoom factor (Small = 1, Medium = 13/11, Large = 15/11). Single conversion point between window px and panel px. */
    const scaleOf = (): number => {
      const el = root()
      const win = view()
      if (!el || !win) return 1
      const s = parseFloat(win.getComputedStyle(el).getPropertyValue("--fp-scale"))
      return Number.isFinite(s) && s > 0.2 ? s : 1
    }
    /**
     * The box that moves: the whole launcher, or, closed (data-collapsed), just its chip (the element marked
     * data-move-box), since the closed panel still takes its room unseen.
     */
    const box = (): DOMRect | undefined => {
      const el = root()
      if (!el) return undefined
      const closed = el.hasAttribute("data-collapsed") ? el.querySelector<HTMLElement>("[data-move-box]") : null
      return (closed ?? el).getBoundingClientRect()
    }
    /** How far the root is carried right now, as the screen shows it (mid-glide, part of the way). */
    const shown = (): { x: number; y: number } => {
      const el = root()
      const t = el ? getComputedStyle(el).translate : "none"
      const [x = "0", y = "0"] = t === "none" ? [] : t.split(/\s+/)
      return { x: parseFloat(x) || 0, y: parseFloat(y) || 0 }
    }
    /** A rect as it is at an offset: the screen's rect, less what's shown, plus the offset. */
    const at = (r: DOMRect, o: { x: number; y: number }): DOMRect => {
      const now = shown()
      return new DOMRect(r.left - now.x + o.x, r.top - now.y + o.y, r.width, r.height)
    }
    /** The window corner a rect's middle is in. */
    const quarter = (r: DOMRect | undefined): Corner => {
      const win = view()
      if (!r || !win) return "tl"
      return cornerAt(r.left + r.width / 2, r.top + r.height / 2, viewWidth(win), win.innerHeight)
    }
    /** The window corner the ghost (the first handle) is in where it rests: where the page client puts its own ghost. */
    const ghostCorner = (): Corner => {
      const r = handle()?.getBoundingClientRect() ?? box()
      return quarter(r && at(r, home))
    }

    /** Tells the page the open panel's size (done: the drag that set it ended). */
    const tellSize = (done: boolean) => {
      const { width, height, sized } = context.store.get()
      root()?.dispatchEvent(new CustomEvent<MoveSize & { done: boolean }>("sizechange", { detail: { width, height, ...(sized ? { sized: true } : {}), done } }))
    }
    /** The panel's own width, from its tokens. */
    const ownWidth = (): number => {
      const el = root()
      const win = view()
      return (el && win && parseFloat(win.getComputedStyle(el).getPropertyValue("--fp-width"))) || 236
    }

    /** Tells the page where it rests now. */
    const tell = () => {
      root()?.dispatchEvent(
        new CustomEvent<MovePlace>("placechange", {
          detail: { corner: ghostCorner(), x: home.x, y: home.y, ...(pinX ? { pinX } : {}), ...(pinY ? { pinY } : {}) },
        }),
      )
    }

    /** Detects whether the box at `offset` sits flush against any viewport inset edge. */
    const detectPins = (offset: { x: number; y: number }): { pinX?: PinX; pinY?: PinY } => {
      const el = root()
      const win = view()
      const now = box()
      if (!el || !win || !now) return {}
      const r = at(now, offset)
      const inset = insetOf(el, win)
      const near = (a: number, b: number) => Math.abs(a - b) <= 2
      let left = near(r.left, inset)
      let right = near(r.right, viewWidth(win) - inset)
      let top = near(r.top, inset)
      let bottom = near(r.bottom, win.innerHeight - inset)
      if (left && right) {
        right = Boolean(tucked?.endsWith("r"))
        left = !right
      }
      if (top && bottom) {
        bottom = Boolean(tucked?.startsWith("b"))
        top = !bottom
      }
      return {
        ...(right ? { pinX: "right" } : left ? { pinX: "left" } : {}),
        ...(bottom ? { pinY: "bottom" } : top ? { pinY: "top" } : {}),
      }
    }

    /** Resolves the current offset from pinned edges (or desired free offset), clamped inside the current viewport. */
    const anchoredOffset = (fitContent = false): { x: number; y: number } => {
      const el = root()
      const win = view()
      const now = box()
      if (!el || !win || !now) return { ...home }
      const base = at(now, { x: 0, y: 0 })
      const inset = insetOf(el, win)
      const x = pinX === "right" ? viewWidth(win) - inset - (base.left + now.width) : pinX === "left" ? inset - base.left : desired.x
      const height = fitContent && pinY === "bottom" && !context.store.get().height ? fullHeight() : now.height
      const y = pinY === "bottom" ? win.innerHeight - inset - (base.top + height) : pinY === "top" ? inset - base.top : desired.y
      return clamp(x, y)
    }

    /** The offset nearest to (x, y) that keeps the whole box inside the window, its inset clear at every edge. */
    const clamp = (x: number, y: number): { x: number; y: number } => {
      const el = root()
      const win = view()
      const now = box()
      if (!el || !win || !now) return { x, y }
      // The box with no offset.
      const base = at(now, { x: 0, y: 0 })
      const left = base.left
      const top = base.top
      const inset = insetOf(el, win)
      return {
        x: span(inset - left, viewWidth(win) - inset - (left + now.width), x),
        y: span(inset - top, win.innerHeight - inset - (top + Math.min(now.height, shortest())), y),
      }
    }

    /**
     * The shortest the box gets at the window's foot or under an edge drag: open, a panel that scrolls keeps its pinned
     * header and foot and OPEN_ROOM between them; while inline Settings is open inside the foot band, Settings itself
     * fills that height so the panel can shrink until Settings meets the header.
     */
    /** Shortest height in panel pixels (base 11px units). */
    const shortestPanel = (): number => {
      const el = root()
      const scroller = el?.querySelector<HTMLElement>(".floatprompt-scroller")
      if (!el || !scroller || el.hasAttribute("data-collapsed")) return Infinity
      const pin = (name: string) => parseFloat(scroller.style.getPropertyValue(name)) || 0
      const foot = scroller.querySelector<HTMLElement>('[data-kind="foot"]:not([hidden])')
      const footH = Math.max(foot?.offsetHeight || 0, pin("--fp-live-pin-bottom"))
      const inlineSettings = scroller.querySelector<HTMLElement>(".floatprompt-inlinesettings:not([hidden])")
      if (inlineSettings) {
        const header = scroller.querySelector<HTMLElement>('[data-kind="header"]')
        return (header?.offsetHeight || 0) + footH
      }
      return pin("--fp-live-pin-top") + footH + OPEN_ROOM
    }
    /** Shortest height in window pixels. */
    const shortest = (): number => {
      const p = shortestPanel()
      return Number.isFinite(p) ? p * scaleOf() : Infinity
    }
    /** The open panel's full height in window pixels: its box, less what its scroll area hides. */
    const fullHeight = (): number => {
      const el = root()
      const viewport = el?.querySelector<HTMLElement>(".floatprompt-viewport")
      const r = el?.getBoundingClientRect()
      if (!el || !r || !r.height) return natural
      return r.height + (viewport ? (viewport.scrollHeight - viewport.clientHeight) * scaleOf() : 0)
    }
    /** Measures the open panel's natural size even while collapsed (first open after starting closed). */
    const measureNatural = (): { width: number; height: number } => {
      const el = root()
      const win = view()
      if (!el || !win) return { width: wide, height: natural }
      const r = el.getBoundingClientRect()
      if (r.height > 0) {
        const full = Math.max(fullHeight(), r.height)
        natural = full
        wide = r.width || wide
        return { width: wide || ownWidth(), height: full }
      }
      if (!natural) {
        const content = el.querySelector<HTMLElement>("floatprompt-popover-content")
        if (content?.hidden) {
          content.hidden = false
          const shownRect = el.getBoundingClientRect()
          if (shownRect.height > 0) {
            natural = Math.max(fullHeight(), shownRect.height)
            wide = shownRect.width || wide
          }
          content.hidden = true
        }
      }
      return { width: wide || ownWidth(), height: natural }
    }
    const isDisplaced = (cx: number, cy: number) => Math.abs(cx) >= 0.5 || Math.abs(cy) >= 0.5
    /** Where the open panel lands from a chip offset, and whether it fits there without shifting away from the chip. */
    const openFitsAt = (from: { x: number; y: number }): { to: { x: number; y: number }; inPlace: boolean } => {
      const el = root()
      const win = view()
      if (!el || !win) return { to: from, inPlace: true }
      const { width: measuredW, height: full } = measureNatural()
      const { width: keptW, height: keptH, sized } = context.store.get()
      const inset = insetOf(el, win)
      const k = scaleOf()
      const r = el.getBoundingClientRect()
      const base = at(r, { x: 0, y: 0 })
      const width = keptW ? keptW * k : (measuredW || ownWidth() * k)
      const keptHWin = keptH * k
      const height = Math.min(keptH ? (sized ? keptHWin : full ? Math.min(keptHWin, full) : keptHWin) : full, win.innerHeight - 2 * inset)
      const to = {
        x: span(inset - base.left, viewWidth(win) - inset - (base.left + width), from.x),
        y: span(inset - base.top, win.innerHeight - inset - (base.top + height), from.y),
      }
      return { to, inPlace: !isDisplaced(from.x - to.x, from.y - to.y) }
    }
    /** Moves the chip offset before closing while keeping the ghost at its header spot with no jump on frame 0. */
    const setChipForClose = (cx: number, cy: number) => {
      const displaced = isDisplaced(cx, cy)
      const prev = context.store.get()
      const ghost = root()?.querySelector<HTMLElement>(".floatprompt-ghost")
      if (ghost && (Math.abs(prev.chipX - cx) >= 0.5 || Math.abs(prev.chipY - cy) >= 0.5)) {
        ghost.style.transition = "none"
        context.store.set({ chipX: cx, chipY: cy, displaced, inPlace: !displaced })
        void ghost.offsetWidth
        ghost.style.transition = ""
        return
      }
      context.store.set({ chipX: cx, chipY: cy, displaced, inPlace: !displaced })
    }
    /** Puts the chip back at the launcher's top left: it stops remembering where it opened from. */
    const forget = () => {
      origin = undefined
      closingTo = undefined
      tucked = undefined
      const { chipX, chipY, displaced } = context.store.get()
      if (chipX || chipY || displaced) context.store.set({ chipX: 0, chipY: 0, displaced: false })
    }

    /** The offset that puts the box's own `corner` into that window corner, its inset clear. */
    const into = (corner: Corner): { x: number; y: number } | undefined => {
      const el = root()
      const win = view()
      const now = box()
      if (!el || !win || !now) return undefined
      // From the box with no offset: the offset that puts its corner into the window's.
      const r = at(now, { x: 0, y: 0 })
      const inset = insetOf(el, win)
      const x = corner.endsWith("l") ? inset - r.left : viewWidth(win) - inset - r.right
      const y = corner.startsWith("t") ? inset - r.top : win.innerHeight - inset - r.bottom
      return clamp(x, y)
    }

    /** The window corner one of the box's corners is near enough to snap into, if any. */
    const snapCorner = (): Corner | undefined => {
      const el = root()
      const win = view()
      const r = box()
      if (!el || !win || !r) return undefined
      const inset = insetOf(el, win)
      const vw = viewWidth(win)
      let best: { corner: Corner; d: number } | undefined
      for (const corner of CORNERS) {
        const px = corner.endsWith("l") ? r.left - inset : vw - inset - r.right
        const py = corner.startsWith("t") ? r.top - inset : win.innerHeight - inset - r.bottom
        if (Math.abs(px) > vw * SNAP_SHARE || Math.abs(py) > win.innerHeight * SNAP_SHARE) continue
        const d = Math.hypot(px, py)
        if (!best || d < best.d) best = { corner, d }
      }
      return best?.corner
    }

    /** A glide is under way, and where it rests is told when it ends. */
    let owed = false
    /** Ends a settle: the launcher rests where it belongs, with no motion left, and a glide it ends is told. */
    const rest = () => {
      settled?.()
      settled = undefined
      context.store.set({ settling: false, x: home.x, y: home.y, corner: ghostCorner(), inPlace: openFitsAt(home).inPlace })
      if (owed) {
        owed = false
        tell()
      }
    }

    /**
     * Slides to an offset and rests there, on the stylesheet's settle motion, and tells the page. Reduced motion has no
     * transition, so it lands at once. False when it was there already.
     */
    const glideTo = (to: { x: number; y: number }): boolean => {
      const el = root()
      settled?.()
      settled = undefined
      const was = home
      home = to
      const moved = Math.abs(was.x - to.x) >= 0.5 || Math.abs(was.y - to.y) >= 0.5
      const { x, y } = context.store.get()
      if (!el || (Math.abs(x - to.x) < 0.5 && Math.abs(y - to.y) < 0.5)) {
        rest()
        tell()
        return moved
      }
      context.store.set({ settling: true })
      // A layout read between the two, so the settle's transition is on before the place changes and the move glides.
      void el.offsetWidth
      context.store.set({ x: to.x, y: to.y })
      // Where it rests is told once it's there (or the glide is cut short), so its corner is the one it lands in.
      owed = true
      // Its corner is where it's headed, so the page client hears it now too.
      tell()
      const landed = () => rest()
      const done = (e: Event) => {
        if (e.target === el && (e as TransitionEvent).propertyName === "translate") landed()
      }
      el.addEventListener("transitionend", done)
      el.addEventListener("transitioncancel", done)
      // With no transition running (reduced motion, or none set), nothing ends one, so a frame later it rests. Asking
      // the element for its running transitions covers every reason there's none, not only the media query.
      const win = view() ?? window
      const frame = win.requestAnimationFrame(() => {
        if (!el.getAnimations().some((a) => (a as CSSTransition).transitionProperty === "translate")) landed()
      })
      settled = () => {
        el.removeEventListener("transitionend", done)
        el.removeEventListener("transitioncancel", done)
        win.cancelAnimationFrame(frame)
      }
      return moved
    }

    /** Into a window corner, as a person would move it there. */
    const glideInto = (corner: Corner): boolean => {
      const to = into(corner)
      if (!to) return false
      tucked = corner
      pinX = corner.endsWith("r") ? "right" : "left"
      pinY = corner.startsWith("b") ? "bottom" : "top"
      desired = { ...to }
      return glideTo(to)
    }

    /**
     * Inertial chip throw: releasing a dragged closed chip with velocity lets it glide, bounce off viewport edges, and
     * settle into the nearest corner once slow. Uses a small rAF loop only while in flight; reduced motion lands immediately.
     */
    const land = () => {
      flying = 0
      glideInto(quarter(box()))
    }
    const fly = (vx: number, vy: number) => {
      const win = view()
      if (!win || win.matchMedia("(prefers-reduced-motion: reduce)").matches) return land()
      const lo = clamp(-1e6, -1e6)
      const hi = clamp(1e6, 1e6)
      let { x, y } = context.store.get()
      let last = performance.now()
      const step = (now: number) => {
        const dt = Math.min(32, now - last)
        last = now
        x += vx * dt
        y += vy * dt
        // Off an edge it bounces back at half its speed.
        if (x < lo.x || x > hi.x) {
          x = Math.min(hi.x, Math.max(lo.x, x))
          vx = -vx * 0.5
        }
        if (y < lo.y || y > hi.y) {
          y = Math.min(hi.y, Math.max(lo.y, y))
          vy = -vy * 0.5
        }
        const slow = 0.992 ** dt
        vx *= slow
        vy *= slow
        context.store.set({ x, y })
        if (Math.hypot(vx, vy) < 0.25) return land()
        flying = win.requestAnimationFrame(step)
      }
      flying = win.requestAnimationFrame(step)
    }
    const stopFlying = () => {
      if (flying) view()?.cancelAnimationFrame(flying)
      flying = 0
    }

    /** Current panel outer width in window pixels (measured live, never stale across Size or re-renders). */
    const panelWidthWin = (): number => {
      const el = root()
      if (!el) return ownWidth() * scaleOf()
      if (!el.hasAttribute("data-collapsed")) {
        const w = el.getBoundingClientRect().width
        if (w > 40) return w
      }
      const keptW = context.store.get().width
      return (keptW || ownWidth()) * scaleOf()
    }
    const dockLeftWin = (side: DockSide, w: number): number => {
      const win = view()
      return side === "right" ? Math.max(0, (win ? viewWidth(win) : 0) - w) : 0
    }
    const clearDockVisuals = () => {
      pushPage(null, 0)
      context.store.set({
        dockVisual: "",
        dockSettled: false,
        dockLine: false,
        dockH: "",
        dockPad: "",
        dockRadius: "",
        dockFilter: "",
      })
    }
    /** Measures the floating natural height right now (including Settings opened while docked), with zero flicker. */
    const measureUndockHeight = (): number => {
      const el = root()
      const win = view()
      if (!el || !win) return 0
      const inset = insetOf(el, win)
      const maxWin = win.innerHeight - 2 * inset
      const vp = el.querySelector<HTMLElement>(".floatprompt-viewport")
      const surface = el.querySelector<HTMLElement>(".floatprompt-surface")
      if (vp && surface) {
        const hadDock = el.getAttribute("data-dock")
        const prevPad = el.style.getPropertyValue("--fp-live-dock-pad")
        const prevH = vp.style.height
        const prevMax = vp.style.maxHeight
        const prevFlex = surface.style.flex
        if (hadDock !== null) el.removeAttribute("data-dock")
        el.style.removeProperty("--fp-live-dock-pad")
        vp.style.height = "auto"
        vp.style.maxHeight = "none"
        surface.style.flex = "0 0 auto"
        const surfaceH = surface.getBoundingClientRect().height
        vp.style.height = prevH
        vp.style.maxHeight = prevMax
        surface.style.flex = prevFlex
        if (prevPad) el.style.setProperty("--fp-live-dock-pad", prevPad)
        if (hadDock !== null) el.setAttribute("data-dock", hadDock)
        const sc = el.querySelector<HTMLElement>(".floatprompt-scroller")
        const minWin = sc?.querySelector(".floatprompt-inlinesettings:not([hidden])") ? shortest() : 0
        return Math.min(maxWin, Math.max(surfaceH, minWin))
      }
      return Math.min(maxWin, el.getBoundingClientRect().height)
    }
    /** Captures computed styles and geometry once at drag start so pointermove avoids repeated getComputedStyle calls. */
    const captureDragCache = (el: HTMLElement, win: Window): DragMetricsCache => {
      const cs = win.getComputedStyle(el)
      const inset = parseFloat(cs.getPropertyValue("--fp-launcher-inset")) || 16
      const sRaw = parseFloat(cs.getPropertyValue("--fp-scale"))
      const scale = Number.isFinite(sRaw) && sRaw > 0.2 ? sRaw : 1
      const radius = parseFloat(cs.getPropertyValue("--fp-radius")) || 12
      const dockPadMax = parseFloat(cs.getPropertyValue("--fp-dock-pad")) || 4
      const shadowAlpha = parseShadowAlpha(cs.getPropertyValue("--fp-drop-shadow"))
      return {
        inset,
        scale,
        radius,
        shadowAlpha,
        dockPadMax,
        panelW: panelWidthWin(),
        floor: shortest(),
        floorPanel: shortestPanel(),
      }
    }
    /** Renders the current dock/morph frame directly into move's reactive store and pushes the host page. */
    const renderDock = () => {
      const el = root()
      const win = view()
      if (!el || !win || !dockA) return
      let inset: number
      let k: number
      let R: number
      let a0: number
      let padMax: number
      let w: number
      if (dragCache) {
        inset = dragCache.inset
        k = dragCache.scale
        R = dragCache.radius
        a0 = dragCache.shadowAlpha
        padMax = dragCache.dockPadMax
        w = resizingDock ? (context.store.get().width || ownWidth()) * k : dragCache.panelW
      } else {
        const cs = win.getComputedStyle(el)
        inset = parseFloat(cs.getPropertyValue("--fp-launcher-inset")) || 16
        const sRaw = parseFloat(cs.getPropertyValue("--fp-scale"))
        k = Number.isFinite(sRaw) && sRaw > 0.2 ? sRaw : 1
        R = parseFloat(cs.getPropertyValue("--fp-radius")) || 12
        a0 = parseShadowAlpha(cs.getPropertyValue("--fp-drop-shadow"))
        padMax = parseFloat(cs.getPropertyValue("--fp-dock-pad")) || 4
        w = panelWidthWin()
      }
      const p = dockP
      const q = clampNum(p, 0, 1)
      const left = lerp(dockA.left, dockLeftWin(dockVisualSide, w), p) + dockCx * p
      const top = lerp(dockA.top, 0, p) + dockCy * p
      const hWin = lerp(dockA.height, win.innerHeight, q)
      const hPanel = Math.max(40, (hWin - dockExtra) / k)
      const rad = lerp(R, 0, q)
      const a = lerp(a0, DOCK_SHADOW_SCALE * a0, q)
      const x = left - inset
      const y = top - inset
      const isSettled = Boolean(dockSide && !dockMorphStop && !dockSettleStop && (!context.store.get().dragging || resizingDock) && Math.abs(p - 1) < 1e-3 && !dockCx && !dockCy)
      if (dockSide) {
        home = { x, y }
        pinX = dockSide
        pinY = "top"
      }
      pushPage(q > 0 ? dockVisualSide : null, w * q)
      context.store.set({
        x,
        y,
        corner: dockVisualSide === "right" ? "tr" : "tl",
        dockVisual: q > 0 || dockSide || dockMorphStop ? dockVisualSide : "",
        dockSettled: isSettled,
        dockLine: Boolean(dockSide),
        dockH: isSettled ? "" : `${hPanel.toFixed(2)}px`,
        dockPad: `${(padMax * q).toFixed(2)}px`,
        dockRadius: `${rad.toFixed(2)}px`,
        dockFilter: `drop-shadow(0 ${lerp(8, 0, q).toFixed(2)}px ${lerp(32, 24, q).toFixed(2)}px rgba(0, 0, 0, ${a.toFixed(3)}))`,
      })
    }
    const morphDock = (target: 0 | 1, done?: () => void) => {
      dockMorphStop?.()
      const from = dockP
      dockMorphStop = playSpring(
        (c) => {
          dockP = lerp(from, target, c)
          renderDock()
        },
        () => {
          dockMorphStop = undefined
          dockP = target
          if (target === 0 && !dockSide) {
            clearDockVisuals()
            done?.()
          } else {
            renderDock()
            done?.()
          }
        },
        target === 0 ? UNDOCK_CURVE : DOCK_CURVE,
      )
    }

    /** Its size changed by a person: kept inside the window, at rest, and the page told where it is and how big. */
    const resized = () => {
      if (dockSide) {
        renderDock()
        tellSize(true)
        return
      }
      home = anchoredOffset()
      rest()
      tell()
      tellSize(true)
    }
    const onResize = () => {
      if (context.store.get().dragging) return
      if (dockSide) {
        renderDock()
        return
      }
      const next = anchoredOffset()
      const moved = Math.abs(next.x - home.x) >= 0.5 || Math.abs(next.y - home.y) >= 0.5
      home = next
      if (moved && (pinX || pinY)) origin = undefined
      rest()
    }
    let resizeOn: Window | undefined
    const watchResize = () => {
      const win = view()
      if (!win || resizeOn === win) return
      resizeOn?.removeEventListener("resize", onResize)
      resizeOn = win
      win.addEventListener("resize", onResize)
    }
    context.onDestroy(() => {
      stop?.()
      settled?.()
      stopFlying()
      stopDockSprings()
      dragCache = null
      const ownEl = root() ?? pushEl
      const doc = ownEl?.ownerDocument ?? pushDoc
      if (!ownEl?.hasAttribute("data-dock-keep")) pushPage(null, 0, doc, ownEl)
      const html = doc?.documentElement
      html?.removeAttribute("data-floatprompt-dock-drag")
      html?.removeAttribute("data-floatprompt-dock-resize")
      resizeOn?.removeEventListener("resize", onResize)
    })

    const api = {
      /** The window corner its ghost is in. */
      getCorner: (): Corner => ghostCorner(),
      /** Where it rests: the window corner its ghost is in, its offset from the top-left inset, and any pinned edges. */
      getPlace: (): MovePlace => ({ corner: ghostCorner(), x: home.x, y: home.y, ...(pinX ? { pinX } : {}), ...(pinY ? { pinY } : {}) }),
      /** Current dock state (including when closed while docked). */
      getDock: (): DockState | null =>
        dockSide
          ? { side: dockSide, ...(dockLastFloat ? { float: { ...dockLastFloat } } : {}) }
          : closedDocked
            ? { side: closedDocked.side, ...(closedDocked.float ? { float: { ...closedDocked.float } } : {}) }
            : null,
      /** Restores or sets edge-docked state. */
      setDock: (side: DockSide | null, opts?: { instant?: boolean; closed?: boolean; lastFloat?: DockFloat }): void => {
        watchResize()
        stopDockSprings()
        if (!side) {
          dockSide = null
          closedDocked = null
          dockP = 0
          dockCx = 0
          dockCy = 0
          clearDockVisuals()
          tellDock()
          return
        }
        const el = root()
        const win = view()
        if (!el || !win) return
        const inset = insetOf(el, win)
        const fallbackFloat: DockFloat = opts?.lastFloat ?? {
          left: side === "right" ? Math.max(inset, viewWidth(win) - inset - panelWidthWin()) : inset,
          top: inset,
          height: Math.min(natural || 360, win.innerHeight - 2 * inset),
        }
        dockLastFloat = { ...fallbackFloat }
        if (opts?.closed || el.hasAttribute("data-collapsed")) {
          dockSide = null
          dockP = 0
          dockCx = 0
          dockCy = 0
          closedDocked = { side, float: { ...fallbackFloat } }
          clearDockVisuals()
          api.setPlace(0, 0, { pinX: side, pinY: "top" })
          tellDock()
          return
        }
        const vp = el.querySelector<HTMLElement>(".floatprompt-viewport")
        dockExtra = vp ? Math.max(0, el.getBoundingClientRect().height - vp.getBoundingClientRect().height) : 0
        dockSide = side
        dockVisualSide = side
        closedDocked = null
        dockCx = 0
        dockCy = 0
        dockA = { ...fallbackFloat }
        pinX = side
        pinY = "top"
        tucked = side === "right" ? "tr" : "tl"
        if (opts?.instant) {
          dockP = 1
          renderDock()
        } else {
          dockP = 0
          renderDock()
          morphDock(1)
        }
        tellDock()
      },
      /** Re-renders docked position, shadow, and page push after theme or Size changes. */
      refreshDock: (): void => {
        if (dockSide || dockP > 0) renderDock()
      },
      /** Moves the launcher into a window corner, as a person would, with its settle. False for no change or no such corner. */
      setCorner: (next: Corner): boolean => {
        if (dockSide) return false
        watchResize()
        forget()
        if (closedDocked) {
          closedDocked = null
          tellDock()
        }
        return isCorner(next) ? glideInto(next) : false
      },
      /** Puts the launcher at an offset from the top-left inset (re-anchoring to any pinned edges), at once. */
      setPlace: (x: number, y: number, pins?: { pinX?: PinX; pinY?: PinY }): void => {
        watchResize()
        forget()
        if (dockSide) {
          renderDock()
          return
        }
        desired = { x, y }
        if (pins?.pinX || pins?.pinY) {
          pinX = pins.pinX
          pinY = pins.pinY
          if (pinX && pinY) tucked = `${pinY === "bottom" ? "b" : "t"}${pinX === "right" ? "r" : "l"}` as Corner
          home = anchoredOffset()
        } else {
          home = clamp(x, y)
          const detected = detectPins(home)
          pinX = detected.pinX
          pinY = detected.pinY
        }
        rest()
      },
      /** Keeps it inside the window after its size changes (it opened or closed). */
      keepInside: (fitContent = false): void => {
        if (context.store.get().dragging) return
        if (dockSide || dockP > 0) {
          renderDock()
          return
        }
        // When a user-resized panel's bottom dock grows (e.g. inline Settings or Get the app bar opens),
        // bump its height to the live floor so the dock never collides with the header.
        const curH = context.store.get().height
        const floor = shortestPanel()
        if (curH > 0 && Number.isFinite(floor) && curH < floor) {
          const el = root()
          const win = view()
          const maxPanelH = el && win ? Math.floor((win.innerHeight - 2 * insetOf(el, win)) / scaleOf()) : floor
          const nextH = Math.min(Math.ceil(floor), Math.max(1, maxPanelH))
          context.store.set({ height: nextH })
          tellSize(true)
        }
        home = pinX || pinY ? anchoredOffset(fitContent) : clamp(home.x, home.y)
        rest()
      },
      /**
       * Stretches the open panel to the window's height less its inset at both ends, holding that height with open room
       * above the pinned foot until returned to dynamic height.
       */
      fillHeight: (): void => {
        const el = root()
        const win = view()
        if (!el || !win || context.store.get().dragging || dockSide) return
        const inset = insetOf(el, win)
        const k = scaleOf()
        context.store.set({ height: Math.max(shortestPanel(), (win.innerHeight - 2 * inset) / k), sized: true })
        home = clamp(home.x, Number.NEGATIVE_INFINITY)
        desired = { x: pinX ? desired.x : home.x, y: home.y }
        rest()
        tell()
        tellSize(true)
      },
      /** The open panel back to its own height, as a double click on an edge puts it. */
      ownHeight: (): void => {
        if (context.store.get().dragging || dockSide) return
        context.store.set({ height: 0, sized: false })
        resized()
      },
      /** The open panel's size set by hand: 0 for its own width or its full height. */
      getSize: (): MoveSize => {
        const { width, height, sized } = context.store.get()
        return sized ? { width, height, sized: true } : { width, height }
      },
      /** Sets the open panel's size, as it was left (0 for its own); it stays inside the window. */
      setSize: (width: number, height: number, sized = false): void => {
        const nextHeight = Math.max(0, height || 0)
        const nextWidth = width > 0 ? Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width)) : 0
        context.store.set({ width: nextWidth, height: nextHeight, sized: Boolean(sized && nextHeight > 0), narrow: nextWidth > 0 && nextWidth <= NARROW_WIDTH })
        tellSize(false)
      },
      /**
       * The panel is opening (called once it's shown, data-collapsed off): it moves at once only as far as it must for
       * its full height to fit, and the chip stays drawn where it was, so the panel grows out of it.
       */
      opening: (): void => {
        const el = root()
        const win = view()
        if (!el || !win || context.store.get().dragging) return
        watchResize()
        settled?.()
        settled = undefined
        if (closedDocked) {
          const kept = closedDocked
          closedDocked = null
          const inset = insetOf(el, win)
          const { width: measuredW, height: full } = measureNatural()
          const w = context.store.get().width ? context.store.get().width * scaleOf() : measuredW || ownWidth() * scaleOf()
          const h = Math.min(full || kept.float?.height || 360, win.innerHeight - 2 * inset)
          dockA = {
            left: kept.side === "right" ? Math.max(inset, viewWidth(win) - inset - w) : inset,
            top: inset,
            height: h,
          }
          dockLastFloat = kept.float ? { ...kept.float } : { ...dockA }
          dockSide = kept.side
          dockVisualSide = kept.side
          dockCx = 0
          dockCy = 0
          dockP = 0
          pinX = kept.side
          pinY = "top"
          tucked = kept.side === "right" ? "tr" : "tl"
          origin = undefined
          closingTo = undefined
          context.store.set({ settling: false, chipX: 0, chipY: 0, displaced: false, inPlace: true })
          renderDock()
          morphDock(1)
          tellDock()
          return
        }
        const from = closingTo ?? home
        // Measure even when popover content is still hidden on the first open, so free and bottom spots never squash.
        const { to, inPlace } = openFitsAt(from)
        origin = { ...from }
        closingTo = undefined
        home = to
        const chipX = from.x - to.x
        const chipY = from.y - to.y
        context.store.set({ settling: false, x: to.x, y: to.y, chipX, chipY, displaced: !inPlace, inPlace, corner: ghostCorner() })
        if (to.x !== from.x || to.y !== from.y) tell()
      },
      /**
       * The panel is closing (called while it's still open): with no move since it opened, it clips back to where the
       * chip was, and rests there once the close ends (closed()).
       */
      closing: (): void => {
        if (dockSide || dockP > 0) {
          stopDockSprings()
          const side = dockSide ?? dockVisualSide
          const wasDocked = Boolean(dockSide)
          const el = root()
          const win = view()
          natural = fullHeight() || natural
          wide = el?.getBoundingClientRect().width || wide
          if (wasDocked) {
            closedDocked = { side, ...(dockLastFloat ? { float: { ...dockLastFloat } } : {}) }
          }
          dockSide = null
          dockP = 0
          dockCx = 0
          dockCy = 0
          clearDockVisuals()
          if (wasDocked && el && win) {
            // Tuck the ghost chip cleanly into that side's top corner.
            const inset = insetOf(el, win)
            const chip = el.querySelector<HTMLElement>("[data-move-box]")?.getBoundingClientRect()
            const chipW = chip?.width || 28 * scaleOf()
            pinX = side
            pinY = "top"
            tucked = side === "right" ? "tr" : "tl"
            const cornerX = side === "right" ? Math.max(0, viewWidth(win) - inset - chipW - inset) : 0
            home = { x: cornerX, y: 0 }
            desired = { ...home }
            origin = undefined
            closingTo = { ...home }
            context.store.set({ settling: false, x: home.x, y: home.y, chipX: 0, chipY: 0, displaced: false, inPlace: true, corner: tucked })
            tell()
            tellDock()
            return
          }
        }
        natural = fullHeight() || natural
        wide = root()?.getBoundingClientRect().width || wide
        if (!origin) {
          // When moved into a viewport corner after opening, collapse directly into that corner instead of snapping
          // back to the previous chip origin.
          const el = root()
          const win = view()
          const chip = el?.querySelector<HTMLElement>("[data-move-box]")?.getBoundingClientRect()
          if (!el || !win || !chip) return
          const r = el.getBoundingClientRect()
          const inset = insetOf(el, win)
          const near = (a: number, b: number) => Math.abs(a - b) <= 2
          const vw = viewWidth(win)
          const right = near(r.right, vw - inset)
          const left = near(r.left, inset)
          let top = near(r.top, inset)
          let bottom = near(r.bottom, win.innerHeight - inset)
          // Full-height panels touch both the top and bottom insets: use the corner they were tucked into, defaulting top.
          if (top && bottom) {
            bottom = Boolean(tucked?.startsWith("b"))
            top = !bottom
          }
          if (!((right || left) && (top || bottom)) || (left && top)) {
            context.store.set({ inPlace: openFitsAt(home).inPlace })
            return
          }
          const dx = right ? vw - inset - chip.right : 0
          const dy = bottom ? win.innerHeight - inset - chip.bottom : 0
          if (!dx && !dy) {
            context.store.set({ inPlace: openFitsAt(home).inPlace })
            return
          }
          closingTo = { x: home.x + dx, y: home.y + dy }
          setChipForClose(dx, dy)
          return
        }
        closingTo = origin
        setChipForClose(origin.x - home.x, origin.y - home.y)
      },
      /** The close ended: back where the chip was, the chip at the launcher's top left again, with no motion. */
      closed: (): void => {
        const to = closingTo
        origin = undefined
        closingTo = undefined
        if (!to) {
          context.store.set({ inPlace: openFitsAt(home).inPlace })
          return
        }
        settled?.()
        settled = undefined
        home = to
        desired = { ...to }
        context.store.set({ settling: false, x: to.x, y: to.y, chipX: 0, chipY: 0, displaced: false, inPlace: openFitsAt(to).inPlace, corner: ghostCorner() })
        tell()
      },
      keydown(event: KeyboardEvent) {
        if (!event.altKey || event.ctrlKey || event.metaKey || !ARROWS.includes(event.key)) return
        if (!(event.target as Element | null)?.closest(HANDLE)) return
        const next = cornerFromKey(api.getCorner(), event.key)
        if (!next) return
        event.preventDefault()
        const focused = event.target as HTMLElement
        // Said aloud too: a keyboard move is otherwise silent (UI SDK's announce, core.md).
        if (api.setCorner(next)) announce(`FloatPrompt moved to the ${SAID_CORNERS[next]} corner`, { doc: focused.ownerDocument })
        keepFocus(() => focused)
      },
      /** A drag on one of the open panel's edges or corners: height from top/bottom, width from left/right, both from a corner. */
      resize(event: PointerEvent, edge: HTMLElement) {
        const el = root()
        const win = view()
        const side = edge.dataset.resize
        if (!el || !win || !side || el.hasAttribute("data-collapsed")) return
        const hasN = side.includes("n")
        const hasS = side.includes("s")
        const hasE = side.includes("e")
        const hasW = side.includes("w")
        if (!hasN && !hasS && !hasE && !hasW) return
        event.preventDefault()
        event.stopPropagation()
        watchResize()
        stop?.()
        forget()
        const r = el.getBoundingClientRect()
        const inset = insetOf(el, win)
        const k = scaleOf()
        const x0 = event.clientX
        const y0 = event.clientY
        const start = {
          x: home.x,
          y: home.y,
          w: r.width / k,
          h: r.height / k,
          top: r.top,
          left: r.left,
          full: Math.max(fullHeight(), r.height) / k,
          keptHeight: context.store.get().height,
          sized: context.store.get().sized,
        }
        const least = Math.min(shortestPanel(), start.full)
        const own = ownWidth()
        const minW = Math.min(MIN_WIDTH, own)
        const fit = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))
        let moved = false
        stop = bindDrag(edge, event, {
          threshold: 0,
          cancelOnEscape: true,
          onStart: () => {
            edge.setAttribute("data-active", "")
            context.store.set({ settling: false, dragging: true })
          },
          onMove: ({ x, y }) => {
            moved = true
            const dx = (x - x0) / k
            const dy = (y - y0) / k
            const patch: Partial<{ width: number; height: number; x: number; y: number; sized: boolean; narrow: boolean }> = {}
            if (hasS) {
              // Allow stretching past the content down to the window's bottom inset with open room above the footer.
              patch.height = fit(start.h + dy, least, (win.innerHeight - inset - start.top) / k)
              patch.sized = true
            } else if (hasN) {
              const h = fit(start.h - dy, least, (start.top + start.h * k - inset) / k)
              patch.height = h
              patch.y = start.y + (start.h - h) * k
              patch.sized = true
            }
            if (hasE) {
              patch.width = fit(start.w + dx, minW, Math.min(MAX_WIDTH, (viewWidth(win) - inset - start.left) / k))
              patch.narrow = patch.width <= NARROW_WIDTH
            } else if (hasW) {
              const w = fit(start.w - dx, minW, Math.min(MAX_WIDTH, (start.left + start.w * k - inset) / k))
              patch.width = w
              patch.narrow = w <= NARROW_WIDTH
              patch.x = start.x + (start.w - w) * k
            }
            context.store.set(patch)
            tellSize(false)
          },
          onEnd: (_ended, canceled) => {
            edge.removeAttribute("data-active")
            context.store.set({ dragging: false })
            if (!moved) return
            if (canceled) {
              const restoreW = Math.abs(start.w - own) < 0.5 ? 0 : start.w
              context.store.set({ width: restoreW, narrow: restoreW > 0 && restoreW <= NARROW_WIDTH, height: start.keptHeight, sized: start.sized, x: start.x, y: start.y })
            }
            // A short panel (like Edit's waiting state) dragged up should not lock a tiny height ceiling.
            else if ((hasN || hasS) && start.full < shortestPanel() && context.store.get().height <= start.full + 0.5) context.store.set({ height: 0, sized: false })
            const { x, y } = context.store.get()
            home = { x, y }
            desired = { x, y }
            const detected = detectPins(home)
            pinX = detected.pinX
            pinY = detected.pinY
            rest()
            tell()
            tellSize(true)
          },
        })
      },
      /** A double click on an edge puts that axis back; on a corner puts both width and height back. */
      resetEdge(edge: HTMLElement) {
        const side = edge.dataset.resize ?? ""
        const patch: Partial<{ width: number; height: number; sized: boolean; narrow: boolean }> = {}
        if (side.includes("n") || side.includes("s")) {
          patch.height = 0
          patch.sized = false
        }
        if (side.includes("e") || side.includes("w")) {
          patch.width = 0
          patch.narrow = false
        }
        context.store.set(patch)
        resized()
      },
      /** Dragging the docked panel's inner edge strip widens or narrows the docked column. */
      resizeDock(event: PointerEvent, strip: HTMLElement) {
        const el = root()
        const win = view()
        if (!el || !win || !dockSide || el.hasAttribute("data-collapsed")) return
        event.preventDefault()
        event.stopPropagation()
        watchResize()
        stop?.()
        const html = el.ownerDocument.documentElement
        const side = dockSide
        const own = ownWidth()
        const minW = Math.min(MIN_WIDTH, own)
        const startW = context.store.get().width
        let moved = false
        stop = bindDrag(strip, event, {
          threshold: 0,
          cancelOnEscape: true,
          onStart: () => {
            resizingDock = true
            pushDoc = el.ownerDocument
            pushEl = el
            dragCache = captureDragCache(el, win)
            strip.setAttribute("data-active", "")
            html.setAttribute("data-floatprompt-dock-resize", "")
            context.store.set({ settling: false, dragging: true })
          },
          onMove: ({ x }) => {
            moved = true
            const k = dragCache?.scale ?? scaleOf()
            const wantWin = side === "right" ? viewWidth(win) - x : x
            const nextW = Math.round(clampNum(wantWin / k, minW, MAX_WIDTH))
            context.store.set({ width: nextW, narrow: nextW <= NARROW_WIDTH })
            renderDock()
            tellSize(false)
          },
          onEnd: (_ended, canceled) => {
            resizingDock = false
            dragCache = null
            strip.removeAttribute("data-active")
            html.removeAttribute("data-floatprompt-dock-resize")
            context.store.set({ dragging: false })
            if (moved && canceled) {
              context.store.set({ width: startW, narrow: startW > 0 && startW <= NARROW_WIDTH })
            }
            renderDock()
            if (moved) tellSize(true)
          },
        })
      },
      pointerdown(event: PointerEvent, el: HTMLElement) {
        if (event.button !== 0) return
        const target = event.target as Element | null
        const dockStrip = target?.closest<HTMLElement>("[data-dock-resize]")
        if (dockStrip && el.contains(dockStrip)) return api.resizeDock(event, dockStrip)
        const edge = target?.closest<HTMLElement>("[data-resize]")
        if (edge && el.contains(edge)) return api.resize(event, edge)
        const grip = target?.closest<HTMLElement>(HANDLE)
        if (!grip || !el.contains(grip)) return
        // In a handle that holds other controls (the header), a press on one of them is that control's, never a drag.
        const control = target?.closest("button, a, input, select, textarea, [role='button'], [contenteditable='true']")
        if (control && control !== grip && grip.contains(control)) return
        watchResize()
        stop?.()
        stopFlying()
        const x0 = event.clientX
        const y0 = event.clientY
        const isOpenDrag = !el.hasAttribute("data-collapsed")
        // A throw's speed, from the pointer's recent moves (UI SDK's createVelocityTracker, core.md "Throws and Springs").
        const speedX = createVelocityTracker()
        const speedY = createVelocityTracker()
        speedX.add(event.timeStamp, x0)
        speedY.add(event.timeStamp, y0)
        let from: { x: number; y: number } | undefined
        let hadClosedDocked: DockState | null = null
        let shortened = false
        let gx = 0
        let gy = 0
        let floatH = 0
        let dragFrom: "left" | "right" | "top" | "bottom" = "top"
        let bx = x0
        let by = y0
        let armed = true
        const html = el.ownerDocument.documentElement
        pushDoc = el.ownerDocument
        pushEl = el
        stop = bindDrag(grip, event, {
          threshold: dragThreshold,
          cancelOnEscape: true,
          onStart: () => {
            settled?.()
            settled = undefined
            dockSettleStop?.()
            dockSettleStop = undefined
            // Moved by hand: it closes where it is now, not back where it opened from.
            forget()
            const { x, y } = context.store.get()
            context.store.set({ settling: false, dragging: true })
            from = { x, y }
            if (!isOpenDrag) {
              // Dragging the closed ghost chip detaches it from its prior dock side.
              if (closedDocked) {
                hadClosedDocked = closedDocked
                closedDocked = null
              }
              return
            }
            html.setAttribute("data-floatprompt-dock-drag", "")
            const r = box()
            const win = view()
            if (!r || !win) return
            dragCache = captureDragCache(el, win)
            const vp = el.querySelector<HTMLElement>(".floatprompt-viewport")
            if (!dockSide && dockP === 0) dockExtra = vp ? Math.max(0, r.height - vp.getBoundingClientRect().height) : 0
            if (dockSide) {
              const w = dragCache.panelW
              gx = x0 - (dockLeftWin(dockSide, w) + dockCx)
              gy = y0 - dockCy
              dragFrom = "top"
              bx = x0
              by = y0
              armed = true
              context.store.set({ dockSettled: false })
            } else {
              floatH = r.height
              gx = x0 - r.left
              gy = y0 - r.top
              const inset = dragCache.inset
              const lo = inset
              const hi = Math.max(lo, viewWidth(win) - inset - r.width)
              const topW = inset
              const botW = Math.max(inset, win.innerHeight - inset - floatH)
              const ox0 = r.left > hi + 0.5 ? r.left - hi : r.left < lo - 0.5 ? r.left - lo : 0
              const oy0 = r.top > botW + 0.5 ? r.top - botW : r.top < topW - 0.5 ? r.top - topW : 0
              armed = !ox0 && !oy0
              dockA = { left: r.left, top: r.top, height: floatH }
            }
          },
          onMove: ({ x, y, event: moved }) => {
            if (!from) return
            speedX.add(moved.timeStamp, x)
            speedY.add(moved.timeStamp, y)
            const win = view()
            if (!isOpenDrag || !win) {
              context.store.set(clamp(from.x + (x - x0), from.y + (y - y0)))
              return
            }
            const cache = dragCache ?? (dragCache = captureDragCache(el, win))
            const inset = cache.inset
            if (dockSide) {
              const away = dockSide === "right" ? -1 : 1
              if ((x - bx) * away < 0) bx = x
              const pullX = Math.max(0, (x - bx) * away)
              let pullY = 0
              let dirY = 0
              if (dragFrom === "bottom") {
                if (y > by) by = y
                pullY = Math.max(0, by - y)
                dirY = -1
              } else if (dragFrom === "top") {
                if (y < by) by = y
                pullY = Math.max(0, y - by)
                dirY = 1
              }
              if (Math.max(pullX, pullY) > DOCK_TUG) {
                // Undock: match the exact floating height after clearDockVisuals() whether stretched, shortened, or dynamic.
                const nat = measureUndockHeight()
                const k = cache.scale
                const { height: keptH, sized: keptSized } = context.store.get()
                const maxWin = win.innerHeight - 2 * inset
                const natH = nat > 40 ? Math.min(nat, maxWin) : (dockA?.height || 360)
                const h = keptSized && keptH > 0
                  ? Math.min(maxWin, keptH * k + dockExtra)
                  : keptH > 0
                    ? Math.min(maxWin, natH, keptH * k + dockExtra)
                    : natH
                floatH = h
                dockSide = null
                dockCx = 0
                dockCy = 0
                const w = cache.panelW
                const lo = inset
                const hi = Math.max(lo, viewWidth(win) - inset - w)
                const topW = inset
                const botW = Math.max(inset, win.innerHeight - inset - h)
                const rx = x - gx
                const ry = y - gy
                const left = rx > hi ? hi + dockCreep(rx - hi) : rx < lo ? lo - dockCreep(lo - rx) : rx
                const top = ry > botW ? botW + dockCreep(ry - botW) : ry < topW ? topW - dockCreep(topW - ry) : ry
                dockA = { left, top, height: h }
                armed = false
                morphDock(0)
                tellDock()
                return
              }
              dockCx = away * dockCreep(pullX)
              dockCy = dirY * dockCreep(pullY)
              renderDock()
              return
            }
            // Floating open panel drag: bottom shortening + wall rubber band + dock past DOCK_PUSH (40px).
            const w = cache.panelW
            let h = floatH || box()?.height || 360
            const rx = x - gx
            const ry = y - gy
            const floor = cache.floor
            const room = win.innerHeight - inset - ry
            if (Number.isFinite(floor) && floor < h && room < h) {
              h = Math.max(floor, room)
              floatH = h
              const k = cache.scale
              context.store.set({ height: Math.max(cache.floorPanel, h / k) })
              shortened = true
            }
            const vw = viewWidth(win)
            const lo = inset
            const hi = Math.max(lo, vw - inset - w)
            const topW = inset
            const botW = Math.max(inset, win.innerHeight - inset - h)
            const ox = rx > hi ? rx - hi : rx < lo ? rx - lo : 0
            const oy = ry > botW ? ry - botW : ry < topW ? ry - topW : 0
            const left = ox > 0 ? hi + dockCreep(ox) : ox < 0 ? lo - dockCreep(-ox) : rx
            const top = oy > 0 ? botW + dockCreep(oy) : oy < 0 ? topW - dockCreep(-oy) : ry
            if (!ox && Math.abs(oy) < DOCK_PUSH) {
              armed = true
            } else if (armed && Math.hypot(ox, oy) >= DOCK_PUSH) {
              const side: DockSide = ox ? (ox > 0 ? "right" : "left") : left + w / 2 < vw / 2 ? "left" : "right"
              const wall: "left" | "right" | "top" | "bottom" = ox ? side : oy < 0 ? "top" : "bottom"
              dockLastFloat = { left: clampNum(left, lo, hi), top: clampNum(top, topW, botW), height: h }
              dockSide = side
              dockVisualSide = side
              dockA = { left, top, height: h }
              dockCx = 0
              dockCy = 0
              dragFrom = wall
              bx = x
              by = y
              pinX = side
              pinY = "top"
              tucked = side === "right" ? "tr" : "tl"
              morphDock(1)
              tellDock()
              return
            }
            dockA = { left, top, height: h }
            if (dockP > 0 || dockMorphStop) {
              renderDock()
            } else {
              context.store.set({ x: left - inset, y: top - inset })
            }
          },
          onEnd: (ended, canceled) => {
            dragCache = null
            html.removeAttribute("data-floatprompt-dock-drag")
            const { dragging } = context.store.get()
            context.store.set({ dragging: false })
            if (shortened) tellSize(true)
            // A press that never passed the threshold is a click: the popover's trigger hears it, nothing moves.
            if (!dragging || !from) return
            if (dockSide) {
              const fx = dockCx
              const fy = dockCy
              if (fx || fy) {
                dockSettleStop = playSpring(
                  (c) => {
                    dockCx = fx * (1 - c)
                    dockCy = fy * (1 - c)
                    renderDock()
                  },
                  () => {
                    dockSettleStop = undefined
                    dockCx = 0
                    dockCy = 0
                    renderDock()
                  },
                )
              } else {
                renderDock()
              }
              return
            }
            if (canceled) {
              if (hadClosedDocked) closedDocked = hadClosedDocked
              glideTo(from)
              return
            }
            if (hadClosedDocked) tellDock()
            // Thrown: the closed chip let go while moving fast flies on, bouncing, into a corner.
            const vx = speedX.velocity(ended.timeStamp)
            const vy = speedY.velocity(ended.timeStamp)
            if (root()?.hasAttribute("data-chip") && Math.hypot(vx, vy) > THROW_SPEED) {
              fly(vx, vy)
              return
            }
            const win = view()
            if (isOpenDrag && win && dockA) {
              const inset = insetOf(el, win)
              const vw = viewWidth(win)
              const w = panelWidthWin()
              const h = dockA.height
              const lo = inset
              const hi = Math.max(lo, vw - inset - w)
              const topW = inset
              const botW = Math.max(inset, win.innerHeight - inset - h)
              const clampedL = clampNum(dockA.left, lo, hi)
              const clampedT = clampNum(dockA.top, topW, botW)
              // Corner snap within 1/8 of the window (same rule as snapCorner()).
              let best: { c: Corner; d: number } | undefined
              for (const c of CORNERS) {
                const dx = c.endsWith("l") ? clampedL - inset : vw - inset - (clampedL + w)
                const dy = c.startsWith("t") ? clampedT - inset : win.innerHeight - inset - (clampedT + h)
                if (Math.abs(dx) > vw * SNAP_SHARE || Math.abs(dy) > win.innerHeight * SNAP_SHARE) continue
                const d = Math.hypot(dx, dy)
                if (!best || d < best.d) best = { c, d }
              }
              const toL = best ? (best.c.endsWith("l") ? lo : hi) : clampedL
              const toT = best ? (best.c.startsWith("t") ? topW : botW) : clampedT
              const fromL = dockA.left
              const fromT = dockA.top
              home = { x: toL - inset, y: toT - inset }
              desired = { ...home }
              if (best) {
                tucked = best.c
                pinX = best.c.endsWith("r") ? "right" : "left"
                pinY = best.c.startsWith("b") ? "bottom" : "top"
              } else {
                const detected = detectPins(home)
                pinX = detected.pinX
                pinY = detected.pinY
              }
              tell()
              const commitFloat = () => {
                dockSettleStop = undefined
                rest()
              }
              if (Math.abs(toL - fromL) < 0.5 && Math.abs(toT - fromT) < 0.5) {
                commitFloat()
                return
              }
              dockSettleStop = playSpring(
                (c) => {
                  const curL = lerp(fromL, toL, c)
                  const curT = lerp(fromT, toT, c)
                  dockA = { left: curL, top: curT, height: h }
                  if (dockP > 0 || dockMorphStop) renderDock()
                  else context.store.set({ x: curL - inset, y: curT - inset })
                },
                commitFloat,
              )
              return
            }
            const snap = snapCorner()
            if (snap && glideInto(snap)) return
            const { x, y } = context.store.get()
            home = { x, y }
            desired = { x, y }
            const detected = detectPins(home)
            pinX = detected.pinX
            pinY = detected.pinY
            rest()
            tell()
          },
        })
      },
    }
    return api
  },
  agent: { actions: ["setCorner"] },
  slots: (slot) => ({
    root: slot({
      role: "group",
      keys: ARROWS,
      state: (state) => ({ dragging: state.dragging }),
      attrs: (state) => ({
        "aria-label": state.label,
        "data-dragging": state.dragging ? "" : undefined,
        "data-settling": state.settling ? "" : undefined,
        "data-displaced": state.displaced ? "" : undefined,
        "data-in-place": state.inPlace ? "" : undefined,
        "data-sized-height": state.sized ? "" : undefined,
        "data-narrow": state.narrow ? "" : undefined,
        "data-dock": state.dockVisual || undefined,
        "data-dock-settled": state.dockSettled ? "" : undefined,
        "data-dock-line": state.dockLine ? "" : undefined,
        "data-corner": state.corner,
      }),
      live: live((state) => ({
        style: css({
          "--fp-live-move-x": `${state.x}px`,
          "--fp-live-move-y": `${state.y}px`,
          "--fp-live-chip-x": `${state.chipX}px`,
          "--fp-live-chip-y": `${state.chipY}px`,
          "--fp-live-width": state.width ? `${state.width}px` : undefined,
          "--fp-live-height": state.height ? `${state.height}px` : undefined,
          "--fp-live-dock-h": state.dockH || undefined,
          "--fp-live-dock-pad": state.dockPad || undefined,
          "--fp-live-dock-radius": state.dockRadius || undefined,
          "--fp-live-dock-filter": state.dockFilter || undefined,
        }),
      })),
      on: {
        keydown: (event, { api }) => api.keydown(event as KeyboardEvent),
        pointerdown: (event, { el, api }) => {
          if (el) api.pointerdown(event as PointerEvent, el)
        },
        dblclick: (event, { api }) => {
          const edge = (event.target as Element | null)?.closest<HTMLElement>("[data-resize]")
          if (edge) api.resetEdge(edge)
        },
      },
    }),
  }),
})

/** Registers the element once, however many panels or bundles load this file. */
export function defineMove(): void {
  if (typeof customElements === "undefined" || customElements.get(MOVE_TAG)) return
  createParts(move, {
    root: {
      tag: MOVE_TAG,
      api: ["getCorner", "setCorner", "getPlace", "setPlace", "getDock", "setDock", "refreshDock", "keepInside", "fillHeight", "ownHeight", "opening", "closing", "closed", "getSize", "setSize"],
    },
  })
}
