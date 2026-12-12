// Groups, long-list sizer, playback, slider typing, and label column sizing.

import type { Declaration } from "../types.ts"
import { stampBands } from "./bands.ts"
import { chevronPath } from "./icons.ts"
import { detailOf, type Listen } from "./registry.ts"
import { bindScrubSlider, bindSliderThumbUnder } from "../primitives/index.ts"

/** Set while every section opens or closes at once (a Cmd-click, the header's double click): no section scrolls itself into view. */
let openingAll = false

/** Opens or folds every section (UI SDK collapsibles) in a surface, excluding built-in Settings wells. */
export function openAll(surface: ParentNode, open: boolean, event?: Event): void {
  openingAll = true
  try {
    for (const c of surface.querySelectorAll("floatprompt-collapsible")) {
      if (c.closest("[data-appearance]")) continue
      c.api?.setOpen?.(open, event ? { event } : undefined)
    }
  } finally {
    openingAll = false
  }
}

/** Stable path for a collapsible group (e.g. "Layout", "Layout › Hero", "Page", "Settings"). */
export function collapsiblePath(c: Element): string {
  const parts: string[] = []
  let cur: Element | null = c
  while (cur) {
    const name = cur.querySelector(":scope > .floatprompt-headrow .floatprompt-headname")?.textContent?.trim()
    if (name) parts.unshift(name)
    cur = cur.parentElement?.closest("floatprompt-collapsible") ?? null
  }
  return parts.join(" › ")
}

/** Applies stored open/closed states to a disconnected fragment before UI SDK upgrades each collapsible. */
export function applyKeptGroups(scope: ParentNode, kept: Record<string, boolean>): void {
  if (!Object.keys(kept).length) return
  for (const c of scope.querySelectorAll<HTMLElement>("floatprompt-collapsible")) {
    if (c.dataset.kind === "wait" || c.hasAttribute("data-promoted") || c.closest("[data-appearance]")) continue
    const path = collapsiblePath(c)
    if (!path || !(path in kept)) continue
    const open = kept[path] === true
    c.toggleAttribute("default-open", open)
    const panel = c.querySelector<HTMLElement>(":scope > floatprompt-collapsible-panel")
    if (panel) panel.hidden = !open
    const chev = c.querySelector(":scope > .floatprompt-headrow .floatprompt-chev path")
    if (chev) chev.setAttribute("d", chevronPath(open ? 1 : 0))
  }
}

export interface GroupPersist {
  isSuppressed?: () => boolean
  onToggle: (path: string, open: boolean) => void
}

/**
 * Groups: Command-click opens or closes every group with the clicked one; opening a section below the viewport reveals
 * it above the foot; chevrons morph cleanly; open/closed state persists per panel.
 */
