// Four rich design-tool controls composed 100% from FloatPrompt UI SDK parts (floatprompt-*):
// 1. Figma-style Gradient editor (Linear / Radial select, flip & rotate 90deg, draggable top stop pins, per-stop list)
// 2. Multi-layer Shadow / Effects stack (add, mute eye, undo-remove, drop/inner, X/Y/Blur/Spread + color picker)
// 3. Combined Border / Stroke (All sides vs Individual Top/Right/Bottom/Left, Solid/Dashed/Dotted + color picker)
// 4. CSS Token / Variable picker (searchable categorized popover with live swatches & resolved values)

import { bindDrag } from "@ui-sdk/core"
import type { BorderControl, GradientControl, ShadowsControl, TokenControl, TokenOption } from "../types.ts"
import {
  bindCoordinateInput,
  coordinatePairMarkup,
  bindDisclosureChevron,
  bindScrubSlider,
  controlRowMarkup,
  disclosureRowMarkup,
  iconActionMarkup,
  inlineSliderRowMarkup,
  optionListMarkup,
  optionRowMarkup,
  segmentedItemMarkup,
  segmentedMarkup,
  sliderMarkup,
  swatchEdge,
  swatchMarkup,
  tip,
  tokenPillMarkup,
} from "../primitives/index.ts"
import { bindColorPicker, colorPickerMarkup, parseHexRgba, rgbaToHex } from "./color-picker.ts"
import { attr, esc, flag } from "./html.ts"
import { chevron, EYE_CLOSED, EYE_OPEN, GRAD_FLIP, GRAD_ROTATE, PLUS, RESET_ICON, SIDES_ALL, SIDES_EACH } from "./icons.ts"
import { detailOf, PREVIEW_REASONS, type Listen } from "./registry.ts"

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))

const inlineSlider = (labelText: string, param: string, val: number, min: number, max: number, step: number, _unit: string, depth: number): string =>
  inlineSliderRowMarkup({ label: labelText, param, value: val, min, max, step, depth })

const swatchHtml = (color: string, shape: "square" | "circle" = "square"): string =>
  swatchMarkup(color, { shape, mode: "live" })

