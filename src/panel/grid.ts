// Page layout guide overlay (top-level Grid section): draws a uniform viewport pixel grid ("grid"), Figma-style
// vertical column bands ("columns"), horizontal row bands ("rows"), or live track cells for every visible CSS
// `display: grid` / `inline-grid` container on the page ("page"). Decoration only, aria-hidden and marked
// data-floatprompt-overlay so captures ignore it.

import { bindDrag } from "@ui-sdk/core"
import { OWN, PICKABLE } from "./bind.ts"
import { isOwn } from "./pick.ts"
import { PANEL_UI_CLASS } from "./gate.ts"
import { clearRulerRoom, getRoomInset, makeRulerRoom } from "./parts/page-room.ts"
import type { GridAlign, GridGuide, GridSettings } from "./settings.ts"

export const GRID_OVERLAY = "grid-overlay"
const RULER_SIZE = 20
const GUIDE_SNAP_THRESHOLD = 5

/** Quantizes a guide coordinate to 0.5px so Retina displays align flush on subpixel edges and midpoints. */
const snapPx = (n: number): number => Math.round(n * 2) / 2

/** Formats a guide coordinate cleanly without trailing ".0". */
const fmtGuidePx = (n: number): string => `${Number.isInteger(n) ? n : n.toFixed(1)}px`

export interface GuideSnapTarget {
  at: number
  /** 0 = element edge or text baseline, 1 = midpoint between adjacent objects, 2 = element center. */
  priority: number
}

/** Snaps a raw coordinate to the closest target within `threshold` px (ties prefer lower priority number). */
export function snapGuidePosition(
  raw: number,
  targets: ReadonlyArray<GuideSnapTarget>,
  threshold = GUIDE_SNAP_THRESHOLD,
): { at: number; snapped: boolean } {
  let best: GuideSnapTarget | undefined
  let bestDist = threshold + 0.001
  for (const t of targets) {
    const dist = Math.abs(t.at - raw)
    if (dist > threshold) continue
    if (!best || dist < bestDist - 0.5 || (Math.abs(dist - bestDist) <= 0.5 && t.priority < best.priority)) {
      best = t
      bestDist = dist
    }
  }
  return best ? { at: best.at, snapped: true } : { at: Math.round(raw), snapped: false }
}

/**
 * The page's own elements in document order: the same set as filtering every element with isOwn. Passes over a whole
 * panel at its root instead of climbing from each of its parts, which adds up on a page that holds many panels.
 */
function* pageElements(parent: Element, own = parent.closest(OWN) !== null, sample = parent.closest(PICKABLE) !== null): Generator<Element> {
  for (let el = parent.firstElementChild; el; el = el.nextElementSibling) {
    const inSample = sample || el.matches(PICKABLE)
    const inOwn = own || el.matches(OWN)
    if (inSample || !inOwn) yield el
    // Only a pickable sample inside a panel counts as page content.
    else if (!own && !el.querySelector(PICKABLE)) continue
    if (el.firstElementChild) yield* pageElements(el, inOwn, inSample)
  }
}

/** Read older saved X guides that were relative to centered content. */
function contentOriginX(doc: Document): number | null {
  const win = doc.defaultView
  if (!win || !doc.body) return null
  const vw = viewportWidth(doc)
  if (vw < 100) return null
  const minWidth = Math.min(320, vw * 0.4)
  let best: { left: number; width: number; area: number } | undefined
  for (const el of pageElements(doc.body)) {
    // Size rules out most elements, so read it before the costlier styles.
    const r = el.getBoundingClientRect()
    if (r.width < minWidth || r.height < 40) continue
    const cs = win.getComputedStyle(el)
    if (cs.display === "none" || cs.visibility === "hidden") continue
    const padL = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0)
    const padR = (parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderRightWidth) || 0)
    const contentL = r.left + padL
    const contentR = r.right - padR
    const contentW = contentR - contentL
    if (contentW < minWidth) continue
    const outerLeft = r.left
    const outerRight = vw - r.right
    const leftMargin = contentL
    const rightMargin = vw - contentR
    const hasExplicitMax = /^(\d+(?:\.\d+)?)px$/.test(cs.maxWidth)
    const boxCentered = outerLeft >= 1 && outerRight >= 1 && Math.abs(outerLeft - outerRight) <= 8
    const maxCentered = hasExplicitMax && leftMargin >= 0 && Math.abs(leftMargin - rightMargin) <= 8
    if (!boxCentered && !maxCentered) continue
    const boxArea = contentW * r.height
    if (!best || contentW > best.width + 2 || (Math.abs(contentW - best.width) <= 2 && boxArea > best.area)) {
      best = { left: leftMargin, width: contentW, area: boxArea }
    }
  }
  return best ? snapPx(best.left) : null
}

function guideRenderAt(g: GridGuide, originX: number | null): number {
  return g.axis === "x" && g.ref === "content" && originX !== null ? originX + g.at : g.at
}

