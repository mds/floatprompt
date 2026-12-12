// Panel-side Comments collapsible list markup and event bindings (eye toggle, clear, copy, row focus).

import type { Comments } from "../comments.ts"
import { tip } from "../primitives/index.ts"
import { copyViaExecCommand } from "./bind-foot.ts"
import { esc } from "./html.ts"
import { chevron, CROSS, EYE_CLOSED, EYE_OPEN, SECTION_RESET_ICON } from "./icons.ts"
import { detailOf, type Listen } from "./registry.ts"

export const commentListMarkup =
  `<floatprompt-collapsible class="floatprompt-band floatprompt-group floatprompt-comments-list" data-kind="comments" data-fold hidden>` +
  `<div class="floatprompt-headrow">` +
  `<floatprompt-collapsible-trigger><button type="button" class="floatprompt-head">` +
  `<span class="floatprompt-headname">Comments<span class="floatprompt-commentcount" data-comment-count></span></span>` +
  `<span class="floatprompt-headend"><span class="floatprompt-iconbox">${chevron(0)}</span></span>` +
  `</button></floatprompt-collapsible-trigger>` +
  `<span class="floatprompt-eyewrap" data-comment-eye-wrap hidden>` +
  `${tip(`<floatprompt-toggle class="floatprompt-eyebox" data-comment-eye><button type="button" class="floatprompt-resetbtn floatprompt-eyebtn" aria-label="Hide comment pins">${EYE_OPEN}${EYE_CLOSED}</button></floatprompt-toggle>`, "Hide comment pins")}` +
  `</span>` +
  `<span class="floatprompt-resetwrap" data-comment-clear-wrap hidden>` +
  `${tip(`<floatprompt-button class="floatprompt-reset" data-comment-clear-box><button type="button" class="floatprompt-resetbtn" data-comment-clear aria-label="Clear all comments">${SECTION_RESET_ICON}</button></floatprompt-button>`, "Clear all comments")}` +
  `</span>` +
  `</div>` +
  `<floatprompt-collapsible-panel class="floatprompt-stack" hidden>` +
  `<span class="floatprompt-waithint" data-comment-empty data-tone="open" hidden>Click to comment…</span>` +
  `<div class="floatprompt-comment-rows" data-comment-rows data-tone="open"></div>` +
  `<div class="floatprompt-comment-actions" data-comment-actions data-tone="open">` +
  `<floatprompt-button data-comment-copy-box><button type="button" class="floatprompt-button" data-comment-copy>Copy comments</button></floatprompt-button>` +
  `</div>` +
  `</floatprompt-collapsible-panel>` +
  `</floatprompt-collapsible>`