const BORDER_SOLID = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><line x1="2" y1="7" x2="12" y2="7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`
const BORDER_DASHED = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><line x1="2" y1="7" x2="12" y2="7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="2.5 2.5"/></svg>`
const BORDER_DOTTED = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><circle cx="3" cy="7" r="1" fill="currentColor"/><circle cx="7" cy="7" r="1" fill="currentColor"/><circle cx="11" cy="7" r="1" fill="currentColor"/></svg>`

const formatHexNoHash = (value: string): string => {
  const s = value.trim()
  return /^#[0-9a-f]{3,8}$/i.test(s) ? s.slice(1).toUpperCase() : s
}

const colorPopoverRow = (labelText: string, id: string, value: string, depth: number): string =>
  controlRowMarkup({
    depth,
    labelHtml: `<span class="floatprompt-label" aria-hidden="true">${esc(labelText)}</span>`,
    controlHtml:
      `<floatprompt-popover class="floatprompt-color" data-rich-color-pop>` +
      `<floatprompt-popover-trigger><button type="button" class="floatprompt-field floatprompt-colorfield" aria-label="${esc(labelText)}">${swatchHtml(value)}<span class="floatprompt-hex" data-live>${esc(formatHexNoHash(value))}</span></button></floatprompt-popover-trigger>` +
      `<floatprompt-popover-content class="floatprompt-popup" side="right" align="start"><floatprompt-popover-title class="floatprompt-hiddentitle">${esc(labelText)}</floatprompt-popover-title>${colorPickerMarkup({ id, name: labelText, value })}</floatprompt-popover-content>` +
      `</floatprompt-popover>`,
  })

function wireInlineColorPopover(
  container: HTMLElement,
  listen: Listen,
  handlers: { preview: (hex: string) => void; commit: (hex: string) => void },
  onDestroy?: (fn: () => void) => void,
): { sync: (hex: string) => void } {
  const picker = container.querySelector<HTMLElement>("floatprompt-color-picker")
  const swatchEl = container.querySelector<HTMLElement>(".floatprompt-colorfield .floatprompt-swatch")
  const hexEl = container.querySelector<HTMLElement>(".floatprompt-colorfield .floatprompt-hex")
  if (!picker) return { sync: () => undefined }
  const cp = bindColorPicker({ el: picker, listen, ...(onDestroy ? { onDestroy } : {}) })
  let syncing = false
  const paintField = (next: string) => {
    if (swatchEl) {
      swatchEl.style.setProperty("--fp-live-swatch", next)
      const edge = swatchEdge(next)
      if (edge) swatchEl.setAttribute("data-swatch-edge", edge)
      else swatchEl.removeAttribute("data-swatch-edge")
    }
    if (hexEl) hexEl.textContent = formatHexNoHash(next)
    cp.sync(next)
  }
  listen(picker, "valuechange", (e) => {
    if (syncing) return
    const d = detailOf(e)
    const next = String(d.value ?? "").trim()
    if (!next) return
    paintField(next)
    if (PREVIEW_REASONS.has(d.reason ?? "")) handlers.preview(next)
    else handlers.commit(next)
  })
  listen(picker, "valuecommit", (e) => {
    if (syncing) return
    const next = String(detailOf(e).value ?? "").trim()
    if (!next) return
    paintField(next)
    handlers.commit(next)
  })
  return {
    sync: (hex: string) => {
      syncing = true
      try {
        if (swatchEl) {
          swatchEl.style.setProperty("--fp-live-swatch", hex)
          const edge = swatchEdge(hex)
          if (edge) swatchEl.setAttribute("data-swatch-edge", edge)
          else swatchEl.removeAttribute("data-swatch-edge")
        }
        if (hexEl) hexEl.textContent = formatHexNoHash(hex)
        ;(picker as HTMLElement & { api?: { setValue?: (v: string) => void } }).api?.setValue?.(hex)
        cp.sync(hex)
      } finally {
        syncing = false
      }
    },
  }
}

// =============================================================================
// 1. FIGMA-STYLE GRADIENT EDITOR (Linear / Radial, Flip, Rotate 90deg, Top Pins & Stops List)
// =============================================================================

export interface GradientStop {
  color: string
  pos: number
}

export interface ParsedGradient {
  kind: "linear" | "radial"
  angle: number
  stops: GradientStop[]
}

const DEFAULT_GRADIENT: ParsedGradient = {
  kind: "linear",
  angle: 135,
  stops: [
    { color: "#FF24BD", pos: 0 },
    { color: "#3D5AFE", pos: 100 },
  ],
}

export function parseGradient(css: string): ParsedGradient {
  const s = (css || "").trim()
  const isRadial = /^radial-gradient\(/i.test(s)
  const innerMatch = /\(([\s\S]+)\)$/.exec(s)
  if (!innerMatch) return { kind: DEFAULT_GRADIENT.kind, angle: DEFAULT_GRADIENT.angle, stops: DEFAULT_GRADIENT.stops.map((st) => ({ ...st })) }
  const parts: string[] = []
  let depth = 0
  let start = 0
  const inner = innerMatch[1]!
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch === "(") depth++
    else if (ch === ")") depth--
    else if (ch === "," && depth === 0) {
      parts.push(inner.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(inner.slice(start).trim())

  let angle = 135
  let idx = 0
  if (!isRadial && parts[0]) {
    const degMatch = /^(-?\d+(?:\.\d+)?)deg$/i.exec(parts[0])
    if (degMatch) {
      angle = ((Math.round(Number(degMatch[1])) % 360) + 360) % 360
      idx = 1
    } else if (/^to\s+/i.test(parts[0])) {
      idx = 1
    }
  } else if (isRadial && parts[0] && /^(circle|ellipse|closest|farthest|at\b)/i.test(parts[0])) {
    idx = 1
  }

  const rawStops = parts.slice(idx).filter(Boolean)
  const stops: GradientStop[] = rawStops.map((raw, i) => {
    const colorMatch = /(#[0-9a-f]{3,8}|rgba?\([^)]+\))/i.exec(raw)
    const pctMatch = /(-?\d+(?:\.\d+)?)%/.exec(raw)
    const parsedCol = colorMatch ? parseHexRgba(colorMatch[1]!) : undefined
    const color = parsedCol ? rgbaToHex(parsedCol) : i === 0 ? "#FF24BD" : "#3D5AFE"
    const pos = pctMatch
      ? clamp(Math.round(Number(pctMatch[1])), 0, 100)
      : rawStops.length > 1
        ? Math.round((i / (rawStops.length - 1)) * 100)
        : 0
    return { color, pos }
  })
  if (stops.length < 2) {
    return { kind: isRadial ? "radial" : "linear", angle, stops: DEFAULT_GRADIENT.stops.map((st) => ({ ...st })) }
  }
  return { kind: isRadial ? "radial" : "linear", angle, stops }
}

export function formatGradient(g: ParsedGradient): string {
  const ordered = [...g.stops].sort((a, b) => a.pos - b.pos)
  const list = ordered.map((s) => `${s.color} ${clamp(Math.round(s.pos), 0, 100)}%`).join(", ")
  if (g.kind === "radial") return `radial-gradient(circle, ${list})`
  const deg = ((Math.round(g.angle) % 360) + 360) % 360
  return `linear-gradient(${deg}deg, ${list})`
}

function sampleColorAt(stops: readonly GradientStop[], pct: number): string {
  const sorted = [...stops].sort((a, b) => a.pos - b.pos)
  if (!sorted.length) return "#888888"
  if (pct <= sorted[0]!.pos) return sorted[0]!.color
  if (pct >= sorted[sorted.length - 1]!.pos) return sorted[sorted.length - 1]!.color
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!
    const b = sorted[i + 1]!
    if (pct >= a.pos && pct <= b.pos) {
      const ca = parseHexRgba(a.color)
      const cb = parseHexRgba(b.color)
      if (!ca || !cb || b.pos === a.pos) return a.color
      const t = (pct - a.pos) / (b.pos - a.pos)
      return rgbaToHex({
        r: Math.round(ca.r + (cb.r - ca.r) * t),
        g: Math.round(ca.g + (cb.g - ca.g) * t),
        b: Math.round(ca.b + (cb.b - ca.b) * t),
        a: ca.a + (cb.a - ca.a) * t,
      })
    }
  }
  return sorted[0]!.color
}

export function gradientMarkup(c: GradientControl, depth: number, _labelHtml: string, rowAttrsStr: string): string {
  const g = parseGradient(c.value)
  const open = c.open === true
  const name = c.label ?? c.id ?? "Gradient"
  const css = formatGradient(g)
  const barCss = `linear-gradient(90deg, ${[...g.stops]
    .sort((a, b) => a.pos - b.pos)
    .map((s) => `${s.color} ${s.pos}%`)
    .join(", ")})`

  const gradHead = disclosureRowMarkup({
    name,
    open,
    inlineChevron: false,
    rowClass: "floatprompt-gradhead",
    rowAttrs: rowAttrsStr,
    triggerWrapClass: "floatprompt-gradtrigwrap",
    triggerClass: "floatprompt-gradtrig",
    nameClass: "floatprompt-gradname",
    ariaLabel: name,
    leadHtml: swatchMarkup(css, { className: "floatprompt-gradswatch", gradient: true }),
    actionsHtml:
      `<span class="floatprompt-gradtools">` +
      iconActionMarkup({ icon: GRAD_FLIP, label: "Flip gradient", boxClass: "floatprompt-richicon", boxAttrs: " data-grad-flip" }) +
      iconActionMarkup({ icon: GRAD_ROTATE, label: "Rotate gradient 90°", tipText: "Rotate 90°", boxClass: "floatprompt-richicon", boxAttrs: " data-grad-rot" }) +
      `<span class="floatprompt-gradchev" aria-hidden="true">${chevron(open ? 1 : 0)}</span>` +
      `</span>`,
  })

  return (
    `<floatprompt-collapsible class="floatprompt-gradbox"${attr("data-id", c.id ?? "")}${attr("data-depth", depth)} data-tone="open"${flag("default-open", open)}>` +
    gradHead +
    `<floatprompt-collapsible-panel class="floatprompt-gradbody"${flag("hidden", !open)}>` +
    segmentedMarkup({
      label: `${name} type`,
      value: g.kind,
      className: "floatprompt-gradkind",
      itemsHtml:
        segmentedItemMarkup({ value: "linear", contentHtml: "Linear" }) +
        segmentedItemMarkup({ value: "radial", contentHtml: "Radial" }),
    }) +
    `<div class="floatprompt-gradstage">` +
    `<div class="floatprompt-gradpins" data-grad-pins></div>` +
    `<div class="floatprompt-gradbar" data-grad-bar style="--fp-live-grad-bar:${esc(barCss)}"></div>` +
    `</div>` +
    `<div class="floatprompt-gradstopshead">` +
    tip(
      `<floatprompt-button class="floatprompt-addrowbox" data-grad-add><button type="button" class="floatprompt-addrow" aria-label="Add stop"><span class="floatprompt-label">Stops</span><span class="floatprompt-iconbox floatprompt-addplus" aria-hidden="true">${PLUS}</span></button></floatprompt-button>`,
      "Add stop",
      { className: "floatprompt-addrowwrap" },
    ) +
    `</div>` +
    `<div class="floatprompt-gradlist" data-grad-list></div>` +
    `</floatprompt-collapsible-panel>` +
    `</floatprompt-collapsible>`
  )
}

interface StringBoxEl extends HTMLElement {
  __fpRichApi?: { setValue: (v: string, emit?: boolean) => boolean }
}

export function bindGradient(
  box: HTMLElement,
  listen: Listen,
  opts: { initial: string; preview: (v: string) => void; commit: (v: string) => void; onDestroy?: (fn: () => void) => void },
): void {
  let state = parseGradient(opts.initial)
  let selectedIdx = 0
  let syncing = false
  let stopDrag: (() => void) | undefined
  let pinCleanups: Array<() => void> = []
  let stopCleanups: Array<() => void> = []
  const baseId = box.dataset.id ?? "grad"

  opts.onDestroy?.(() => {
    stopDrag?.()
    stopDrag = undefined
    for (const fn of pinCleanups) fn()
    pinCleanups = []
    for (const fn of stopCleanups) fn()
    stopCleanups = []
  })

  const swatchEl = box.querySelector<HTMLElement>(".floatprompt-gradswatch")
  const chevEl = box.querySelector<HTMLElement>(".floatprompt-gradchev")
  const trigBtn = box.querySelector<HTMLButtonElement>(".floatprompt-gradtrig")
  const kindEl = box.querySelector<HTMLElementTagNameMap["floatprompt-segmented-control"]>(".floatprompt-gradkind")
  const flipBox = box.querySelector<HTMLElement>("[data-grad-flip]")
  const rotBox = box.querySelector<HTMLElement>("[data-grad-rot]")
  const rotBtn = rotBox?.querySelector<HTMLButtonElement>("button")
  const addBox = box.querySelector<HTMLElement>("[data-grad-add]")
  const pinsEl = box.querySelector<HTMLElement>("[data-grad-pins]")
  const barEl = box.querySelector<HTMLElement>("[data-grad-bar]")
  const listEl = box.querySelector<HTMLElement>("[data-grad-list]")

  bindDisclosureChevron(box, listen, { chevronSelector: ".floatprompt-gradchev" })
  if (chevEl && trigBtn) {
    listen(chevEl, "click", () => trigBtn.click())
  }

  const updateBarGradient = () => {
    const css = formatGradient(state)
    if (swatchEl) swatchEl.style.setProperty("--fp-live-grad", css)
    if (barEl) {
      const barCss = `linear-gradient(90deg, ${[...state.stops]
        .sort((a, b) => a.pos - b.pos)
        .map((s) => `${s.color} ${s.pos}%`)
        .join(", ")})`
      barEl.style.setProperty("--fp-live-grad-bar", barCss)
    }
  }

  const paintPins = () => {
    for (const fn of pinCleanups) fn()
    pinCleanups = []
    if (!pinsEl) return
    pinsEl.innerHTML = state.stops
      .map((s, idx) => {
        const edge = swatchEdge(s.color)
        return (
          `<floatprompt-button class="floatprompt-gradstop" data-stop-idx="${idx}"${flag("data-active", idx === selectedIdx)} style="--fp-live-stop-frac:${(s.pos / 100).toFixed(4)};--fp-live-swatch:${esc(s.color)}">` +
          `<button type="button" class="floatprompt-gradpin"${edge ? ` data-swatch-edge="${edge}"` : ""} aria-label="Color stop ${idx + 1} at ${s.pos}%">` +
          `<svg class="floatprompt-gradpinsvg" viewBox="0 0 20 26" fill="none" aria-hidden="true">` +
          `<path class="floatprompt-gradpinbody" d="M6 0.5 H14 A5.5 5.5 0 0 1 19.5 6 V14 A5.5 5.5 0 0 1 14 19.5 Q12.8 19.5 12.1 20.7 L10.35 25.1 Q10 25.7 9.65 25.1 L7.9 20.7 Q7.2 19.5 6 19.5 A5.5 5.5 0 0 1 0.5 14 V6 A5.5 5.5 0 0 1 6 0.5 Z" />` +
          `</svg>` +
          `<span class="floatprompt-gradpinchip" aria-hidden="true"></span>` +
          `</button></floatprompt-button>`
        )
      })
      .join("")
    for (const stopWrap of pinsEl.querySelectorAll<HTMLElement>(".floatprompt-gradstop")) {
      const idx = Number(stopWrap.dataset.stopIdx)
      const btn = stopWrap.querySelector<HTMLButtonElement>("button")
      if (!btn) continue
      const onDown = (e: PointerEvent) => {
        if (e.button !== 0) return
        e.stopPropagation()
        selectedIdx = idx
        syncActiveMarkers()
        const trackRect = (barEl ?? pinsEl).getBoundingClientRect()
        const before = state.stops[idx]!.pos
        stopDrag?.()
        stopDrag = bindDrag(btn, e, {
          threshold: 2,
          cancelOnEscape: true,
          onMove: ({ x }) => {
            const pct = trackRect.width > 0 ? clamp(Math.round(((x - trackRect.left) / trackRect.width) * 100), 0, 100) : before
            state.stops[selectedIdx]!.pos = pct
            stopWrap.style.setProperty("--fp-live-stop-frac", (pct / 100).toFixed(4))
            const rowSlider = listEl?.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>(`.floatprompt-gradrow[data-stop-row="${selectedIdx}"] floatprompt-slider`)
            if (rowSlider && rowSlider.api?.getValue?.() !== pct) {
              syncing = true
              try {
                rowSlider.api?.setValue?.(pct)
              } finally {
                syncing = false
              }
            }
            updateBarGradient()
            opts.preview(formatGradient(state))
          },
          onEnd: (_ev, canceled) => {
            stopDrag = undefined
            if (canceled) {
              state.stops[selectedIdx]!.pos = before
              paint(false)
              opts.preview(formatGradient(state))
              return
            }
            opts.commit(formatGradient(state))
          },
        })
      }
      btn.addEventListener("pointerdown", onDown)
      pinCleanups.push(() => btn.removeEventListener("pointerdown", onDown))
    }
  }

  const syncActiveMarkers = () => {
    if (pinsEl) {
      for (const el of pinsEl.querySelectorAll<HTMLElement>(".floatprompt-gradstop")) {
        el.toggleAttribute("data-active", Number(el.dataset.stopIdx) === selectedIdx)
      }
    }
    if (listEl) {
      for (const el of listEl.querySelectorAll<HTMLElement>(".floatprompt-gradrow")) {
        el.toggleAttribute("data-active", Number(el.dataset.stopRow) === selectedIdx)
      }
    }
  }

  const renderRows = () => {
    for (const fn of stopCleanups) fn()
    stopCleanups = []
    if (!listEl) return
    const canRemove = state.stops.length > 2
    listEl.innerHTML = state.stops
      .map(
        (s, idx) =>
          `<div class="floatprompt-gradrow" data-stop-row="${idx}"${flag("data-active", idx === selectedIdx)}>` +
          `<floatprompt-popover class="floatprompt-color floatprompt-gradcolpop">` +
          `<floatprompt-popover-trigger><button type="button" class="floatprompt-field floatprompt-colorfield floatprompt-gradcolbtn" aria-label="Stop ${idx + 1} color">${swatchHtml(s.color)}<span class="floatprompt-hex" data-live>${esc(formatHexNoHash(s.color))}</span></button></floatprompt-popover-trigger>` +
          `<floatprompt-popover-content class="floatprompt-popup" side="right" align="start"><floatprompt-popover-title class="floatprompt-hiddentitle">Stop ${idx + 1}</floatprompt-popover-title>${colorPickerMarkup({ id: `${baseId}-st-${idx}`, name: `Stop ${idx + 1}`, value: s.color })}</floatprompt-popover-content>` +
          `</floatprompt-popover>` +
          `<div class="floatprompt-gradstopval">` +
          sliderMarkup({
            className: "floatprompt-gradslider",
            ariaLabel: `Stop ${idx + 1} position`,
            value: s.pos,
            min: 0,
            max: 100,
            step: 1,
          }) +
          iconActionMarkup({
            icon: RESET_ICON,
            label: "Remove stop",
            disabled: !canRemove,
            boxClass: "floatprompt-richicon floatprompt-graddel",
            boxAttrs: attr("data-stop-del", idx),
          }) +
          `</div>` +
          `</div>`,
      )
      .join("")

    const stopListen: Listen = (el, type, fn, cap = false) => {
      el.addEventListener(type, fn, cap)
      stopCleanups.push(() => el.removeEventListener(type, fn, cap))
    }
    const onStopDestroy = (fn: () => void) => stopCleanups.push(fn)
    for (const row of listEl.querySelectorAll<HTMLElement>(".floatprompt-gradrow")) {
      const idx = Number(row.dataset.stopRow)
      stopListen(row, "pointerdown", () => {
        if (selectedIdx !== idx) {
          selectedIdx = idx
          syncActiveMarkers()
        }
      })
      const sl = row.querySelector<HTMLElement>("floatprompt-slider")
      if (sl) {
        bindScrubSlider(sl, stopListen, onStopDestroy)
        stopListen(sl, "valuechange", (e) => {
          if (syncing) return
          const d = detailOf(e)
          const n = clamp(Math.round(Number(d.value)), 0, 100)
          if (!Number.isFinite(n) || !state.stops[idx]) return
          state.stops[idx]!.pos = n
          const pin = pinsEl?.querySelector<HTMLElement>(`.floatprompt-gradstop[data-stop-idx="${idx}"]`)
          pin?.style.setProperty("--fp-live-stop-frac", (n / 100).toFixed(4))
          updateBarGradient()
          if (PREVIEW_REASONS.has(d.reason ?? "")) opts.preview(formatGradient(state))
          else opts.commit(formatGradient(state))
        })
        stopListen(sl, "valuecommit", () => {
          if (!syncing) opts.commit(formatGradient(state))
        })
      }
      const applyStopColor = (hex: string, commit: boolean) => {
        if (!state.stops[idx]) return
        state.stops[idx]!.color = hex
        const pin = pinsEl?.querySelector<HTMLElement>(`.floatprompt-gradstop[data-stop-idx="${idx}"]`)
        pin?.style.setProperty("--fp-live-swatch", hex)
        updateBarGradient()
        if (commit) opts.commit(formatGradient(state))
        else opts.preview(formatGradient(state))
      }
      wireInlineColorPopover(
        row,
        stopListen,
        {
          preview: (hex) => applyStopColor(hex, false),
          commit: (hex) => applyStopColor(hex, true),
        },
        onStopDestroy,
      )
      const delBox = row.querySelector<HTMLElement>("[data-stop-del]")
      if (delBox) {
        stopListen(delBox, "action", () => {
          if (state.stops.length <= 2) return
          state.stops.splice(idx, 1)
          selectedIdx = clamp(selectedIdx, 0, state.stops.length - 1)
          paint(true)
        })
      }
    }
  }

  const paint = (emitCommit: boolean) => {
    selectedIdx = clamp(selectedIdx, 0, Math.max(0, state.stops.length - 1))
    updateBarGradient()
    if (rotBtn) rotBtn.disabled = state.kind === "radial"
    syncing = true
    try {
      if (kindEl && kindEl.api?.getValue?.() !== state.kind) kindEl.api?.setValue?.(state.kind)
    } finally {
      syncing = false
    }
    paintPins()
    renderRows()
    if (emitCommit) opts.commit(formatGradient(state))
  }

  const sortStopsKeepingSelection = () => {
    const active = state.stops[selectedIdx]
    state.stops.sort((a, b) => a.pos - b.pos)
    const nextIdx = active ? state.stops.indexOf(active) : 0
    selectedIdx = nextIdx >= 0 ? nextIdx : 0
  }

  const addStopAt = (pct: number) => {
    const color = sampleColorAt(state.stops, pct)
    state.stops.push({ color, pos: pct })
    selectedIdx = state.stops.length - 1
    sortStopsKeepingSelection()
    paint(true)
  }

  if (barEl) {
    listen(barEl, "pointerdown", (e) => {
      const p = e as PointerEvent
      if (p.button !== 0) return
      const rect = barEl.getBoundingClientRect()
      const pct = rect.width > 0 ? clamp(Math.round(((p.clientX - rect.left) / rect.width) * 100), 0, 100) : 50
      addStopAt(pct)
    })
  }
  if (kindEl) {
    listen(kindEl, "valuechange", (e) => {
      if (syncing) return
      const v = detailOf(e).value
      if (v !== "linear" && v !== "radial") return
      state.kind = v
      paint(true)
    })
  }
  if (flipBox) {
    listen(flipBox, "action", () => {
      const active = state.stops[selectedIdx]
      state.stops = state.stops.map((s) => ({ color: s.color, pos: 100 - s.pos }))
      state.stops.sort((a, b) => a.pos - b.pos)
      if (active) {
        const flippedPos = 100 - active.pos
        const found = state.stops.findIndex((s) => s.color === active.color && s.pos === flippedPos)
        selectedIdx = found >= 0 ? found : 0
      }
      paint(true)
    })
  }
  if (rotBox) {
    listen(rotBox, "action", () => {
      if (state.kind === "radial") return
      state.angle = (state.angle + 90) % 360
      paint(true)
    })
  }
  if (addBox) {
    listen(addBox, "action", () => {
      const sorted = [...state.stops].sort((a, b) => a.pos - b.pos)
      let bestGap = -1
      let mid = 50
      for (let i = 0; i < sorted.length - 1; i++) {
        const gap = sorted[i + 1]!.pos - sorted[i]!.pos
        if (gap > bestGap) {
          bestGap = gap
          mid = Math.round((sorted[i]!.pos + sorted[i + 1]!.pos) / 2)
        }
      }
      addStopAt(mid)
    })
  }

  paint(false)
  ;(box as StringBoxEl).__fpRichApi = {
    setValue: (v: string, emit = true) => {
      state = parseGradient(v)
      paint(false)
      // Reset and history must restore the exact CSS string the store compares with the source.
      if (emit) opts.commit(v)
      return true
    },
  }
}

// =============================================================================
// 2. MULTI-LAYER SHADOW / EFFECTS STACK (Add, Eye Mute, Undo Remove, Drop/Inner)
// =============================================================================

export interface ShadowLayer {
  inset: boolean
  x: number
  y: number
  blur: number
  spread: number
  color: string
  enabled: boolean
}

export function parseShadows(css: string): ShadowLayer[] {
  const s = (css || "").trim()
  if (!s || s === "none") return []
  const layers: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === "(") depth++
    else if (ch === ")") depth--
    else if (ch === "," && depth === 0) {
      layers.push(s.slice(start, i).trim())
      start = i + 1
    }
  }
  layers.push(s.slice(start).trim())
  return layers.filter(Boolean).map((raw) => {
    const inset = /\binset\b/i.test(raw)
    const withoutInset = raw.replace(/\binset\b/gi, "").trim()
    const colorMatch = /(#[0-9a-f]{3,8}|rgba?\([^)]+\))/i.exec(withoutInset)
    const parsedCol = colorMatch ? parseHexRgba(colorMatch[1]!) : undefined
    const color = parsedCol ? rgbaToHex(parsedCol) : "#00000033"
    const nums = withoutInset
      .replace(/(#[0-9a-f]{3,8}|rgba?\([^)]+\))/gi, "")
      .trim()
      .split(/\s+/)
      .map((t) => parseFloat(t))
      .filter((n) => Number.isFinite(n))
    return {
      inset,
      x: Math.round(nums[0] ?? 0),
      y: Math.round(nums[1] ?? 8),
      blur: Math.max(0, Math.round(nums[2] ?? 24)),
      spread: Math.round(nums[3] ?? 0),
      color,
      enabled: true,
    }
  })
}

export function formatShadows(layers: ShadowLayer[]): string {
  const active = layers.filter((l) => l.enabled)
  if (!active.length) return "none"
  return active
    .map((l) => `${l.inset ? "inset " : ""}${l.x}px ${l.y}px ${l.blur}px ${l.spread}px ${l.color}`)
    .join(", ")
}

export function shadowsMarkup(c: ShadowsControl, depth: number): string {
  const name = c.label ?? c.id ?? "Shadows"
  return (
    `<div class="floatprompt-shadowbox"${attr("data-id", c.id ?? "")}${attr("data-depth", depth)} data-tone="open">` +
    `<div class="floatprompt-shadowtop">` +
    tip(
      `<floatprompt-button class="floatprompt-addrowbox" data-shadow-add><button type="button" class="floatprompt-addrow" aria-label="Add shadow"><span class="floatprompt-label">${esc(name)}</span><span class="floatprompt-iconbox floatprompt-addplus" aria-hidden="true">${PLUS}</span></button></floatprompt-button>`,
      "Add shadow",
      { className: "floatprompt-addrowwrap" },
    ) +
    `</div>` +
    `<div class="floatprompt-shadowlist" data-shadow-list></div>` +
    `</div>`
  )
}

export function bindShadows(
  box: HTMLElement,
  listen: Listen,
  opts: { initial: string; preview: (v: string) => void; commit: (v: string) => void; onDestroy?: (fn: () => void) => void },
): void {
  let layers = parseShadows(opts.initial)
  const depth = Number(box.getAttribute("data-depth") ?? 0)
  const addBox = box.querySelector<HTMLElement>("[data-shadow-add]")
  const listEl = box.querySelector<HTMLElement>("[data-shadow-list]")
  const openSet = new Set<number>([0])
  let layerCleanups: Array<() => void> = []

  opts.onDestroy?.(() => {
    for (const fn of layerCleanups) fn()
    layerCleanups = []
  })

  const renderList = () => {
    for (const fn of layerCleanups) fn()
    layerCleanups = []
    if (!listEl) return
    if (!layers.length) {
      listEl.innerHTML = `<span class="floatprompt-waithint">No shadows</span>`
      return
    }
    listEl.innerHTML = layers
      .map((l, idx) => {
        const isOpen = openSet.has(idx)
        const title = `Shadow ${idx + 1}`
        const shadowHead = disclosureRowMarkup({
          name: title,
          open: isOpen,
          inlineChevron: false,
          rowClass: "floatprompt-shadowhead",
          triggerWrapClass: "floatprompt-shadowtrigwrap",
          triggerClass: "floatprompt-shadowtrig",
          nameClass: "floatprompt-shadowsum",
          leadHtml: swatchHtml(l.color),
          actionsHtml:
            `<span class="floatprompt-shadowacts">` +
            iconActionMarkup({
              toggle: true,
              pressed: !l.enabled,
              icon: `${EYE_OPEN}${EYE_CLOSED}`,
              label: `${l.enabled ? "Hide" : "Show"} shadow`,
              boxClass: "floatprompt-eyebox floatprompt-shadoweye",
              boxAttrs: attr("data-layer-eye", idx),
              buttonClass: "floatprompt-resetbtn floatprompt-eyebtn",
            }) +
            iconActionMarkup({
              icon: RESET_ICON,
              label: "Remove shadow",
              boxClass: "floatprompt-richicon floatprompt-shadowdel",
              boxAttrs: attr("data-layer-del", idx),
            }) +
            `<span class="floatprompt-shadowchev" aria-hidden="true">${chevron(isOpen ? 1 : 0)}</span>` +
            `</span>`,
        })
        return (
          `<floatprompt-collapsible class="floatprompt-well floatprompt-shadowlayer" data-layer="${idx}"${flag("data-muted", !l.enabled)}${flag("default-open", isOpen)}>` +
          shadowHead +
          `<floatprompt-collapsible-panel class="floatprompt-stack"${flag("hidden", !isOpen)}>` +
          controlRowMarkup({
            depth: depth + 1,
            labelHtml: `<span class="floatprompt-label" aria-hidden="true">Type</span>`,
            controlHtml: segmentedMarkup({
              label: "Shadow type",
              value: l.inset ? "inner" : "drop",
              attrs: attr("data-layer-kind", idx),
              itemsHtml:
                segmentedItemMarkup({ value: "drop", contentHtml: "Drop" }) +
                segmentedItemMarkup({ value: "inner", contentHtml: "Inner" }),
            }),
          }) +
          controlRowMarkup({
            depth: depth + 1,
            align: "bottom",
            labelHtml: `<span class="floatprompt-label" aria-hidden="true">Offset</span>`,
            controlHtml: coordinatePairMarkup(`${title} offset`, { label: "X", value: l.x }, { label: "Y", value: l.y }),
          }) +
          `${inlineSlider("Blur", "blur", l.blur, 0, 80, 1, "px", depth + 1)}` +
          `${inlineSlider("Spread", "spread", l.spread, -32, 32, 1, "px", depth + 1)}` +
          `${colorPopoverRow("Color", `${box.dataset.id ?? "sh"}-c-${idx}`, l.color, depth + 1)}` +
          `</floatprompt-collapsible-panel>` +
          `</floatprompt-collapsible>`
        )
      })
      .join("")

    const layerListen: Listen = (el, type, fn, cap = false) => {
      el.addEventListener(type, fn, cap)
      layerCleanups.push(() => el.removeEventListener(type, fn, cap))
    }
    const onLayerDestroy = (fn: () => void) => layerCleanups.push(fn)
    for (const card of listEl.querySelectorAll<HTMLElement>(".floatprompt-shadowlayer")) {
      const idx = Number(card.dataset.layer)
      const swEl = card.querySelector<HTMLElement>(".floatprompt-shadowtrig .floatprompt-swatch")
      const updateSwatch = () => {
        const cur = layers[idx]
        if (!cur || !swEl) return
        swEl.style.setProperty("--fp-live-swatch", cur.color)
        const edge = swatchEdge(cur.color)
        if (edge) swEl.setAttribute("data-swatch-edge", edge)
        else swEl.removeAttribute("data-swatch-edge")
      }
      layerListen(card, "openchange", (e) => {
        const open = detailOf(e).value === true
        if (open) openSet.add(idx)
        else openSet.delete(idx)
        const ch = card.querySelector<HTMLElement>(".floatprompt-shadowchev")
        if (ch) ch.innerHTML = chevron(open ? 1 : 0)
      })
      const eye = card.querySelector<HTMLElement>("[data-layer-eye]")
      if (eye) {
        layerListen(eye, "pressedchange", (e) => {
          const muted = detailOf(e).value === true
          layers[idx]!.enabled = !muted
          card.toggleAttribute("data-muted", muted)
          opts.commit(formatShadows(layers))
        })
      }
      const del = card.querySelector<HTMLElement>("[data-layer-del]")
      if (del) {
        layerListen(del, "action", () => {
          layers.splice(idx, 1)
          openSet.clear()
          if (layers.length) openSet.add(Math.min(idx, layers.length - 1))
          renderList()
          opts.commit(formatShadows(layers))
        })
      }
      const kind = card.querySelector<HTMLElement>("[data-layer-kind]")
      if (kind) {
        layerListen(kind, "valuechange", (e) => {
          layers[idx]!.inset = detailOf(e).value === "inner"
          opts.commit(formatShadows(layers))
        })
      }
      for (const axis of ["x", "y"] as const) {
        const input = card.querySelector<HTMLInputElement>(`[data-axis="${axis}"] .floatprompt-padnum`)!
        bindCoordinateInput(input, layerListen, {
          min: -48, max: 48, step: 1, onDestroy: onLayerDestroy,
          read: () => layers[idx]![axis],
          preview: (n) => {
            layers[idx]![axis] = n
            opts.preview(formatShadows(layers))
          },
          commit: (n) => {
            layers[idx]![axis] = n
            opts.commit(formatShadows(layers))
          },
        })
      }
      for (const param of ["blur", "spread"] as const) {
        const sl = card.querySelector<HTMLElement>(`[data-param="${param}"] floatprompt-slider`)
        if (sl) {
          bindScrubSlider(sl, layerListen, onLayerDestroy)
          layerListen(sl, "valuechange", (e) => {
            const d = detailOf(e)
            const n = Number(d.value)
            if (!Number.isFinite(n)) return
            layers[idx]![param] = Math.round(n)
            if (PREVIEW_REASONS.has(d.reason ?? "")) opts.preview(formatShadows(layers))
            else opts.commit(formatShadows(layers))
          })
          layerListen(sl, "valuecommit", () => opts.commit(formatShadows(layers)))
        }
      }
      const panel = card.querySelector<HTMLElement>("floatprompt-collapsible-panel")
      if (panel) {
        const applyShadowColor = (hex: string, commit: boolean) => {
          layers[idx]!.color = hex
          updateSwatch()
          if (commit) opts.commit(formatShadows(layers))
          else opts.preview(formatShadows(layers))
        }
        wireInlineColorPopover(
          panel,
          layerListen,
          {
            preview: (hex) => applyShadowColor(hex, false),
            commit: (hex) => applyShadowColor(hex, true),
          },
          onLayerDestroy,
        )
      }
    }
  }

  if (addBox) {
    listen(addBox, "action", () => {
      layers.push({ inset: false, x: 0, y: 12, blur: 28, spread: -4, color: "#00000033", enabled: true })
      openSet.clear()
      openSet.add(layers.length - 1)
      renderList()
      opts.commit(formatShadows(layers))
    })
  }

  renderList()
  ;(box as StringBoxEl).__fpRichApi = {
    setValue: (v: string, emit = true) => {
      layers = parseShadows(v)
      renderList()
      if (emit) opts.commit(v)
      return true
    },
  }
}

// =============================================================================
// 3. COMBINED BORDER / STROKE (All Sides vs Individual Top / Right / Bottom / Left)
// =============================================================================

export interface ParsedBorder {
  mode: "all" | "sides"
  top: number
  right: number
  bottom: number
  left: number
  style: "solid" | "dashed" | "dotted"
  color: string
}

export function parseBorder(css: string, preferredMode?: "all" | "sides"): ParsedBorder {
  const s = (css || "").trim()
  const styleMatch = /\b(solid|dashed|dotted)\b/i.exec(s)
  const style = (styleMatch?.[1]?.toLowerCase() ?? "solid") as ParsedBorder["style"]
  const colorMatch = /(#[0-9a-f]{3,8}|rgba?\([^)]+\))/i.exec(s)
  const parsedCol = colorMatch ? parseHexRgba(colorMatch[1]!) : undefined
  const color = parsedCol ? rgbaToHex(parsedCol) : "#FFFFFF29"
  const widths = s
    .replace(/\b(solid|dashed|dotted)\b/gi, "")
    .replace(/(#[0-9a-f]{3,8}|rgba?\([^)]+\))/gi, "")
    .trim()
    .split(/\s+/)
    .map((t) => parseFloat(t))
    .filter((n) => Number.isFinite(n))
    .map((n) => clamp(Math.round(n), 0, 24))
  const top = widths[0] ?? 1
  const right = widths[1] ?? top
  const bottom = widths[2] ?? top
  const left = widths[3] ?? right
  const uniform = top === right && top === bottom && top === left
  const mode: "all" | "sides" = preferredMode ?? (uniform ? "all" : "sides")
  return { mode, top, right, bottom, left, style, color }
}

export function formatBorder(b: ParsedBorder): string {
  if (b.mode === "all" || (b.top === b.right && b.top === b.bottom && b.top === b.left)) {
    return `${b.top}px ${b.style} ${b.color}`
  }
  return `${b.top}px ${b.right}px ${b.bottom}px ${b.left}px ${b.style} ${b.color}`
}

/** Expands a border control value into valid CSS longhand values (`border-width`, `border-style`, `border-color`). */
export function borderLonghands(css: string): { width: string; style: string; color: string } {
  const b = parseBorder(css)
  const uniform = b.top === b.right && b.top === b.bottom && b.top === b.left
  return {
    width: uniform ? `${b.top}px` : `${b.top}px ${b.right}px ${b.bottom}px ${b.left}px`,
    style: b.style,
    color: b.color,
  }
}

export function borderMarkup(c: BorderControl, depth: number): string {
  const b = parseBorder(c.value, c.mode)
  const name = c.label ?? c.id ?? "Border"
  const sideItem = (val: "all" | "sides", lbl: string, icon: string) =>
    segmentedItemMarkup({ value: val, contentHtml: icon, tipText: lbl, ariaLabel: `${name}: ${lbl}` })
  const styleItem = (val: "solid" | "dashed" | "dotted", lbl: string, icon: string) =>
    segmentedItemMarkup({ value: val, contentHtml: icon, tipText: lbl, ariaLabel: `${name}: ${lbl}` })
  return (
    `<div class="floatprompt-borderbox"${attr("data-id", c.id ?? "")}${attr("data-depth", depth)} data-tone="open">` +
    controlRowMarkup({
      depth,
      labelHtml: `<span class="floatprompt-label" aria-hidden="true">Style</span>`,
      controlHtml: segmentedMarkup({
        label: `${name} style`,
        value: b.style,
        className: "floatprompt-sidesmode",
        attrs: " data-border-style",
        itemsHtml: `${styleItem("solid", "Solid", BORDER_SOLID)}${styleItem("dashed", "Dashed", BORDER_DASHED)}${styleItem("dotted", "Dotted", BORDER_DOTTED)}`,
      }),
    }) +
    `${colorPopoverRow("Color", `${c.id ?? "border"}-color`, b.color, depth)}` +
    controlRowMarkup({
      depth,
      labelHtml: `<span class="floatprompt-label" aria-hidden="true">Sides</span>`,
      controlHtml: segmentedMarkup({
        label: `${name} sides`,
        value: b.mode,
        className: "floatprompt-sidesmode",
        attrs: " data-border-mode",
        itemsHtml: `${sideItem("all", "All sides", SIDES_ALL)}${sideItem("sides", "Each side", SIDES_EACH)}`,
      }),
    }) +
    `<div class="floatprompt-border-all"${flag("hidden", b.mode !== "all")}>${inlineSlider("Width", "all", b.top, 0, 16, 1, "px", depth)}</div>` +
    `<div class="floatprompt-border-sides"${flag("hidden", b.mode !== "sides")}>` +
    `${inlineSlider("Top", "top", b.top, 0, 16, 1, "px", depth)}` +
    `${inlineSlider("Right", "right", b.right, 0, 16, 1, "px", depth)}` +
    `${inlineSlider("Bottom", "bottom", b.bottom, 0, 16, 1, "px", depth)}` +
    `${inlineSlider("Left", "left", b.left, 0, 16, 1, "px", depth)}` +
    `</div>` +
    `</div>`
  )
}

export function bindBorder(
  box: HTMLElement,
  listen: Listen,
  opts: { initial: string; preferredMode?: "all" | "sides"; preview: (v: string) => void; commit: (v: string) => void; onDestroy?: (fn: () => void) => void },
): void {
  let state = parseBorder(opts.initial, opts.preferredMode)
  let syncing = false
  const registerCleanup = opts.onDestroy ?? (() => {})

  const modeEl = box.querySelector<HTMLElementTagNameMap["floatprompt-segmented-control"]>("[data-border-mode]")
  const styleEl = box.querySelector<HTMLElementTagNameMap["floatprompt-segmented-control"]>("[data-border-style]")
  const allWrap = box.querySelector<HTMLElement>(".floatprompt-border-all")
  const sidesWrap = box.querySelector<HTMLElement>(".floatprompt-border-sides")
  const slAll = allWrap?.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>("floatprompt-slider")
  const sideSliders = {
    top: sidesWrap?.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>('[data-param="top"] floatprompt-slider'),
    right: sidesWrap?.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>('[data-param="right"] floatprompt-slider'),
    bottom: sidesWrap?.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>('[data-param="bottom"] floatprompt-slider'),
    left: sidesWrap?.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>('[data-param="left"] floatprompt-slider'),
  }
  const colorApi = wireInlineColorPopover(
    box,
    listen,
    {
      preview: (hex) => {
        if (syncing) return
        state.color = hex
        opts.preview(formatBorder(state))
      },
      commit: (hex) => {
        if (syncing) return
        state.color = hex
        opts.commit(formatBorder(state))
      },
    },
    registerCleanup,
  )

  const paint = () => {
    if (allWrap) allWrap.hidden = state.mode !== "all"
    if (sidesWrap) sidesWrap.hidden = state.mode !== "sides"
    syncing = true
    try {
      if (modeEl && modeEl.api?.getValue?.() !== state.mode) modeEl.api?.setValue?.(state.mode)
      if (styleEl && styleEl.api?.getValue?.() !== state.style) styleEl.api?.setValue?.(state.style)
      if (slAll && slAll.api?.getValue?.() !== state.top) slAll.api?.setValue?.(state.top)
      for (const k of ["top", "right", "bottom", "left"] as const) {
        const s = sideSliders[k]
        if (s && s.api?.getValue?.() !== state[k]) s.api?.setValue?.(state[k])
      }
      colorApi.sync(state.color)
    } finally {
      syncing = false
    }
  }

  if (modeEl) {
    listen(modeEl, "valuechange", (e) => {
      if (syncing) return
      const next = detailOf(e).value === "sides" ? "sides" : "all"
      state.mode = next
      if (next === "all") state.right = state.bottom = state.left = state.top
      paint()
      opts.commit(formatBorder(state))
    })
  }
  if (styleEl) {
    listen(styleEl, "valuechange", (e) => {
      if (syncing) return
      const v = String(detailOf(e).value ?? "")
      if (v !== "solid" && v !== "dashed" && v !== "dotted") return
      state.style = v
      opts.commit(formatBorder(state))
    })
  }
  if (slAll) {
    bindScrubSlider(slAll, listen, registerCleanup)
    listen(slAll, "valuechange", (e) => {
      if (syncing) return
      const d = detailOf(e)
      const n = clamp(Math.round(Number(d.value)), 0, 16)
      if (!Number.isFinite(n)) return
      state.top = state.right = state.bottom = state.left = n
      if (PREVIEW_REASONS.has(d.reason ?? "")) opts.preview(formatBorder(state))
      else opts.commit(formatBorder(state))
    })
    listen(slAll, "valuecommit", () => {
      if (!syncing) opts.commit(formatBorder(state))
    })
  }
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const sl = sideSliders[side]
    if (!sl) continue
    bindScrubSlider(sl, listen, registerCleanup)
    listen(sl, "valuechange", (e) => {
      if (syncing) return
      const d = detailOf(e)
      const n = clamp(Math.round(Number(d.value)), 0, 16)
      if (!Number.isFinite(n)) return
      state[side] = n
      if (PREVIEW_REASONS.has(d.reason ?? "")) opts.preview(formatBorder(state))
      else opts.commit(formatBorder(state))
    })
    listen(sl, "valuecommit", () => {
      if (!syncing) opts.commit(formatBorder(state))
    })
  }

  paint()
  ;(box as StringBoxEl).__fpRichApi = {
    setValue: (v: string, emit = true) => {
      state = parseBorder(v)
      paint()
      if (emit) opts.commit(v)
      return true
    },
  }
}

// =============================================================================
// 4. CSS TOKEN / VARIABLE PICKER (Inline Collapsible Picker)
// =============================================================================

export function tokenMarkup(c: TokenControl, depth: number, _labelHtml: string, rowAttrsStr: string): string {
  const name = c.label ?? c.id ?? "Token"
  const open = c.open === true
  const active = c.tokens.find((t) => t.name === c.value) ?? c.tokens[0]
  const grouped = new Map<string, TokenOption[]>()
  for (const t of c.tokens) {
    const g = t.group ?? ""
    if (!grouped.has(g)) grouped.set(g, [])
    grouped.get(g)!.push(t)
  }
  const multiGroup = grouped.size > 1
  const items = [...grouped.entries()]
    .map(([g, list]) => {
      const head = multiGroup && g ? `<div class="floatprompt-choicehead" data-tok-head>${esc(g)}</div>` : ""
      const rows = list
        .map((t) => {
          const lead = t.swatch ? swatchHtml(t.swatch, "circle") : `<span class="floatprompt-tokdot" aria-hidden="true"></span>`
          const isHex = /^#[0-9a-f]{3,8}$/i.test(t.value.trim())
          const endVal = t.swatch && isHex ? "" : `<span class="floatprompt-end floatprompt-tokval"${flag("data-hex", isHex)}>${esc(formatHexNoHash(t.value))}</span>`
          return optionRowMarkup({
            value: t.name,
            label: t.name.replace(/^--/, ""),
            leadHtml: lead,
            endHtml: endVal,
            className: "floatprompt-tokopt",
            attrs: attr("data-tok-search", `${t.name} ${t.value} ${t.group ?? ""}`.toLowerCase()),
          })
        })
        .join("")
      return head + rows
    })
    .join("")

  const rowHead = disclosureRowMarkup({
    name,
    open,
    rowClass: "floatprompt-tokenrow",
    rowAttrs: rowAttrsStr,
    triggerWrapClass: "floatprompt-tokentrigwrap",
    triggerClass: "floatprompt-tokentrig",
    chevronClass: "floatprompt-tokenchev",
    ariaLabel: name,
    readoutHtml: tokenPillMarkup({ name: active?.name ?? c.value, swatch: active?.swatch }),
  })
  const body =
    `<floatprompt-collapsible-panel class="floatprompt-tokenbody"${flag("hidden", !open)}>` +
    optionListMarkup({
      label: name,
      value: c.value,
      className: "floatprompt-tokengroup",
      attrs: " data-tok-group",
      itemsHtml: items,
    }) +
    `</floatprompt-collapsible-panel>`
  return `<floatprompt-collapsible class="floatprompt-tokenbox"${attr("data-id", c.id ?? "")}${attr("data-depth", depth)} data-tone="open"${flag("default-open", open)}>${rowHead}${body}</floatprompt-collapsible>`
}

export function bindToken(
  box: HTMLElement,
  listen: Listen,
  opts: { tokens: TokenOption[]; commit: (v: string) => void },
): void {
  const group = box.querySelector<HTMLElementTagNameMap["floatprompt-radio-group"]>("[data-tok-group]")
  const leadEl = box.querySelector<HTMLElement>("[data-tok-lead]")
  const nameEl = box.querySelector<HTMLElement>("[data-tok-name]")
  let syncing = false

  const paintSelected = (tokName: string) => {
    const found = opts.tokens.find((t) => t.name === tokName)
    if (leadEl) {
      leadEl.innerHTML = found?.swatch ? swatchHtml(found.swatch, "circle") : ""
      leadEl.hidden = !found?.swatch
    }
    if (nameEl) nameEl.textContent = tokName.replace(/^--/, "")
  }

  if (group) {
    listen(group, "valuechange", (e) => {
      if (syncing) return
      const next = String(detailOf(e).value ?? "")
      if (!next) return
      paintSelected(next)
      opts.commit(next)
    })
  }
  bindDisclosureChevron(box, listen, { chevronSelector: ".floatprompt-tokenchev" })

  ;(box as StringBoxEl).__fpRichApi = {
    setValue: (v: string, emit = true) => {
      syncing = true
      try {
        group?.api?.setValue?.(v)
        paintSelected(v)
      } finally {
        syncing = false
      }
      if (emit) opts.commit(v)
      return true
    },
  }
}

export function applyRichStringValue(el: HTMLElement, value: string, emit = true): boolean {
  return (el as StringBoxEl).__fpRichApi?.setValue(value, emit) ?? false
}