/** Collects visible page snap lines along `axis`: element edges, text baselines, sibling midpoints, and centers. */
function collectGuideSnapTargets(doc: Document, host: HTMLElement, axis: "x" | "y", cachedHostRect?: DOMRect): GuideSnapTarget[] {
  const win = doc.defaultView
  if (!win || !doc.body) return []
  const hostRect = cachedHostRect ?? host.getBoundingClientRect()
  const vw = viewportWidth(doc)
  const vh = win.innerHeight
  const best = new Map<number, number>()
  const add = (coord: number, priority: number) => {
    const px = snapPx(coord)
    if (!Number.isFinite(px)) return
    const prev = best.get(px)
    if (prev === undefined || priority < prev) best.set(px, priority)
  }

  interface Box {
    left: number
    right: number
    top: number
    bottom: number
  }
  const byParent = new Map<Element, Box[]>()

  let measureCtx: CanvasRenderingContext2D | null | undefined
  const fontRatioCache = new Map<string, number>()
  const baselineRatio = (cs: CSSStyleDeclaration): number => {
    const key = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    const cached = fontRatioCache.get(key)
    if (cached !== undefined) return cached
    let ratio = 0.8
    if (measureCtx === undefined) {
      try {
        measureCtx = doc.createElement("canvas").getContext("2d")
      } catch {
        measureCtx = null
      }
    }
    if (measureCtx) {
      measureCtx.font = key
      const m = measureCtx.measureText("Hg")
      const asc = m.fontBoundingBoxAscent
      const desc = m.fontBoundingBoxDescent
      if (Number.isFinite(asc) && Number.isFinite(desc) && asc + desc > 0) ratio = asc / (asc + desc)
    }
    fontRatioCache.set(key, ratio)
    return ratio
  }
  const range = axis === "y" ? doc.createRange() : undefined

  for (const el of pageElements(doc.body)) {
    const tag = el.tagName.toLowerCase()
    if (tag === "script" || tag === "style" || tag === "noscript" || tag === "link" || tag === "meta") continue
    if (tag !== "svg" && el.closest("svg")) continue
    const cs = win.getComputedStyle(el)
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue

    const left = r.left - hostRect.left
    const right = r.right - hostRect.left
    const top = r.top - hostRect.top
    const bottom = r.bottom - hostRect.top

    const parentEl = el.parentElement
    const pRect = parentEl && parentEl !== doc.documentElement ? parentEl.getBoundingClientRect() : null
    const pCs = parentEl && pRect ? win.getComputedStyle(parentEl) : null
    const flushInsideParentBorder = (childEdge: number, parentEdge: number, pPad: number, pBorder: number, sign: 1 | -1): boolean =>
      pPad < 1 && pBorder >= 0.5 && Math.abs(childEdge - (parentEdge + sign * pBorder)) <= 0.75

    if (axis === "x") {
      const skipL = pRect && pCs ? flushInsideParentBorder(r.left, pRect.left, parseFloat(pCs.paddingLeft) || 0, parseFloat(pCs.borderLeftWidth) || 0, 1) : false
      const skipR = pRect && pCs ? flushInsideParentBorder(r.right, pRect.right, parseFloat(pCs.paddingRight) || 0, parseFloat(pCs.borderRightWidth) || 0, -1) : false
      if (!skipL) add(left, 0)
      if (!skipR) add(right, 0)
      const rawPadL = parseFloat(cs.paddingLeft) || 0
      const rawPadR = parseFloat(cs.paddingRight) || 0
      if (rawPadL >= 1) {
        const innerL = left + rawPadL + (parseFloat(cs.borderLeftWidth) || 0)
        if (innerL < right - 1) add(innerL, 0)
      }
      if (rawPadR >= 1) {
        const innerR = right - rawPadR - (parseFloat(cs.borderRightWidth) || 0)
        if (innerR > left + 1) add(innerR, 0)
      }
      add((left + right) / 2, 2)
    } else {
      const skipT = pRect && pCs ? flushInsideParentBorder(r.top, pRect.top, parseFloat(pCs.paddingTop) || 0, parseFloat(pCs.borderTopWidth) || 0, 1) : false
      const skipB = pRect && pCs ? flushInsideParentBorder(r.bottom, pRect.bottom, parseFloat(pCs.paddingBottom) || 0, parseFloat(pCs.borderBottomWidth) || 0, -1) : false
      if (!skipT) add(top, 0)
      if (!skipB) add(bottom, 0)
      const rawPadT = parseFloat(cs.paddingTop) || 0
      const rawPadB = parseFloat(cs.paddingBottom) || 0
      if (rawPadT >= 1) {
        const innerT = top + rawPadT + (parseFloat(cs.borderTopWidth) || 0)
        if (innerT < bottom - 1) add(innerT, 0)
      }
      if (rawPadB >= 1) {
        const innerB = bottom - rawPadB - (parseFloat(cs.borderBottomWidth) || 0)
        if (innerB > top + 1) add(innerB, 0)
      }
      add((top + bottom) / 2, 2)
      if (range) {
        let ratio: number | undefined
        for (let n = el.firstChild; n; n = n.nextSibling) {
          if (n.nodeType !== 3 || !n.nodeValue?.trim()) continue
          range.selectNodeContents(n)
          const rects = range.getClientRects()
          if (rects.length === 0) continue
          if (ratio === undefined) ratio = baselineRatio(cs)
          for (const lr of rects) {
            if (lr.width < 1 || lr.height < 1 || lr.bottom < 0 || lr.top > vh) continue
            add(lr.top + lr.height * ratio - hostRect.top, 0)
          }
        }
      }
    }

    const parent = el.parentElement
    if (parent && parent !== doc.documentElement) {
      let list = byParent.get(parent)
      if (!list) {
        list = []
        byParent.set(parent, list)
      }
      list.push({ left, right, top, bottom })
    }
  }

  for (const list of byParent.values()) {
    if (list.length < 2) continue
    if (axis === "x") {
      list.sort((a, b) => a.left - b.left)
      for (let i = 0; i < list.length; i++) {
        const a = list[i]!
        let nearest: Box | undefined
        let nearestGap = Infinity
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j]!
          const gap = b.left - a.right
          if (gap < 4) continue
          if (Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top)) continue
          if (gap < nearestGap) {
            nearest = b
            nearestGap = gap
          }
          break
        }
        if (nearest) add((a.right + nearest.left) / 2, 1)
      }
    } else {
      list.sort((a, b) => a.top - b.top)
      for (let i = 0; i < list.length; i++) {
        const a = list[i]!
        let nearest: Box | undefined
        let nearestGap = Infinity
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j]!
          const gap = b.top - a.bottom
          if (gap < 4) continue
          if (Math.min(a.right, b.right) <= Math.max(a.left, b.left)) continue
          if (gap < nearestGap) {
            nearest = b
            nearestGap = gap
          }
          break
        }
        if (nearest) add((a.bottom + nearest.top) / 2, 1)
      }
    }
  }

  return [...best.entries()].map(([at, priority]) => ({ at, priority }))
}

