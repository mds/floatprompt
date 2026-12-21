// FloatPrompt page-client bridge: a panel with a header acts as FloatPrompt's corner ghost, taking over the page
// client's indicator and reflecting its connection state. The panel never opens a socket itself; the page client keeps
// its own local connection and pushes `set(state)` updates one way, in either load order:
//
// - The client is already on the page: `FloatPromptPageBridge.attachIndicator(indicator)` takes its own chip away,
//   replays the state at once, and returns `release()`, which puts the chip back.
// - The client isn't yet: `globalThis.__floatpromptIndicator = indicator` before it starts, and it never draws its own
//   chip at all, so the page never shows two ghosts.
//
// One indicator per page, however many panels have a header: each one follows the same hub, and the hub lets go of
// the client when the last one goes.

import type { FloatData } from "./floatdata.ts"
import type { ReviewComment } from "./comment-data.ts"

/** What the page client says. Connected and Recording mean the app answered; Hidden means its helper is up. */
export const FLOATPROMPT_STATES = ["missing", "off", "connected", "recording", "update", "hidden"] as const
export type FloatPromptState = (typeof FLOATPROMPT_STATES)[number]

/** FloatPrompt's own page-client storage key: set to "1" once the Mac app has answered on this origin. */
export const FLOATPROMPT_APP_SEEN_KEY = "floatprompt:app-seen"

/** Handshake grace before revealing Get the app on a brand-new origin so an installed app never flashes it. */
export const GET_THE_APP_GRACE_MS = 800

export const isFloatPromptState = (value: unknown): value is FloatPromptState =>
  typeof value === "string" && (FLOATPROMPT_STATES as readonly string[]).includes(value)

/** Symbol tagging a lightweight boot placeholder so floatprompt.js skips its dark chip while the panel loads. */
export const PENDING_INDICATOR_KEY = Symbol.for("floatprompt.pendingIndicator")

/** What FloatPrompt hands the page client: the same shape as the client's own indicator. */
export interface FloatPromptIndicator {
  set: (state: string) => void
  [PENDING_INDICATOR_KEY]?: boolean
}

/** Component name and source location returned by FloatPrompt's page client for an element. */
export interface FloatPromptIdentity {
  component?: string
  /** Strictly `file:line` (or `file:line:col`), matching `FloatDataValue.source` and `cli.ts`'s `checkSource`. */
  source?: string
}

/** The page client's global, from web/page-bridge.js. */
export interface FloatPromptPageBridge {
  attachIndicator?: (indicator: FloatPromptIndicator) => () => void
  readonly state?: string
  readonly build?: string
  /** Optional hook from FloatPrompt's page client to identify a picked element's component and source location. */
  identify?: (element: Element) => FloatPromptIdentity | null | undefined
  /** One-time claim for the comment anti-forgery token (returns null on any second call). */
  claimCommentToken?: () => string | null
  /** Checks whether a comment event carries the valid page-bridge token. */
  isValidCommentToken?: (candidate: unknown) => boolean
}

/** Strict `file:line` (or `file:line:col`) format expected by `FloatDataValue.source` and `cli.ts`. */
export const SOURCE_LOCATION = /^(.+?):(\d+)(?::\d+)?$/

/** One verified control delta recorded by a panel bridge write so Agent Mode can construct an exact inverse. */
export interface FloatPromptPanelChangeRecord {
  controlId: string
  scope: string
  beforeValue: string
  afterValue: string
  manualRevision: number
}

/** Result of routing a Live Voice Dial nudge or control edit through the mounted FloatPrompt UI panel. */
export interface FloatPromptPanelNudgeResult {
  handled: boolean
  ok: boolean
  id?: string
  scope?: string
  value?: string
  beforeValue?: string
  unchanged?: boolean
  conflict?: boolean
  manualRevision?: number
  changesCount?: number
  changes?: FloatPromptPanelChangeRecord[]
  error?: string
}

