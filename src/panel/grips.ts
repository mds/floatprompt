// On-page spacing grips for padding, margin, and flex/grid gaps. With Target on, hovering an element shows its padding
// and margin as interactive bands; a band displays its value on hover, and dragging adjusts that side. Zero-pixel
// padding sides still render so spacing can be dragged onto an element with none, while horizontal margins wider than
// 120px are treated as centering rather than spacing. Cmd-Z and Shift-Cmd-Z undo and redo drags.
//
// Drag direction is measured rather than hardcoded so dragging in the direction the band grows always increases the
// value (more bottom padding moves an auto-height element's bottom edge down, but a fixed-height card's inner edge up).
// On hover each band is probed a few pixels larger for one unrendered layout pass and restored; whichever edge moved
// most sets the positive drag direction for the entire drag (1px pointer = 1px value). One direction is kept for the
// whole drag so centered bands never invert direction when crossing zero. Uses plain two-way resize cursors.
//
// A band's value is the panel's own: dragging a band on an element picks it first, so the change is a value of its
// panel, counted, copied, reset and set as default like any other. A drag moves by Increments' step while it's locked,
// by the pixel while it isn't.
// The drag is UI SDK's bindDrag, Escape putting the side back.
//
// The bands and the outline are decoration: aria-hidden and marked data-floatprompt-overlay, as FloatPrompt marks its own
// overlays. The panel's own sliders are the keyboard's way to the same values.

import { PANEL_UI_CLASS } from "./gate.ts"
import { lockedStep, onIncrement, type IncrementSettings } from "./increments.ts"
import { bindDrag, dragThreshold } from "@ui-sdk/core"
import { applyOverlayTargeting, cover, isOwn, overlay, pickedFrom } from "./pick.ts"
import type { TargetingSettings } from "./settings.ts"

export const GRIPS_ROOT = "grips"
export const GRIPS_OUTLINE = "grips-outline"

const SIDES = ["top", "right", "bottom", "left"] as const
type Side = (typeof SIDES)[number]
type Kind = "padding" | "margin" | "gap"
/** The way a band's drag adds: the way its edge that moves most goes as its value grows. */
type Grow = "left" | "right" | "up" | "down"

/** A band thinner than this shows its value beside it, readable (docs-grip.js). */
const THIN = 18
/** The least a band is drawn, so a 1px side can still be grabbed. */
const LEAST = 5
/** A sideways margin wider than this is centering, not spacing, and gets no band. */
const CENTERING = 120
/** How far a band's value is tried larger to see which way it moves. */
const TRY = 8
/** The least an edge moves per pixel of value for the drag to follow it; less (or none) and the drag moves 1:1. */
const LEAST_RATE = 0.25

export interface GripsOptions {
  /** Draw before this element, so FloatPrompt's launcher stays above the bands. */
  before?: Element
  theme?: string
  /** How a drag moves: Increments, read at each drag. By the pixel when there's none, or it's unlocked. */
  increments?: () => IncrementSettings | undefined
  /** Live targeting settings (grips, padding, margin, tag, outline). */
  targeting?: () => TargetingSettings | undefined
  /** Draw the element's own dashed outline and tag. Off when picking already draws them. */
  outline?: boolean
  /** The element the panel is for now. */
  selected: () => Element | undefined
  /** Make the panel this element's before its band moves (a pick). */
  grab: (element: Element) => void
  /** Whether the panel has this value for the element it's for now. */
  has: (id: string) => boolean
  /** A drag's step: the value moves the page, not yet committed. */
  preview: (id: string, value: number) => void
  /** A drag's end: the value is committed, as a person's. */
  commit: (id: string, value: number) => void
  /** A press on a band that never became a drag forwards as a click on the element underneath. */
  click?: (element: Element) => void
  /**
   * The value id(s) a side moves with while linked (`["padding"]` in All mode, `["padding-left", "padding-right"]` in
   * X/Y mode), or undefined when it moves alone in Each side mode.
   */
  linked?: (id: string) => string | string[] | undefined
}

