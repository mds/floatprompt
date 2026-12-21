// Built-in collapsible Versions section:
// Heading "Versions" with + icon beside the chevron, borderless version list (active row filled, zero hover fill),
// single-click live switching without remounting, double-click inline rename, and x delete on user-saved versions.

import type { ValueStorage } from "../persist.ts"
import type { PlainValue } from "../types.ts"
import {
  addVersion,
  buildVersionsBook,
  removeVersion,
  renameVersion,
  updateActiveVersion,
  writeVersionsBook,
} from "../versions.ts"
import { disclosureRowMarkup, iconActionMarkup } from "../primitives/index.ts"
import { attr, esc, flag } from "./html.ts"
import { CLOSE_ICON, PLUS } from "./icons.ts"
import type { Listen } from "./registry.ts"

export interface VersionsSectionOptions {
  nested?: boolean
  depth?: number
  scope?: string
}

export const versionsSectionMarkup = (hidden: boolean, open = true, opts: VersionsSectionOptions = {}): string => {
  const cls = opts.nested ? "floatprompt-well floatprompt-versions" : "floatprompt-band floatprompt-group floatprompt-versions"
  const attrs = opts.nested
    ? `${attr("data-depth", opts.depth ?? 1)} data-tone="open" data-versions-section${opts.scope ? attr("data-versions-scope", opts.scope) : ""}`
    : `data-kind="group" data-versions-section`
  return (
    `<floatprompt-collapsible class="${cls}" ${attrs}${flag("default-open", open)}${flag("hidden", hidden)}>` +
    disclosureRowMarkup({
      name: "Versions",
      open,
      actionsHtml: `<span class="floatprompt-veracts">${iconActionMarkup({
        icon: PLUS,
        label: "Save new version",
        boxClass: "floatprompt-richicon",
        boxAttrs: " data-version-add",
      })}</span>`,
    }) +
    `<floatprompt-collapsible-panel class="floatprompt-stack"${flag("hidden", !open)}>` +
    `<div class="floatprompt-verlist" data-version-list data-tone="open"></div>` +
    `</floatprompt-collapsible-panel>` +
    `</floatprompt-collapsible>`
  )
}

export interface BindVersionsOptions {
  band: HTMLElement
  storage: ValueStorage | undefined
  storageKey: string
  defaults: Record<string, PlainValue>
  presets?: Record<string, Record<string, PlainValue>>
  getSnapshot: () => Record<string, PlainValue>
  applySnapshot: (values: Record<string, PlainValue>, setBy?: "person" | "agent") => void
  listen: Listen
  restamp: () => void
}

export interface VersionsBinding {
  syncFromStore: () => void
  list: () => { activeId: string; items: Array<{ id: string; name: string; locked?: boolean }> }
  select: (idOrName: string, setBy?: "person" | "agent") => { ok: boolean; activeId: string; name?: string }
  save: (name?: string) => { ok: boolean; id: string; name: string; activeId: string }
  rename: (idOrName: string, name: string) => boolean
  remove: (idOrName: string, setBy?: "person" | "agent") => boolean
}