/** One targeted inverse entry sent by Agent Mode to reverse an agent-owned panel edit without touching human history. */
export interface FloatPromptPanelRevertTarget {
  controlId: string
  scope?: string
  beforeValue: string | number | boolean
  afterValue?: string | number | boolean
  expectedManualRevision?: number
  addedControlId?: string
}

/** Result of reversing one or more agent-owned panel edits via `revertEffect`. */
export interface FloatPromptPanelRevertResult {
  ok: boolean
  reverted: string[]
  skipped: Array<{ controlId: string; reason: string }>
  changesCount: number
  manualRevision: number
}

/** Specification for adding a live FloatPrompt UI control into a mounted panel at runtime. */
export interface FloatPromptPanelAddControlSpec {
  id?: string
  label?: string
  type: "slider" | "number" | "color" | "switch" | "tabs" | "choice" | "select" | "text"
  selector?: string
  property?: string
  group?: string
  value?: string | number | boolean
  min?: number
  max?: number
  step?: number
  unit?: string
  options?: string[]
  openPanel?: boolean
}

/** One net CSS change exported by the mounted FloatPrompt UI panel for Live Voice Dial commit. */
export interface FloatPromptPanelDiffChange {
  prop: string
  cssProp: string
  before: string
  after: string
}

/** Compact live control summary exported by the mounted FloatPrompt panel to Agent Mode's context compiler. */
export interface FloatPromptPanelControlSnapshot {
  id: string
  label: string
  prop?: string
  type: string
  page: string
  code: string
  unit?: string
  changed: boolean
  setBy?: "person" | "agent"
  manualRevision?: number
  token?: string
  options?: string[]
  min?: number
  max?: number
  step?: number
  declared?: boolean
}

/** Compact edited-element summary across the unified FloatLedger. */
export interface FloatPromptPanelEditedSnapshot {
  scope: string
  id: string
  prop?: string
  page: string
  code: string
  unit?: string
  source?: string
  token?: string
  utilityClass?: string
  isDefault?: boolean
}

/** Compact active page comment summary exported to Agent Mode's context compiler. */
export interface FloatPromptPanelCommentSnapshot {
  target: string
  text: string
  selectedText?: string
  source?: string
}

/** Built-in FloatPrompt panel tools controllable over the live panel bridge. */
export type FloatPromptPanelToolName = "editAll" | "grid" | "xray" | "compareHidden"

/** Schema-pure bridge export envelope carrying `floatdata/1` alongside page comments and added control IDs. */
export interface FloatPromptPanelExportEnvelope {
  floatData: FloatData
  comments: ReviewComment[]
  addedControlIds?: string[]
}

/** Currently active built-in FloatPrompt tools (omitted when idle). */
export interface FloatPromptPanelToolsSnapshot {
  editAll?: boolean
  grid?: boolean
  xray?: boolean
  compareHidden?: boolean
  activeVersion?: string
  versions?: string[]
}

/** Live FloatPrompt UI panel state snapshot streamed into Agent Mode's context compiler (`agent.panel.state`). */
export interface FloatPromptPanelSnapshot {
  url: string
  open: boolean
  picking: boolean
  isTypingNode?: boolean
  pickedSelector?: string
  pickedTitle?: string
  ledgerRevision?: number
  manualRevision?: number
  changesCount: number
  groups?: string[]
  tools?: FloatPromptPanelToolsSnapshot
  controls: FloatPromptPanelControlSnapshot[]
  edited: FloatPromptPanelEditedSnapshot[]
  comments?: FloatPromptPanelCommentSnapshot[]
}