export function bindGroups(surface: HTMLElement, listen: Listen, onDestroy: (fn: () => void) => void, persist?: GroupPersist): void {
  let alive = true
  let revealFrame = 0
  onDestroy(() => {
    alive = false
    cancelAnimationFrame(revealFrame)
    revealFrame = 0
  })
  listen(
    surface,
    "click",
    (e) => {
      const me = e as MouseEvent
      if (!me.metaKey) return
      const head = (me.target as Element | null)?.closest(".floatprompt-head")
      const clicked = head?.closest("floatprompt-collapsible")
      if (!clicked || !surface.contains(clicked) || !clicked.api) return
      me.preventDefault()
      me.stopPropagation()
      openAll(surface, !clicked.api.isOpen(), me)
    },
    true,
  )
  const fast = (el: Element) => parseFloat(getComputedStyle(el).getPropertyValue("--fp-fast")) || 0
  const reduced = () => surface.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches ?? false
  const viewport = surface.closest<HTMLElement>(".floatprompt-viewport")
  const reveal = (c: Element, ms: number) => {
    if (!viewport) return
    const view0 = viewport.getBoundingClientRect()
    const foot0 = viewport.querySelector('.floatprompt-band[data-kind="foot"]')?.getBoundingClientRect()
    const headRow = c.querySelector(":scope > .floatprompt-headrow")?.getBoundingClientRect()
    const bottom0 = foot0 && foot0.top < view0.bottom ? foot0.top : view0.bottom
    const win = surface.ownerDocument.defaultView
    const launcher = viewport.closest<HTMLElement>('[data-floatprompt="launcher"]')
    const inset = win ? parseFloat(win.getComputedStyle(launcher ?? viewport).getPropertyValue("--fp-launcher-inset")) || 16 : 16
    const fixedHeight = Boolean(launcher?.hasAttribute("data-sized-height"))
    const canGrow = !fixedHeight && win ? Math.max(0, win.innerHeight - 2 * inset - view0.height) : 0
    // Only auto-scroll a newly opened section into view when its heading sits near the bottom edge with no room to
    // grow (where its controls would otherwise open hidden behind the footer). A section with room below opens in place
    // with zero scroll shift above.
    if (headRow && bottom0 - headRow.bottom + canGrow >= 120) return
    const until = performance.now() + ms + 50
    cancelAnimationFrame(revealFrame)
    const step = () => {
      revealFrame = 0
      if (!alive || !c.isConnected || !viewport.isConnected) return
      const box = c.getBoundingClientRect()
      const view = viewport.getBoundingClientRect()
      const foot = viewport.querySelector('.floatprompt-band[data-kind="foot"]')?.getBoundingClientRect()
      const head = viewport.querySelector('.floatprompt-band[data-kind="header"]')?.getBoundingClientRect()
      const bottom = foot && foot.top < view.bottom ? foot.top : view.bottom
      const top = head && head.bottom > view.top ? head.bottom : view.top
      const below = box.bottom - bottom
      const room = box.top - top
      if (below > 0 && room > 0) viewport.scrollTop += Math.min(below, room)
      if (performance.now() < until) revealFrame = requestAnimationFrame(step)
    }
    revealFrame = requestAnimationFrame(step)
  }
  for (const c of surface.querySelectorAll("floatprompt-collapsible")) {
    const path = c.querySelector(":scope > .floatprompt-headrow .floatprompt-chev path")
    if (!path) continue
    c.setAttribute("data-fp-animated-chev", "")
    let at = c.hasAttribute("default-open") ? 1 : 0
    let frame = 0
    onDestroy(() => cancelAnimationFrame(frame))
    listen(c, "openchange", (e) => {
      const to = detailOf(e).value ? 1 : 0
      const from = at
      const ms = reduced() ? 0 : fast(c)
      if (e.target === c && (c as HTMLElement).dataset.kind !== "wait" && !(c as HTMLElement).hasAttribute("data-promoted") && !c.closest("[data-appearance]") && persist && !persist.isSuppressed?.()) {
        const path = collapsiblePath(c)
        if (path) persist.onToggle(path, to === 1)
      }
      if (to === 1 && e.target === c && !openingAll) reveal(c, ms)
      const start = performance.now()
      cancelAnimationFrame(frame)
      const step = (now: number) => {
        if (!alive || !c.isConnected) return
        const k = ms ? Math.min(1, (now - start) / ms) : 1
        const eased = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2
        at = from + (to - from) * eased
        path.setAttribute("d", chevronPath(at))
        if (k < 1) frame = requestAnimationFrame(step)
      }
      step(start)
      if (ms) frame = requestAnimationFrame(step)
    })
    listen(c, "openchangecomplete", () => stampBands(surface))
  }
}

/** Click a slider's number to type one, and track thumb-over-digits dimming on every slider. */
export function bindTypingAll(surface: HTMLElement, listen: Listen, onDestroy: (fn: () => void) => void): void {
  for (const slider of surface.querySelectorAll<HTMLElement>("floatprompt-slider:is([data-id], [data-axis]):not(.floatprompt-scrubber)")) {
    if (slider.hasAttribute("disabled") || slider.closest("[data-force]")) {
      bindSliderThumbUnder(slider, listen, onDestroy)
      continue
    }
    bindScrubSlider(slider, listen, onDestroy)
  }
}

/** A long list's edge (floatprompt-sizer): its value is the list's height, from three and a half rows to the whole list. */
export function bindLists(surface: HTMLElement, listen: Listen, cleanup: (fn: () => void) => void): void {
  for (const edge of surface.querySelectorAll<HTMLElement>("floatprompt-sizer")) {
    const area = edge.parentElement?.querySelector<HTMLElement>("floatprompt-scroll-area")
    const list = area?.querySelector<HTMLElement>("floatprompt-scroll-area-viewport")
    if (!area || !list) continue
    const sizer = edge as HTMLElement & { min?: number; max?: number; step?: number; api?: { setValue: (v: number) => boolean; getValue: () => number } }
    let first: number | null = null
    const bounds = () => {
      const group = list.querySelector("floatprompt-radio-group")
      const gap = group ? parseFloat(getComputedStyle(group).rowGap) || 0 : 0
      const pitch = (list.querySelector<HTMLElement>(".floatprompt-option")?.offsetHeight ?? 0) + gap
      sizer.min = Math.round(3.5 * pitch - gap / 2)
      sizer.max = list.scrollHeight
      sizer.step = Math.round(pitch)
      if (first === null && list.clientHeight) {
        first = list.clientHeight
        sizer.api?.setValue(first)
      }
    }
    const observer = new ResizeObserver(bounds)
    observer.observe(list)
    listen(edge, "pointerdown", bounds, true)
    listen(edge, "focusin", bounds)
    listen(edge, "valuechange", (e) => area.style.setProperty("--fp-live-list-height", `${Number(detailOf(e).value)}px`))
    listen(edge, "dblclick", () => {
      bounds()
      const all = list.scrollHeight
      sizer.api?.setValue(list.clientHeight >= all - 1 ? (first ?? sizer.min ?? all) : all)
    })
    cleanup(() => observer.disconnect())
  }
}

