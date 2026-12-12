// On-and-off gating for FloatPrompt design tools (DialKit model):
// - On by default in development on local addresses (localhost, 0.0.0.0, 127.x.x.x, [::1], *.localhost), top frame only.
// - Unknown runtime environments fail closed (treated as production).
// - Hide and show are remembered per site in localStorage via the panel's hide button, Cmd+Shift+F / Ctrl+Shift+F,
//   or ?float=hide / ?float read once on load. The address and browser history are never mutated.
// - ?float=frame stays closed (used inside phone preview iframes).

declare const __FLOATPROMPT_GLOBAL_SCRIPT__: boolean | undefined

export interface GateOptions {
  /** Allow panels on any address (including `file:`, `tauri:`, `app:`, `capacitor:`). Defaults to false (local only). */
  anyHost?: boolean
  /** Draw whatever the address or hidden state says, in any frame: for a page that decides for itself, and for tests. */
  always?: boolean
  /** Allow panels inside an iframe (for Storybook, Ladle, and similar iframe canvases). `?float=frame` still stays closed. */
  inFrame?: boolean
}

/** Where a page is, as the gate needs it. */
export interface PagePlace {
  /** The page's whole address. */
  href: string
  /** Whether the page is the top frame, not inside an iframe. */
  topFrame: boolean
  /** Whether the user has hidden FloatPrompt design tools on this site. */
  hidden?: boolean
}

/** Shared exact class token stamped on every FloatPrompt panel layer for Mac app paste safety. */
export const PANEL_UI_CLASS = "floatprompt-ui"

/** Per-site localStorage key remembering whether design tools are hidden. */
export const HIDDEN_KEY = "floatprompt:hidden"

/** Window event dispatched whenever panel visibility or route state should be re-evaluated. */
export const REEVALUATE_EVENT = "floatprompt:reevaluate"

/** The script tag's attributes that say otherwise: `<script src="floatprompt.global.js" data-floatprompt-any-host>`. */
export const SCRIPT_ANY_HOST = "data-floatprompt-any-host"
export const SCRIPT_ALWAYS = "data-floatprompt-always"
export const SCRIPT_IN_FRAME = "data-floatprompt-in-frame"

/** The `?float` value that draws nothing: the page inside the phone preview. */
export const FRAME_VALUE = "frame"

/** The `?float` value that hides design tools for this site (read once on load). */
export const HIDE_VALUE = "hide"

const HTTP_PROTOCOL = /^https?:$/
const ANY_HOST_PROTOCOL = /^(?:https?|file|tauri|app|capacitor):$/

const SYNCED_SEARCH_SYM = Symbol.for("floatprompt.syncedSearch")
const HIDDEN_MEM_SYM = Symbol.for("floatprompt.hiddenMem")
const HOTKEY_INSTALLED_SYM = Symbol.for("floatprompt.visibilityHotkey")

interface WinState {
  [SYNCED_SEARCH_SYM]?: string
  [HIDDEN_MEM_SYM]?: boolean
  [HOTKEY_INSTALLED_SYM]?: boolean
}

export interface EnvSignals {
  nodeEnv?: unknown
  metaEnv?: { DEV?: unknown; PROD?: unknown; MODE?: unknown } | undefined
  devFlag?: unknown
  productionOptIn?: unknown
  globalScript?: boolean
}

/** Pure fail-closed environment classifier: unknown environments are treated as production. */
export function resolveProductionEnv(signals: EnvSignals): boolean {
  if (signals.productionOptIn === true) return false
  if (typeof signals.nodeEnv === "string") {
    return signals.nodeEnv !== "development" && signals.nodeEnv !== "test"
  }
  if (signals.metaEnv && typeof signals.metaEnv === "object") {
    if (signals.metaEnv.PROD === true) return true
    if (signals.metaEnv.DEV === true || signals.metaEnv.MODE === "development" || signals.metaEnv.MODE === "test") {
      return false
    }
    return true
  }
  if (signals.devFlag === true) return false
  if (signals.globalScript === true) return false
  return true
}