/** Live bridge registered by a mounted FloatPrompt UI panel so voice dialing drives real panel sliders and ledger. */
export interface FloatPromptPanelBridge {
  pick: (
    element: Element,
    options?: { openPanel?: boolean },
  ) => { ok: boolean; selector?: string; title?: string; file?: string; line?: number; error?: string }
  nudge: (spec: {
    property: string
    delta?: number
    unit?: string
    value?: number | string
    expectedManualRevision?: number
  }) => FloatPromptPanelNudgeResult
  setControl: (
    id: string,
    value: string | number | boolean,
    options?: { expectedManualRevision?: number },
  ) => FloatPromptPanelNudgeResult
  addControl: (spec: FloatPromptPanelAddControlSpec) => FloatPromptPanelNudgeResult
  revertEffect: (targets: FloatPromptPanelRevertTarget[]) => FloatPromptPanelRevertResult
  undo: () => { ok: boolean; changesCount: number }
  reset: (options?: { expectedManualRevision?: number }) => { ok: boolean; changesCount: number; conflict?: boolean; manualRevision?: number; error?: string }
  diff: () => { selector?: string; file?: string; line?: number; changes: FloatPromptPanelDiffChange[] }
  setOpen: (open: boolean) => boolean
  setPicking: (on: boolean) => boolean
  setTool: (tool: FloatPromptPanelToolName, on: boolean) => { ok: boolean; tool: FloatPromptPanelToolName; active: boolean; error?: string }
  versions: {
    list: () => { activeId: string; items: Array<{ id: string; name: string; locked?: boolean }> }
    select: (idOrName: string) => { ok: boolean; activeId: string; name?: string }
    save: (name?: string) => { ok: boolean; id?: string; name?: string; activeId?: string }
    rename: (idOrName: string, name: string) => boolean
    remove: (idOrName: string) => boolean
  }
  comments: {
    list: () => ReviewComment[]
    add: (spec: { selector?: string; text: string; selectedText?: string }) => { ok: boolean; comment?: ReviewComment; error?: string }
    remove: (id: string) => boolean
    clear: () => number
    setMode: (on: boolean) => boolean
    setPinsHidden: (hidden: boolean) => boolean
  }
  exportFloatData: (options?: { changedOnly?: boolean }) => FloatPromptPanelExportEnvelope
  snapshot: () => FloatPromptPanelSnapshot
  subscribe: (listener: (snapshot: FloatPromptPanelSnapshot) => void) => () => void
  currentElement: () => Element | null
  changesCount: () => number
  manualRevision: () => number
}

/** Where the page client looks: its global, the indicator left before it starts, and the live panel bridge. */
export interface FloatPromptPage {
  FloatPromptPageBridge?: FloatPromptPageBridge
  __floatpromptIndicator?: FloatPromptIndicator
  __floatpromptPanelBridge?: FloatPromptPanelBridge
}

type Listener = (state: FloatPromptState) => void

interface Hub {
  listeners: Set<Listener>
  state: FloatPromptState | undefined
  indicator: FloatPromptIndicator
  giveBack: () => void
}

// Shared on globalThis so separate bundles on the same window attach to one indicator hub.
const HUBS_KEY = "__floatpromptIndicatorHubs__"
const hubs: WeakMap<object, Hub> =
  ((globalThis as Record<string, unknown>)[HUBS_KEY] as WeakMap<object, Hub> | undefined) ??
  (((globalThis as Record<string, unknown>)[HUBS_KEY] = new WeakMap<object, Hub>()) as WeakMap<object, Hub>)

const bridgeOf = (page: FloatPromptPage): FloatPromptPageBridge | undefined => {
  const bridge = page.FloatPromptPageBridge
  return bridge && typeof bridge.attachIndicator === "function" ? bridge : undefined
}

// Module-private comment token map: never stored on globalThis or window so page scripts cannot forge comments.
const claimedCommentTokens = new WeakMap<object, string>()

/**
 * Claims the page bridge's one-time comment anti-forgery token once per page and keeps it in module closure.
 * Safe to call repeatedly across panel boot and comment dispatches; returns the cached token once claimed.
 */
