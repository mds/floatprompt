// Element picking overlay on the page: while picking, the element under the pointer gets an aria-hidden overlay box
// marked data-floatprompt-overlay so captures ignore it.
// as a control. A click picks the element under the pointer; the page's own press and click never fire while picking.
// FloatPrompt's own elements are never picked, and pressing them works as always. Escape, or the Pick element button
// again, stops.
//
// Picking is pointer-only for now: the keyboard has Escape to stop, and choosing an element by keyboard is later.
//
// Hover and selection share one outline style: a 2px rounded stroke with an element name tag positioned above-left,
// automatically flipping below, inside-top, or right-aligned when near viewport edges.

import { isOwn } from "./bind.ts"
import { PANEL_UI_CLASS } from "./gate.ts"
import type { TargetingSettings } from "./settings.ts"
import { isUtilityClass } from "./utility-class.ts"

/** An element's name, as a browser's inspector shows it: its tag, then its id or up to two classes. */
export const pickedName = (el: Element): string => {
  const tag = el.localName
  if (el.id) return `${tag}#${el.id}`
  const classes = [...el.classList].filter((c) => /^-?[A-Za-z_][\w-]*$/.test(c)).slice(0, 2)
  return classes.length ? `${tag}.${classes.join(".")}` : tag
}

/**
 * A selector for an element and every element like it, as the FloatPrompt site's spacing handles built theirs
 * Computes a selector matching sibling instances of an element: its id, or its tag and first semantic class (scoped to
 * an ancestor with a class or id when bare) so edits can apply consistently across matching instances.
 */
export function likeSelector(el: Element): string {
  const STATE = /^(on|is-|active|cur|open|here|now)/
  // An element's kind is its tag and first semantic class (trailing variant classes like `btn primary` / `btn ghost`
  // still share `btn` so sibling buttons update together).
  // A utility class (Tailwind's `p-4`, `md:flex`, `bg-blue-500`, `w-[12px]`) says how an element looks, not what it is,
  // so it never names the kind; an element whose classes are all utilities is like the ones with the same classes, as a
  // component renders each of its instances.
  const classPart = (e: Element): string | undefined => {
    const classes = [...e.classList].filter((c) => !STATE.test(c))
    if (!classes.length) return undefined
    const kind = classes.find((c) => !isUtilityClass(c))
    if (kind) return `${e.localName}.${CSS.escape(kind)}`
    return e.localName + classes.map((c) => `.${CSS.escape(c)}`).join("")
  }
  const part = (e: Element) => {
    if (e.id) return `#${CSS.escape(e.id)}`
    return classPart(e) ?? e.localName
  }
  const countMatches = (sel: string): number => {
    try {
      return el.ownerDocument.querySelectorAll(sel).length
    } catch {
      return 0
    }
  }
  const ancestorPrefix = (anc: Element, childSel: string): string | undefined => {
    if (anc.id) {
      const byId = `#${CSS.escape(anc.id)} > ${childSel}`
      if (countMatches(byId) > 1) return byId
    }
    const byClass = classPart(anc)
    if (byClass) return `${byClass} > ${childSel}`
    if (anc.id) return `#${CSS.escape(anc.id)} > ${childSel}`
    return undefined
  }
  const body = el.ownerDocument.body
  // Per-instance ids (`<article class="card" id="starter-card">`) should not hide repeated sibling instances when the
  // element's class matches multiple elements.
  const elClass = classPart(el)
  const useClassOverId = Boolean(el.id && elClass && countMatches(elClass) > 1)
  let s = useClassOverId ? elClass! : part(el)
  let at: Element = el
  for (let i = 0; i < 3 && !at.id && !at.classList.length && at.parentElement && at.parentElement !== body; i++) {
    at = at.parentElement
    const prefixed = ancestorPrefix(at, s)
    s = prefixed ?? `${at.localName} > ${s}`
    if (prefixed && countMatches(s) > 1) break
  }
  const parent = el.parentElement
  if ((!el.id || useClassOverId) && elClass && parent && parent !== body && (parent.id || parent.classList.length)) {
    const prefixed = ancestorPrefix(parent, s)
    if (prefixed) {
      // Only adopt a unique parent `#id` when it doesn't collapse multiple sibling matches down to 1.
      if (countMatches(prefixed) > 1 || countMatches(s) <= 1) s = prefixed
    }
  }
  return s
}