/**
 * True when running in production or an unknown environment (fail closed).
 * Only explicit development/test signals (NODE_ENV=development|test, import.meta.env.DEV, __DEV__,
 * the explicit browser IIFE script build, or __FLOATPROMPT_PRODUCTION__=true opt-in) return false.
 */
export function isProductionEnv(): boolean {
  const g = globalThis as Record<string, unknown>
  let nodeEnv: unknown
  try {
    if (typeof process !== "undefined" && process?.env) nodeEnv = process.env.NODE_ENV
  } catch {
    nodeEnv = undefined
  }
  let metaEnv: EnvSignals["metaEnv"]
  try {
    metaEnv = (import.meta as { env?: EnvSignals["metaEnv"] }).env
  } catch {
    metaEnv = undefined
  }
  return resolveProductionEnv({
    nodeEnv,
    metaEnv,
    devFlag: g.__DEV__,
    productionOptIn: g.__FLOATPROMPT_PRODUCTION__,
    globalScript: typeof __FLOATPROMPT_GLOBAL_SCRIPT__ !== "undefined" && __FLOATPROMPT_GLOBAL_SCRIPT__ === true,
  })
}

/** A local dev address, as FloatPrompt's page client reads one. */
export const isLocalHost = (hostname: string): boolean =>
  hostname === "localhost" ||
  hostname === "0.0.0.0" ||
  hostname === "[::1]" ||
  /^127\.\d+\.\d+\.\d+$/.test(hostname) ||
  hostname.endsWith(".localhost")

/** Whether an address explicitly asks to show FloatPrompt (`?float` with any value other than `frame` or `hide`). */
export function asksForFloat(href: string): boolean {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return false
  }
  const value = url.searchParams.get("float")
  return value !== null && value !== FRAME_VALUE && value !== HIDE_VALUE
}

/** Whether an address asks to hide FloatPrompt design tools (`?float=hide`). */
export function asksToHideFloat(href: string): boolean {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return false
  }
  return url.searchParams.get("float") === HIDE_VALUE
}

function writeHidden(win: Window, hidden: boolean): void {
  ;(win as unknown as WinState)[HIDDEN_MEM_SYM] = hidden
  try {
    if (hidden) win.localStorage?.setItem(HIDDEN_KEY, "1")
    else win.localStorage?.removeItem(HIDDEN_KEY)
  } catch {
    // Storage unavailable; in-memory state still works for this tab.
  }
}

/**
 * Applies `?float=hide` or `?float` once per URL search string without mutating location or history.
 * Later hide/show toggles (button or hotkey) win until the user navigates to a new search string.
 */
function syncUrlVisibility(win: Window): void {
  const href = win.location?.href
  if (typeof href !== "string") return
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return
  }
  const state = win as unknown as WinState
  if (state[SYNCED_SEARCH_SYM] === url.search) return
  state[SYNCED_SEARCH_SYM] = url.search
  const value = url.searchParams.get("float")
  if (value === HIDE_VALUE) {
    writeHidden(win, true)
  } else if (value !== null && value !== FRAME_VALUE) {
    writeHidden(win, false)
  }
}

/** Whether design tools are currently hidden for this site (applying `?float=hide` / `?float` once on load). */
export function isToolsHidden(win: Window | null | undefined): boolean {
  if (!win) return false
  syncUrlVisibility(win)
  try {
    if (win.localStorage) return win.localStorage.getItem(HIDDEN_KEY) === "1"
  } catch {
    // Fall back to in-memory hidden flag.
  }
  return Boolean((win as unknown as WinState)[HIDDEN_MEM_SYM])
}

