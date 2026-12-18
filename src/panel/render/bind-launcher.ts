// Header status, Get the app, Appearance theme, and launcher wiring.

import { COMMENTS_LAYER, COMMENT_OUTLINE } from "../comments.ts"
import { GRID_OVERLAY } from "../grid.ts"
import { GRIPS_OUTLINE, GRIPS_ROOT } from "../grips.ts"
import type { Corner, DockState, MovePlace, MoveSize } from "../parts/move.ts"
import { pageStorage } from "../persist.ts"
import { PICK_OUTLINE, PICK_SELECTION } from "../pick.ts"
import { keepPanelSize, PANEL_SIZE_DEFAULT, type PanelSize } from "../settings.ts"
import type { Declaration } from "../types.ts"
import { LABEL_ROOM, labelNeed, openAll } from "./bind-groups.ts"
import { ghostMotion } from "./ghost.ts"
import { answered, SETTINGS_IDS, STATUS_WORDS, THEME_ID, type Status, type ThemeChoice } from "./header.ts"
import { storeCorner, storeDock, storedDock, storedPlace, storedSize, storeOpen, storePlace, storeSize, type Launcher } from "./launcher.ts"
import { detailOf, type Listen } from "./registry.ts"

/** Where Get the app's x keeps its choice (hiding Get the app in the browser). */
export const GET_THE_APP_KEY = "floatprompt:get-the-app-hidden"

/** Where the Appearance choice is kept, per origin. */
export const THEME_KEY = "floatprompt:theme"

/** Where the manual Appearance Filter override is kept, per origin. */
export const FILTER_KEY = "floatprompt:filter"
export const VERSIONS_KEY = "floatprompt:versions-on"

/** Where the Settings > Grid section visibility toggle is kept, per origin. */
export const GRID_SECTION_KEY = "floatprompt:grid-section"

/** Where the Settings > Grid header icon visibility toggle is kept, per origin. */
export const GRID_TOOL_KEY = "floatprompt:tool-grid"

/** Where the Settings > Comments header icon visibility toggle is kept, per origin. */
export const COMMENTS_TOOL_KEY = "floatprompt:tool-comments"

/** Opt-in flag enabling FloatPrompt's internal Settings > Dev tools (?floatdev or localStorage floatprompt:dev = "1"). */
export const DEV_MODE_KEY = "floatprompt:dev"

/** Development-only flag allowing preview/testing of the Get the app bar even when connected. */
export const DEV_GET_THE_APP_KEY = "floatprompt:dev-get-the-app"

export const isDevHost = (win: Window | null | undefined): boolean => {
  const loc = win?.location
  if (!loc) return false
  const host = loc.hostname.toLowerCase()
  const local = loc.protocol === "file:" || host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local")
  if (!local) return false
  try {
    if (new URLSearchParams(loc.search).has("floatdev")) return true
    return win?.localStorage.getItem(DEV_MODE_KEY) === "1"
  } catch {
    return false
  }
}

export const keptDevGetApp = (win: Window | null | undefined): boolean => {
  try {
    return isDevHost(win) && win?.localStorage.getItem(DEV_GET_THE_APP_KEY) === "1"
  } catch {
    return false
  }
}

export const keptFilter = (win: Window | null | undefined): boolean | undefined => {
  try {
    const kept = win?.localStorage.getItem(FILTER_KEY)
    return kept === "1" ? true : kept === "0" ? false : undefined
  } catch {
    return undefined
  }
}

export const keptVersions = (win: Window | null | undefined): boolean | undefined => {
  try {
    const kept = win?.localStorage.getItem(VERSIONS_KEY)
    return kept === "1" ? true : kept === "0" ? false : undefined
  } catch {
    return undefined
  }
}

export const keptGridSection = (win: Window | null | undefined): boolean | undefined => {
  try {
    const kept = win?.localStorage.getItem(GRID_SECTION_KEY)
    return kept === "1" ? true : kept === "0" ? false : undefined
  } catch {
    return undefined
  }
}

export const keptGridTool = (win: Window | null | undefined): boolean => {
  try {
    return win?.localStorage.getItem(GRID_TOOL_KEY) !== "0"
  } catch {
    return true
  }
}

export const keptCommentsTool = (win: Window | null | undefined): boolean => {
  try {
    return win?.localStorage.getItem(COMMENTS_TOOL_KEY) !== "0"
  } catch {
    return true
  }
}

export const keptTheme = (win: Window | null | undefined): ThemeChoice | undefined => {
  try {
    const kept = win?.localStorage.getItem(THEME_KEY)
    return kept === "system" || kept === "light" || kept === "dark" ? kept : undefined
  } catch {
    return undefined
  }
}