/** The space between the stroke and its tag. */
const TAG_GAP = 2

/** An overlay on the page: the stroke and its tag, decoration only, under the launcher. */
export function overlay(doc: Document, kind: string, options: { before?: Element; theme?: string }): HTMLElement {
  const box = doc.createElement("div")
  box.classList.add(PANEL_UI_CLASS)
  box.setAttribute("data-floatprompt", kind)
  box.setAttribute("data-floatprompt-overlay", "")
  box.setAttribute("aria-hidden", "true")
  box.dataset.theme = options.theme === "light" ? "light" : "dark"
  box.hidden = true
  const tag = doc.createElement("span")
  tag.className = "floatprompt-picktag"
  box.append(tag)
  if (options.before?.parentNode) options.before.before(box)
  else (doc.documentElement ?? doc.body).append(box)
  return box
}

/** Puts an overlay over an element, names it, and places its tag where the window has room. */
export function cover(box: HTMLElement, el: Element, rect?: DOMRect): void {
  const r = rect ?? el.getBoundingClientRect()
  const win = el.ownerDocument.defaultView
  const height = win?.innerHeight ?? Infinity
  const width = win?.innerWidth ?? Infinity
  const tag = box.firstElementChild as HTMLElement
  // With every element like it changing, the tag says how many (`h3 × 3`).
  const name = `${pickedName(el)}${box.dataset.many ? ` × ${box.dataset.many}` : ""}`
  const textChanged = tag.textContent !== name
  const wasHidden = box.hidden
  // Batch layout reads before style writes whenever the tag is already measured and unchanged.
  let tagH = 0
  let tagW = 0
  if (!wasHidden && !textChanged) {
    tagH = tag.offsetHeight
    tagW = tag.offsetWidth
  }
  box.style.setProperty("--fp-live-pick-x", `${r.left}px`)
  box.style.setProperty("--fp-live-pick-y", `${r.top}px`)
  box.style.setProperty("--fp-live-pick-w", `${r.width}px`)
  box.style.setProperty("--fp-live-pick-h", `${r.height}px`)
  if (textChanged) tag.textContent = name
  if (wasHidden) box.hidden = false
  if (wasHidden || textChanged) {
    tagH = tag.offsetHeight
    tagW = tag.offsetWidth
  }
  const need = tagH + TAG_GAP
  const nextY = r.top - need >= 0 ? "above" : r.bottom + need <= height ? "below" : "inside"
  const nextX = r.left + tagW <= width ? "left" : "right"
  if (box.dataset.tagY !== nextY) box.dataset.tagY = nextY
  if (box.dataset.tagX !== nextX) box.dataset.tagX = nextX
}

/** The outline's own marker, beside FloatPrompt's root marker, so it's never a target and never a control. */
export const PICK_OUTLINE = "pick-outline"

/** The page events picking keeps from the page: every press and click on an element that isn't FloatPrompt's. */
const BLOCKED = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "auxclick", "contextmenu", "touchstart", "touchend"] as const

export interface PickOptions {
  /** Draw the outline before this element, so FloatPrompt's launcher stays above it. */
  before?: Element
  /** The theme of the panel that's picking. */
  theme?: string
  /** The element picked now, which the outline leaves to its own selection. */
  selected?: () => Element | undefined
  /** Live targeting visibility settings (element tag, outline). */
  targeting?: () => TargetingSettings | undefined
  /** An element was picked. Picking has stopped by then. */
  onPick: (element: Element) => void
  /** Picking stopped, by a pick, Escape or stop(). */
  onStop?: () => void
}