export interface GridOverlay {
  refresh: (options?: { bandsOnly?: boolean }) => void
  destroy: () => void
}

export interface GridOptions {
  before?: Element
  theme?: string | (() => "dark" | "light")
  settings: () => GridSettings
  /** Called when the page layout may have changed while the grid overlay is visible. */
  onAreaChange?: () => void
  /** Called when the user adds, moves, or removes a dragged ruler guide. */
  onGuidesChange?: (guides: GridGuide[]) => void
}

/** The page coordinate system always starts at the top-left of the viewport. */
const viewportWidth = (doc: Document) => doc.documentElement.clientWidth || doc.defaultView?.innerWidth || 0

export interface GuideTrack {
  at: number
  size: number
}

/** True when `grid` currently matches the detected page grid's layout fields. */
export function matchesPageGrid(grid: GridSettings, detected: Partial<GridSettings> | undefined): boolean {
  if (!detected) return false
  return (
    grid.type === detected.type &&
    grid.count === detected.count &&
    grid.align === detected.align &&
    grid.trackSize === detected.trackSize &&
    grid.margin === detected.margin &&
    grid.gutter === detected.gutter
  )
}

/** Parses a browser's computed `grid-template-columns` / `grid-template-rows` into px track sizes. */
export function parseTracks(value: string): number[] {
  if (!value || value === "none") return []
  const out: number[] = []
  for (const part of value.trim().split(/\s+/)) {
    const m = /^(\d+(?:\.\d+)?)px$/.exec(part)
    if (m) out.push(Number(m[1]))
  }
  return out
}

/** Computes Figma-style column or row band positions along a viewport span (px). */
export function computeGuideTracks(
  viewport: number,
  count: number,
  align: GridAlign,
  trackSize: number,
  margin: number,
  gutter: number,
): GuideTrack[] {
  const n = Math.max(1, Math.round(count))
  const g = Math.max(0, gutter)
  const m = Math.max(0, margin)
  let size: number
  let start: number
  if (align === "stretch") {
    size = Math.max(0, (viewport - 2 * m - (n - 1) * g) / n)
    start = m
  } else {
    size = Math.max(1, trackSize)
    const span = n * size + (n - 1) * g
    if (align === "center") start = (viewport - span) / 2
    else if (align === "end") start = viewport - m - span
    else start = m
  }
  const out: GuideTrack[] = []
  for (let i = 0; i < n; i++) out.push({ at: start + i * (size + g), size })
  return out
}

/**
 * Inspects the live page for an existing layout grid before falling back to generic defaults:
 * 1. Primary uniform multi-column CSS `display: grid` / `inline-grid` (2..24 equal tracks, e.g. card/page columns).
 * 2. Fallback: primary centered `max-width` page container, seeded as a 12-column centered grid matching its width.
 * Returns `undefined` when the page has no detectable grid or centered container.
 */
