// Foot wiring: Values count, fold persistence, Copy, Reset, Set as default, Undo, and notices.

import { radiusOfCorner } from "../css-shorthands.ts"
import { makeFloatDefault, type FloatDefault } from "../floatdata.ts"
import { sameValue, type FloatStore } from "../store.ts"
import type { Declaration, PlainValue } from "../types.ts"
import { notice } from "./controls.ts"
import { COPY_WORD, countWords, setAsDefaultWords } from "./header.ts"
import { fragment } from "./html.ts"
import { detailOf, type Listen } from "./registry.ts"

/** How long Copy values says "Copied", from its token, --fp-copied-time. */
export const copiedTime = (el: Element): number => parseFloat(getComputedStyle(el).getPropertyValue("--fp-copied-time")) || 0

/** Synchronous execCommand("copy") fallback for insecure HTTP LAN origins where navigator.clipboard is withheld. */
export function copyViaExecCommand(doc: Document, text: string): boolean {
  if (typeof doc.execCommand !== "function") return false
  const host = doc.body ?? doc.documentElement
  if (!host) return false
  const prevFocus = doc.activeElement as HTMLElement | null
  const ta = doc.createElement("textarea")
  ta.value = text
  ta.setAttribute("readonly", "")
  ta.setAttribute("aria-hidden", "true")
  ta.style.position = "fixed"
  ta.style.top = "0"
  ta.style.left = "-9999px"
  ta.style.opacity = "0"
  ta.addEventListener("focusin", (e) => e.stopPropagation())
  host.append(ta)
  let ok = false
  try {
    ta.focus({ preventScroll: true })
    ta.select()
    ta.setSelectionRange(0, text.length)
    // Fallback for non-HTTPS LAN dev origins where navigator.clipboard is unavailable.
    ok = doc.execCommand("copy")
  } catch {
    ok = false
  } finally {
    ta.remove()
    if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === "function") {
      try {
        prevFocus.focus({ preventScroll: true })
      } catch {}
    }
  }
  return ok
}

/** A side's id: its all-around value's id and the side (`padding-top`, `margin-left`). */
export const SIDE = /^(.+)-(top|right|bottom|left)$/

/**
 * How many values differ from the code, as Values says it: a side set to its all-around value (`padding-top` at
 * `padding`'s) is that one change, never five.
 */
export function changedCount(values: Array<{ id: string; page: unknown; changed?: boolean }>): number {
  const byId = new Map(values.map((v) => [v.id, v]))
  return values.filter((v) => {
    if (!v.changed) return false
    const all = byId.get(SIDE.exec(v.id)?.[1] ?? radiusOfCorner(v.id) ?? "")
    return !(all?.changed && all.page === v.page)
  }).length
}

/** Where whether the foot is folded is kept, per origin. Open is the default. */
export const FOOT_FOLDED_KEY = "floatprompt:foot-folded"

export const footFolded = (win: Window | null | undefined): boolean => {
  try {
    return win?.localStorage.getItem(FOOT_FOLDED_KEY) === "1"
  } catch {
    return false
  }
}

export const keepFootFolded = (win: Window | null | undefined, folded: boolean): void => {
  try {
    if (folded) win?.localStorage.setItem(FOOT_FOLDED_KEY, "1")
    else win?.localStorage.removeItem(FOOT_FOLDED_KEY)
  } catch {
    // Storage is off: it opens next time.
  }
}

export interface BindFootOptions {
  root: HTMLElement
  surface: HTMLElement
  declaration: Declaration
  store: FloatStore
  win: Window | null
  listen: Listen
  cleanups: Array<() => void>
  restamp: () => void
  applyValue: (id: string, value: PlainValue) => boolean
  otherChanges?: () => number
  copyText?: () => string
  onReset?: () => void
  onFootEye?: (hidden: boolean) => void
  initialFootEye?: boolean
  floatDefault?: (at: Date) => FloatDefault
  undoDefault?: () => FloatDefault | undefined
  onSetAsDefault?: (record: FloatDefault) => void
}

export interface FootBinding {
  recount: () => void
  setFootEye: (hidden: boolean, notify?: boolean) => void
}