/** Applies tag and outline visibility flags to a pick or selection overlay box. */
export function applyOverlayTargeting(box: HTMLElement, targeting: Pick<TargetingSettings, "tag" | "outline"> | undefined, forceNoTag = false): void {
  box.toggleAttribute("data-notag", forceNoTag || targeting?.tag === false)
  box.toggleAttribute("data-nooutline", targeting?.outline === false)
}

/** Whether an element is FloatPrompt's own (bind.ts): a pickable panel's parts aren't. */
export { isOwn }

/**
 * What a press on `el` picks: the element itself, or, for a part of a drawing (an svg's path), the whole drawing
 * (PICK-4: picking part of an icon picks the whole icon).
 */
export function pickedFrom(el: Element): Element {
  let svg: Element | null = el.closest("svg")
  while (svg?.parentElement?.closest("svg")) svg = svg.parentElement.closest("svg")
  return svg ?? el
}

/** Starts picking on a page. Returns the way to stop. */
export function startPicking(doc: Document, options: PickOptions): () => void {
  const win = doc.defaultView
  const outline = overlay(doc, PICK_OUTLINE, options)
  // While picking, enforce a uniform arrow cursor across the page instead of host text/link cursors.
  doc.documentElement.setAttribute("data-floatprompt-picking", "")

  let over: Element | undefined
  let shownEl: Element | undefined
  let lastTarget: EventTarget | null = null
  let pendingFrame = 0
  let dirty = false
  let dirtyInstant = false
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
      if (doc.documentElement.hasAttribute("data-floatprompt-gripping")) return
      idleHidden = true
      lastTarget = null
      over = undefined
      show(true)
    }, IDLE_MS)
  }
  const show = (instant = false) => {
    // The element already picked has its own stroke and tag; the outline never doubles it.
    if (!over || !over.isConnected || over === options.selected?.()) {
      outline.hidden = true
      outline.removeAttribute("data-glide")
      shownEl = undefined
      return
    }
    const wasShown = !outline.hidden && shownEl !== undefined
    const same = over === shownEl
    applyOverlayTargeting(outline, options.targeting?.())
    if (instant || !wasShown) {
      // Snap on first show, scroll, or resize so the outline never flies in from (0,0) or trails scroll.
      outline.removeAttribute("data-glide")
      cover(outline, over)
    } else if (!same) {
      // Gliding from one hovered element to another transitions smoothly without strobing.
      outline.setAttribute("data-glide", "")
      cover(outline, over)
    }
    shownEl = over
  }
  const scheduleShow = (instant = false) => {
    if (instant) outline.removeAttribute("data-glide")
    if (!win?.requestAnimationFrame) {
      show(instant)
      return
    }
    if (!pendingFrame) {
      show(instant)
      pendingFrame = win.requestAnimationFrame(() => {
        pendingFrame = 0
        if (!dirty) return
        const flushInstant = dirtyInstant
        dirty = false
        dirtyInstant = false
        show(flushInstant)
      })
    } else {
      dirty = true
      dirtyInstant ||= instant
    }
  }
  const syncInstant = () => scheduleShow(true)
  const rawTargetOf = (e: Event): Element | undefined => {
    const El = win?.Element ?? Element
    const path = typeof e.composedPath === "function" ? e.composedPath() : []
    const first = path[0]
    if (first instanceof El) return first
    return e.target instanceof El ? e.target : undefined
  }
  const isOwnEvent = (e: Event, t: Element): boolean => {
    if (isOwn(t)) return true
    const El = win?.Element ?? Element
    return e.target instanceof El && e.target !== t && isOwn(e.target)
  }
  const targetOf = (e: Event): Element | undefined => {
    const t = rawTargetOf(e)
    return t && !isOwnEvent(e, t) ? pickedFrom(t) : undefined
  }
  const move = (e: Event) => {
    const pe = e as PointerEvent
    const hasCoords = typeof pe.clientX === "number" && typeof pe.clientY === "number"
    const movedEnough = !hasCoords || !Number.isFinite(lastX) || Math.hypot(pe.clientX - lastX, pe.clientY - lastY) >= 2
    if (idleHidden) {
      if (!movedEnough) return
      idleHidden = false
    }
    // Over a spacing grip, the element under it stays the one outlined (grips.ts).
    const t = rawTargetOf(e)
    if (t && t.closest('[data-floatprompt="grips"]')) {
      if (movedEnough) {
        if (hasCoords) (lastX = pe.clientX), (lastY = pe.clientY)
        bumpIdle()
      }
      return
    }
    const next = targetOf(e)
    if (!next) {
      clearIdle()
      idleHidden = false
      lastTarget = t ?? null
      if (over !== undefined || !outline.hidden) {
        over = undefined
        scheduleShow(false)
      }
      return
    }
    if (t === lastTarget && next === over && !outline.hidden) {
      if (movedEnough) {
        if (hasCoords) (lastX = pe.clientX), (lastY = pe.clientY)
        bumpIdle()
      }
      return
    }
    if (hasCoords) (lastX = pe.clientX), (lastY = pe.clientY)
    lastTarget = t ?? null
    over = next
    scheduleShow(false)
    bumpIdle()
  }
  let touchTap: { x: number; y: number; target: Element } | null = null
  const cancelTouch = () => {
    touchTap = null
  }
  const block = (e: Event) => {
    const target = targetOf(e)
    if (!target) {
      if (e.type === "touchstart" || e.type === "touchend") touchTap = null
      return
    }
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type === "touchstart") {
      const te = e as TouchEvent
      if (te.touches && te.touches.length > 1) {
        touchTap = null
        return
      }
      const touch = te.touches?.[0] ?? te.changedTouches?.[0]
      touchTap = { x: touch?.clientX ?? 0, y: touch?.clientY ?? 0, target }
      over = target
      scheduleShow(false)
      return
    }
    if (e.type === "touchend") {
      const tap = touchTap
      touchTap = null
      if (!tap) return
      const touch = (e as TouchEvent).changedTouches?.[0]
      const dist = touch ? Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) : 0
      if (dist < 10) {
        stop()
        options.onPick(tap.target)
      }
      return
    }
    if (e.type === "click") {
      stop()
      options.onPick(target)
    }
  }
  const key = (e: Event) => {
    // Escape during a grip or ruler guide drag puts it back; it doesn't stop picking (grips.ts, grid.ts).
    if (
      (e as KeyboardEvent).key !== "Escape" ||
      doc.documentElement.hasAttribute("data-floatprompt-gripping") ||
      doc.documentElement.hasAttribute("data-floatprompt-guiding")
    ) return
    // Escape in a field typed into in the panel is the field's: it puts the value from before back (typing.ts).
    const t = e.target
    if (t instanceof (win?.Element ?? Element) && t.closest("[data-floatprompt]") && t.matches("input, textarea, [contenteditable='true']")) return
    e.preventDefault()
    e.stopImmediatePropagation()
    stop()
  }
  const leave = () => {
    clearIdle()
    lastTarget = null
    over = undefined
    show()
  }

  const listeners: Array<[EventTarget, string, (e: Event) => void, AddEventListenerOptions]> = [
    [win ?? doc, "pointermove", move, { capture: true, passive: true }],
    [win ?? doc, "pointerover", move, { capture: true, passive: true }],
    [doc.documentElement, "pointerleave", leave, { passive: true }],
    [win ?? doc, "scroll", syncInstant, { capture: true, passive: true }],
    [win ?? doc, "resize", syncInstant, { passive: true }],
    [win ?? doc, "keydown", key, { capture: true }],
    [win ?? doc, "touchcancel", cancelTouch, { capture: true, passive: true }],
    ...BLOCKED.map((type) => [win ?? doc, type, block, { capture: true, passive: false }] as [EventTarget, string, (e: Event) => void, AddEventListenerOptions]),
  ]
  for (const [target, type, fn, opts] of listeners) target.addEventListener(type, fn, opts)

  let stopped = false
  function stop(): void {
    if (stopped) return
    stopped = true
    clearIdle()
    if (pendingFrame) {
      win?.cancelAnimationFrame(pendingFrame)
      pendingFrame = 0
    }
    for (const [target, type, fn, opts] of listeners) target.removeEventListener(type, fn, opts)
    doc.documentElement.removeAttribute("data-floatprompt-picking")
    outline.remove()
    options.onStop?.()
  }
  return stop
}