/** Remembers whether design tools are hidden for this site and notifies mounted adapters to re-evaluate. */
export function setToolsHidden(win: Window | null | undefined, hidden: boolean): void {
  if (!win) return
  syncUrlVisibility(win)
  writeHidden(win, hidden)
  try {
    if (typeof win.dispatchEvent === "function") {
      win.dispatchEvent(new Event(REEVALUATE_EVENT))
    }
  } catch {
    // Minimal window mock without Event/dispatchEvent.
  }
}

/** Toggles whether design tools are hidden for this site and returns the new hidden state. */
export function toggleToolsHidden(win: Window | null | undefined): boolean {
  const next = !isToolsHidden(win)
  setToolsHidden(win, next)
  return next
}

/** Installs the global Cmd+Shift+F / Ctrl+Shift+F hide/show shortcut once per window. */
export function installVisibilityHotkey(win: Window | null | undefined): void {
  if (!win || typeof win.addEventListener !== "function") return
  const state = win as unknown as WinState
  if (state[HOTKEY_INSTALLED_SYM]) return
  state[HOTKEY_INSTALLED_SYM] = true
  win.addEventListener(
    "keydown",
    (e) => {
      const k = e as KeyboardEvent
      if (k.isComposing || k.repeat || k.altKey || !k.shiftKey) return
      if (k.metaKey === k.ctrlKey) return
      if (k.key !== "f" && k.key !== "F") return
      k.preventDefault()
      toggleToolsHidden(win)
    },
    true,
  )
}

/** Whether panels draw on a page at this place. */
export function gateOpen(place: PagePlace, options: GateOptions = {}): boolean {
  if (options.always) return true
  let url: URL
  try {
    url = new URL(place.href)
  } catch {
    return false
  }
  if (!place.topFrame && !options.inFrame) return false
  const allowedProtocol = options.anyHost ? ANY_HOST_PROTOCOL : HTTP_PROTOCOL
  if (!allowedProtocol.test(url.protocol)) return false
  if (!options.anyHost && !isLocalHost(url.hostname)) return false
  const param = url.searchParams.get("float")
  if (param === FRAME_VALUE) return false
  if (place.hidden !== undefined) return !place.hidden
  if (param === HIDE_VALUE) return false
  return true
}

/** What a script tag says: its `data-floatprompt-any-host`, `data-floatprompt-always`, and `data-floatprompt-in-frame` attributes. */
export function scriptOptions(script: Element | null | undefined): GateOptions {
  const out: GateOptions = {}
  if (script?.hasAttribute(SCRIPT_ANY_HOST)) out.anyHost = true
  if (script?.hasAttribute(SCRIPT_ALWAYS)) out.always = true
  if (script?.hasAttribute(SCRIPT_IN_FRAME)) out.inFrame = true
  return out
}

/** The page's place, or nothing with no window (a server). Reading `top` across origins is allowed for this check. */
function pageAddress(win: Window | undefined): PagePlace | undefined {
  if (!win?.location) return undefined
  let topFrame = false
  try {
    topFrame = win.top === win
  } catch {
    topFrame = false
  }
  return { href: win.location.href, topFrame }
}

/** A hidden panel keeps its local bridge and shortcut. Rejected pages must not even touch visibility storage. */
export function pageAllowed(win: Window | undefined, options: GateOptions = {}): boolean {
  const place = pageAddress(win)
  return place !== undefined && gateOpen({ ...place, hidden: false }, options)
}

/** The current address, frame and remembered panel visibility. */
export function pagePlace(win: Window | undefined): PagePlace | undefined {
  const place = pageAddress(win)
  return place && { ...place, hidden: isToolsHidden(win) }
}

/** Options given in code win over the script tag's, one by one. */
export const mergeGate = (script: GateOptions, given: GateOptions): GateOptions => {
  const out: GateOptions = {}
  const anyHost = given.anyHost ?? script.anyHost
  const always = given.always ?? script.always
  const inFrame = given.inFrame ?? script.inFrame
  if (anyHost !== undefined) out.anyHost = anyHost
  if (always !== undefined) out.always = always
  if (inFrame !== undefined) out.inFrame = inFrame
  return out
}