export function detectPageGrid(doc: Document): Partial<GridSettings> | undefined {
  const win = doc.defaultView
  if (!win || !doc.body) return undefined
  const vw = viewportWidth(doc)
  const inset = getRoomInset(doc)
  const canvasW = Math.max(0, vw - inset.left - inset.right)
  if (canvasW < 100) return undefined

  interface GridCandidate {
    count: number
    trackSize: number
    gutter: number
    leftMargin: number
    rightMargin: number
    contentW: number
    hits: number
  }
  const bySig = new Map<string, GridCandidate>()
  let bestContainer: { contentW: number } | undefined

  const minWidth = Math.min(320, canvasW * 0.4)
  for (const el of pageElements(doc.body)) {
    // Size rules out most elements, so read it before the costlier styles.
    const r = el.getBoundingClientRect()
    if (r.width < minWidth || r.height < 40) continue
    const cs = win.getComputedStyle(el)
    if (cs.display === "none" || cs.visibility === "hidden") continue
    const padL = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0)
    const padR = (parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderRightWidth) || 0)
    const contentL = r.left + padL
    const contentR = r.right - padR
    const contentW = contentR - contentL
    if (contentW < minWidth) continue

    if (cs.display === "grid" || cs.display === "inline-grid") {
      const cols = parseTracks(cs.gridTemplateColumns)
      if (cols.length >= 2 && cols.length <= 24) {
        const avg = cols.reduce((a, b) => a + b, 0) / cols.length
        const tol = Math.max(2, avg * 0.04)
        if (avg >= 24 && cols.every((c) => Math.abs(c - avg) <= tol)) {
          const trackSize = Math.max(8, Math.round(avg))
          const gutter = Math.max(0, Math.round(parseFloat(cs.columnGap) || 0))
          const leftMargin = Math.max(0, Math.round(contentL - inset.left))
          const rightMargin = Math.max(0, Math.round(vw - inset.right - contentR))
          const sig = `${cols.length}:${trackSize}:${gutter}:${leftMargin}:${rightMargin}`
          const prev = bySig.get(sig)
          if (prev) {
            prev.hits++
            prev.contentW = Math.max(prev.contentW, contentW)
          } else {
            bySig.set(sig, { count: cols.length, trackSize, gutter, leftMargin, rightMargin, contentW, hits: 1 })
          }
          continue
        }
      }
    }

    const maxW = /^(\d+(?:\.\d+)?)px$/.exec(cs.maxWidth)
    if (maxW && r.height >= 200) {
      const limit = Number(maxW[1])
      const leftMargin = Math.round(contentL - inset.left)
      const rightMargin = Math.round(vw - inset.right - contentR)
      if (limit >= 360 && limit <= canvasW - 32 && leftMargin >= 16 && Math.abs(leftMargin - rightMargin) <= 6) {
        if (!bestContainer || contentW > bestContainer.contentW) bestContainer = { contentW }
      }
    }
  }

  if (bySig.size > 0) {
    const best = [...bySig.values()].sort(
      (a, b) => b.contentW - a.contentW || b.hits - a.hits || b.count - a.count,
    )[0]!
    const centered = Math.abs(best.leftMargin - best.rightMargin) <= 6
    let align: GridAlign
    let margin: number
    if (centered) {
      if (best.leftMargin >= 32) {
        align = "center"
        margin = 0
      } else {
        align = "stretch"
        margin = best.leftMargin
      }
    } else if (best.leftMargin < best.rightMargin) {
      align = "start"
      margin = best.leftMargin
    } else {
      align = "end"
      margin = best.rightMargin
    }
    return { type: "columns", count: best.count, align, trackSize: best.trackSize, margin, gutter: best.gutter }
  }

  if (bestContainer) {
    const count = 12
    const gutter = bestContainer.contentW < 640 ? 16 : 20
    const trackSize = Math.max(8, Math.round((bestContainer.contentW - (count - 1) * gutter) / count))
    return { type: "columns", count, align: "center", trackSize, margin: 0, gutter }
  }

  return undefined
}