/** The grips running on a page: stop them, light bands, or refresh after targeting settings change. */
export interface Grips {
  (): void
  /** Highlights the specified spacing bands on the active element as striped previews (or clears them when empty). */
  light: (ids: string[]) => void
  /** Redraws visible bands and outline immediately after Targeting settings change. */
  refresh: () => void
}

/** One band: where it's drawn, its CSS property and value. */
interface Band {
  id: string
  kind: Kind
  across: boolean
  x: number
  y: number
  w: number
  h: number
  value: number
}

/** How a band moves as its value grows: the way its moving edge goes. */
interface Motion {
  grow: Grow
}

/** Cross-realm safe check for a DOM Element (works across iframes). */
function isElement(node: unknown, win?: Window | null): node is Element {
  if (!node || typeof node !== "object") return false
  const El = (win as (Window & typeof globalThis) | null | undefined)?.Element ?? (typeof Element !== "undefined" ? Element : undefined)
  if (El && node instanceof El) return true
  return (node as Node).nodeType === 1
}

/** The element a hover over the page means: never FloatPrompt's own, never an inline run of words (docs-grip.js). */
function elementAt(target: EventTarget | null, win?: Window | null): Element | undefined {
  if (!isElement(target, win) || isOwn(target)) return undefined
  let el: Element | null = pickedFrom(target)
  const view = el.ownerDocument.defaultView
  while (el && el !== el.ownerDocument.body && view?.getComputedStyle(el).display === "inline") el = el.parentElement
  return !el || el === el.ownerDocument.body || el === el.ownerDocument.documentElement ? undefined : el
}