export const resolveTheme = (win: Window | null | undefined, choice: ThemeChoice): "light" | "dark" =>
  choice === "system" ? (win?.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light") : choice

export interface BindLauncherOptions {
  root: HTMLElement
  surface: HTMLElement
  settingsSurface?: HTMLElement | null
  declaration: Declaration
  launcher: Launcher | undefined
  clientCorner: Corner | undefined
  win: Window | null
  themeChoice: ThemeChoice
  panelSize?: PanelSize
  listen: Listen
  cleanups: Array<() => void>
  onOpenChange?: (open: boolean) => void
  onCornerChange?: (corner: Corner) => void
}

export interface LauncherBinding {
  setOpen: (open: boolean) => void
  setStatus: (status: Status) => void
}

/** Wires Appearance theme, header status & Get the app, and launcher open/close/drag/resize/ghost motion. */
export function bindLauncher(opts: BindLauncherOptions): LauncherBinding {
  const { root, surface, settingsSurface, declaration, launcher, clientCorner, win, listen, cleanups } = opts
  const findSetting = <T extends Element>(sel: string): T | null => settingsSurface?.querySelector<T>(sel) ?? surface.querySelector<T>(sel)
  let themeChoice: ThemeChoice = opts.themeChoice
  let dead = false
  let sizeFrame = 0
  let fillFrame = 0
  cleanups.push(() => {
    dead = true
    if (sizeFrame) win?.cancelAnimationFrame(sizeFrame)
    if (fillFrame) win?.cancelAnimationFrame(fillFrame)
    sizeFrame = 0
    fillFrame = 0
    launcher?.stop?.()
  })

  // Appearance: Theme sets the look at once, on the panel, its launcher, and the page's overlays,
  // and is kept for the origin; System follows the Mac's light or dark, live.
  const themeSelect = findSetting<HTMLElement>(`[data-id="${THEME_ID}"]`)
  const applyTheme = () => {
    const look = resolveTheme(win, themeChoice)
    root.dataset.theme = look
    if (launcher) launcher.element.dataset.theme = look
    const doc = root.ownerDocument
    const overlays = [PICK_OUTLINE, PICK_SELECTION, GRIPS_ROOT, GRIPS_OUTLINE, GRID_OVERLAY, COMMENTS_LAYER, COMMENT_OUTLINE].map((name) => `[data-floatprompt="${name}"]`).join(", ")
    for (const overlay of doc.querySelectorAll<HTMLElement>(overlays)) overlay.dataset.theme = look
    launcher?.refreshDock()
  }
  if (themeSelect) {
    listen(themeSelect, "valuechange", (e) => {
      const next = String(detailOf(e).value ?? "")
      if (next !== "system" && next !== "light" && next !== "dark") return
      themeChoice = next
      try {
        win?.localStorage.setItem(THEME_KEY, next)
      } catch {
        // Storage is off: the page's look comes back next time.
      }
      applyTheme()
    })
    const mac = win?.matchMedia?.("(prefers-color-scheme: dark)")
    if (mac) listen(mac, "change", () => themeChoice === "system" && applyTheme())
  }

  // Appearance: Size scales the whole panel proportionally (11 / 13 / 15px type).
  const sizeSelect = findSetting<HTMLElement>(`[data-id="${SETTINGS_IDS.size}"]`)
  let panelSize: PanelSize = opts.panelSize ?? PANEL_SIZE_DEFAULT
  const applySize = (next: PanelSize) => {
    panelSize = next
    const doc = root.ownerDocument
    const commentOverlays = [...doc.querySelectorAll<HTMLElement>(`[data-floatprompt="${COMMENTS_LAYER}"], [data-floatprompt="${COMMENT_OUTLINE}"]`)]
    const targets = [root, launcher?.element, ...commentOverlays]
    for (const el of targets) {
      if (!el) continue
      if (next === PANEL_SIZE_DEFAULT) delete el.dataset.size
      else el.dataset.size = String(next)
    }
    const settle = () => {
      sizeFrame = 0
      if (dead || !root.isConnected) return
      launcher?.keepInside(true)
      launcher?.refreshDock()
      root.dispatchEvent(new CustomEvent("floatprompt-size-change", { detail: { size: next }, bubbles: true }))
    }
    if (win) {
      if (sizeFrame) win.cancelAnimationFrame(sizeFrame)
      sizeFrame = win.requestAnimationFrame(settle)
    } else {
      settle()
    }
  }
  if (sizeSelect) {
    listen(sizeSelect, "valuechange", (e) => {
      const raw = Number(detailOf(e).value)
      if (raw !== 11 && raw !== 13 && raw !== 15) return
      if (raw === panelSize) return
      keepPanelSize(win, raw)
      applySize(raw)
    })
  }

  // The header: status, Get the app, the ghost and the Spacing grips icon.
  let status: Status = declaration.status ?? "off"
  const storage = pageStorage(root.ownerDocument.defaultView)
  let appHidden = declaration.noticeDismissed === true
  try {
    appHidden ||= storage?.getItem(GET_THE_APP_KEY) === "1"
  } catch {
    // Storage is off: Get the app comes back next time, which is harmless.
  }
  const header = surface.querySelector<HTMLElement>(".floatprompt-header")
  const devGetAppSwitch = findSetting<HTMLElementTagNameMap["floatprompt-switch"]>(`floatprompt-switch[data-id="${SETTINGS_IDS.devGetApp}"]`)
  let devGetApp = keptDevGetApp(win)
  const isMacPlatform = (): boolean => {
    const nav = win?.navigator as (Navigator & { userAgentData?: { platform?: string } }) | undefined
    const plat = nav?.userAgentData?.platform || nav?.platform || nav?.userAgent || ""
    return /mac/i.test(plat)
  }
  let moveGhost: ((moving: boolean) => void) | undefined
  const showStatus = () => {
    moveGhost?.(status === "recording")
    const on = answered(status)
    const alone = status === "hidden"
    const onMac = isMacPlatform()
    const badgeBlocked = !devGetApp && (!onMac || on || alone)
    for (const el of [root, launcher?.element]) {
      if (!el) continue
      el.dataset.status = status
      el.toggleAttribute("data-answered", on)
    }
    const getApp = surface.querySelector<HTMLElement>('[data-pill="getapp"]')
    if (getApp) getApp.hidden = badgeBlocked || appHidden
    launcher?.ghost.setAttribute("aria-label", on ? `FloatPrompt: ${STATUS_WORDS[status as "connected" | "recording"]}` : "FloatPrompt")
  }
  showStatus()
  if (devGetAppSwitch) {
    listen(devGetAppSwitch, "checkedchange", (e) => {
      devGetApp = detailOf(e).value === true
      if (devGetApp) appHidden = false
      try {
        if (devGetApp) win?.localStorage.setItem(DEV_GET_THE_APP_KEY, "1")
        else win?.localStorage.removeItem(DEV_GET_THE_APP_KEY)
      } catch {
        // Storage is off.
      }
      showStatus()
    })
  }
  const dismissBox = surface.querySelector<HTMLElement>('[data-pill="getapp"] .floatprompt-xbox')
  if (dismissBox) {
    listen(dismissBox, "action", () => {
      appHidden = true
      try {
        storage?.setItem(GET_THE_APP_KEY, "1")
      } catch {
        // Storage is off.
      }
      showStatus()
    })
  }

  // The launcher: the ghost opens and closes the panel through UI SDK's popover, and moves it between corners.
  if (launcher) {
    const both = (name: string, on: boolean) => {
      root.toggleAttribute(name, on)
      launcher.element.toggleAttribute(name, on)
    }
    listen(launcher.popover, "openchange", (e) => {
      const opening = detailOf(e).value === true
      storeOpen(win, opening)
      if (opening) {
        // Measure and place while data-chip is still on so the launcher ::before shell never computes styles at
        // chipY = 0 before opening() commits the real chip origin, and the ghost waits for UI SDK's data-starting-style.
        launcher.opening()
        launcher.element.removeAttribute("data-chip")
      } else {
        launcher.closing()
      }
      both("data-collapsed", !opening)
      opts.onOpenChange?.(opening)
    })
    listen(launcher.popover, "openchangecomplete", (e) => launcher.element.toggleAttribute("data-chip", detailOf(e).value !== true))

    let ghostClick: { x: number; y: number; at: number } | undefined
    const bar = surface.querySelector<HTMLElement>(".floatprompt-header")
    if (bar) {
      listen(bar, "dblclick", (e) => {
        if ((e.target as Element | null)?.closest("button, a, floatprompt-toggle, .floatprompt-ghostspot")) return
        const view = win ?? root.ownerDocument.defaultView
        const inset = view ? parseFloat(view.getComputedStyle(launcher.element).getPropertyValue("--fp-launcher-inset")) || 16 : 16
        const maxH = view ? view.innerHeight - 2 * inset : 0
        const rect = launcher.element.getBoundingClientRect()
        const size = launcher.getSize()
        const isFull = size.height > 0 && maxH > 0 && rect.height >= maxH - 2
        if (isFull) launcher.ownHeight()
        else launcher.fillHeight()
      })
    }
    listen(
      root.ownerDocument,
      "click",
      (e) => {
        const me = e as MouseEvent
        const onGhost = me.target instanceof Node && launcher.ghost.contains(me.target)
        const now = performance.now()
        if (me.detail === 1) {
          ghostClick = onGhost ? { x: me.clientX, y: me.clientY, at: now } : undefined
          return
        }
        if (
          me.detail !== 2 ||
          !ghostClick ||
          now - ghostClick.at > 600 ||
          Math.hypot(me.clientX - ghostClick.x, me.clientY - ghostClick.y) > 8
        ) {
          ghostClick = undefined
          return
        }
        ghostClick = undefined
        me.preventDefault()
        me.stopPropagation()
        if (launcher.popover.isConnected && launcher.popover.api && !launcher.popover.api.isOpen()) {
          launcher.popover.api.setOpen(true)
        }
        openAll(surface, true, me)
        if (win) {
          if (fillFrame) win.cancelAnimationFrame(fillFrame)
          fillFrame = win.requestAnimationFrame(() => {
            fillFrame = 0
            if (!dead && launcher.element.isConnected) launcher.fillHeight()
          })
        }
      },
      true,
    )

    let lastCorner = clientCorner
    let need = 0
    listen(launcher.element, "sizechange", (e) => {
      const size = (e as CustomEvent<MoveSize & { done: boolean }>).detail
      if (declaration.labels !== "fit") {
        const own = parseFloat(getComputedStyle(root).getPropertyValue("--fp-width")) || 0
        const base = parseFloat(getComputedStyle(launcher.element).getPropertyValue("--fp-label-col")) || 0
        if (!need || !size.done) need = Math.max(need, labelNeed(root))
        const extra = size.width ? size.width - own : 0
        if (extra > 0) root.style.setProperty("--fp-label-col", `${Math.round(Math.min(base + extra, Math.max(need, LABEL_ROOM)))}px`)
        else root.style.removeProperty("--fp-label-col")
      }
      if (size.done) storeSize(win, size)
    })
    listen(launcher.element, "placechange", (e) => {
      const place = (e as CustomEvent<MovePlace>).detail
      storePlace(win, place)
      storeCorner(win, place.corner)
      if (place.corner !== lastCorner) opts.onCornerChange?.(place.corner)
      lastCorner = place.corner
    })

    listen(launcher.element, "dockchange", (e) => {
      const dock = (e as CustomEvent<DockState | null>).detail
      storeDock(win, dock)
    })

    const kept = storedPlace(win)
    const keptDock = storedDock(win)
    // Observe the launcher element early so move.ts captures pushDoc/pushEl even if destroyed before applyDock runs.
    if (keptDock) launcher.getDock()
    const applyDock = () => {
      if (!keptDock || dead || !launcher.element.isConnected) return
      const keptSize = storedSize(win)
      if (keptSize) launcher.setSize(keptSize)
      launcher.setDock(keptDock.side, {
        instant: true,
        closed: launcher.element.hasAttribute("data-collapsed"),
        ...(keptDock.float ? { lastFloat: keptDock.float } : {}),
      })
    }
    const placeInitial = () => {
      if (dead || !launcher.element.isConnected) return
      const keptSize = storedSize(win)
      if (keptSize) launcher.setSize(keptSize)
      if (keptDock) {
        if (!launcher.getDock() || launcher.element.hasAttribute("data-collapsed")) applyDock()
        else launcher.refreshDock()
      } else if (kept) {
        launcher.setPlace(kept)
      } else if (clientCorner && clientCorner !== "tl") {
        launcher.setPlace({
          x: 0,
          y: 0,
          pinX: clientCorner.endsWith("r") ? "right" : "left",
          pinY: clientCorner.startsWith("b") ? "bottom" : "top",
        })
      } else {
        launcher.setPlace({ x: 0, y: 0 })
      }
    }
    // Restore initial size, dock, or corner in a microtask (right after UI SDK binds the element, before first paint)
    // so reloads and scope redraws never flash the launcher at top-left before moving to its saved spot.
    queueMicrotask(placeInitial)
    const frame = (win ?? window).requestAnimationFrame(() => {
      if (dead || !launcher.element.isConnected) return
      placeInitial()
    })
    cleanups.push(() => (win ?? window).cancelAnimationFrame(frame))

    listen(launcher.popover, "openchangecomplete", (e) => {
      if (detailOf(e).value !== true) launcher.closed()
      launcher.keepInside()
    })
    const ghosts = ghostMotion(launcher.element)
    moveGhost = ghosts.setMoving
    moveGhost(status === "recording")
    cleanups.push(ghosts.stop)
  }

  return {
    setOpen: (next) => {
      if (launcher && launcher.popover.isConnected && launcher.popover.api && next !== launcher.popover.api.isOpen()) {
        launcher.popover.api.setOpen(next)
      }
    },
    setStatus: (next) => {
      status = next
      showStatus()
    },
  }
}