/** The selection box's own marker. */
export const PICK_SELECTION = "pick-selection"

interface SelectionEntry {
  element: Element
  read: () => DOMRect | null | undefined
  write: (rect: DOMRect | null) => void
}

interface SelectionTracker {
  entries: Set<SelectionEntry>
  frame: number
  animFrame: number
  animUntil: number
  observed: Set<Element>
  resize?: ResizeObserver
  mutations?: MutationObserver
  schedule: () => void
  syncObserved: () => void
  stop: () => void
}

/**
 * Every selection on a page shares one event-driven tracker (scroll capture, resize, ResizeObserver, MutationObserver,
 * plus brief rAF tracking only during active CSS transitions) so idle pages consume 0% CPU while moving or resized
 * elements stay tightly covered in batched read-then-write frames.
 */
const following = new Map<Window, SelectionTracker>()
const SELECTION_ATTRS = ["style", "class", "id"]

function followSelection(win: Window, entry: SelectionEntry): () => void {
  let tracker = following.get(win)
  if (!tracker) {
    const doc = win.document
    const entries = new Set<SelectionEntry>()
    const observed = new Set<Element>()
    let frame = 0
    let animFrame = 0
    let animUntil = 0

    const flush = () => {
      frame = 0
      // Phase 1: batch all DOM reads before any writes.
      const updates: Array<[SelectionEntry, DOMRect | null]> = []
      for (const item of entries) {
        const next = item.read()
        if (next !== undefined) updates.push([item, next])
      }
      // Phase 2: apply all DOM writes.
      for (const [item, rect] of updates) item.write(rect)
    }

    const schedule = () => {
      if (frame) return
      frame = win.requestAnimationFrame(flush)
    }

    const tickTransition = () => {
      animFrame = 0
      flush()
      if (entries.size && win.performance.now() < animUntil) {
        animFrame = win.requestAnimationFrame(tickTransition)
      }
    }

    const trackMotion = (durationMs = 450) => {
      const targetEnd = win.performance.now() + durationMs
      if (targetEnd > animUntil) animUntil = targetEnd
      if (!animFrame) animFrame = win.requestAnimationFrame(tickTransition)
    }

    const view = win as Window & typeof globalThis
    const onTransition = (e: Event) => {
      const t = e.target
      if (t instanceof view.Element && t !== doc.documentElement && isOwn(t)) return
      trackMotion(600)
    }

    const onTransitionEnd = () => {
      schedule()
    }

    const resize = typeof view.ResizeObserver === "function" ? new view.ResizeObserver(schedule) : undefined
    const mutations =
      typeof view.MutationObserver === "function"
        ? new view.MutationObserver((records: MutationRecord[]) => {
            for (const r of records) {
              const target = r.target
              const el = target.nodeType === 1 ? (target as Element) : target.parentElement
              if (!el) continue
              if (el !== doc.documentElement && isOwn(el)) continue
              schedule()
              return
            }
          })
        : undefined
    if (mutations && doc.documentElement) {
      mutations.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: SELECTION_ATTRS,
      })
    }

    const syncObserved = () => {
      if (!resize) return
      const want = new Set<Element>()
      if (doc.body) want.add(doc.body)
      for (const item of entries) {
        if (item.element.isConnected) {
          want.add(item.element)
          if (item.element.parentElement) want.add(item.element.parentElement)
        }
      }
      for (const el of observed) {
        if (!want.has(el)) {
          resize.unobserve(el)
          observed.delete(el)
        }
      }
      for (const el of want) {
        if (!observed.has(el)) {
          resize.observe(el)
          observed.add(el)
        }
      }
    }

    win.addEventListener("scroll", schedule, { capture: true, passive: true })
    win.addEventListener("resize", schedule, { passive: true })
    win.addEventListener("transitionrun", onTransition, { capture: true, passive: true })
    win.addEventListener("transitionstart", onTransition, { capture: true, passive: true })
    win.addEventListener("transitionend", onTransitionEnd, { capture: true, passive: true })
    win.addEventListener("transitioncancel", onTransitionEnd, { capture: true, passive: true })

    tracker = {
      entries,
      get frame() { return frame },
      set frame(v) { frame = v },
      get animFrame() { return animFrame },
      set animFrame(v) { animFrame = v },
      get animUntil() { return animUntil },
      set animUntil(v) { animUntil = v },
      observed,
      ...(resize ? { resize } : {}),
      ...(mutations ? { mutations } : {}),
      schedule,
      syncObserved,
      stop: () => {
        if (frame) win.cancelAnimationFrame(frame)
        if (animFrame) win.cancelAnimationFrame(animFrame)
        frame = 0
        animFrame = 0
        win.removeEventListener("scroll", schedule, true)
        win.removeEventListener("resize", schedule)
        win.removeEventListener("transitionrun", onTransition, true)
        win.removeEventListener("transitionstart", onTransition, true)
        win.removeEventListener("transitionend", onTransitionEnd, true)
        win.removeEventListener("transitioncancel", onTransitionEnd, true)
        resize?.disconnect()
        mutations?.disconnect()
        observed.clear()
      },
    }
    following.set(win, tracker)
  }

  tracker.entries.add(entry)
  tracker.syncObserved()
  const initial = entry.read()
  if (initial !== undefined) entry.write(initial)

  return () => {
    const now = following.get(win)
    if (!now) return
    now.entries.delete(entry)
    if (now.entries.size) {
      now.syncObserved()
      return
    }
    now.stop()
    following.delete(win)
  }
}