/** Playback: the toggle plays and pauses; the scrubber runs while playing and can be dragged any time. */
export function bindPlayback(surface: HTMLElement, listen: Listen, cleanup: (fn: () => void) => void): void {
  for (const row of surface.querySelectorAll<HTMLElement>(".floatprompt-play")) {
    if (row.closest("[data-motion-section]")) continue
    const scrub = row.querySelector("floatprompt-slider")
    const time = row.querySelector(".floatprompt-time")
    const toggle = row.querySelector("floatprompt-toggle")
    const button = toggle?.querySelector("button")
    if (!scrub || !time || !toggle || !button) continue
    const max = Number(scrub.getAttribute("max"))
    let t = Number(scrub.getAttribute("default-value"))
    let last = 0
    let frame = 0
    let alive = true
    cleanup(() => {
      alive = false
      cancelAnimationFrame(frame)
    })
    const draw = () => (time.textContent = `${t.toFixed(2)}s`)
    listen(scrub, "valuechange", (e) => {
      t = Number(detailOf(e).value)
      draw()
    })
    const speed = surface.querySelector<HTMLElement>('floatprompt-slider[data-id="speed"]') as (HTMLElement & { value?: number }) | null
    const loopSwitch = surface.querySelector<HTMLElement>('floatprompt-switch[data-id="loop"]') as (HTMLElement & { api?: { isChecked?: () => boolean } }) | null
    const slider = scrub as HTMLElement & { api?: { setValue: (v: number, opts?: { reason?: "drag" }) => boolean } }
    const playToggle = toggle as HTMLElement & { api?: { setPressed?: (v: boolean) => void } }
    const pushTime = (value: number) => {
      if (slider.api?.setValue) slider.api.setValue(value, { reason: "drag" })
      else (scrub as unknown as { value: number }).value = value
    }
    const tick = (now: number) => {
      if (!alive || !scrub.isConnected) return
      const rate = speed ? Number(speed.value ?? 1) : 1
      const next = t + ((now - last) / 1000) * rate
      last = now
      const shouldLoop = loopSwitch ? (loopSwitch.api?.isChecked?.() ?? loopSwitch.hasAttribute("data-checked")) : true
      if (!shouldLoop && next >= max) {
        t = max
        pushTime(t)
        draw()
        playToggle.api?.setPressed?.(false)
        return
      }
      t = next % max
      pushTime(t)
      draw()
      frame = requestAnimationFrame(tick)
    }
    listen(toggle, "pressedchange", (e) => {
      const playing = detailOf(e).value === true
      button.setAttribute("aria-label", playing ? "Pause" : "Play")
      cancelAnimationFrame(frame)
      if (playing) {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
    })
  }
}

/** How wide a widened panel's label column grows before its fields do, unless a longer label needs more. */
export const LABEL_ROOM = 144

/** The label column the panel's longest label needs, at its depth; in Icons mode, a row with an icon needs its icon. */
export function labelNeed(root: HTMLElement, icons = false): number {
  let need = 0
  const indent = parseFloat(getComputedStyle(root).getPropertyValue("--fp-indent")) || 0
  for (const row of root.querySelectorAll<HTMLElement>('.floatprompt-row:not([data-row="switch"]):not([data-full])')) {
    const label = row.querySelector<HTMLElement>(".floatprompt-labeltext")
    if (!label) continue
    const icon = icons ? row.querySelector<HTMLElement>(".floatprompt-labelicon") : null
    const width = icon ? icon.offsetWidth : label.scrollWidth
    need = Math.max(need, Math.ceil(width) + Number(row.dataset.depth ?? 0) * indent)
  }
  return need
}

/** Fit widens the label column to the panel's longest label; Icons fits it to what's left. */
export function bindLabels(root: HTMLElement, declaration: Declaration, onDestroy?: (fn: () => void) => void): void {
  const mode = declaration.labels ?? "cut"
  if (mode !== "fit" && mode !== "icons") return
  let alive = true
  const frame = requestAnimationFrame(() => {
    if (!alive || !root.isConnected) return
    const need = labelNeed(root, mode === "icons")
    if (need) root.style.setProperty("--fp-label-col", `${need}px`)
  })
  onDestroy?.(() => {
    alive = false
    cancelAnimationFrame(frame)
  })
}