/** Starts and manages the page layout guide overlay (mounted in DOM only while enabled). */
export function startGrid(doc: Document, options: GridOptions): GridOverlay {
  const win = doc.defaultView
  let root: HTMLElement | undefined
  let listening: "none" | "resize" | "scroll" = "none"
  let frame = 0

  const resolveTheme = () => {
    const raw = typeof options.theme === "function" ? options.theme() : options.theme
    return raw === "light" ? "light" : "dark"
  }

  // The launcher reports the visible left inset during docking and resizing so the 0 corner, both rulers, and the
  // left backdrop strip track the docked panel smoothly.
  const launcher = options.before
  let leftInset = launcher?.getAttribute("data-dock") === "left" ? launcher.getBoundingClientRect().width : 0
  let rulerRoomOwner: Element | undefined
  const onInset = (event: Event) => {
    leftInset = (event as CustomEvent<number>).detail
    if (!root) return
    root.style.setProperty("--fp-live-ruler-inset", `${leftInset}px`)
    const xCanvas = root.querySelector<HTMLCanvasElement>('.floatprompt-ruler[data-axis="x"] canvas')
    if (xCanvas) drawRuler(xCanvas, "x", root)
    for (const g of root.querySelectorAll<HTMLElement>('.floatprompt-guide[data-axis="x"]')) {
      const at = parseFloat(g.style.getPropertyValue("--fp-live-guide-at"))
      const tag = g.querySelector<HTMLElement>(".floatprompt-guide-tag")
      if (tag && Number.isFinite(at)) tag.textContent = guideLabelPx("x", at)
    }
  }
  launcher?.addEventListener("dockinset", onInset)

  const ensureRoot = (): HTMLElement => {
    if (root?.isConnected) return root
    root = doc.createElement("div")
    root.classList.add(PANEL_UI_CLASS)
    if (leftInset) root.style.setProperty("--fp-live-ruler-inset", `${leftInset}px`)
    root.setAttribute("data-floatprompt", GRID_OVERLAY)
    root.setAttribute("data-floatprompt-overlay", "")
    root.setAttribute("aria-hidden", "true")
    root.dataset.theme = resolveTheme()
    if (options.before?.parentNode) options.before.before(root)
    else doc.body.append(root)
    return root
  }

  const appendBands = (host: ParentNode, s: GridSettings) => {
    if (!win) return
    const inset = getRoomInset(doc)
    const axis = s.type === "rows" ? "row" : "col"
    const origin = axis === "row" ? inset.top : inset.left
    const span = Math.max(0, axis === "row" ? win.innerHeight - inset.top : viewportWidth(doc) - inset.left - inset.right)
    const tracks = computeGuideTracks(span, s.count, s.align, s.trackSize, s.margin, s.gutter)
    for (const track of tracks) {
      if (track.size <= 0) continue
      const band = doc.createElement("div")
      band.className = "floatprompt-gridband"
      band.dataset.axis = axis
      band.style.setProperty("--fp-live-grid-at", `${track.at + origin}px`)
      band.style.setProperty("--fp-live-grid-span", `${track.size}px`)
      host.append(band)
    }
  }

  const appendPageGrids = (host: HTMLElement) => {
    if (!win) return
    const vw = win.innerWidth
    const vh = win.innerHeight
    // Phase 1: batch all style and layout reads before mutating the DOM.
    const cells: Array<{ x: number; y: number; w: number; h: number }> = []
    for (const el of pageElements(doc.body)) {
      const cs = win.getComputedStyle(el)
      if (cs.display !== "grid" && cs.display !== "inline-grid") continue
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue
      const cols = parseTracks(cs.gridTemplateColumns)
      const rows = parseTracks(cs.gridTemplateRows)
      if (!cols.length && !rows.length) continue
      const colGap = parseFloat(cs.columnGap) || 0
      const rowGap = parseFloat(cs.rowGap) || 0
      const padLeft = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0)
      const padTop = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.borderTopWidth) || 0)
      const colStarts: GuideTrack[] = []
      let x = r.left + padLeft
      for (const w of cols) {
        colStarts.push({ at: x, size: w })
        x += w + colGap
      }
      const rowStarts: GuideTrack[] = []
      let y = r.top + padTop
      for (const h of rows) {
        rowStarts.push({ at: y, size: h })
        y += h + rowGap
      }
      const cList = colStarts.length ? colStarts : [{ at: r.left + padLeft, size: Math.max(0, r.width - padLeft - (parseFloat(cs.paddingRight) || 0)) }]
      const rList = rowStarts.length ? rowStarts : [{ at: r.top + padTop, size: Math.max(0, r.height - padTop - (parseFloat(cs.paddingBottom) || 0)) }]
      for (const row of rList) {
        for (const col of cList) {
          if (col.size <= 0 || row.size <= 0) continue
          cells.push({ x: col.at, y: row.at, w: col.size, h: row.size })
        }
      }
    }
    if (!cells.length) return
    // Phase 2: batch all DOM writes in one fragment append.
    const frag = doc.createDocumentFragment()
    for (const c of cells) {
      const cell = doc.createElement("div")
      cell.className = "floatprompt-gridcell"
      cell.style.setProperty("--fp-live-grid-x", `${c.x}px`)
      cell.style.setProperty("--fp-live-grid-y", `${c.y}px`)
      cell.style.setProperty("--fp-live-grid-w", `${c.w}px`)
      cell.style.setProperty("--fp-live-grid-h", `${c.h}px`)
      frag.append(cell)
    }
    host.append(frag)
  }

  let stopDrag: (() => void) | undefined

  const drawRuler = (canvas: HTMLCanvasElement, axis: "x" | "y", host: HTMLElement) => {
    if (!win) return
    const span = Math.max(0, (axis === "x" ? viewportWidth(doc) - leftInset : win.innerHeight) - RULER_SIZE)
    const w = axis === "x" ? span : RULER_SIZE
    const h = axis === "x" ? RULER_SIZE : span
    if (w <= 0 || h <= 0) return
    const dpr = Math.max(1, win.devicePixelRatio || 1)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const cs = win.getComputedStyle(host)
    const tickColor = cs.getPropertyValue("--fp-line").trim() || "#888888"
    const labelColor = cs.getPropertyValue("--fp-secondary").trim() || "#888888"
    const fontFamily = cs.getPropertyValue("--fp-font-family").trim() || "system-ui, sans-serif"
    ctx.strokeStyle = tickColor
    ctx.fillStyle = labelColor
    ctx.lineWidth = 1
    ctx.font = `500 9px ${fontFamily}`
    ctx.textBaseline = "top"
    // Page content begins at (leftInset + RULER_SIZE, RULER_SIZE), so canvas pos 0 is page 0.
    ctx.beginPath()
    for (let px = 100; px <= span; px += 100) {
      const pos = px + 0.5
      const len = 11
      if (axis === "x") {
        ctx.moveTo(pos, RULER_SIZE - len)
        ctx.lineTo(pos, RULER_SIZE)
      } else {
        ctx.moveTo(RULER_SIZE - len, pos)
        ctx.lineTo(RULER_SIZE, pos)
      }
    }
    ctx.stroke()
    for (let px = 100; px <= span; px += 100) {
      const pos = px
      if (axis === "x") {
        ctx.fillText(String(px), pos + 3, 2)
      } else {
        ctx.save()
        ctx.translate(2, pos + 3)
        ctx.rotate(Math.PI / 2)
        ctx.fillText(String(px), 0, -9)
        ctx.restore()
      }
    }
  }

  const guideLabelPx = (axis: "x" | "y", at: number): string => {
    const s = options.settings()
    const origin = s.rulers ? (axis === "x" ? leftInset + RULER_SIZE : RULER_SIZE) : 0
    return fmtGuidePx(Math.max(0, at - origin))
  }

  const makeGuideEl = (axis: "x" | "y", at: number, index: number | null): HTMLElement => {
    const el = doc.createElement("div")
    el.className = "floatprompt-guide"
    el.dataset.axis = axis
    el.style.setProperty("--fp-live-guide-at", `${at}px`)
    const line = doc.createElement("span")
    line.className = "floatprompt-guide-line"
    const tag = doc.createElement("span")
    tag.className = "floatprompt-guide-tag"
    tag.textContent = guideLabelPx(axis, at)
    el.append(line, tag)
    if (index !== null) {
      el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        startGuideDrag(axis, index, el, tag, e)
      })
      el.addEventListener("dblclick", (e) => {
        e.preventDefault()
        e.stopPropagation()
        const s = options.settings()
        const next = s.guides.filter((_, i) => i !== index)
        options.onGuidesChange?.(next)
        refresh()
      })
    }
    return el
  }

  const startGuideDrag = (
    axis: "x" | "y",
    existingIndex: number | null,
    guideEl: HTMLElement,
    tagEl: HTMLElement,
    startEvent: PointerEvent,
  ) => {
    if (!win || !root) return
    stopDrag?.()
    const host = root
    const hostRect = host.getBoundingClientRect()
    const snapTargets = collectGuideSnapTargets(doc, host, axis, hostRect)
    const coordOf = (ev: PointerEvent): { at: number; snapped: boolean } => {
      const raw = axis === "x" ? ev.clientX - hostRect.left : ev.clientY - hostRect.top
      if (ev.shiftKey) return { at: Math.round(Math.round(raw) / 8) * 8, snapped: false }
      if (ev.altKey) return { at: Math.round(raw), snapped: false }
      return snapGuidePosition(raw, snapTargets)
    }
    const existingAt = existingIndex !== null ? parseFloat(guideEl.style.getPropertyValue("--fp-live-guide-at")) : Number.NaN
    const initial = existingIndex !== null && Number.isFinite(existingAt) ? { at: snapPx(existingAt), snapped: false } : coordOf(startEvent)
    let at = initial.at
    const startAt = at
    let moved = false
    const syncPos = (next: { at: number; snapped: boolean }) => {
      if (next.at !== startAt) moved = true
      at = next.at
      guideEl.style.setProperty("--fp-live-guide-at", `${at}px`)
      if (next.snapped) guideEl.dataset.snapped = "true"
      else delete guideEl.dataset.snapped
      tagEl.textContent = guideLabelPx(axis, at)
    }
    guideEl.setAttribute("data-active", "")
    doc.documentElement.setAttribute("data-floatprompt-guiding", axis)
    syncPos(initial)

    const finish = (cancel: boolean) => {
      cleanup()
      const s = options.settings()
      const maxSpan = axis === "x" ? hostRect.width : hostRect.height
      // Dropping back onto the vertical ruler removes a guide even when the
      // ruler sits beside an overlay panel and X is measured from the page.
      const minKeep = s.rulers ? RULER_SIZE + (axis === "x" ? leftInset : 0) : 4
      const drop = cancel || at < minKeep || at > maxSpan - 4
      if (existingIndex === null) {
        if (drop) {
          guideEl.remove()
        } else {
          options.onGuidesChange?.([...s.guides, { axis, at }])
          refresh()
        }
      } else if (!moved && !cancel) {
        return
      } else if (drop) {
        options.onGuidesChange?.(s.guides.filter((_, i) => i !== existingIndex))
        refresh()
      } else {
        options.onGuidesChange?.(s.guides.map((g, i) => (i === existingIndex ? { axis, at } : g)))
        refresh()
      }
    }
    let cancelDrag: (() => void) | undefined
    const cleanup = () => {
      const stop = cancelDrag
      cancelDrag = undefined
      stop?.()
      doc.documentElement.removeAttribute("data-floatprompt-guiding")
      guideEl.removeAttribute("data-active")
      delete guideEl.dataset.snapped
      if (stopDrag === cleanup) stopDrag = undefined
    }
    stopDrag = cleanup
    cancelDrag = bindDrag(guideEl, startEvent, {
      threshold: 0,
      cancelOnEscape: true,
      onMove: ({ event }) => syncPos(coordOf(event)),
      onEnd: (_ev, canceled) => {
        cancelDrag = undefined
        finish(canceled)
      },
    })
  }

  const appendGuides = (host: HTMLElement, s: GridSettings): HTMLElement => {
    const layer = doc.createElement("div")
    layer.className = "floatprompt-guides"
    if (!s.guidesHidden) {
      const originX = s.guides.some((g) => g.ref === "content") ? contentOriginX(doc) : null
      s.guides.forEach((g, i) => layer.append(makeGuideEl(g.axis, guideRenderAt(g, originX), i)))
    }
    host.append(layer)
    return layer
  }

  const appendRulers = (host: HTMLElement, guidesLayer: HTMLElement) => {
    const layer = doc.createElement("div")
    layer.className = "floatprompt-rulers"
    const corner = doc.createElement("div")
    corner.className = "floatprompt-ruler-corner"
    corner.textContent = "0"
    layer.append(corner)
    for (const axis of ["x", "y"] as const) {
      const bar = doc.createElement("div")
      bar.className = "floatprompt-ruler"
      bar.dataset.axis = axis
      const canvas = doc.createElement("canvas")
      bar.append(canvas)
      drawRuler(canvas, axis, host)
      const guideAxis: "x" | "y" = axis === "x" ? "y" : "x"
      bar.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        const draft = makeGuideEl(guideAxis, RULER_SIZE, null)
        const tag = draft.querySelector<HTMLElement>(".floatprompt-guide-tag")!
        guidesLayer.append(draft)
        startGuideDrag(guideAxis, null, draft, tag, e)
      })
      layer.append(bar)
    }
    host.append(layer)
  }

  const XRAY_SKIP_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "BR", "WBR", "HEAD", "TITLE"])
  const XRAY_MEDIA_TAGS = new Set(["IMG", "VIDEO", "CANVAS", "PICTURE"])
  let htmlHadStyleBeforeXray: boolean | undefined

  const clearXray = () => {
    const html = doc.documentElement
    html.removeAttribute("data-floatprompt-xray")
    html.style.removeProperty("--fp-live-xray-color")
    html.style.removeProperty("--fp-live-xray-line")
    if (htmlHadStyleBeforeXray === false) {
      const raw = html.getAttribute("style")
      if (raw !== null && raw.trim() === "" && !html.style.cssText) html.removeAttribute("style")
    }
    htmlHadStyleBeforeXray = undefined
    for (const el of doc.querySelectorAll("[data-floatprompt-xray-media]")) {
      el.removeAttribute("data-floatprompt-xray-media")
    }
    for (const el of doc.querySelectorAll("[data-floatprompt-xray-text]")) {
      el.removeAttribute("data-floatprompt-xray-text")
    }
  }

  const syncXray = (host: HTMLElement, s: GridSettings) => {
    if (!s.xray) {
      clearXray()
      return
    }
    const csHost = win?.getComputedStyle(host)
    const fallbackColor = s.color === "blue" ? "#3b82f6" : s.color === "custom" ? s.customColor : "#ff24bd"
    const resolved = csHost?.getPropertyValue("--fp-grid-ink").trim() || fallbackColor
    const html = doc.documentElement
    const mediaEls: Element[] = []
    const displayEls: Element[] = []
    const titleEls: Element[] = []
    if (!html.hasAttribute("data-floatprompt-xray")) {
      if (htmlHadStyleBeforeXray === undefined) htmlHadStyleBeforeXray = html.hasAttribute("style")
      if (win && doc.body) {
        // Phase 1: batch all style and layout reads before mutating attributes.
        // Tag media/background-image elements for Wireframe X and large text (>= 24px) by computed font-size
        // so hollow outlines follow visual hierarchy regardless of HTML tag (and include inline children like span/a).
        for (const el of doc.body.querySelectorAll("*")) {
          if (XRAY_SKIP_TAGS.has(el.tagName) || isOwn(el) || el.closest("svg")) continue
          if (XRAY_MEDIA_TAGS.has(el.tagName)) {
            mediaEls.push(el)
            continue
          }
          const cs = win.getComputedStyle(el)
          if (cs.backgroundImage && cs.backgroundImage !== "none") {
            const r = el.getBoundingClientRect()
            if (r.width >= 8 && r.height >= 8) mediaEls.push(el)
          }
          const fs = parseFloat(cs.fontSize)
          if (fs >= 32) displayEls.push(el)
          else if (fs >= 24) titleEls.push(el)
        }
      }
    }
    // Phase 2: apply all DOM attribute and style writes together.
    for (const el of mediaEls) el.setAttribute("data-floatprompt-xray-media", "")
    for (const el of displayEls) el.setAttribute("data-floatprompt-xray-text", "display")
    for (const el of titleEls) el.setAttribute("data-floatprompt-xray-text", "title")
    html.style.setProperty("--fp-live-xray-color", resolved)
    html.style.setProperty("--fp-live-xray-line", "1px")
    html.setAttribute("data-floatprompt-xray", "")
  }

  const appendXrayBoxes = (host: HTMLElement) => {
    if (!win || !doc.body) return
    const vw = viewportWidth(doc)
    // Phase 1: batch all geometry and computed-style reads before creating/appending nodes.
    const boxes: Array<{ x: number; y: number; w: number; h: number }> = []
    for (const el of doc.body.querySelectorAll("*")) {
      if (XRAY_SKIP_TAGS.has(el.tagName) || isOwn(el) || el.closest("svg")) continue
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) continue
      if (r.bottom < 0 || r.top > win.innerHeight || r.right < 0 || r.left > vw) continue
      const cs = win.getComputedStyle(el)
      const hasRadius =
        (parseFloat(cs.borderTopLeftRadius) || 0) > 0.5 ||
        (parseFloat(cs.borderTopRightRadius) || 0) > 0.5 ||
        (parseFloat(cs.borderBottomRightRadius) || 0) > 0.5 ||
        (parseFloat(cs.borderBottomLeftRadius) || 0) > 0.5
      if (!hasRadius) continue
      boxes.push({
        x: Math.round(r.left),
        y: Math.round(r.top),
        w: Math.round(r.width),
        h: Math.round(r.height),
      })
    }
    if (!boxes.length) return
    // Phase 2: write DOM nodes into a detached layer, then append once.
    const layer = doc.createElement("div")
    layer.className = "floatprompt-xray-boxes"
    for (const b of boxes) {
      const box = doc.createElement("div")
      box.className = "floatprompt-xray-box"
      box.style.setProperty("--fp-live-xray-x", `${b.x}px`)
      box.style.setProperty("--fp-live-xray-y", `${b.y}px`)
      box.style.setProperty("--fp-live-xray-w", `${b.w}px`)
      box.style.setProperty("--fp-live-xray-h", `${b.h}px`)
      layer.append(box)
    }
    host.append(layer)
  }

  const updateBands = (host: HTMLElement, s: GridSettings) => {
    for (const old of host.querySelectorAll(".floatprompt-gridband")) old.remove()
    if (!s.gridHidden && s.on && (s.type === "columns" || s.type === "rows")) {
      const frag = doc.createDocumentFragment()
      appendBands(frag, s)
      host.prepend(frag)
    }
  }

  const renderLayers = (host: HTMLElement, s: GridSettings) => {
    stopDrag?.()
    host.replaceChildren()
    if (!s.gridHidden) {
      if (s.on && (s.type === "columns" || s.type === "rows")) appendBands(host, s)
      if (s.pageGrids) appendPageGrids(host)
    }
    if (s.xray) appendXrayBoxes(host)
    const guidesLayer = appendGuides(host, s)
    if (s.rulers) appendRulers(host, guidesLayer)
  }

  let areaDirty = false
  const viewportKey = () => (win ? `${viewportWidth(doc)}x${win.innerHeight}` : "")
  const insetKey = () => {
    const inset = getRoomInset(doc)
    return `${inset.top},${inset.left},${inset.right}`
  }
  let drawnViewport = viewportKey()
  let drawnInset = insetKey()
  const scheduleRedraw = (areaChanged = false) => {
    if (areaChanged) areaDirty = true
    if (!win || frame) return
    frame = win.requestAnimationFrame(() => {
      frame = 0
      const checkArea = areaDirty
      areaDirty = false
      if (checkArea) options.onAreaChange?.()
      const s = options.settings()
      if ((!s.on && !s.pageGrids) || !root?.isConnected) return
      const vp = viewportKey()
      const ins = insetKey()
      const vpChanged = vp !== drawnViewport
      const insChanged = ins !== drawnInset
      const followsPage = s.pageGrids || s.xray || s.guides.some((g) => g.ref === "content")
      if (checkArea && !vpChanged && !insChanged && !followsPage) return
      drawnViewport = vp
      drawnInset = ins
      // When only the docked/ruler room inset changed (not the window size), update column/row bands in place
      // unless page-following layers (Page grids, X-Ray, content-relative guides) also need a full redraw.
      if (checkArea && !vpChanged && insChanged && !followsPage) {
        if (!s.gridHidden && s.on && (s.type === "columns" || s.type === "rows")) updateBands(root, s)
        return
      }
      renderLayers(root, s)
    })
  }
  const onResize = () => scheduleRedraw(true)
  const onScroll = () => scheduleRedraw(false)

  let layoutObserver: MutationObserver | undefined
  const watchLayout = (on: boolean) => {
    if (!on) {
      layoutObserver?.disconnect()
      layoutObserver = undefined
      return
    }
    if (layoutObserver || typeof MutationObserver === "undefined" || !root) return
    layoutObserver = new MutationObserver(() => scheduleRedraw(false))
    layoutObserver.observe(root, { attributes: true, attributeFilter: ["data-theme"] })
  }

  const setListening = (mode: "none" | "resize" | "scroll") => {
    if (mode === listening || !win) return
    if (listening === "scroll") {
      win.removeEventListener("scroll", onScroll, true)
      win.removeEventListener("resize", onResize)
    } else if (listening === "resize") {
      win.removeEventListener("resize", onResize)
    }
    if (frame) {
      win.cancelAnimationFrame(frame)
      frame = 0
      areaDirty = false
    }
    listening = mode
    if (mode === "scroll") {
      win.addEventListener("scroll", onScroll, { capture: true, passive: true })
      win.addEventListener("resize", onResize, { passive: true })
    } else if (mode === "resize") {
      win.addEventListener("resize", onResize, { passive: true })
    }
    watchLayout(mode !== "none")
  }

  const refresh = (refreshOpts?: { bandsOnly?: boolean }) => {
    const s = options.settings()
    if (!s.on && !s.pageGrids) {
      stopDrag?.()
      setListening("none")
      clearXray()
      if (rulerRoomOwner) {
        clearRulerRoom(rulerRoomOwner)
        rulerRoomOwner = undefined
      }
      root?.remove()
      root = undefined
      return
    }
    const wasConnected = Boolean(root?.isConnected)
    const host = ensureRoot()
    if (s.rulers) {
      rulerRoomOwner = host
      makeRulerRoom(host, RULER_SIZE, RULER_SIZE)
    } else if (rulerRoomOwner) {
      clearRulerRoom(rulerRoomOwner)
      rulerRoomOwner = undefined
    }
    if (refreshOpts?.bandsOnly && wasConnected) {
      if (s.on && s.type === "grid") host.style.setProperty("--fp-live-grid-size", `${s.size}px`)
      else host.style.removeProperty("--fp-live-grid-size")
      drawnViewport = viewportKey()
      drawnInset = insetKey()
      updateBands(host, s)
      return
    }
    host.hidden = false
    host.dataset.theme = resolveTheme()
    host.dataset.gridMode = s.gridHidden ? "hidden" : s.on ? s.type : "page"
    host.dataset.gridColor = s.color
    const colorValue = s.color === "blue" ? "var(--fp-pick)" : s.color === "custom" ? s.customColor : "var(--fp-grip)"
    host.style.setProperty("--fp-live-grid-color", colorValue)
    if (s.on && s.type === "grid") host.style.setProperty("--fp-live-grid-size", `${s.size}px`)
    else host.style.removeProperty("--fp-live-grid-size")
    syncXray(host, s)
    drawnViewport = viewportKey()
    drawnInset = insetKey()
    renderLayers(host, s)
    const needsResize = s.rulers || (s.guides.length > 0 && !s.guidesHidden) || (s.on && (s.type === "columns" || s.type === "rows"))
    setListening(s.pageGrids || s.xray ? "scroll" : needsResize ? "resize" : "none")
  }

  refresh()

  return {
    refresh,
    destroy: () => {
      launcher?.removeEventListener("dockinset", onInset)
      stopDrag?.()
      setListening("none")
      clearXray()
      if (rulerRoomOwner) {
        clearRulerRoom(rulerRoomOwner)
        rulerRoomOwner = undefined
      }
      root?.remove()
      root = undefined
    },
  }
}