export function showSelection(
  element: Element,
  options: { before?: Element; theme?: string; many?: number; tag?: boolean; outline?: boolean; sibling?: boolean } = {},
): () => void {
  const doc = element.ownerDocument
  const win = doc.defaultView
  const box = overlay(doc, PICK_SELECTION, options)
  if (options.many && options.many > 1) box.dataset.many = String(options.many)
  // The other elements like it get the stroke alone; the tag is the picked one's.
  if (options.sibling) box.setAttribute("data-sibling", "")
  if (options.tag === false || options.sibling) box.setAttribute("data-notag", "")
  if (options.outline === false) box.setAttribute("data-nooutline", "")
  let last = ""
  const entry: SelectionEntry = {
    element,
    read: () => {
      const r = element.isConnected ? element.getBoundingClientRect() : undefined
      const shown = Boolean(r && (r.width || r.height))
      // The name too: a pick's words or class can change while it's picked.
      const now = shown && r ? `${r.left} ${r.top} ${r.width} ${r.height} ${win?.innerWidth} ${win?.innerHeight} ${pickedName(element)}` : ""
      if (now === last) return undefined
      last = now
      return shown && r ? r : null
    },
    write: (rect) => {
      if (rect) cover(box, element, rect)
      else box.hidden = true
    },
  }
  const unfollow = win
    ? followSelection(win, entry)
    : (() => {
        const initial = entry.read()
        if (initial !== undefined) entry.write(initial)
        return () => {}
      })()
  return () => {
    unfollow()
    box.remove()
  }
}