export function bindComments(surface: HTMLElement, review: Comments, listen: Listen, copy: () => string, restamp: () => void) {
  type Collapsible = HTMLElementTagNameMap["floatprompt-collapsible"]
  const toggle = surface.querySelector<HTMLElementTagNameMap["floatprompt-toggle"]>('[data-mode="comment"]')!
  const list = surface.querySelector<Collapsible>(".floatprompt-comments-list")!
  const head = list.querySelector<HTMLButtonElement>(".floatprompt-head")!
  const count = list.querySelector<HTMLElement>("[data-comment-count]")!
  const eyeWrap = list.querySelector<HTMLElement>("[data-comment-eye-wrap]")!
  const eye = list.querySelector<HTMLElementTagNameMap["floatprompt-toggle"]>("[data-comment-eye]")!
  const eyeBtn = eye.querySelector<HTMLButtonElement>("button")!
  const eyeTip = eyeWrap.querySelector<HTMLElement>("floatprompt-tooltip-content")!
  const clearWrap = list.querySelector<HTMLElement>("[data-comment-clear-wrap]")!
  const empty = list.querySelector<HTMLElement>("[data-comment-empty]")!
  const rows = list.querySelector<HTMLElement>("[data-comment-rows]")!
  const actions = list.querySelector<HTMLElement>("[data-comment-actions]")!
  const clearBox = list.querySelector<HTMLElement>("[data-comment-clear-box]")!
  const copyBox = list.querySelector<HTMLElement>("[data-comment-copy-box]")!
  const copyButton = list.querySelector<HTMLButtonElement>("[data-comment-copy]")!
  copyButton.hidden = Boolean(surface.querySelector('[data-foot="copy"]'))
  const modes = surface.querySelectorAll<HTMLElementTagNameMap["floatprompt-toggle"]>('[data-mode="target"], [data-mode="spacing"]')
  listen(toggle, "pressedchange", (e) => review.mode(detailOf(e).value === true))
  listen(eye, "pressedchange", (e) => review.setPinsHidden(detailOf(e).value === true))
  for (const mode of modes) listen(mode, "pressedchange", (e) => { if (detailOf(e).value === true) review.mode(false) })
  listen(list, "openchange", () => restamp())
  listen(list, "openchangecomplete", () => restamp())
  listen(clearBox, "action", () => {
    review.clear()
    toggle.querySelector("button")?.focus()
  })
  listen(copyBox, "action", async () => {
    const text = copy()
    const doc = surface.ownerDocument
    const win = doc.defaultView
    const clipboard = win?.navigator.clipboard
    if (!clipboard?.writeText) {
      if (win?.isSecureContext === false && copyViaExecCommand(doc, text)) return
    } else {
      try {
        await clipboard.writeText(text)
        return
      } catch {
        // Fall through to manual copy textarea.
      }
    }
    if (!surface.isConnected) return
    const wrap = doc.createElement("floatprompt-textarea")
    const field = doc.createElement("textarea")
    field.setAttribute("aria-label", "Copy comments manually")
    field.value = text
    wrap.append(field)
    list.querySelector("floatprompt-textarea, textarea")?.remove()
    rows.after(wrap)
    field.focus()
    field.select()
  })
  listen(rows, "pointerover", (e) => {
    const row = (e.target as Element).closest<HTMLElement>(".floatprompt-comment-row")
    review.highlight(row?.dataset.id)
  })
  listen(rows, "pointerleave", () => review.highlight(undefined))
  const wireCommentRowActions = () => {
    for (const btnBox of rows.querySelectorAll<HTMLElement>("floatprompt-button[data-id]")) {
      const id = btnBox.dataset.id
      if (!id) continue
      const isClear = btnBox.hasAttribute("data-clear")
      btnBox.addEventListener("action", () => {
        if (isClear) {
          review.remove(id)
          if (!list.hidden) head.focus()
          else toggle.querySelector("button")?.focus()
        } else {
          const btn = btnBox.querySelector<HTMLElement>("button") ?? btnBox
          const r = btn.getBoundingClientRect()
          review.edit(id, { x: r.left, y: r.bottom })
        }
      })
    }
  }
  let last = ""
  let wasActive = false
  return review.listen(() => {
    if (!surface.isConnected) return
    const active = review.active
    if (active) for (const mode of modes) if (mode.api?.isPressed()) mode.api.setPressed(false)
    if (toggle.api?.isPressed() !== active) toggle.api?.setPressed(active)
    const records = review.items
    const wasHidden = list.hidden
    const show = active || records.length > 0
    list.hidden = !show
    empty.hidden = records.length > 0
    rows.hidden = records.length === 0
    actions.hidden = records.length === 0 || copyButton.hidden
    eyeWrap.hidden = records.length === 0
    clearWrap.hidden = records.length === 0
    const pinsHidden = review.pinsHidden
    if (eye.api?.isPressed() !== pinsHidden) eye.api?.setPressed(pinsHidden)
    const eyeWords = pinsHidden ? "Show comment pins" : "Hide comment pins"
    if (eyeBtn.getAttribute("aria-label") !== eyeWords) {
      eyeBtn.setAttribute("aria-label", eyeWords)
      eyeTip.textContent = eyeWords
    }
    if (!show) {
      if (list.api?.isOpen?.()) list.api.setOpen(false)
    } else if (active && !wasActive) {
      if (!list.api?.isOpen?.()) list.api?.setOpen?.(true)
    }
    wasActive = active
    count.textContent = records.length ? String(records.length) : ""
    const html = records.map((r) => {
      const sub = review.lost(r.id) ? `<small>Target unavailable</small>` : ""
      return (
        `<div class="floatprompt-comment-row" data-id="${esc(r.id)}">` +
        `<floatprompt-button class="floatprompt-comment-pickbox" data-id="${esc(r.id)}"><button type="button" class="floatprompt-comment-pick" data-id="${esc(r.id)}"><span>${esc(r.text)}</span>${sub}</button></floatprompt-button>` +
        `${tip(`<floatprompt-button class="floatprompt-reset" data-clear data-id="${esc(r.id)}"><button type="button" class="floatprompt-resetbtn floatprompt-comment-del" data-clear data-id="${esc(r.id)}" aria-label="Clear comment: ${esc(r.text)}">${CROSS}</button></floatprompt-button>`, "Clear comment")}` +
        `</div>`
      )
    }).join("")
    if (html !== last || wasHidden !== list.hidden) {
      rows.innerHTML = last = html
      wireCommentRowActions()
      list.querySelector("floatprompt-textarea, textarea")?.remove()
      restamp()
    }
    const hovered = review.hoveredId
    for (const row of rows.querySelectorAll<HTMLElement>(".floatprompt-comment-row")) {
      row.toggleAttribute("data-highlighted", Boolean(hovered && row.dataset.id === hovered))
    }
  })
}