/** Every band an element has, from its layout now. `keep` holds active band ids so centering suppression never hides them. */
function bandsOf(el: Element, keep?: ReadonlySet<string>): Band[] {
  const win = el.ownerDocument.defaultView
  const cs = win?.getComputedStyle(el)
  if (!cs) return []
  const r = el.getBoundingClientRect()
  const out: Band[] = []
  const border = (side: Side) => parseFloat(cs.getPropertyValue(`border-${side}-width`)) || 0
  const marginVal = (side: Side) => Math.round(parseFloat(cs.getPropertyValue(`margin-${side}`)) || 0)
  const mLeft = marginVal("left")
  const mRight = marginVal("right")
  const inline = (el as HTMLElement).style
  // True horizontal centering (`margin-inline: auto`): both left and right exceed CENTERING and match within 2px,
  // with neither side actively dragged/lit or overridden inline. A single wide side margin (e.g. dragging
  // margin-right past 120px) is intentional spacing and keeps its band.
  const centeredInline =
    mLeft > CENTERING &&
    mRight > CENTERING &&
    Math.abs(mLeft - mRight) <= 2 &&
    !keep?.has("margin-left") &&
    !keep?.has("margin-right") &&
    !inline?.marginLeft &&
    !inline?.marginRight
  const isCentered = (side: Side) => centeredInline && (side === "left" || side === "right")
  // An element with no non-centering margin at all gets no margin bands: the panel offers Margin only when it has
  // some (declareFrom), so a margin grip at 0 would change nothing. Padding at 0 still shows.
  const hasMargin =
    SIDES.some((side) => !isCentered(side) && marginVal(side) !== 0) ||
    SIDES.some((side) => keep?.has(`margin-${side}`))
  // Each margin side extends to form a full bounding box overlapping at the corners, matching padding bands.
  const drawn = (side: Side) => (isCentered(side) ? 0 : Math.max(marginVal(side), LEAST))
  const outer = { top: drawn("top"), right: drawn("right"), bottom: drawn("bottom"), left: drawn("left") }
  for (const kind of ["margin", "padding"] as const) {
    if (kind === "margin" && !hasMargin) continue
    for (const side of SIDES) {
      const id = `${kind}-${side}`
      const value = Math.round(parseFloat(cs.getPropertyValue(id)) || 0)
      const across = side === "left" || side === "right"
      // Symmetric sideways margins past 120px center the element: not spacing.
      if (kind === "margin" && isCentered(side)) continue
      const t = Math.max(value, LEAST)
      let x = r.left
      let y = r.top
      let w = r.width
      let h = r.height
      if (kind === "padding") {
        if (side === "top") (y = r.top + border("top")), (h = t)
        else if (side === "bottom") (y = r.bottom - border("bottom") - t), (h = t)
        else if (side === "left") (x = r.left + border("left")), (w = t)
        else (x = r.right - border("right") - t), (w = t)
      } else {
        if (side === "top") (y = r.top - t), (h = t), (x = r.left - outer.left), (w = r.width + outer.left + outer.right)
        else if (side === "bottom") (y = r.bottom), (h = t), (x = r.left - outer.left), (w = r.width + outer.left + outer.right)
        else if (side === "left") (x = r.left - t), (w = t), (y = r.top - outer.top), (h = r.height + outer.top + outer.bottom)
        else (x = r.right), (w = t), (y = r.top - outer.top), (h = r.height + outer.top + outer.bottom)
      }
      out.push({ id, kind, across, x, y, w, h, value })
    }
  }
  // A flex or grid container's gap: a band in the space between each two children side by side (column-gap), and
  // between each two rows (row-gap), as the site's home Tune drew its gaps.
  if (/(?:^|-)(?:flex|grid)$/.test(cs.display)) {
    const gapOf = (p: string) => Math.round(parseFloat(cs.getPropertyValue(p)) || 0)
    const row = gapOf("row-gap")
    const column = gapOf("column-gap")
    const kids = [...el.children]
      .filter((c) => {
        const s = win?.getComputedStyle(c)
        return s && s.display !== "none" && s.position !== "absolute" && s.position !== "fixed"
      })
      .map((c) => c.getBoundingClientRect())
      .filter((b) => b.width || b.height)
    const rows = new Set<number>()
    for (let k = 1; k < kids.length; k++) {
      const a = kids[k - 1] as DOMRect
      const b = kids[k] as DOMRect
      if (b.left >= a.right - 0.5 && b.top < a.bottom && a.top < b.bottom) {
        const top = Math.min(a.top, b.top)
        out.push({ id: "column-gap", kind: "gap", across: true, x: a.right, y: top, w: Math.max(b.left - a.right, LEAST), h: Math.max(a.bottom, b.bottom) - top, value: column })
      } else if (a.left >= b.right - 0.5 && a.top < b.bottom && b.top < a.bottom) {
        const top = Math.min(a.top, b.top)
        out.push({ id: "column-gap", kind: "gap", across: true, x: b.right, y: top, w: Math.max(a.left - b.right, LEAST), h: Math.max(a.bottom, b.bottom) - top, value: column })
      } else if (b.top >= a.bottom - 0.5 && !rows.has(Math.round(a.bottom))) {
        rows.add(Math.round(a.bottom))
        out.push({ id: "row-gap", kind: "gap", across: false, x: r.left + border("left"), y: a.bottom, w: r.width - border("left") - border("right"), h: Math.max(b.top - a.bottom, LEAST), value: row })
      }
    }
  }
  return out
}

/** A band's two edges along its axis: its start (top or left) and its end. */
const edges = (b: Band): [number, number] => (b.across ? [b.x, b.x + b.w] : [b.y, b.y + b.h])

/**
 * How a band moves as its value grows: tries it TRY pixels larger for one layout, never painted, and puts it back. The
 * edge that moved most gives the way. Both edges moving apart alike (a centered element), the band's own side's way: a
 * bottom band down, a top one up. With none moving, the band's own side's way too.
 */
function motionOf(el: Element, band: Band): Motion {
  const style = (el as HTMLElement).style
  if (!style) return fallback(band)
  const before = edges(band)
  // Save and restore the raw `style` attribute so probing a longhand (`padding-top`) never destroys an inline
  // `var(...)` shorthand (`padding: var(--card-pad)`) whose longhand getPropertyValue() returns "".
  const prevStyleAttr = el.getAttribute("style")
  let after: Band | undefined
  try {
    style.setProperty(band.id, `${band.value + TRY}px`, "important")
    after = bandsOf(el, new Set([band.id])).find((b) => b.id === band.id && Math.abs(edges(b)[0] - before[0]) + Math.abs(edges(b)[1] - before[1]) < 4 * TRY + 2 * band.w + 2 * band.h)
  } finally {
    if (prevStyleAttr === null) {
      // Flush Chrome's lazy inline-style attribute sync before removing the attribute.
      void el.getAttribute("style")
      el.removeAttribute("style")
    } else {
      el.setAttribute("style", prevStyleAttr)
    }
  }
  if (!after) return fallback(band)
  const [a0, a1] = edges(after)
  const start = a0 - before[0]
  const end = a1 - before[1]
  if (start < 0 && end > 0 && Math.min(-start, end) >= 0.3 * Math.max(-start, end)) return fallback(band)
  const moved = Math.abs(end) >= Math.abs(start) ? end : start
  if (Math.abs(moved) / TRY < LEAST_RATE) return fallback(band)
  return { grow: band.across ? (moved > 0 ? "right" : "left") : moved > 0 ? "down" : "up" }
}