export function claimPanelCommentToken(page: FloatPromptPage | null | undefined = globalThis as unknown as FloatPromptPage): string | null {
  if (!page || typeof page !== "object") return null
  const existing = claimedCommentTokens.get(page)
  if (existing) return existing
  const claim = page.FloatPromptPageBridge?.claimCommentToken
  if (typeof claim !== "function") return null
  try {
    const token = claim()
    if (typeof token === "string" && token.length > 0) {
      claimedCommentTokens.set(page, token)
      return token
    }
  } catch {
    // Bridge unavailable or threw.
  }
  return null
}

/** Takes the page client's indicator, whichever loaded first, and returns the way to give it back. */
function take(page: FloatPromptPage, indicator: FloatPromptIndicator): () => void {
  claimPanelCommentToken(page)
  const left = page.__floatpromptIndicator
  const bridge = bridgeOf(page)
  if (bridge) {
    if (left?.[PENDING_INDICATOR_KEY]) delete page.__floatpromptIndicator
    try {
      return bridge.attachIndicator!(indicator)
    } catch {
      return () => {}
    }
  }
  // The client hasn't started. A page that left an indicator of its own keeps it; a boot placeholder yields to the panel.
  if (left && left !== indicator && !left[PENDING_INDICATOR_KEY]) return () => {}
  page.__floatpromptIndicator = indicator
  return () => {
    if (page.__floatpromptIndicator === indicator) delete page.__floatpromptIndicator
    // The client may have started since and taken this indicator as its own. Attaching it again and releasing it at
    // once is the client's way to put its own chip back.
    const started = bridgeOf(page)
    if (started) {
      try {
        started.attachIndicator!(indicator)()
      } catch {
        // The chip comes back on the next page load.
      }
    }
  }
}

/**
 * Hears FloatPrompt's state on this page, now and whenever it changes, and returns the way to stop. The first panel to
 * follow takes the page client's indicator; the last to stop gives it back. A state the client already knows arrives
 * at once.
 */
export function followFloatPrompt(page: FloatPromptPage | null | undefined, listener: Listener): () => void {
  if (!page) return () => {}
  let hub = hubs.get(page)
  if (!hub) {
    const fresh: Hub = {
      listeners: new Set(),
      state: undefined,
      indicator: {
        set: (state) => {
          claimPanelCommentToken(page)
          if (!isFloatPromptState(state) || hubs.get(page) !== fresh) return
          fresh.state = state
          for (const heard of [...fresh.listeners]) {
            try {
              heard(state)
            } catch {
              // One panel's trouble never stops the others hearing.
            }
          }
        },
      },
      giveBack: () => {},
    }
    hubs.set(page, fresh)
    fresh.giveBack = take(page, fresh.indicator)
    hub = fresh
  }
  const joined = hub
  joined.listeners.add(listener)
  if (joined.state) listener(joined.state)
  return () => {
    if (!joined.listeners.delete(listener) || joined.listeners.size) return
    hubs.delete(page)
    joined.giveBack()
  }
}

/**
 * Asks FloatPrompt's page client (if present on the page now) for a picked element's component name and source
 * location (`file:line`). Looked up dynamically on every pick so it works whichever script loaded first; returns
 * undefined when standalone, when the bridge has no `identify` hook, or if the hook throws or returns invalid data.
 */
export function identifyFloatPromptElement(page: FloatPromptPage | null | undefined, element: Element): FloatPromptIdentity | undefined {
  const identify = page?.FloatPromptPageBridge?.identify
  if (typeof identify !== "function") return undefined
  let raw: FloatPromptIdentity | null | undefined
  try {
    raw = identify(element)
  } catch {
    return undefined
  }
  if (!raw || typeof raw !== "object") return undefined
  const component = typeof raw.component === "string" ? raw.component.trim() : ""
  const sourceRaw = typeof raw.source === "string" ? raw.source.trim() : ""
  const source = SOURCE_LOCATION.test(sourceRaw) ? sourceRaw : ""
  if (!component && !source) return undefined
  return { ...(component ? { component } : {}), ...(source ? { source } : {}) }
}