export function bindVersions(opts: BindVersionsOptions): VersionsBinding {
  const { band, storage, storageKey, defaults, presets, getSnapshot, applySnapshot, listen, restamp } = opts
  type Collapsible = HTMLElementTagNameMap["floatprompt-collapsible"]
  const coll = band as Collapsible
  const listEl = band.querySelector<HTMLElement>("[data-version-list]")!
  const addBox = band.querySelector<HTMLElement>("[data-version-add]")

  const book = buildVersionsBook(defaults, presets, storage, storageKey)
  let switching = false

  const persist = () => writeVersionsBook(storage, storageKey, book)

  const syncActiveAttr = () => {
    for (const row of listEl.querySelectorAll<HTMLElement>(".floatprompt-verrow")) {
      row.toggleAttribute("data-active", row.dataset.versionId === book.activeId)
    }
  }

  const resolveEntry = (idOrName: string) => {
    const trimmed = idOrName.trim()
    if (!trimmed) return undefined
    const exact = book.items.find((it) => it.id === trimmed)
    if (exact) return exact
    const lower = trimmed.toLowerCase()
    return book.items.find((it) => it.name.trim().toLowerCase() === lower)
  }

  const selectVersion = (id: string, setBy: "person" | "agent" = "person"): { ok: boolean; activeId: string; name?: string } => {
    const entry = resolveEntry(id)
    if (!entry) return { ok: false, activeId: book.activeId }
    const changed = book.activeId !== entry.id
    book.activeId = entry.id
    if (changed) persist()
    switching = true
    try {
      applySnapshot(entry.values, setBy)
    } finally {
      switching = false
    }
    syncActiveAttr()
    return { ok: true, activeId: book.activeId, name: entry.name }
  }

  const startRename = (row: HTMLElement, id: string) => {
    const entry = book.items.find((it) => it.id === id)
    if (!entry) return
    const pickBox = row.querySelector<HTMLElement>(".floatprompt-verpickbox")
    if (!pickBox) return
    row.toggleAttribute("data-editing", true)
    const field = band.ownerDocument.createElement("floatprompt-input")
    field.className = "floatprompt-vereditbox"
    const input = band.ownerDocument.createElement("input")
    input.type = "text"
    input.className = "floatprompt-veredit"
    input.value = entry.name
    input.setAttribute("aria-label", `Rename ${entry.name}`)
    field.append(input)
    pickBox.replaceWith(field)
    input.addEventListener("focusin", (e) => e.stopPropagation())
    input.focus()
    input.select()
    let done = false
    const finish = (commit: boolean) => {
      if (done) return
      done = true
      if (commit && renameVersion(book, id, input.value)) persist()
      renderList()
    }
    input.addEventListener("keydown", (e) => {
      e.stopPropagation()
      if (e.key === "Enter") {
        e.preventDefault()
        finish(true)
      } else if (e.key === "Escape") {
        e.preventDefault()
        finish(false)
      }
    })
    input.addEventListener("blur", () => finish(true))
  }

  const renderList = () => {
    listEl.innerHTML = book.items
      .map((item) => {
        const active = item.id === book.activeId
        const del = item.locked
          ? ""
          : iconActionMarkup({
              icon: CLOSE_ICON,
              label: `Delete ${item.name}`,
              tipText: "Delete version",
              boxClass: "floatprompt-richicon floatprompt-verdelbox",
              boxAttrs: ` data-version-del="${esc(item.id)}"`,
              buttonClass: "floatprompt-resetbtn floatprompt-verdel",
            })
        return (
          `<div class="floatprompt-verrow" data-version-id="${esc(item.id)}"${flag("data-active", active)}${flag("data-locked", item.locked)}>` +
          `<floatprompt-button class="floatprompt-verpickbox" data-version-pick="${esc(item.id)}"><button type="button" class="floatprompt-verpick"><span>${esc(item.name)}</span></button></floatprompt-button>` +
          `${del}` +
          `</div>`
        )
      })
      .join("")

    for (const row of listEl.querySelectorAll<HTMLElement>(".floatprompt-verrow")) {
      const id = row.dataset.versionId
      if (!id) continue
      const pickBox = row.querySelector<HTMLElement>("[data-version-pick]")
      pickBox?.addEventListener("action", () => selectVersion(id))
      pickBox?.addEventListener("dblclick", (e) => {
        e.preventDefault()
        startRename(row, id)
      })
      const delBox = row.querySelector<HTMLElement>("[data-version-del]")
      delBox?.addEventListener("action", () => {
        const wasActive = book.activeId === id
        if (!removeVersion(book, id)) return
        persist()
        if (wasActive) {
          const next = book.items.find((it) => it.id === book.activeId)
          if (next) {
            switching = true
            try {
              applySnapshot(next.values)
            } finally {
              switching = false
            }
          }
        }
        renderList()
        restamp()
      })
    }
  }

  if (addBox) {
    listen(addBox, "action", () => {
      addVersion(book, getSnapshot())
      persist()
      if (!coll.api?.isOpen?.()) coll.api?.setOpen?.(true)
      renderList()
      restamp()
    })
  }
  listen(coll, "openchange", () => restamp())
  listen(coll, "openchangecomplete", () => restamp())

  renderList()

  return {
    syncFromStore: () => {
      if (switching) return
      if (updateActiveVersion(book, getSnapshot())) persist()
    },
    list: () => ({
      activeId: book.activeId,
      items: book.items.map((it) => ({ id: it.id, name: it.name, ...(it.locked ? { locked: true } : {}) })),
    }),
    select: (idOrName, setBy = "agent") => selectVersion(idOrName, setBy),
    save: (name) => {
      const created = addVersion(book, getSnapshot())
      if (name && name.trim()) renameVersion(book, created.id, name.trim())
      persist()
      if (!coll.api?.isOpen?.()) coll.api?.setOpen?.(true)
      renderList()
      restamp()
      return { ok: true, id: created.id, name: created.name, activeId: book.activeId }
    },
    rename: (idOrName, name) => {
      const entry = resolveEntry(idOrName)
      if (!entry || !renameVersion(book, entry.id, name)) return false
      persist()
      renderList()
      return true
    },
    remove: (idOrName, setBy = "agent") => {
      const entry = resolveEntry(idOrName)
      if (!entry) return false
      const wasActive = book.activeId === entry.id
      if (!removeVersion(book, entry.id)) return false
      persist()
      if (wasActive) {
        const next = book.items.find((it) => it.id === book.activeId)
        if (next) {
          switching = true
          try {
            applySnapshot(next.values, setBy)
          } finally {
            switching = false
          }
        }
      }
      renderList()
      restamp()
      return true
    },
  }
}