/**
 * The band's own side's way, for a value the layout doesn't show or one growing both ways alike: a bottom or right band
 * grows down or right, a top or left one up or left; a gap, down or right.
 */
const fallback = (band: Band): Motion => {
  const side = band.id.split("-").at(-1)
  if (side === "top") return { grow: "up" }
  if (side === "left") return { grow: "left" }
  return { grow: band.across ? "right" : "down" }
}

/** Turns the grips on for a page. Returns the way to turn them off. */
export function startGrips(doc: Document, options: GripsOptions): Grips {
  const win = doc.defaultView
  const root = doc.createElement("div")
  root.classList.add(PANEL_UI_CLASS)
  root.setAttribute("data-floatprompt", GRIPS_ROOT)
  root.setAttribute("data-floatprompt-overlay", "")
  root.setAttribute("aria-hidden", "true")
  root.dataset.theme = options.theme === "light" ? "light" : "dark"
  if (options.before?.parentNode) options.before.before(root)
  else (doc.documentElement ?? doc.body).append(root)
  const outline = overlay(doc, GRIPS_OUTLINE, options)

  let over: Element | undefined
  let dragging: { id: string; ids: string[]; grow: Grow } | undefined
  /** Ends the drag going now, its value back where it started, or undefined with none. */
  let endDrag: (() => void) | undefined
  /** Bands lit from the panel, on the element it's for. */
  let lit: string[] = []
  /** How each band of an element moves, measured once per element and cached until remeasured. */
  const motionCache = new WeakMap<Element, Map<string, Motion>>()
  let motions = new Map<string, Motion>()
  let shownBands = new Map<string, Band>()
  let measured: Element | undefined
  let lastTarget: EventTarget | null = null
  let followFrame = 0
  let idleTimer = 0
  let idleHidden = false
  let lastX = Number.NaN
  let lastY = Number.NaN
  const IDLE_MS = 1200
  const clearIdle = () => {
    if (!idleTimer) return
    win?.clearTimeout(idleTimer)
    idleTimer = 0
  }
  const bumpIdle = () => {
    clearIdle()
    if (!win) return
    idleTimer = win.setTimeout(() => {
      idleTimer = 0
      if (dragging || lit.length) return
      idleHidden = true
      lastTarget = null
      show(undefined)
    }, IDLE_MS)
  }

  /** Draws the bands for an element, or clears them. */
  const show = (el: Element | undefined) => {
    over = el
    // The band being dragged keeps its element, so the drag holds on to it.
    const held = dragging ? root.querySelector<HTMLElement>(`[data-id="${dragging.id}"]`) : null
    root.replaceChildren()
    shownBands.clear()
    if (!el || !el.isConnected) {
      lastTarget = null
      outline.hidden = true
      return
    }
    const targeting = options.targeting?.()
    if (options.outline !== false) {
      applyOverlayTargeting(outline, targeting)
      cover(outline, el)
    }
    const anyGrip = targeting?.padding !== false || targeting?.margin !== false
    if (!anyGrip && !lit.length) return
    const keep = dragging?.ids.length || lit.length ? new Set([...(dragging?.ids ?? []), ...lit]) : undefined
    const bands = bandsOf(el, keep).filter((b) => {
      if (lit.includes(b.id)) return true
      if (b.kind === "padding" && targeting?.padding === false) return false
      if (b.kind === "margin" && targeting?.margin === false) return false
      if (!anyGrip) return false
      return true
    })
    if (measured !== el) {
      measured = el
      motions = motionCache.get(el) ?? new Map()
      motionCache.set(el, motions)
    }
    for (const b of bands) {
      shownBands.set(b.id, b)
      let motion = motions.get(b.id)
      if (!motion) {
        motion = motionOf(el, b)
        motions.set(b.id, motion)
      }
      const band = held && held.dataset.id === b.id ? held : doc.createElement("div")
      band.replaceChildren()
      band.className = "floatprompt-grip"
      band.dataset.id = b.id
      band.dataset.axis = b.across ? "x" : "y"
      band.dataset.kind = b.kind
      band.dataset.grow = dragging?.id === b.id ? dragging.grow : motion.grow
      band.toggleAttribute("data-thin", (b.across ? b.w : b.h) < THIN)
      band.toggleAttribute("data-active", Boolean(dragging?.ids.includes(b.id)) || (!dragging && el === options.selected() && lit.includes(b.id)))
      band.style.setProperty("--fp-live-grip-x", `${b.x}px`)
      band.style.setProperty("--fp-live-grip-y", `${b.y}px`)
      band.style.setProperty("--fp-live-grip-w", `${b.w}px`)
      band.style.setProperty("--fp-live-grip-h", `${b.h}px`)
      // The little grip at the band's middle, showing where to grab it; its value takes its place under the pointer.
      const mark = doc.createElement("i")
      mark.className = "floatprompt-gripmark"
      band.append(mark)
      const words = doc.createElement("b")
      words.className = "floatprompt-gripvalue"
      words.textContent = String(b.value)
      band.append(words)
      root.append(band)
    }
  }
  /** After a value changes, its element's bands are measured again. */
  const remeasure = () => {
    if (measured) motionCache.delete(measured)
    measured = undefined
    motions = new Map()
  }

  const move = (e: Event) => {
    if (dragging) {
      clearIdle()
      idleHidden = false
      return
    }
    const pe = e as PointerEvent
    const hasCoords = typeof pe.clientX === "number" && typeof pe.clientY === "number"
    const movedEnough = !hasCoords || !Number.isFinite(lastX) || Math.hypot(pe.clientX - lastX, pe.clientY - lastY) >= 2
    if (idleHidden) {
      if (!movedEnough) return
      idleHidden = false
    }
    const target = pe.target
    if (isElement(target, win) && target.closest(`[data-floatprompt="${GRIPS_ROOT}"]`)) {
      if (movedEnough) {
        if (hasCoords) (lastX = pe.clientX), (lastY = pe.clientY)
        bumpIdle()
      }
      return
    }
    const el = elementAt(target, win)
    // Over the panel with bands lit from it, they stay.
    if (!el) {
      clearIdle()
      idleHidden = false
      lastTarget = target
      if (lit.length) return
      if (over !== undefined) show(undefined)
      return
    }
    if (target === lastTarget && el === over) {
      if (movedEnough) {
        if (hasCoords) (lastX = pe.clientX), (lastY = pe.clientY)
        bumpIdle()
      }
      return
    }
    if (hasCoords) (lastX = pe.clientX), (lastY = pe.clientY)
    lastTarget = target
    if (el !== over) show(el)
    bumpIdle()
  }
  const follow = () => {
    if (dragging || !over) return
    if (followFrame) return
    if (win?.requestAnimationFrame) {
      followFrame = win.requestAnimationFrame(() => {
        followFrame = 0
        if (!dragging && over) show(over.isConnected ? over : undefined)
      })
    } else {
      show(over.isConnected ? over : undefined)
    }
  }
  const leave = () => {
    clearIdle()
    lastTarget = null
    if (!dragging && !lit.length) show(undefined)
  }

  const press = (e: Event) => {
    const event = e as PointerEvent
    const band = isElement(event.target, win) ? event.target.closest<HTMLElement>(".floatprompt-grip") : null
    if (!band || !over || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const el = over
    const prop = band.dataset.id ?? ""
    const kind = band.dataset.kind as Kind
    // Measure the dragged band lazily once on pointerdown and cache it per element+band while hovered.
    if (measured !== el) {
      measured = el
      motions = motionCache.get(el) ?? new Map()
      motionCache.set(el, motions)
    }
    let motion = motions.get(prop)
    if (!motion) {
      const current = shownBands.get(prop) ?? bandsOf(el, new Set([prop])).find((b) => b.id === prop)
      motion = current ? motionOf(el, current) : fallback({ id: prop, kind, across: band.dataset.axis === "x", x: 0, y: 0, w: 0, h: 0, value: 0 })
      motions.set(prop, motion)
      band.dataset.grow = motion.grow
    }
    const grow = motion.grow
    const x0 = event.clientX
    const y0 = event.clientY
    let targets: string[] = [prop]
    let start = 0
    let value = 0
    // Only a press that moves past UI SDK's drag threshold becomes a drag, so click jitter never shifts layout;
    // non-drags pass through as a click on the element underneath.
    let started = false
    /** Whether the press passed the drag threshold: a press that did is never a click, even with nothing to drag. */
    let moved = false
    // Its end, kept so the grips' own stop can end a drag still going (UI SDK: "call it when the component is
    // destroyed"): the side goes back, as Escape puts it.
    const stopDrag = bindDrag(band, event, {
      threshold: dragThreshold,
      cancelOnEscape: true,
      onStart: () => {
        moved = true
        // The band's value is the panel's own: the panel becomes this element's first (a pick).
        if (options.selected() !== el) options.grab(el)
        // A gap band moves the panel's gap when the element has one value for both; a side moves its linked target(s)
        // in All or X/Y mode, or itself alone in Each side mode.
        const rawLinked = kind === "gap" && !options.has(prop) && options.has("gap") ? "gap" : (options.linked?.(prop) ?? prop)
        targets = (Array.isArray(rawLinked) ? rawLinked : [rawLinked]).filter((t) => options.has(t))
        // Nothing to move: the drag stops here (UI SDK: onStart "Return false to stop following the pointer, like when a
        // drag can't start"), and a press that moved is never a click.
        if (!targets.length) return false
        start = Math.round(parseFloat(win?.getComputedStyle(el).getPropertyValue(prop) ?? "0") || 0)
        value = start
        started = true
        const activeIds =
          targets.length === 1 && (targets[0] === "padding" || targets[0] === "margin")
            ? SIDES.map((s) => `${targets[0]}-${s}`)
            : targets
        dragging = { id: prop, ids: activeIds, grow }
        clearIdle()
        doc.documentElement.setAttribute("data-floatprompt-gripping", grow === "left" || grow === "right" ? "x" : "y")
        show(el)
      },
      onMove: ({ x, y }) => {
        if (!started) return
        // The pointer's way along the band's way, a pixel of pointer a pixel of value.
        const d = grow === "left" ? x0 - x : grow === "right" ? x - x0 : grow === "up" ? y0 - y : y - y0
        // Snap to a multiple of the Increments step when locked, otherwise move by 1px.
        const step = lockedStep(options.increments?.())
        const raw = Math.max(0, start + d)
        const next = step ? onIncrement(raw, step, 0) : Math.round(raw)
        if (next === value) return
        value = next
        for (const t of targets) options.preview(t, value)
        show(el)
      },
      onEnd: (_ended, canceled) => {
        endDrag = undefined
        if (!started) {
          if (!canceled && !moved) {
            // Under the bands: the page's own element at the pointer.
            const under = doc.elementsFromPoint(x0, y0).find((n) => !isOwn(n))
            const target = under ? elementAt(under, win) : undefined
            if (target) options.click?.(target)
          }
          return
        }
        dragging = undefined
        doc.documentElement.removeAttribute("data-floatprompt-gripping")
        if (canceled) {
          for (const t of targets) options.preview(t, start)
        } else if (value !== start) {
          // Cmd-Z takes it back: the panel's own undo (index.ts).
          for (const t of targets) options.commit(t, value)
        }
        remeasure()
        lastTarget = null
        show(el)
      },
    })
    endDrag = () => {
      stopDrag()
      if (!started) return
      dragging = undefined
      doc.documentElement.removeAttribute("data-floatprompt-gripping")
      for (const t of targets) options.preview(t, start)
    }
  }

  const listeners: Array<[EventTarget, string, (e: Event) => void, AddEventListenerOptions]> = [
    [win ?? doc, "pointermove", move, { capture: true, passive: true }],
    [win ?? doc, "scroll", follow, { capture: true, passive: true }],
    [win ?? doc, "resize", follow, { passive: true }],
    [doc.documentElement, "pointerleave", leave, { passive: true }],
    [root, "pointerdown", press, { passive: false }],
  ]
  for (const [target, type, fn, opts] of listeners) target.addEventListener(type, fn, opts)
  const stop = () => {
    clearIdle()
    if (followFrame) {
      win?.cancelAnimationFrame(followFrame)
      followFrame = 0
    }
    endDrag?.()
    endDrag = undefined
    for (const [target, type, fn, opts] of listeners) target.removeEventListener(type, fn, opts)
    root.remove()
    outline.remove()
    doc.documentElement.removeAttribute("data-floatprompt-gripping")
  }
  const light = (ids: string[]) => {
    lit = ids
    lastTarget = null
    if (dragging) return
    const el = options.selected()
    if (ids.length && el?.isConnected) show(el)
    else if (over === el) show(undefined)
  }
  const refresh = () => {
    lastTarget = null
    if (dragging) return
    if (over?.isConnected) show(over)
    else if (lit.length && options.selected()?.isConnected) show(options.selected())
  }
  return Object.assign(stop, { light, refresh })
}

/**
 * Draws read-only striped spacing bands and pixel pills on `element` while a spacing slider is hovered, focused, or
 * dragged outside Target mode (promoted elements or bound declared controls).
 */
export function showSpacingPreview(
  doc: Document,
  element: Element,
  ids: string[],
  options: { before?: Element; theme?: string } = {},
): { update: (el: Element, nextIds: string[]) => void; stop: () => void } {
  const root = doc.createElement("div")
  root.classList.add(PANEL_UI_CLASS)
  root.setAttribute("data-floatprompt", GRIPS_ROOT)
  root.setAttribute("data-preview", "")
  root.setAttribute("data-floatprompt-overlay", "")
  root.setAttribute("aria-hidden", "true")
  root.dataset.theme = options.theme === "light" ? "light" : "dark"
  if (options.before?.parentNode) options.before.before(root)
  else (doc.documentElement ?? doc.body).append(root)

  let currentEl: Element = element
  let currentIds: string[] = ids

  const draw = () => {
    root.replaceChildren()
    if (!currentEl.isConnected || !currentIds.length) return
    for (const b of bandsOf(currentEl, new Set(currentIds))) {
      if (!currentIds.includes(b.id)) continue
      const band = doc.createElement("div")
      band.className = "floatprompt-grip"
      band.dataset.id = b.id
      band.dataset.axis = b.across ? "x" : "y"
      band.dataset.kind = b.kind
      band.toggleAttribute("data-thin", (b.across ? b.w : b.h) < THIN)
      band.setAttribute("data-active", "")
      band.style.setProperty("--fp-live-grip-x", `${b.x}px`)
      band.style.setProperty("--fp-live-grip-y", `${b.y}px`)
      band.style.setProperty("--fp-live-grip-w", `${b.w}px`)
      band.style.setProperty("--fp-live-grip-h", `${b.h}px`)
      const words = doc.createElement("b")
      words.className = "floatprompt-gripvalue"
      words.textContent = String(b.value)
      band.append(words)
      root.append(band)
    }
  }
  draw()

  const win = doc.defaultView
  let previewFrame = 0
  const follow = () => {
    if (previewFrame) return
    if (win?.requestAnimationFrame) {
      previewFrame = win.requestAnimationFrame(() => {
        previewFrame = 0
        draw()
      })
    } else {
      draw()
    }
  }
  win?.addEventListener("scroll", follow, { capture: true, passive: true })
  win?.addEventListener("resize", follow, { passive: true })

  return {
    update(el: Element, nextIds: string[]) {
      currentEl = el
      currentIds = nextIds
      draw()
    },
    stop() {
      if (previewFrame) {
        win?.cancelAnimationFrame(previewFrame)
        previewFrame = 0
      }
      win?.removeEventListener("scroll", follow, { capture: true })
      win?.removeEventListener("resize", follow)
      root.remove()
    },
  }
}