/** Wires the minimal foot bar: changed count, compare eye, Reset, Copy, notices, Set as default, and inline Undo. */
export function bindFoot(opts: BindFootOptions): FootBinding {
  const { root, surface, declaration, store, listen, cleanups, restamp, applyValue } = opts

  const footBand = surface.querySelector<HTMLElement>('[data-kind="foot"]')
  const footActions = footBand?.querySelector<HTMLElement>(".floatprompt-footactions") ?? null
  const eyeWrap = footBand?.querySelector<HTMLElement>(".floatprompt-footeye") ?? null
  const eyeToggle = eyeWrap?.querySelector<HTMLElement & { api?: { isPressed?: () => boolean; setPressed?: (v: boolean) => void } }>("floatprompt-toggle[data-foot='eye']") ?? null
  const eyeBtn = eyeToggle?.querySelector<HTMLButtonElement>("button") ?? null
  const eyeTip = eyeWrap?.querySelector<HTMLElement>(".floatprompt-tip") ?? null
  const resetWrap = footBand?.querySelector<HTMLElement>('[data-foot="reset"]')?.closest<HTMLElement>("floatprompt-tooltip") ?? null
  const count = footBand?.querySelector<HTMLElement>(".floatprompt-count") ?? null

  let dead = false
  cleanups.push(() => {
    dead = true
  })

  let syncingEye = false
  const updateEyeWords = (hidden: boolean) => {
    const words = hidden ? "Show every change" : "Hide every change"
    eyeBtn?.setAttribute("aria-label", words)
    if (eyeTip) eyeTip.textContent = words
  }
  const setFootEye = (hidden: boolean, notify = false) => {
    if (dead) return
    if (!eyeToggle) {
      if (notify) opts.onFootEye?.(hidden)
      return
    }
    const cur = eyeToggle.api?.isPressed?.() ?? eyeBtn?.getAttribute("aria-pressed") === "true"
    updateEyeWords(hidden)
    if (cur === hidden) return
    syncingEye = true
    try {
      eyeToggle.api?.setPressed?.(hidden)
    } finally {
      syncingEye = false
    }
    if (notify) opts.onFootEye?.(hidden)
  }
  if (eyeToggle) {
    listen(eyeToggle, "pressedchange", (e) => {
      if (syncingEye) return
      const hidden = detailOf(e).value === true
      updateEyeWords(hidden)
      opts.onFootEye?.(hidden)
    })
  }

  let lastTotal = -1
  const syncFootVisibility = () => {
    const activeChanged = store.changedCount() > 0 ? changedCount(store.all()) : 0
    const total = activeChanged + (opts.otherChanges?.() ?? 0)
    if (total === lastTotal) return
    lastTotal = total
    if (count) {
      if (total === 0) count.textContent = countWords(0)
      else count.innerHTML = `${total}<span class="floatprompt-count-word"> changed</span>`
    }
    const clean = total === 0
    footActions?.toggleAttribute("data-clean", clean)
    if (resetWrap) resetWrap.hidden = clean
    if (eyeWrap) eyeWrap.hidden = clean
    if (clean) setFootEye(false, true)
  }
  syncFootVisibility()
  if (opts.initialFootEye && eyeWrap && !eyeWrap.hidden) setFootEye(true)
  cleanups.push(store.subscribe(syncFootVisibility))

  const clearNotice = () => {
    const shown = surface.querySelector('[data-kind="foot"] .floatprompt-notice[data-shown]')
    if (!shown) return
    shown.remove()
    restamp()
  }
  const showNotice = (text: string, detail: string, select = false) => {
    const foot = surface.querySelector<HTMLElement>('[data-kind="foot"]')
    if (!foot) return
    foot.querySelector(".floatprompt-notice")?.remove()
    const shown = fragment(notice(text, detail, 0))
    shown.firstElementChild?.setAttribute("data-shown", "")
    const bar = foot.querySelector(".floatprompt-footbar")
    if (bar) bar.after(shown)
    else foot.prepend(shown)
    foot.hidden = false
    restamp()
    const code = foot.querySelector(".floatprompt-notice code")
    const selection = root.ownerDocument.getSelection()
    if (select && code && selection) selection.selectAllChildren(code)
  }

  const copy = surface.querySelector("floatprompt-button[data-foot='copy']")
  let copiedTimer = 0
  cleanups.push(() => clearTimeout(copiedTimer))
  if (copy) {
    listen(copy, "action", (e) => {
      const button = copy.querySelector("button")
      const text = opts.copyText?.() ?? JSON.stringify(store.values(), null, 2)
      const refused = () => showNotice("The clipboard refused. Copy this by hand:", text, true)
      const showCopied = () => {
        if (dead || !button || !button.isConnected) return
        button.textContent = "Copied"
        button.setAttribute("data-copied", "")
        clearTimeout(copiedTimer)
        copiedTimer = window.setTimeout(() => {
          if (dead || !button.isConnected) return
          button.textContent = COPY_WORD
          button.removeAttribute("data-copied")
        }, copiedTime(root))
      }
      const win = root.ownerDocument.defaultView
      const clipboard = win?.navigator.clipboard
      if (!clipboard?.writeText) {
        if (win?.isSecureContext === false && copyViaExecCommand(root.ownerDocument, text)) {
          clearNotice()
          showCopied()
          return
        }
        return refused()
      }
      clearNotice()
      const done = clipboard
        .writeText(text)
        .then(showCopied)
        .catch(() => {
          if (!dead && root.isConnected) refused()
        })
      ;(e as CustomEvent<{ waitUntil?: (p: Promise<unknown>) => void }>).detail?.waitUntil?.(done)
    })
  }

  const reset = surface.querySelector("floatprompt-button[data-foot='reset']")
  if (reset) {
    listen(reset, "action", () => {
      // An earlier reset can update the baseline for another field, such as a token's corners.
      for (const { id } of store.all()) {
        const v = store.get(id)
        if (v?.changed && !sameValue(v.page, v.code)) applyValue(id, v.code)
      }
      opts.onReset?.()
      syncFootVisibility()
    })
  }

  const setDefault = surface.querySelector("floatprompt-button[data-foot='default']")
  if (setDefault) {
    listen(setDefault, "action", () => {
      const at = new Date()
      const record = opts.floatDefault ? opts.floatDefault(at) : makeFloatDefault(store.all(), at, declaration.panel ?? "the panel")
      const line = surface.querySelector<HTMLElement>(".floatprompt-statusline")
      if (line) {
        line.replaceChildren(setAsDefaultWords(at))
        if (opts.undoDefault) {
          line.append(fragment(`<floatprompt-button class="floatprompt-undobox"><button type="button" class="floatprompt-undo">Undo</button></floatprompt-button>`))
          const undoBox = line.querySelector<HTMLElement>("floatprompt-button.floatprompt-undobox")
          if (undoBox) {
            listen(undoBox, "action", () => {
              opts.undoDefault?.()
              line.replaceChildren()
              line.hidden = true
              syncFootVisibility()
              restamp()
            })
          }
        }
        line.hidden = false
      }
      syncFootVisibility()
      restamp()
      opts.onSetAsDefault?.(record)
    })
  }

  return { recount: syncFootVisibility, setFootEye }
}
