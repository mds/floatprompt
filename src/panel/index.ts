// FloatPrompt panel engine: accepts a declaration, renders UI SDK controls backed by a unified page ledger, and
// returns a live controller. Also exports chooseControl and declaration/runtime types.

import type { FloatData, FloatDefault } from "./floatdata.ts"
import { DECLARED_SCOPE, FloatLedger, identifyElement } from "./ledger.ts"
import { collectDeclaredProxyIds, declaredBelowSections, declaredIdOf, isProxyId, proxyId, relatedDeclaredGroups } from "./related.ts"
import { createUndoStack, matchesShortcut } from "@ui-sdk/core"
import { FloatStore, sameValue, type FloatValue, type SetBy, type StoreChange, type StoreListener } from "./store.ts"
import { clearStoredHeight } from "./render/launcher.ts"
import { pullTo, renderPanel, SIDE, type MotionHost, type PanelView, type RenderOptions } from "./render/panel.ts"
import { showSpacingPreview, startGrips, type Grips } from "./grips.ts"
import { expandShortForms } from "./render/model.ts"
import type { Status } from "./render/header.ts"
import {
  FLOATPROMPT_APP_SEEN_KEY,
  GET_THE_APP_GRACE_MS,
  SOURCE_LOCATION,
  claimPanelCommentToken,
  followFloatPrompt,
  type FloatPromptPage,
  type FloatPromptPanelAddControlSpec,
  type FloatPromptPanelBridge,
  type FloatPromptPanelChangeRecord,
  type FloatPromptPanelCommentSnapshot,
  type FloatPromptPanelControlSnapshot,
  type FloatPromptPanelDiffChange,
  type FloatPromptPanelEditedSnapshot,
  type FloatPromptPanelExportEnvelope,
  type FloatPromptPanelNudgeResult,
  type FloatPromptPanelRevertResult,
  type FloatPromptPanelRevertTarget,
  type FloatPromptPanelSnapshot,
  type FloatPromptPanelToolName,
  type FloatPromptPanelToolsSnapshot,
} from "./floatprompt.ts"
import { pageComments, snapshotComments } from "./comments.ts"
import { PANEL_UI_CLASS } from "./gate.ts"
import { pageStorage } from "./persist.ts"
import { likeSelector, pickedName, showSelection } from "./pick.ts"
import { findTargets, knownProperty, readCode, TEXT_PROPERTY } from "./bind.ts"
import { roomBounds } from "./render/room.ts"
import type { Corner } from "./parts/move.ts"
import { notice } from "./render/controls.ts"
import { fragment } from "./render/html.ts"
import { adoptStyles } from "./styles/adopt.ts"
import { healDeclaration, normalizeDeclaration } from "./heal.ts"
import { checkDeclaration } from "./validate.ts"
import { declareFrom, selectorFor } from "./declare-from.ts"
import { mountSharedPanel, type SharedBackingController } from "./host.ts"
import { inertPanel } from "./inert.ts"
import { watchRouteChanges } from "./watch.ts"
import type { Control, Declaration, PlainValue, TopGroup } from "./types.ts"

export * from "./choose-control.ts"
export type * from "./types.ts"
export { FloatStore, FloatStoreError, sameValue } from "./store.ts"
export type { FloatChangeDetail, FloatValue, FloatValueType, SetBy, StoreChange, StoreListener } from "./store.ts"
export { renderPanel, contrastLine, copiedTime, GET_THE_APP_KEY } from "./render/panel.ts"
export {
  COPY_HEADER,
  FLOATDATA_SCHEMA,
  copyValuesText,
  floatDataId,
  floatDataRecord,
  floatDataValue,
  localTime,
  makeFloatDefault,
  nodeText,
  scopeWords,
} from "./floatdata.ts"
export type { FloatData, FloatDataContext, FloatDataValue, FloatDefault, FloatMode } from "./floatdata.ts"
export { VALUES_KEY_PREFIX, emptyStored, parseStored, readStored, valuesKey, writeStored } from "./persist.ts"
export type { StoredValues, ValueStorage } from "./persist.ts"
export { FloatSession, currentMode, fits, pageAddress } from "./session.ts"
export type { KnownValue } from "./session.ts"
export { buildIdExporter, DECLARED_SCOPE, FloatLedger, SCOPE_SEP, scopeChangedCount } from "./ledger.ts"
export type { LedgerOptions } from "./ledger.ts"
export { PageWriter, cssValue, findTargets, isBound, readNumber } from "./bind.ts"
export type { PanelView, RenderOptions } from "./render/panel.ts"
export { stampBands } from "./render/bands.ts"
export {
  FLOATPROMPT_APP_SEEN_KEY,
  FLOATPROMPT_STATES,
  GET_THE_APP_GRACE_MS,
  SOURCE_LOCATION,
  claimPanelCommentToken,
  followFloatPrompt,
  identifyFloatPromptElement,
  isFloatPromptState,
} from "./floatprompt.ts"
export type {
  FloatPromptIdentity,
  FloatPromptIndicator,
  FloatPromptPage,
  FloatPromptPageBridge,
  FloatPromptPanelBridge,
  FloatPromptPanelChangeRecord,
  FloatPromptPanelRevertResult,
  FloatPromptPanelRevertTarget,
  FloatPromptPanelSnapshot,
  FloatPromptState,
} from "./floatprompt.ts"
export { countWords, setAsDefaultWords, STATUS_WORDS } from "./render/header.ts"
export { checkDeclaration, explainProblems } from "./validate.ts"
export { healDeclaration, normalizeDeclaration } from "./heal.ts"
export type { HealResult } from "./heal.ts"
export { expandShortForms } from "./render/model.ts"
export { sizer, defineSizer, SIZER_TAG } from "./parts/sizer.ts"
export { defineUiElements } from "./parts/ui.ts"
export { move, defineMove, MOVE_TAG, CORNERS, cornerAt, cornerFromKey, inSnapZone, isCorner, SNAP_SHARE, THROW_SPEED } from "./parts/move.ts"
export type { MovePlace } from "./parts/move.ts"
export type { Corner } from "./parts/move.ts"
export { CORNER_KEY, CORNER_WORDS, DEFAULT_CORNER, PLACE_KEY, startCorner, storedCorner } from "./render/launcher.ts"
export { drawGhosts, ghostMotion, GHOST_DRAWN } from "./render/ghost.ts"
export { adoptStyles, CSS_TEXT } from "./styles/adopt.ts"

export { declarationValues } from "./code-values.ts"
export {
  DEFAULT_CUBIC_EASING,
  DEFAULT_SPRING_PHYSICS,
  DEFAULT_SPRING_TIME,
  isSpringValue,
  sameSpringValue,
  sampleSpringCurve,
  springCodeValue,
  springMode,
  springSummary,
  springToCss,
  springToCssTiming,
  springToMotion,
  springToPhysics,
  springToTime,
} from "./spring.ts"
export type { CurveSample } from "./spring.ts"
export { colorTokens, controlFor, declarationFrom, declareFrom, nameWords, pageTokens, selectorFor, tokenScale, DECLARE_GROUPS, PROJECT_COLORS_MAX } from "./declare-from.ts"
export type { ColorReader, DeclareFromOptions, PageToken, StyleSnapshot } from "./declare-from.ts"
export {
  asksForFloat,
  asksToHideFloat,
  gateOpen,
  isLocalHost,
  isProductionEnv,
  isToolsHidden,
  mergeGate,
  pagePlace,
  scriptOptions,
  setToolsHidden,
  toggleToolsHidden,
  FRAME_VALUE,
  HIDE_VALUE,
  HIDDEN_KEY,
  PANEL_UI_CLASS,
  REEVALUATE_EVENT,
  SCRIPT_ALWAYS,
  SCRIPT_ANY_HOST,
} from "./gate.ts"
export type { GateOptions, PagePlace } from "./gate.ts"
export { inertPanel } from "./inert.ts"
export { sortMutations, watchPage } from "./watch.ts"
export type { PageChange } from "./watch.ts"

export interface FloatPromptOptions extends Omit<RenderOptions, "beforeDraw" | "floatDefault" | "onPick"> {
  /**
   * Where the panel draws. Defaults to a new element at the end of document.body (AGENTS.md, "Boundaries"). A panel
   * with a header is the launcher, drawn in this element's place, and its root is the launcher's content.
   */
  root?: HTMLElement
  /**
   * FloatPrompt's state for the header, set by the page instead of FloatPrompt's page client. Defaults to the
   * declaration's; with neither, a panel that follows the page client shows the ghost alone until the client says
   * otherwise, since it can't know the app's state without it.
   */
  status?: Status
  /**
   * Whether a panel with a header takes over the page client's corner ghost and shows its connection state.
   * Enabled unless `status` is given; false leaves the page client's own ghost on the page.
   */
  floatprompt?: boolean
  /** Throw instead of drawing a notice when the declaration can't be drawn. */
  strict?: boolean
  /**
   * Draw an independent floating panel instead of joining the page's shared FloatPrompt host. Panels
   * given an explicit `root` are always standalone.
   */
  standalone?: boolean
  /** The person took back their last Set as default with Undo; the page hears floatdefaultundo too. */
  onUndoDefault?: (record: FloatDefault) => void
}

/** A panel's controller: its values, and the ways to move them (after DialKit's shape). */
export interface FloatPromptController {
  /** The panel's name. */
  name: string
  /**
   * Whether the panel drew. False for a panel that draws nothing: without `?float` from `floatprompt/auto`, or in
   * a production build. Its values are then the declaration's code values, and nothing touches the page.
   */
  readonly drawn: boolean
  /** Every value on the page now, keyed by id. */
  readonly values: Record<string, PlainValue>
  /** Every FloatValue, with its code value, whether it changed and who changed it. */
  readonly records: FloatValue[]
  /** What couldn't be drawn, in plain words. Empty when everything drew. */
  readonly problems: string[]
  /**
   * The `[data-floatprompt]` root element (for a panel with a header, the launcher's content). Undefined if inert.
   */
  readonly element: HTMLElement | undefined
  /** The launcher (floatprompt-move) around the root, for a panel with a header. */
  readonly launcher: HTMLElement | undefined
  /** The active scope's value store. None for a panel that didn't draw. */
  readonly store: FloatStore | undefined
  /** Hears every preview and commit. Returns the way to stop. */
  subscribe: (listener: StoreListener) => () => void
  /** Moves one value through its control, as a person would. False when the panel has no such value. */
  setValue: (id: string, value: PlainValue) => boolean
  setValues: (values: Record<string, PlainValue>) => void
  /** Puts every value back to the code's. */
  resetValues: () => void
  /** Opens or closes the panel through UI SDK's popover, as the ghost does. */
  setOpen: (open: boolean) => void
  /** Whether the panel is open. A panel with no launcher is always open. */
  readonly open: boolean
  /** The launcher's corner: tl, tr, br or bl. The declaration's corner for a panel with no launcher. */
  readonly corner: Corner | undefined
  /** Moves the launcher to a corner, as dragging it there would, and remembers it for this origin. */
  setCorner: (corner: Corner) => boolean
  setStatus: (status: Status) => void
  /**
   * The panel's current FloatData record, matching what the inert state node holds. `atStart` records the values
   * when a capture began, written only where they differ from the code.
   */
  floatData: (options?: { atStart?: Record<string, PlainValue> }) => FloatData
  /** Storage key where this panel's values are persisted on this page. */
  readonly storageKey: string
  /** Takes the panel down: the page's bound elements get their own styles back, and the state node goes. */
  destroy: () => void
}

/** The detail of the `floatchange` event the page hears: which value, its value now, and who set it. */
export interface FloatChangeEventDetail {
  id: string
  value: PlainValue
  setBy: SetBy
}

/**
 * Whether floatPrompt() draws on this page. This entry always draws where there's a page; `floatprompt/auto` asks
 * for `?float` on a local address first, and a production build never draws.
 */
floatPrompt.enabled = (): boolean => typeof document !== "undefined"

/** Thrown with `strict` when a declaration can't be drawn. */
export class FloatPromptError extends Error {
  constructor(public readonly problems: string[]) {
    super(`FloatPrompt couldn't draw this panel:\n${problems.join("\n")}`)
    this.name = "FloatPromptError"
  }
}

/**
 * Draws a panel from its declaration and returns its controller. The declaration is checked against the schema first;
 * one that doesn't pass draws a notice saying what's wrong, in place of controls, so the person and any agent see it.
 */
export function floatPrompt(name: string, declaration: Declaration | Record<string, unknown>, options: FloatPromptOptions = {}): FloatPromptController {
  // Yield any auto-mounted zero-config panel when the page mounts an explicit declaration.
  if (name !== "__floatprompt_page__") {
    const g = globalThis as unknown as { __floatpromptAutoPanel?: { destroy?: () => void } }
    if (g.__floatpromptAutoPanel) {
      const auto = g.__floatpromptAutoPanel
      delete g.__floatpromptAutoPanel
      auto.destroy?.()
    }
  }
  const expandProblems: string[] = []
  const expanded = expandShortForms(declaration, expandProblems) as Declaration
  const rawProblems = [...expandProblems, ...checkDeclaration(expanded)]
  if (rawProblems.length && options.strict) throw new FloatPromptError(rawProblems)

  // Runtime auto-healing + deterministic normalization: fix common authoring slips (3+ text tabs -> choice,
  // missing slider bounds, `default` -> `value`, unknown keys), auto-upgrade sloppy control types, and auto-fold
  // bare 3+ vertical choice lists into collapsible chevron wells on the right spine. `strict: true` and
  // `checkDeclaration()` remain strict.
  let ready = expanded
  let problems = rawProblems
  if (rawProblems.length) {
    const healed = healDeclaration(expanded)
    ready = healed.declaration
    problems = healed.problems
    if (healed.heals.length) {
      console.warn(`FloatPrompt "${name}" auto-healed ${healed.heals.length} declaration issue${healed.heals.length === 1 ? "" : "s"}:\n${healed.heals.join("\n")}`)
    }
  }
  if (!options.strict && problems.length === 0) {
    ready = normalizeDeclaration(ready).declaration
  }

  if (!options.root && typeof document === "undefined") {
    return inertPanel(name, ready)
  }

  if (!options.root && options.standalone !== true && problems.length === 0) {
    return mountSharedPanel(document, name, ready, options, createSinglePanel)
  }
  return createSinglePanel(name, ready, problems, options)
}

const isStylableElement = (el: unknown): el is HTMLElement =>
  Boolean(el && typeof el === "object" && (el as Node).nodeType === 1 && "style" in el)

// Live mounted-bridge stack per window so non-LIFO unmounts never restore a destroyed panel bridge.
const mountedPanelBridges = new WeakMap<Window, FloatPromptPanelBridge[]>()

function registerPanelBridge(host: Window & FloatPromptPage, bridge: FloatPromptPanelBridge): void {
  let stack = mountedPanelBridges.get(host)
  if (!stack) {
    stack = []
    mountedPanelBridges.set(host, stack)
  }
  const idx = stack.indexOf(bridge)
  if (idx >= 0) stack.splice(idx, 1)
  stack.push(bridge)
  // Expose the topmost mounted panel bridge for FloatPrompt's page bridge extension.
  host.__floatpromptPanelBridge = bridge
  try {
    host.dispatchEvent?.(new CustomEvent("floatprompt:panel-bridge-ready"))
  } catch { /* ignore */ }
}

function unregisterPanelBridge(host: Window & FloatPromptPage, bridge: FloatPromptPanelBridge): void {
  const stack = mountedPanelBridges.get(host)
  if (stack) {
    const idx = stack.indexOf(bridge)
    if (idx >= 0) stack.splice(idx, 1)
    if (stack.length > 0) {
      host.__floatpromptPanelBridge = stack[stack.length - 1]
      try {
        host.dispatchEvent?.(new CustomEvent("floatprompt:panel-bridge-ready"))
      } catch { /* ignore */ }
      return
    }
    mountedPanelBridges.delete(host)
  }
  if (host.__floatpromptPanelBridge === bridge) {
    delete host.__floatpromptPanelBridge
  }
}

function createSinglePanel(
  name: string,
  expanded: Declaration,
  problems: string[],
  options: FloatPromptOptions,
  seedValues?: Record<string, PlainValue>,
): SharedBackingController {
  const doc = options.root?.ownerDocument ?? document
  claimPanelCommentToken(doc.defaultView as (Window & FloatPromptPage) | null)
  // Floating launchers mount directly on document.documentElement to escape body pointer-events/inert/transform/zoom;
  // headerless inline cards stay in normal document flow on document.body.
  const hostParent = expanded.header === true ? (doc.documentElement ?? doc.body) : (doc.body ?? doc.documentElement)
  const root = options.root ?? hostParent.appendChild(doc.createElement("div"))
  const owned = !options.root
  root.dataset.floatowner = name
  let pendingSeed = seedValues
  const motionHost: MotionHost = {}

  // One unified ledger holds the declared panel and every picked element's edits together.
  // Switching picks or turning Edit off redraws the active view without wiping page styles or FloatData.
  let handleRouteChange = () => {}
  const ledger = new FloatLedger(name, expanded, doc, {
    ...(options.onSetAsDefault ? { onSetAsDefault: options.onSetAsDefault } : {}),
    ...(options.onUndoDefault ? { onUndoDefault: options.onUndoDefault } : {}),
    identify: (el) => identifyElement(doc.defaultView as (Window & FloatPromptPage) | null, el, options.floatprompt !== false),
    onDeclaredChange: (change) => {
      for (const listener of listeners.keys()) listener(change)
      if (scopeNow) ledger.refreshScope(scopeNow, change.id)
      if (change.committed) {
        ;(view?.root ?? root).dispatchEvent(new CustomEvent<FloatChangeEventDetail>("floatchange", { detail: { id: change.id, value: change.value, setBy: change.setBy }, bubbles: true }))
      }
    },
    onRouteChange: () => handleRouteChange(),
  })
  let store = new FloatStore()
  let view: PanelView | undefined
  /** Each subscriber, and the way to stop hearing the store drawn now. */
  const listeners = new Map<StoreListener, () => void>()
  let unforward = () => {}
  /** What FloatPrompt's page client said last, so a picked element's panel shows it too. */
  let heard: Status | undefined
  let unfollow = () => {}
  /** Takes away the box around the element the panel was picked from. */
  let unselect = () => {}
  /** Takes away the hover outline shown when pointing at a promoted element row. */
  let unhoverPromoted = () => {}
  let spacingPreview: { update: (el: Element, ids: string[]) => void; stop: () => void } | undefined
  let spacingPreviewOutline = () => {}
  let spacingOutlineScope: string | undefined
  let spacingOutlinePrimary: Element | undefined
  const clearSpacingPreviewOutline = () => {
    spacingPreviewOutline()
    spacingPreviewOutline = () => {}
    spacingOutlineScope = undefined
    spacingOutlinePrimary = undefined
  }
  const clearSpacingPreview = () => {
    spacingPreview?.stop()
    spacingPreview = undefined
    clearSpacingPreviewOutline()
  }
  /** The element picked now, which picking's outline leaves to its selection. */
  let chosen: Element | undefined
  /** A pick is redrawing the panel, which keeps picking until the person turns Target off. */
  let keepPicking = false
  /** The Spacing mode is on: the grips are on the page, and every redraw keeps the mode on. */
  let gripping = false
  let stopGrips: Grips | undefined
  /** The declaration drawn now, before any pick: what a grip's pick builds on. */
  let current: Declaration | undefined
  /**
   * A picked element's edits apply to matching sibling instances unless Edit all instances is off.
   * Kept for the session; on by default.
   */
  let sameOn = true
  /** Set once the panel goes, so a redraw a frame late does nothing. */
  let destroyed = false
  /** The selector the picked element's values are bound to now. */
  let scopeNow: string | undefined
  /** Active element selection overlay; hidden when Edit mode turns off. */
  let selectionShown = false
  /** Active picked element compare-eye is closed: suppress its canvas selection until unhidden. */
  let elementCompareHidden = false
  let sameFrame = 0
  let unpickFrame = 0
  const cancelSameFrame = () => {
    if (sameFrame) {
      doc.defaultView?.cancelAnimationFrame(sameFrame)
      sameFrame = 0
    }
  }
  const cancelUnpickFrame = () => {
    if (unpickFrame) {
      doc.defaultView?.cancelAnimationFrame(unpickFrame)
      unpickFrame = 0
    }
  }
  /** Whether Edit is on now: the grips run while it is. */
  const stopGripsActive = () => stopGrips !== undefined

  const forward = (e: Event) => {
    const { id, value, setBy } = (e as CustomEvent<StoreChange>).detail
    if (isProxyId(id)) return
    ;(view?.root ?? root).dispatchEvent(new CustomEvent<FloatChangeEventDetail>("floatchange", { detail: { id, value, setBy }, bubbles: true }))
  }
  const wrapListener = (listener: StoreListener, scope: string): StoreListener => (change) => {
    if (isProxyId(change.id)) return
    // A picked element's value whose id collides with a declared control never fires the declared page's subscriber
    // (e.g. a page's `apply[id]` handler or Svelte's in-place merge); non-colliding picked changes pass through.
    if (scope !== DECLARED_SCOPE && ledger.declaredStore.has(change.id)) return
    listener(scope === DECLARED_SCOPE ? change : { ...change, scope })
  }
  /** Hears the active store: floatchange for the page, and every subscriber. */
  const follow = (scope: string) => {
    unforward()
    const heardStore = store
    heardStore.addEventListener("floatchange", forward)
    unforward = () => heardStore.removeEventListener("floatchange", forward)
    for (const [listener, stop] of listeners) {
      stop()
      listeners.set(listener, heardStore.subscribe(wrapListener(listener, scope)))
    }
  }

  const emitCompareDiffs = (diffs: Array<{ id: string; value: PlainValue; previous: PlainValue; scope: string }>) => {
    for (const diff of diffs) {
      if (diff.scope !== DECLARED_SCOPE && ledger.declaredStore.has(diff.id)) continue
      const change: StoreChange = {
        id: diff.id,
        value: diff.value,
        previous: diff.previous,
        setBy: "person",
        committed: false,
        revision: store.revision,
        ...(diff.scope !== DECLARED_SCOPE ? { scope: diff.scope } : {}),
      }
      for (const listener of listeners.keys()) listener(change)
    }
  }

  /** Attaches promoted edited-element rows (newest on top) to a declaration before drawing. */
  const withPromoted = (decl: Declaration, excludeScope?: string): Declaration => {
    const promoted = ledger.promotedGroups(excludeScope)
    return promoted.length ? { ...decl, promoted } : decl
  }

  /** Shows a pink outline on the page while pointing at a promoted element row's header. */
  const hoverPromoted = (scope: string | undefined) => {
    unhoverPromoted()
    unhoverPromoted = () => {}
    if (!scope || destroyed) return
    const els = elementsOf(scope)
    if (!els.length) return
    const t = view?.targeting()
    const shared = { before: view?.launcher ?? view?.root, theme: lookNow(), outline: t?.outline !== false }
    const stops = [
      showSelection(els[0]!, { ...shared, many: els.length, tag: t?.tag !== false }),
      ...els.slice(1).map((el) => showSelection(el, { ...shared, tag: false, sibling: true })),
    ]
    unhoverPromoted = () => stops.forEach((stop) => stop())
  }

  /** Lights spacing bands on the canvas while hovering/dragging any spacing slider (active pick, promoted element, or bound declared control). */
  const lightSpacing = (ids: string[], targetScope?: string) => {
    if (!targetScope && stopGrips) {
      clearSpacingPreview()
      stopGrips.light(ids)
      return
    }
    if (!ids.length || destroyed) {
      clearSpacingPreview()
      return
    }
    const els = targetScope ? elementsOf(targetScope) : chosen?.isConnected ? [chosen] : []
    const primary = els[0]
    if (!primary || !primary.isConnected) {
      clearSpacingPreview()
      return
    }
    if (spacingPreview) {
      spacingPreview.update(primary, ids)
    } else {
      spacingPreview = showSpacingPreview(doc, primary, ids, { before: view?.launcher ?? view?.root, theme: lookNow() })
    }
    // For declared bound spacing controls (outside promoted sections), also show the element outline while adjusting.
    const wantsOutline = Boolean(targetScope && !view?.root.querySelector(`[data-promoted="${CSS.escape(targetScope)}"]`))
    if (!wantsOutline) {
      clearSpacingPreviewOutline()
    } else if (spacingOutlineScope !== targetScope || spacingOutlinePrimary !== primary) {
      clearSpacingPreviewOutline()
      const t = view?.targeting()
      const shared = { before: view?.launcher ?? view?.root, theme: lookNow(), outline: t?.outline !== false }
      const stops = [
        showSelection(primary, { ...shared, many: els.length, tag: t?.tag !== false }),
        ...els.slice(1).map((el) => showSelection(el, { ...shared, tag: false, sibling: true })),
      ]
      spacingPreviewOutline = () => stops.forEach((stop) => stop())
      spacingOutlineScope = targetScope
      spacingOutlinePrimary = primary
    }
  }
  const redrawNow = () => {
    if (destroyed) return
    if (chosen && chosen.isConnected) {
      pick(expanded, chosen, gripping)
      return
    }
    leaveView()
    keepPicking = gripping && expanded.pick === true
    try {
      draw(withPromoted(expanded), DECLARED_SCOPE)
    } finally {
      keepPicking = false
    }
    view?.recount()
  }

  // Live panel state snapshot subscribers (debounced 50 ms so Agent Mode's context compiler always has real live FloatData).
  /** Controls dynamically added at runtime via `panelBridge.addControl`. */
  const addedControlIds = new Set<string>()
  const panelStateListeners = new Set<(snap: FloatPromptPanelSnapshot) => void>()
  let panelStateTimer: ReturnType<typeof setTimeout> | undefined
  let emitPanelStateNow: (() => void) | undefined
  const clearPanelStateTimer = () => {
    if (panelStateTimer !== undefined) {
      ;(doc.defaultView?.clearTimeout ?? clearTimeout)(panelStateTimer)
      panelStateTimer = undefined
    }
  }
  const schedulePanelStatePush = () => {
    if (destroyed || panelStateListeners.size === 0) return
    clearPanelStateTimer()
    panelStateTimer = (doc.defaultView?.setTimeout ?? setTimeout)(() => {
      panelStateTimer = undefined
      if (!destroyed) emitPanelStateNow?.()
    }, 50)
  }

  /** Draws a declaration for `scope` with a fresh view store backed by the unified ledger. */
  const draw = (decl: Declaration, scope: string = DECLARED_SCOPE) => {
    store = new FloatStore()
    // Until the page client reports status, show the ghost alone so a user with the Mac app never sees a Get the app flash.
    // The client's first status event replaces this immediately.
    const unknown: Status | undefined = options.floatprompt !== false && decl.header === true && decl.status === undefined ? "hidden" : undefined
    const status = options.status ?? heard ?? unknown
    const drawn = status ? { ...decl, status } : decl
    // Set as default and its Undo tell the page through the ledger (floatdefault, floatdefaultundo), once; the
    // launcher's own options aren't the renderer's.
    const { onSetAsDefault: _heard, onUndoDefault: _undone, root: _root, status: _status, strict: _strict, standalone: _standalone, floatprompt: _floatprompt, ...rest } = options
    view = renderPanel(root, drawn, store, {
      ...rest,
      beforeDraw: (controls) => ledger.prepareScope(scope, drawn, controls, true),
      floatDefault: (at) => ledger.setAsDefault(at),
      undoDefault: () => ledger.undoDefault(),
      reviewValues: () => ledger.floatData(),
      onPick: (element) => pick(expanded, element),
      selected: () => chosen,
      otherChanges: () => ledger.otherChangedCount(store),
      onLight: (ids, targetScope) => lightSpacing(ids, targetScope),
      onTargetingChange: () => stopGrips?.refresh(),
      compareAll: ledger.compareHiddenAll,
      onCompareChange: (hiddenIds, hideAll, elementHidden = false) => {
        emitCompareDiffs(ledger.setCompareHidden(hiddenIds, hideAll))
        const prev = elementCompareHidden
        elementCompareHidden = elementHidden
        if (elementHidden) {
          unselect()
          unselect = () => {}
        } else if (prev && selectionShown && chosen?.isConnected) {
          showPicked()
        }
      },
      onReset: () => {
        const hadPromoted = Boolean(view?.root.querySelector("[data-promoted]"))
        ledger.resetOtherScopes()
        if (hadPromoted) redrawNow()
      },
      onResetPromoted: (pScope) => {
        unhoverPromoted()
        unhoverPromoted = () => {}
        clearSpacingPreview()
        ledger.resetScope(pScope)
        redrawNow()
      },
      onHoverPromoted: (pScope) => hoverPromoted(pScope),
      onSelectionVisible: (visible, hold = false) => {
        if (!chosen || current?.pick !== true) return
        if (!visible) {
          select(false)
          return
        }
        select(true)
        if (hold) clearSelectionIdle()
        else bumpSelectionIdle()
      },
      onCloseEmptyPromoted: (pScope) => {
        if (ledger.dropIfClean(pScope)) redrawNow()
      },
      // A frame later, so the switch's click is done before the panel it's in is redrawn.
      onSame: (on) => {
        sameOn = on
        cancelSameFrame()
        const win = doc.defaultView
        const again = () => {
          sameFrame = 0
          if (!destroyed && chosen?.isConnected && current) pick(current, chosen, current.pick === true && Boolean(stopGripsActive()))
        }
        if (win) sameFrame = win.requestAnimationFrame(again)
        else again()
      },
      // Target stays on across picks: the picked element's panel starts still picking.
      ...(keepPicking ? { picking: true } : {}),
      // Spacing stays on across a grip's pick.
      ...(gripping ? { spacing: true } : {}),
      motionHost,
      onGrips: (on) => {
        grips(on)
        options.onGrips?.(on)
        schedulePanelStatePush()
      },
      onOpenChange: (open) => {
        options.onOpenChange?.(open)
        schedulePanelStatePush()
      },
    })
    current = decl
    view.root.dataset.floatowner = name
    // The state node first, so a page that hears floatchange reads a fresh node. Then floatchange reaches the page: it
    // bubbles from the panel's root, once per committed change.
    ledger.attachView(scope, view.root, store)
    if (pendingSeed && scope === DECLARED_SCOPE) {
      const seed = pendingSeed
      pendingSeed = undefined
      for (const [id, value] of Object.entries(seed)) {
        const rec = store.get(id)
        if (!rec || sameValue(rec.page, value)) continue
        if (!view.applyValue(id, value)) store.set(id, value, "person")
      }
    }
    view.recount()
    emitCompareDiffs(ledger.setCompareHidden(new Set(), ledger.compareHiddenAll))
    follow(scope)
    remember(store)
    // With its kept changes on, its sides show as they are: one value closed, different ones open.
    view.settleSides()
    schedulePanelStatePush()
    return view
  }

  /**
   * Cmd-Z undoes the last edit (from the panel or a grip) and Shift-Cmd-Z redoes it.
   * UI SDK's undo stack keeps the steps: each entry is the step that brought the panel to it, the changes made
   * together on one element, so stepping back takes that step's changes back and stepping forward puts the next
   * entry's on again. Typing keeps its own undo.
   */
  type Change = { id: string; before: PlainValue; after: PlainValue; setBy: SetBy }
  type HideAction = { el: HTMLElement; sel: string; label: string; source?: string }
  type Step = { changes: Change[]; el: Element | undefined; same: boolean; hide?: HideAction }
  type Entry = { step: Step | undefined }
  const history = createUndoStack<Entry>({ step: undefined }, { limit: 200, groupDelay: Number.POSITIVE_INFINITY })
  let now: Entry = { step: undefined }
  let batch: { step: Step; group: string } | undefined
  let batches = 0
  let replaying = false
  const before = new Map<string, PlainValue>()

  /** The all-around values whose sides it sets. */
  const SIDED = new Set(["padding", "margin"])
  /** A dragged value, landed on the project's value it's within reach of. */
  const pulled = (id: string, value: number): number => {
    const snaps = store.get(id)?.snaps
    return (snaps && pullTo(snaps, value)) ?? value
  }
  const remember = (heardStore: FloatStore) => {
    before.clear()
    heardStore.subscribe((change) => {
      if (change.code || replaying) return
      if (!change.committed) {
        if (!before.has(change.id)) before.set(change.id, change.previous)
        return
      }
      const was = before.has(change.id) ? (before.get(change.id) as PlainValue) : change.previous
      before.delete(change.id)
      if (sameValue(was, change.value)) return
      const v = heardStore.get(change.id)
      if (scopeNow && v?.property && ledger.replaceOverlapping(scopeNow, v.property, v.target, change.setBy)) view?.recount()
      if (!batch) {
        const opened = { step: { changes: [], el: chosen, same: sameOn } as Step, group: `step-${++batches}` }
        batch = opened
        queueMicrotask(() => {
          if (batch !== opened) return
          batch = undefined
          history.seal()
        })
      }
      batch.step.changes.push({ id: change.id, before: was, after: change.value, setBy: change.setBy })
      now = { step: batch.step }
      history.record(now, { group: batch.group })
      schedulePanelStatePush()
    })
  }
  /** Puts a step's changes on the panel: its befores taken back last to first, or its afters again first to last. */
  const apply = (step: Step, back: boolean): boolean => {
    if (step.hide) {
      const h = step.hide
      if (!h.el.isConnected) return false
      if (back) {
        ledger.unhideElement(h.sel)
        if (current) {
          sameOn = step.same
          pick(current, h.el, gripping)
        }
        view?.recount()
        return true
      }
      if (chosen === h.el) unpick(true)
      ledger.hideElement(h.el, h.sel, h.label, h.source)
      view?.recount()
      return true
    }
    if (step.el && !step.el.isConnected) return false
    if (step.el && (step.el !== chosen || step.same !== sameOn) && current) {
      sameOn = step.same
      pick(current, step.el, gripping)
    } else if (!step.el && chosen) unpick(true)
    const changes = step.changes.filter((c) => store.has(c.id))
    if (!changes.length) return false
    const ordered = back ? [...changes].reverse() : changes
    const ids = new Set(changes.map((c) => c.id))
    const leads = new Set(changes.map((c) => SIDE.exec(c.id)?.[1]).filter((id): id is string => !!id && ids.has(id)))
    replaying = true
    ledger.setReplaying(true)
    try {
      for (const c of [...ordered.filter((c) => leads.has(c.id)), ...ordered.filter((c) => !leads.has(c.id))]) {
        const value = back ? c.before : c.after
        if (!view?.applyValue(c.id, value, { setBy: c.setBy })) store.set(c.id, value, c.setBy)
      }
    } finally {
      ledger.setReplaying(false)
      replaying = false
    }
    return true
  }
  /** One step back or forward; a step with nothing left to put (its element gone) is passed over, never in the way. */
  const replay = (forwardDir: boolean): boolean => {
    if (batch) {
      batch = undefined
      history.seal()
    }
    for (;;) {
      const leaving = now
      const next = forwardDir ? history.redo() : history.undo()
      if (!next) return false
      now = next
      const step = forwardDir ? next.step : leaving.step
      if (step && apply(step, !forwardDir)) {
        schedulePanelStatePush()
        return true
      }
    }
  }
  const deepActiveElement = (): Element | null => {
    let cur: Element | null = doc.activeElement
    while (cur && cur.shadowRoot?.activeElement && cur.shadowRoot.activeElement !== cur) {
      cur = cur.shadowRoot.activeElement
    }
    return cur
  }
  const isTypingNode = (node: unknown): boolean => {
    if (!node || typeof node !== "object" || (node as Node).nodeType !== 1) return false
    const el = node as HTMLElement
    if (el.isContentEditable) return true
    const ce = el.getAttribute?.("contenteditable")
    if (ce !== null && ce !== undefined) return ce.toLowerCase() !== "false"
    const tag = el.localName
    if (tag === "textarea" || tag === "select") return true
    return tag === "input" && el.getAttribute?.("role") !== "slider" && (el as HTMLInputElement).type !== "range"
  }
  const typing = (t: EventTarget | null, path?: EventTarget[]): boolean => {
    if (path) {
      for (const node of path) {
        if (isTypingNode(node)) return true
      }
    }
    let cur: Element | null = t && typeof t === "object" && (t as Node).nodeType === 1 ? (t as Element) : null
    while (cur) {
      if (isTypingNode(cur)) return true
      cur = cur.parentElement
    }
    return false
  }
  const insidePanel = (node: unknown): boolean =>
    Boolean(node && typeof node === "object" && (node as Node).nodeType === 1 && (node as Element).closest?.("[data-floatprompt]"))
  const undoKey = (e: Event) => {
    const k = e as KeyboardEvent
    if (destroyed || k.isComposing || (view && !view.isOpen())) return
    const path = typeof k.composedPath === "function" ? k.composedPath() : undefined
    if (k.target instanceof Element && k.target.closest('[data-floatprompt="comments"]')) return
    const active = deepActiveElement()
    if (typing(k.target, path) || typing(active) || doc.documentElement.hasAttribute("data-floatprompt-gripping")) return
    // Delete / Backspace hides the currently picked element (display: none), reversible via Cmd-Z or Reset.
    const focusInPanel = insidePanel(k.target) || insidePanel(active) || Boolean(path?.some((n) => insidePanel(n)))
    if (
      !focusInPanel &&
      (k.key === "Delete" || k.key === "Backspace") &&
      !k.metaKey &&
      !k.ctrlKey &&
      !k.altKey &&
      isStylableElement(chosen) &&
      chosen.isConnected &&
      chosen !== doc.documentElement &&
      chosen !== doc.body
    ) {
      k.preventDefault()
      k.stopPropagation()
      if (batch) {
        batch = undefined
        history.seal()
      }
      const el = chosen
      const sel = selectorFor(el)
      const label = pickedName(el)
      const identity = identifyElement(doc.defaultView as (Window & FloatPromptPage) | null, el, options.floatprompt !== false)
      const source = identity?.source
      const wasSame = sameOn
      unpick(true)
      const hid = ledger.hideElement(el, sel, label, source)
      if (hid) {
        now = { step: { changes: [], el, same: wasSame, hide: { el, sel, label, ...(source ? { source } : {}) } } }
        history.record(now)
        history.seal()
        redrawNow()
      }
      return
    }
    const forwardDir = matchesShortcut(k, "mod+shift+z")
    if (!forwardDir && !matchesShortcut(k, "mod+z")) return
    if (replay(forwardDir)) {
      k.preventDefault()
      k.stopPropagation()
    }
  }
  doc.defaultView?.addEventListener("keydown", undoKey, true)

  /** The panel's look now: its Appearance choice, or the page's. */
  const lookNow = (): "light" | "dark" => {
    const look = view?.root.dataset.theme
    return look === "light" || look === "dark" ? look : (options.theme ?? "dark")
  }
  /** The elements a selector matches on the page, outside FloatPrompt. */
  const elementsOf = (selector: string | undefined): HTMLElement[] => {
    if (!selector) return []
    const found = findTargets(doc, selector)
    return "elements" in found ? found.elements : []
  }
  /** The stroke on the element picked now, and on every other element its values change. */
  const showPicked = () => {
    unselect()
    unselect = () => {}
    if (!chosen?.isConnected || elementCompareHidden) return
    const t = view?.targeting()
    const shared = { before: view?.launcher ?? view?.root, theme: lookNow(), outline: t?.outline !== false }
    const others = sameOn ? elementsOf(scopeNow).filter((el) => el !== chosen) : []
    const stops = [
      showSelection(chosen, { ...shared, many: others.length + 1, tag: t?.tag !== false }),
      ...others.map((el) => showSelection(el, { ...shared, tag: false, sibling: true })),
    ]
    unselect = () => stops.forEach((stop) => stop())
  }
  const SELECTION_IDLE_MS = 1200
  let selectionIdleTimer = 0
  const clearSelectionIdle = () => {
    if (!selectionIdleTimer) return
    doc.defaultView?.clearTimeout(selectionIdleTimer)
    selectionIdleTimer = 0
  }
  const bumpSelectionIdle = () => {
    clearSelectionIdle()
    const win = doc.defaultView
    if (!win) return
    selectionIdleTimer = win.setTimeout(() => {
      selectionIdleTimer = 0
      if (doc.documentElement.hasAttribute("data-floatprompt-gripping")) return
      select(false)
    }, SELECTION_IDLE_MS)
  }
  /** Shows or hides the blue selection on the element picked now. */
  const select = (on: boolean) => {
    if (!on) clearSelectionIdle()
    if (on === selectionShown) return
    selectionShown = on
    unselect()
    unselect = () => {}
    if (on) showPicked()
  }
  /**
   * The grips on the page while Edit (or Spacing) is on (grips.ts): a band's drag picks its element, so the change is a
   * value of that element's panel, previewed as it moves and committed at its end.
   */
  const grips = (on: boolean) => {
    gripping = on
    if (current?.pick === true) select(on)
    if (!on) {
      cancelSameFrame()
      stopGrips?.()
      stopGrips = undefined
      if (chosen) {
        cancelUnpickFrame()
        const win = doc.defaultView
        if (win) {
          unpickFrame = win.requestAnimationFrame(() => {
            unpickFrame = 0
            unpick()
          })
        } else {
          unpick()
        }
      }
      return
    }
    cancelUnpickFrame()
    if (stopGrips) return
    stopGrips = startGrips(doc, {
      before: view?.launcher ?? view?.root,
      increments: () => view?.increments(),
      targeting: () => view?.targeting(),
      theme: lookNow(),
      selected: () => chosen,
      grab: (element) => current && pick(current, element, current.pick === true),
      outline: current?.pick !== true,
      click: (element) => {
        if (current?.pick === true && element !== chosen) pick(current, element, true)
      },
      has: (id) => store.has(id),
      linked: (id) => view?.linkedTo(id),
      preview: (id, raw) => {
        clearSelectionIdle()
        if (current?.pick === true) select(true)
        const value = pulled(id, raw)
        if (!view?.previewValue(id, value)) store.preview(id, value, "person")
      },
      commit: (id, raw) => {
        const value = pulled(id, raw)
        if (!view?.applyValue(id, value)) store.set(id, value, "person")
        if (current?.pick === true) bumpSelectionIdle()
      },
    })
  }

  /** Detaches and takes down the current panel view while keeping every scope's live styles and ledger entries intact. */
  const leaveView = () => {
    unhoverPromoted()
    unhoverPromoted = () => {}
    clearSpacingPreview()
    ledger.detachView()
    view?.destroy(true)
  }

  /**
   * Edit off: the panel goes back to the page's own, nothing picked, every element's changes still on the page, in
   * FloatData, and counted.
   */
  const unpick = (always = false) => {
    if (!chosen || destroyed || (gripping && !always)) return
    cancelSameFrame()
    clearSelectionIdle()
    clearStoredHeight(doc.defaultView)
    leaveView()
    unselect()
    unselect = () => {}
    selectionShown = false
    chosen = undefined
    scopeNow = undefined
    keepPicking = gripping && expanded.pick === true
    try {
      draw(withPromoted(expanded), DECLARED_SCOPE)
    } finally {
      keepPicking = false
    }
    view?.recount()
  }

  /**
   * A person picked an element (pick.ts): the panel's contents become that element's panel, from declareFrom, with
   * the panel's own header, corner, status, labels and foot kept, and Edit still on. Previously edited elements and
   * declared controls keep their changes live on the page and in the ledger.
   */
  const pick = (base: Declaration, element: Element, picking = true) => {
    cancelUnpickFrame()
    cancelSameFrame()
    const like = likeSelector(element)
    const count = elementsOf(like).length
    const all = sameOn && count > 1
    const target = all ? like : selectorFor(element)
    // Picking a new element is a new panel state: cancel any previous dragged height so it opens at its own height.
    if (element !== chosen) clearStoredHeight(doc.defaultView)
    leaveView()
    // Read the element's code with every FloatPrompt write (including :root tokens and other scopes) temporarily
    // lifted for one synchronous step so declareFrom always sees the page's real code styles.
    let picked: Declaration
    try {
      picked = ledger.withoutAll(() => declareFrom(element, all ? { target: like } : {}))
    } catch (error) {
      console.warn(`FloatPrompt couldn't build a panel for that element: ${error instanceof Error ? error.message : String(error)}`)
      unselect()
      unselect = () => {}
      selectionShown = false
      chosen = undefined
      scopeNow = undefined
      draw(withPromoted(expanded), DECLARED_SCOPE)
      view?.recount()
      return
    }
    // Words are the element's own, never every one like it's.
    if (all) {
      const own = selectorFor(element)
      for (const g of picked.groups ?? []) for (const c of Object.values(g.controls ?? {}) as Control[]) if (c.property === TEXT_PROPERTY) c.target = own
    }
    // Optional page-client identity lookup with React dev fiber fallback:
    // stamps strict `file:line` source onto controls without one and names the component.
    const identity = identifyElement(doc.defaultView as (Window & FloatPromptPage) | null, element, options.floatprompt !== false)
    if (identity?.source) {
      const stampSource = (c: Control) => {
        if (c.type === "group" || c.type === "switchgroup") {
          const inner = Array.isArray(c.controls) ? c.controls : Object.values(c.controls ?? {})
          for (const child of inner as Control[]) stampSource(child)
        }
        if (c.type !== "group" && !c.source) c.source = identity.source
        if (c.type === "slider" && c.sides) for (const side of c.sides) if (!side.source) side.source = identity.source
      }
      for (const g of picked.groups ?? []) {
        const list = Array.isArray(g.controls) ? g.controls : Object.values(g.controls ?? {})
        for (const c of list as Control[]) stampSource(c)
      }
    }
    const pickedLabels = new Set((picked.groups ?? []).map((g) => g.label))
    const related = relatedDeclaredGroups(expanded, element, doc, ledger.declaredStore, pickedLabels)
    const excludedDeclared = collectDeclaredProxyIds(related)
    const below = declaredBelowSections(expanded, ledger.declaredStore, excludedDeclared)
    const promoted = ledger.promotedGroups(target)
    const baseName = pickedName(element)
    const pickedTitle = identity?.component && identity.component !== baseName ? `${identity.component} (${baseName})` : (identity?.component ?? baseName)
    const next: Declaration = {
      ...picked,
      ...(related.length ? { groups: [...related, ...(picked.groups ?? [])] } : {}),
      ...(promoted.length ? { promoted } : {}),
      ...(below ? { below } : {}),
      ...(base.pick !== undefined ? { pick: base.pick } : {}),
      ...(base.header !== undefined ? { header: base.header } : {}),
      ...(base.status !== undefined ? { status: base.status } : {}),
      ...(base.labels !== undefined ? { labels: base.labels } : {}),
      ...(base.corner !== undefined ? { corner: base.corner } : {}),
      ...(base.grid !== undefined ? { grid: base.grid } : {}),
      foot: base.foot ?? picked.foot ?? { count: 0 },
      picked: pickedTitle,
      ...(count > 1 ? { same: { count, on: sameOn } } : {}),
    }
    chosen = element
    scopeNow = target
    elementCompareHidden = ledger.compareHiddenAll
    const targetPicking = picking && base.pick === true
    keepPicking = targetPicking
    try {
      draw(next, target)
    } finally {
      keepPicking = false
    }
    selectionShown = targetPicking
    if (targetPicking) {
      showPicked()
      bumpSelectionIdle()
    } else {
      clearSelectionIdle()
      unselect()
      unselect = () => {}
    }
    problems.splice(0, problems.length, ...(view?.problems ?? []))
  }

  handleRouteChange = () => {
    if (destroyed) return
    if (!ledger.onRouteChange(expanded.pick === true)) return
    cancelSameFrame()
    cancelUnpickFrame()
    clearSelectionIdle()
    unselect()
    unselect = () => {}
    selectionShown = false
    chosen = undefined
    scopeNow = undefined
    redrawNow()
  }
  const stopRouteWatch = watchRouteChanges(doc.defaultView, handleRouteChange)

  if (problems.length) {
    adoptStyles(root)
    root.classList.add(PANEL_UI_CLASS)
    root.setAttribute("data-floatprompt", "")
    root.dataset.theme = options.theme ?? "dark"
    const shown = problems.slice(0, 3).join("\n")
    root.replaceChildren(
      fragment(`<div class="floatprompt-surface"><section class="floatprompt-band" data-kind="rows" data-line="none" data-first data-last data-start="closed" data-end="closed">${notice(`This panel couldn't be drawn. Fix the declaration and load the page again:`, shown, 0)}</section></div>`),
    )
    console.warn(`FloatPrompt "${name}" couldn't be drawn:\n${problems.join("\n")}`)
    ledger.attachView(DECLARED_SCOPE, root, store)
    follow(DECLARED_SCOPE)
  } else {
    if (expanded.pick === true) ledger.restorePicked()
    draw(withPromoted(expanded), DECLARED_SCOPE)
    if (view?.problems.length) {
      problems.push(...view.problems)
      console.warn(`FloatPrompt "${name}" drew with problems:\n${view.problems.join("\n")}`)
    }
  }

  // A panel with a header is FloatPrompt's corner ghost: it takes over the page client's indicator and shows its state.
  // Avoid flashing Get the app when the Mac app is installed:
  // - FloatPrompt's page client writes `floatprompt:app-seen = "1"` once the app answers, and emits `off` (seen
  //   before) or `missing` (never seen) synchronously before its local WebSocket finishes connecting.
  // - When the app is already known to be installed (`floatprompt:app-seen === "1"`, `off`, or answered in this
  //   session), keep the header quiet (`hidden`) so Get the app never shows at all.
  // - On a brand-new origin (`missing` before the app has ever been seen), wait `GET_THE_APP_GRACE_MS` before
  //   showing Get the app so a live local WebSocket handshake cancels it before a single frame flashes.
  let pendingGetApp: ReturnType<typeof setTimeout> | undefined
  const clearPendingGetApp = () => {
    if (pendingGetApp !== undefined) {
      ;(doc.defaultView?.clearTimeout ?? clearTimeout)(pendingGetApp)
      pendingGetApp = undefined
    }
  }
  const hasSeenApp = (): boolean => {
    try {
      return pageStorage(doc.defaultView)?.getItem(FLOATPROMPT_APP_SEEN_KEY) === "1"
    } catch {
      return false
    }
  }
  const markAppSeen = () => {
    try {
      pageStorage(doc.defaultView)?.setItem(FLOATPROMPT_APP_SEEN_KEY, "1")
    } catch {
      // Storage is off.
    }
  }
  let appSeen = hasSeenApp()
  if (view?.launcher && options.floatprompt !== false && !options.status) {
    unfollow = followFloatPrompt(doc.defaultView as (Window & FloatPromptPage) | null, (state) => {
      clearPendingGetApp()
      if (state === "connected" || state === "recording" || state === "hidden" || state === "update") {
        if (state === "connected" || state === "recording") {
          appSeen = true
          markAppSeen()
        }
        heard = state
        view?.setStatus(state)
        return
      }
      if (state === "off" || appSeen || hasSeenApp()) {
        appSeen = true
        heard = "hidden"
        view?.setStatus("hidden")
        return
      }
      pendingGetApp = (doc.defaultView?.setTimeout ?? setTimeout)(() => {
        pendingGetApp = undefined
        if (destroyed || appSeen || hasSeenApp()) return
        heard = state
        view?.setStatus(state)
      }, GET_THE_APP_GRACE_MS)
    })
  }

  const setValue = (id: string, value: PlainValue, setBy: SetBy = "person"): boolean => {
    if (store.has(id)) {
      // An all-around value set from outside (the page's code, an agent) sets its sides unless it's token-backed
      // (a token like --card-pad already drives every side without writing inline overrides).
      if (typeof value === "number" && SIDED.has(id) && !store.get(id)?.token) {
        for (const side of ["top", "right", "bottom", "left"]) if (store.has(`${id}-${side}`) && !view?.applyValue(`${id}-${side}`, value, { setBy })) store.set(`${id}-${side}`, value, setBy)
      }
      if (view?.applyValue(id, value, { linkCorners: true, setBy })) return true
      return store.set(id, value, setBy)
    }
    // While a picked element is open, a declared control can still be updated by id from code.
    if (ledger.activeScope !== DECLARED_SCOPE && ledger.declaredStore.has(id)) {
      const pid = proxyId(id)
      if (store.has(pid) && view?.applyValue(pid, value, { setBy })) return true
      const moved = ledger.setDeclaredValue(id, value, setBy)
      view?.recount()
      return moved
    }
    return false
  }
  const setDeclaredValue = (id: string, value: PlainValue, setBy: SetBy = "person"): boolean => {
    if (ledger.activeScope === DECLARED_SCOPE) return setValue(id, value, setBy)
    if (!ledger.declaredStore.has(id)) return false
    const pid = proxyId(id)
    if (store.has(pid) && view?.applyValue(pid, value, { setBy })) return true
    const moved = ledger.setDeclaredValue(id, value, setBy)
    view?.recount()
    return moved
  }

  // Live Voice Dial panel bridge: when the Mac app's voice dial runs on a page with FloatPrompt UI mounted,
  // voice picks activate the element inside this panel and drive its real sliders, spacing bands, undo stack, and Copy ledger.
  let voiceSpacingTimer: ReturnType<typeof setTimeout> | undefined
  const clearVoiceSpacingTimer = () => {
    if (voiceSpacingTimer !== undefined) {
      ;(doc.defaultView?.clearTimeout ?? clearTimeout)(voiceSpacingTimer)
      voiceSpacingTimer = undefined
    }
  }
  const formatPanelValue = (val: PlainValue, unit?: string): string => {
    if (typeof val === "number") {
      const rounded = Number.isInteger(val) ? String(val) : String(Math.round(val * 100) / 100)
      return unit ? `${rounded}${unit}` : rounded
    }
    return String(val ?? "")
  }
  const rootFontPx = (): number => {
    const raw = doc.defaultView?.getComputedStyle?.(doc.documentElement)?.fontSize
    const n = raw ? Number.parseFloat(raw) : 16
    return Number.isFinite(n) && n > 0 ? n : 16
  }
  const parseSourceLoc = (raw: string | undefined): { file?: string; line?: number } => {
    if (!raw) return {}
    const m = SOURCE_LOCATION.exec(raw)
    if (!m) return {}
    const line = Number.parseInt(m[2] ?? "", 10)
    return { file: m[1], ...(Number.isFinite(line) && line > 0 ? { line } : {}) }
  }
  const DIAL_TO_PANEL_BOUNDS: Record<string, { min: number; max: number; decimals: number; unitless?: boolean }> = {
    padding: { min: 0, max: 240, decimals: 0 },
    paddingX: { min: 0, max: 240, decimals: 0 },
    paddingY: { min: 0, max: 240, decimals: 0 },
    margin: { min: -240, max: 240, decimals: 0 },
    marginTop: { min: -240, max: 240, decimals: 0 },
    marginBottom: { min: -240, max: 240, decimals: 0 },
    marginLeft: { min: -240, max: 240, decimals: 0 },
    marginRight: { min: -240, max: 240, decimals: 0 },
    gap: { min: 0, max: 160, decimals: 0 },
    fontSize: { min: 6, max: 200, decimals: 0 },
    fontWeight: { min: 100, max: 900, decimals: 0, unitless: true },
    letterSpacing: { min: -10, max: 40, decimals: 2 },
    lineHeight: { min: 0.8, max: 3, decimals: 2, unitless: true },
    borderRadius: { min: 0, max: 999, decimals: 0 },
    opacity: { min: 0, max: 1, decimals: 2, unitless: true },
  }
  const resolveDialControlIds = (prop: string): { ids: string[]; uniform: boolean; spacing: boolean } => {
    switch (prop) {
      case "padding": return { ids: ["padding"], uniform: true, spacing: true }
      case "paddingX": return { ids: ["padding-left", "padding-right"], uniform: false, spacing: true }
      case "paddingY": return { ids: ["padding-top", "padding-bottom"], uniform: false, spacing: true }
      case "margin": return { ids: ["margin"], uniform: true, spacing: true }
      case "marginTop": return { ids: ["margin-top"], uniform: false, spacing: true }
      case "marginBottom": return { ids: ["margin-bottom"], uniform: false, spacing: true }
      case "marginLeft": return { ids: ["margin-left"], uniform: false, spacing: true }
      case "marginRight": return { ids: ["margin-right"], uniform: false, spacing: true }
      case "gap":
        if (store.has("gap")) return { ids: ["gap"], uniform: false, spacing: true }
        if (store.has("row-gap") || store.has("column-gap")) {
          return { ids: ["row-gap", "column-gap"].filter((id) => store.has(id)), uniform: false, spacing: true }
        }
        return { ids: ["gap"], uniform: false, spacing: true }
      case "fontSize": return { ids: ["font-size"], uniform: false, spacing: false }
      case "fontWeight": return { ids: ["font-weight"], uniform: false, spacing: false }
      case "letterSpacing": return { ids: ["letter-spacing"], uniform: false, spacing: false }
      case "lineHeight": return { ids: ["line-height"], uniform: false, spacing: false }
      case "borderRadius": return { ids: ["border-radius"], uniform: true, spacing: false }
      case "opacity": return { ids: ["opacity"], uniform: false, spacing: false }
      case "textAlign": return { ids: ["text-align"], uniform: false, spacing: false }
      case "justifyContent": return { ids: ["justify-content"], uniform: false, spacing: false }
      case "alignItems": return { ids: ["align-items"], uniform: false, spacing: false }
      default: return { ids: [], uniform: false, spacing: false }
    }
  }
  const activePanelChangesCount = (): number => store.all().filter((v) => v.changed && !isProxyId(v.id)).length
  const exportPanelDiffChanges = (): FloatPromptPanelDiffChange[] => {
    const byId = new Map(store.all().filter((v) => !isProxyId(v.id)).map((v) => [v.id, v]))
    const out: FloatPromptPanelDiffChange[] = []
    const consumed = new Set<string>()
    const emitSided = (base: "padding" | "margin") => {
      const top = byId.get(`${base}-top`), right = byId.get(`${base}-right`), bottom = byId.get(`${base}-bottom`), left = byId.get(`${base}-left`)
      const all = byId.get(base)
      const sides = [top, right, bottom, left].filter((s): s is NonNullable<typeof s> => Boolean(s))
      const anySideChanged = sides.some((s) => s.changed)
      if (!all?.changed && !anySideChanged) return
      const allUniform =
        all?.changed &&
        (!sides.length || sides.every((s) => sameValue(s.page, all.page)))
      if (allUniform && all) {
        out.push({ prop: base, cssProp: base, before: formatPanelValue(all.code, all.unit), after: formatPanelValue(all.page, all.unit) })
        consumed.add(base)
        for (const s of sides) consumed.add(s.id)
        return
      }
      if (base === "padding") {
        if (left?.changed && right?.changed && sameValue(left.page, right.page)) {
          out.push({ prop: "paddingX", cssProp: "padding-inline", before: formatPanelValue(left.code, left.unit), after: formatPanelValue(left.page, left.unit) })
          consumed.add("padding-left"); consumed.add("padding-right")
        }
        if (top?.changed && bottom?.changed && sameValue(top.page, bottom.page)) {
          out.push({ prop: "paddingY", cssProp: "padding-block", before: formatPanelValue(top.code, top.unit), after: formatPanelValue(top.page, top.unit) })
          consumed.add("padding-top"); consumed.add("padding-bottom")
        }
        consumed.add("padding")
      } else {
        const sideMap: Array<[string, string]> = [
          ["margin-top", "marginTop"],
          ["margin-bottom", "marginBottom"],
          ["margin-left", "marginLeft"],
          ["margin-right", "marginRight"],
        ]
        for (const [id, prop] of sideMap) {
          const item = byId.get(id)
          if (item?.changed) {
            out.push({ prop, cssProp: id, before: formatPanelValue(item.code, item.unit), after: formatPanelValue(item.page, item.unit) })
            consumed.add(id)
          }
        }
        consumed.add("margin")
      }
    }
    emitSided("padding")
    emitSided("margin")
    const directMap: Record<string, { prop: string; cssProp: string }> = {
      gap: { prop: "gap", cssProp: "gap" },
      "row-gap": { prop: "gap", cssProp: "gap" },
      "font-size": { prop: "fontSize", cssProp: "font-size" },
      "font-weight": { prop: "fontWeight", cssProp: "font-weight" },
      "letter-spacing": { prop: "letterSpacing", cssProp: "letter-spacing" },
      "line-height": { prop: "lineHeight", cssProp: "line-height" },
      "border-radius": { prop: "borderRadius", cssProp: "border-radius" },
      opacity: { prop: "opacity", cssProp: "opacity" },
      "text-align": { prop: "textAlign", cssProp: "text-align" },
      "justify-content": { prop: "justifyContent", cssProp: "justify-content" },
      "align-items": { prop: "alignItems", cssProp: "align-items" },
    }
    for (const [id, rec] of byId) {
      if (!rec.changed || consumed.has(id)) continue
      const mapped = directMap[id]
      if (!mapped) continue
      out.push({ prop: mapped.prop, cssProp: mapped.cssProp, before: formatPanelValue(rec.code, rec.unit), after: formatPanelValue(rec.page, rec.unit) })
    }
    return out
  }
  const isTargetModeActive = (): boolean => {
    if (!view) return false
    const toggle = view.root.querySelector<HTMLElement>('floatprompt-toggle.floatprompt-modebox[data-mode="target"]') as
      | (HTMLElement & { api?: { getPressed?: () => boolean } })
      | null
    if (toggle?.api?.getPressed) return Boolean(toggle.api.getPressed())
    return Boolean(view.root.querySelector('floatprompt-toggle[data-mode="target"] button[aria-pressed="true"]'))
  }
  const indexControlSpecs = (decl: Declaration | undefined, out: Map<string, Control>) => {
    if (!decl) return
    const walkSet = (set: unknown) => {
      if (!set) return
      const entries: Array<[string | undefined, Control]> = Array.isArray(set)
        ? set.map((c) => [undefined, c as Control])
        : typeof set === "object"
          ? Object.entries(set as Record<string, Control>)
          : []
      for (const [key, c] of entries) {
        if (!c || typeof c !== "object") continue
        const id = c.id ?? key
        if (id && !out.has(id)) out.set(id, c)
        if (c.type === "group" || c.type === "switchgroup") {
          walkSet((c as { controls?: unknown }).controls)
        }
        if (c.type === "slider" && Array.isArray(c.sides)) {
          for (const side of c.sides) if (side.id && !out.has(side.id)) out.set(side.id, side)
        }
      }
    }
    walkSet(decl.top)
    walkSet(decl.controls)
    walkSet(decl.rows)
    for (const g of decl.groups ?? []) walkSet(g.controls)
    if (decl.below) {
      walkSet(decl.below.top)
      walkSet(decl.below.controls)
      walkSet(decl.below.rows)
      for (const g of decl.below.groups ?? []) walkSet(g.controls)
    }
  }
  const extractOptions = (c: Control | undefined): string[] | undefined => {
    if (!c || (c.type !== "tabs" && c.type !== "choice" && c.type !== "select")) return undefined
    const raw = (c as { options?: Array<string | { label?: string; value?: string }> }).options
    if (!Array.isArray(raw) || !raw.length) return undefined
    const vals = raw
      .map((o) => (typeof o === "string" ? o : (o.value ?? o.label ?? "")))
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12)
    return vals.length ? vals : undefined
  }
  const buildPanelSnapshot = (): FloatPromptPanelSnapshot => {
    const specById = new Map<string, Control>()
    indexControlSpecs(current, specById)
    indexControlSpecs(expanded, specById)

    const controls: FloatPromptPanelControlSnapshot[] = []
    const seenIds = new Set<string>()
    const pushControl = (v: FloatValue, declared: boolean) => {
      if (isProxyId(v.id) || seenIds.has(v.id) || controls.length >= 36) return
      seenIds.add(v.id)
      const spec = specById.get(v.id)
      const opts = extractOptions(spec)
      const min = spec && (spec.type === "slider" || spec.type === "number") && typeof spec.min === "number" ? spec.min : undefined
      const max = spec && (spec.type === "slider" || spec.type === "number") && typeof spec.max === "number" ? spec.max : undefined
      const step = spec && (spec.type === "slider" || spec.type === "number") && typeof spec.step === "number" ? spec.step : undefined
      const controlScope = declared ? DECLARED_SCOPE : ledger.activeScope
      const controlManualRev = ledger.manualRevisionFor(controlScope, v.id)
      controls.push({
        id: v.id,
        label: v.label,
        ...(v.property ? { prop: v.property } : {}),
        type: spec?.type ?? v.type,
        page: formatPanelValue(v.page, v.unit),
        code: formatPanelValue(v.code, v.unit),
        ...(v.unit ? { unit: v.unit } : {}),
        changed: v.changed,
        ...(v.setBy ? { setBy: v.setBy } : {}),
        ...(controlManualRev > 0 ? { manualRevision: controlManualRev } : {}),
        ...(v.token ? { token: v.token } : {}),
        ...(opts ? { options: opts } : {}),
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
        ...(step !== undefined ? { step } : {}),
        ...(declared ? { declared: true } : {}),
      })
    }
    for (const v of store.all()) pushControl(v, ledger.activeScope === DECLARED_SCOPE)
    if (ledger.activeScope !== DECLARED_SCOPE) {
      for (const v of ledger.declaredStore.all()) pushControl(v, true)
    }

    const edited: FloatPromptPanelEditedSnapshot[] = []
    const fd = ledger.floatData()
    const defaultIds = new Set<string>()
    for (const d of fd.setAsDefault ?? []) {
      for (const item of d.values ?? []) defaultIds.add(item.id)
    }
    for (const v of fd.values) {
      if (!v.changed) continue
      if (edited.length >= 32) break
      const rawUnit = typeof v.unit === "string" ? v.unit : undefined
      const utilityClass = v.utility ? `${v.utility.from}->${v.utility.to}` : v.rule?.utilityClass
      edited.push({
        scope: v.target ?? v.group ?? "page",
        id: v.id,
        ...(v.property ? { prop: v.property } : {}),
        page: formatPanelValue(v.page as PlainValue, rawUnit),
        code: formatPanelValue(v.code as PlainValue, rawUnit),
        ...(rawUnit ? { unit: rawUnit } : {}),
        ...(v.source ? { source: v.source } : {}),
        ...(v.token ? { token: v.token } : {}),
        ...(utilityClass ? { utilityClass } : {}),
        ...(defaultIds.has(v.id) ? { isDefault: true } : {}),
      })
    }

    const groups = (expanded.groups ?? []).map((g) => g.label).filter(Boolean).slice(0, 16)
    const rawComments = snapshotComments(doc)
    const comments: FloatPromptPanelCommentSnapshot[] = rawComments.slice(0, 12).map((c) => ({
      target: c.target.component ? `${c.target.component} (${c.target.selector})` : c.target.selector,
      text: c.text.slice(0, 200),
      ...(c.selectedText ? { selectedText: c.selectedText.slice(0, 120) } : {}),
      ...(c.target.source ? { source: c.target.source } : {}),
    }))

    const gridOn = view ? view.isGridOn() : false
    const xrayOn = view ? view.isXrayOn() : Boolean(doc.documentElement?.hasAttribute("data-floatprompt-xray") || doc.body?.hasAttribute("data-floatprompt-xray"))
    const liveVersions = view?.versions?.list()
    const presetNames = liveVersions && liveVersions.items.length
      ? liveVersions.items.map((it) => it.name).slice(0, 12)
      : (expanded.presets && typeof expanded.presets === "object" ? Object.keys(expanded.presets).slice(0, 12) : [])
    const activeVersionName = liveVersions?.items.find((it) => it.id === liveVersions.activeId)?.name
    const tools: FloatPromptPanelToolsSnapshot = {
      ...(sameOn ? { editAll: true } : {}),
      ...(gridOn ? { grid: true } : {}),
      ...(xrayOn ? { xray: true } : {}),
      ...(ledger.compareHiddenAll ? { compareHidden: true } : {}),
      ...(activeVersionName ? { activeVersion: activeVersionName } : {}),
      ...(presetNames.length ? { versions: presetNames } : {}),
    }

    const activeEl = doc.activeElement as HTMLElement | null
    const isTypingNode = Boolean(
      activeEl &&
        !insidePanel(activeEl) &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          activeEl.isContentEditable),
    )

    return {
      url: doc.defaultView?.location?.href ?? "",
      open: view?.isOpen() ?? true,
      picking: isTargetModeActive(),
      ...(isTypingNode ? { isTypingNode: true } : {}),
      ...(scopeNow ? { pickedSelector: scopeNow } : {}),
      ...(current?.picked ? { pickedTitle: current.picked } : {}),
      ledgerRevision: ledger.revision,
      manualRevision: ledger.manualRevision,
      changesCount: edited.length,
      ...(groups.length ? { groups } : {}),
      ...(Object.keys(tools).length ? { tools } : {}),
      controls,
      edited,
      ...(comments.length ? { comments } : {}),
    }
  }
  emitPanelStateNow = () => {
    if (destroyed || panelStateListeners.size === 0) return
    const snap = buildPanelSnapshot()
    for (const fn of [...panelStateListeners]) {
      try { fn(snap) } catch { /* ignore subscriber errors */ }
    }
  }
  const panelBridge: FloatPromptPanelBridge = {
    pick: (element, pickOptions) => {
      if (destroyed || !element || element.nodeType !== 1 || !element.isConnected) {
        return { ok: false, error: "Element unavailable." }
      }
      if (insidePanel(element) || element === doc.documentElement || element === doc.body) {
        return { ok: false, error: "Cannot pick FloatPrompt UI or root element." }
      }
      if (expanded.pick !== true) {
        return { ok: false, error: "Panel does not support element picking." }
      }
      const wasOpen = view ? view.isOpen() : true
      cancelUnpickFrame()
      cancelSameFrame()
      if (chosen !== element) {
        pick(expanded, element, false)
      }
      if (!chosen || chosen !== element) {
        return { ok: false, error: "Could not activate element in FloatPrompt panel." }
      }
      // Respect user-collapsed state during implicit nudges (`openPanel: false`); explicit picks open the panel.
      if (view) {
        if (pickOptions?.openPanel === false) {
          if (!wasOpen && view.isOpen()) view.setOpen(false)
        } else if (!view.isOpen()) {
          view.setOpen(true)
        }
      }
      select(true)
      const identity = identifyElement(doc.defaultView as (Window & FloatPromptPage) | null, element, options.floatprompt !== false)
      const loc = parseSourceLoc(identity?.source)
      schedulePanelStatePush()
      return {
        ok: true,
        selector: scopeNow,
        title: current?.picked,
        ...loc,
      }
    },
    nudge: (spec): FloatPromptPanelNudgeResult => {
      if (destroyed || !chosen || !chosen.isConnected || !view) {
        return { handled: false, ok: false, error: "No element is picked in the panel." }
      }
      const { ids, uniform, spacing } = resolveDialControlIds(spec.property)
      if (!ids.length || !ids.every((id) => store.has(id))) {
        return { handled: false, ok: false }
      }
      const activeScopeKey = ledger.activeScope
      if (typeof spec.expectedManualRevision === "number") {
        for (const id of ids) {
          const curRev = ledger.manualRevisionFor(activeScopeKey, id)
          if (curRev !== spec.expectedManualRevision && ledger.manualRevision !== spec.expectedManualRevision) {
            return {
              handled: true,
              ok: false,
              conflict: true,
              id,
              scope: activeScopeKey,
              manualRevision: Math.max(curRev, ledger.manualRevision),
              error: `Manual edit superseded agent write on "${id}".`,
            }
          }
        }
      }
      const firstRec = store.get(ids[0]!)
      if (!firstRec) return { handled: false, ok: false }
      if (firstRec.type === "choice") {
        if (spec.value === undefined) return { handled: true, ok: false, error: "Choice requires an explicit value." }
        const strVal = String(spec.value)
        const beforeFormatted = formatPanelValue(firstRec.page, firstRec.unit)
        if (sameValue(firstRec.page, strVal)) {
          return {
            handled: true,
            ok: true,
            unchanged: true,
            id: ids[0]!,
            scope: activeScopeKey,
            beforeValue: beforeFormatted,
            value: beforeFormatted,
            manualRevision: ledger.manualRevisionFor(activeScopeKey, ids[0]!),
            changesCount: activePanelChangesCount(),
            changes: [],
          }
        }
        const moved = setValue(ids[0]!, strVal, "agent")
        if (moved && scopeNow && firstRec.property && ledger.replaceOverlapping(scopeNow, firstRec.property, firstRec.target, "agent")) {
          view.recount()
        }
        const rev = ledger.manualRevisionFor(activeScopeKey, ids[0]!)
        schedulePanelStatePush()
        return {
          handled: true,
          ok: moved,
          id: ids[0]!,
          scope: activeScopeKey,
          beforeValue: beforeFormatted,
          value: strVal,
          manualRevision: rev,
          changesCount: activePanelChangesCount(),
          changes: moved ? [{ controlId: ids[0]!, scope: activeScopeKey, beforeValue: beforeFormatted, afterValue: strVal, manualRevision: rev }] : [],
        }
      }
      if (typeof firstRec.page !== "number") {
        return { handled: false, ok: false }
      }
      const bounds = DIAL_TO_PANEL_BOUNDS[spec.property]
      const rPx = rootFontPx()
      const convert = (amount: number, fromUnit: string | undefined, toUnit: string | undefined): number => {
        if (!fromUnit || !toUnit || fromUnit === toUnit) return amount
        if (fromUnit === "px" && (toUnit === "rem" || toUnit === "em")) return amount / rPx
        if ((fromUnit === "rem" || fromUnit === "em") && toUnit === "px") return amount * rPx
        return amount
      }
      let lastFormatted = ""
      let lastBefore = ""
      let anyMoved = false
      let allUnchanged = true
      const changes: FloatPromptPanelChangeRecord[] = []
      for (const id of ids) {
        const rec = store.get(id)
        if (!rec || typeof rec.page !== "number") continue
        const targetUnit = rec.unit || ""
        let nextVal: number
        if (typeof spec.value === "number" && Number.isFinite(spec.value)) {
          nextVal = convert(spec.value, spec.unit, targetUnit)
        } else if (typeof spec.delta === "number" && Number.isFinite(spec.delta)) {
          nextVal = rec.page + convert(spec.delta, spec.unit, targetUnit)
        } else {
          return { handled: true, ok: false, error: "Missing delta or value." }
        }
        if (bounds) {
          const minBound = bounds.unitless ? bounds.min : convert(bounds.min, "px", targetUnit)
          const maxBound = bounds.unitless ? bounds.max : convert(bounds.max, "px", targetUnit)
          nextVal = Math.min(maxBound, Math.max(minBound, nextVal))
          const factor = targetUnit === "rem" || targetUnit === "em" ? 100 : Math.pow(10, bounds.decimals)
          nextVal = Math.round(nextVal * factor) / factor
        }
        const beforeFormatted = formatPanelValue(rec.page, targetUnit)
        lastBefore = beforeFormatted
        if (sameValue(rec.page, nextVal)) {
          lastFormatted = beforeFormatted
          continue
        }
        allUnchanged = false
        if (uniform && SIDED.has(id) && !rec.token) {
          for (const side of ["top", "right", "bottom", "left"]) {
            if (store.has(`${id}-${side}`)) {
              if (!view.applyValue(`${id}-${side}`, nextVal, { setBy: "agent" })) store.set(`${id}-${side}`, nextVal, "agent")
            }
          }
        }
        const moved = view.applyValue(id, nextVal, { linkCorners: uniform, setBy: "agent" }) || store.set(id, nextVal, "agent")
        anyMoved = anyMoved || moved
        if (moved && scopeNow && rec.property && ledger.replaceOverlapping(scopeNow, rec.property, rec.target, "agent")) {
          view.recount()
        }
        const updated = store.get(id)
        lastFormatted = formatPanelValue(updated?.page ?? nextVal, updated?.unit ?? targetUnit)
        if (moved) {
          changes.push({
            controlId: id,
            scope: activeScopeKey,
            beforeValue: beforeFormatted,
            afterValue: lastFormatted,
            manualRevision: ledger.manualRevisionFor(activeScopeKey, id),
          })
        }
      }
      if (anyMoved) {
        view.recount()
        try {
          const row = view.root.querySelector<HTMLElement>(`[data-id="${CSS.escape(ids[0]!)}"]`)
          row?.scrollIntoView?.({ block: "nearest", behavior: "smooth" })
        } catch {
          // Scroll unsupported in headless/JSDOM.
        }
        if (spacing && scopeNow) {
          lightSpacing(ids, scopeNow)
          clearVoiceSpacingTimer()
          voiceSpacingTimer = (doc.defaultView?.setTimeout ?? setTimeout)(() => {
            voiceSpacingTimer = undefined
            if (!destroyed) clearSpacingPreview()
          }, 800)
        }
        schedulePanelStatePush()
      }
      return {
        handled: true,
        ok: anyMoved || allUnchanged,
        ...(allUnchanged && !anyMoved ? { unchanged: true } : {}),
        id: ids[0]!,
        scope: activeScopeKey,
        beforeValue: lastBefore,
        value: lastFormatted,
        manualRevision: ledger.manualRevision,
        changesCount: activePanelChangesCount(),
        changes,
      }
    },
    setControl: (rawId, rawValue, setOptions): FloatPromptPanelNudgeResult => {
      if (destroyed || !view) {
        return { handled: false, ok: false, error: "FloatPrompt panel is unavailable." }
      }
      const id = String(rawId || "").trim()
      if (!id || id.length > 64) {
        return { handled: false, ok: false, error: "Invalid control id." }
      }
      const inActive = store.has(id)
      const rec = inActive ? store.get(id) : (ledger.activeScope !== DECLARED_SCOPE ? ledger.declaredStore.get(id) : undefined)
      if (!rec) {
        return { handled: false, ok: false, error: `Control "${id}" is not present in the active panel.` }
      }
      const targetScope = inActive ? ledger.activeScope : DECLARED_SCOPE
      const curManualRev = ledger.manualRevisionFor(targetScope, id)
      if (
        typeof setOptions?.expectedManualRevision === "number" &&
        curManualRev !== setOptions.expectedManualRevision &&
        ledger.manualRevision !== setOptions.expectedManualRevision
      ) {
        return {
          handled: true,
          ok: false,
          conflict: true,
          id,
          scope: targetScope,
          manualRevision: Math.max(curManualRev, ledger.manualRevision),
          error: `Manual edit superseded agent write on "${id}".`,
        }
      }
      let coerced: PlainValue
      switch (rec.type) {
        case "slider":
        case "number": {
          const targetUnit = rec.unit || ""
          const rPx = rootFontPx()
          let num: number
          let fromUnit = ""
          if (typeof rawValue === "number") {
            num = rawValue
          } else {
            const m = /^\s*(-?(?:\d+\.?\d*|\.\d+))\s*(px|rem|em|%)?\s*$/i.exec(String(rawValue ?? ""))
            if (!m) return { handled: true, ok: false, error: `Expected a numeric value for "${id}".` }
            num = Number.parseFloat(m[1]!)
            fromUnit = (m[2] ?? "").toLowerCase()
          }
          if (!Number.isFinite(num)) return { handled: true, ok: false, error: `Invalid number for "${id}".` }
          if (fromUnit && targetUnit && fromUnit !== targetUnit) {
            if (fromUnit === "px" && (targetUnit === "rem" || targetUnit === "em")) num = num / rPx
            else if ((fromUnit === "rem" || fromUnit === "em") && targetUnit === "px") num = num * rPx
          }
          coerced = Math.round(num * 100) / 100
          break
        }
        case "switch": {
          if (typeof rawValue === "boolean") {
            coerced = rawValue
          } else {
            const lower = String(rawValue ?? "").trim().toLowerCase()
            if (["true", "on", "yes", "1", "enabled"].includes(lower)) coerced = true
            else if (["false", "off", "no", "0", "disabled"].includes(lower)) coerced = false
            else return { handled: true, ok: false, error: `Expected true/false for switch "${id}".` }
          }
          break
        }
        case "color": {
          const str = String(rawValue ?? "").trim()
          if (
            !str ||
            str.length > 80 ||
            /[;{}\r\n]|url\s*\(|expression\s*\(/i.test(str)
          ) {
            return { handled: true, ok: false, error: `Unsafe color value for "${id}".` }
          }
          coerced = str
          break
        }
        case "choice": {
          const str = String(rawValue ?? "").trim()
          if (!str || str.length > 120) return { handled: true, ok: false, error: `Invalid option for "${id}".` }
          coerced = str
          break
        }
        case "text": {
          const str = String(rawValue ?? "")
          if (str.length > 400) return { handled: true, ok: false, error: `Text value for "${id}" is too long.` }
          coerced = str
          break
        }
        default:
          return { handled: false, ok: false, error: `Control type "${rec.type}" is not supported via setControl.` }
      }
      const beforeFormatted = formatPanelValue(rec.page, rec.unit)
      if (sameValue(rec.page, coerced)) {
        return {
          handled: true,
          ok: true,
          unchanged: true,
          id,
          scope: targetScope,
          beforeValue: beforeFormatted,
          value: beforeFormatted,
          manualRevision: curManualRev,
          changesCount: activePanelChangesCount(),
          changes: [],
        }
      }
      const moved = setValue(id, coerced, "agent")
      if (moved) {
        if (targetScope !== DECLARED_SCOPE && rec.property && ledger.replaceOverlapping(targetScope, rec.property, rec.target, "agent")) {
          view.recount()
        }
        view.recount()
        try {
          const row = view.root.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
          row?.scrollIntoView?.({ block: "nearest", behavior: "smooth" })
        } catch { /* ignore */ }
        schedulePanelStatePush()
      }
      const updated = (inActive ? store.get(id) : ledger.declaredStore.get(id)) ?? rec
      const afterFormatted = formatPanelValue(updated.page, updated.unit)
      const rev = ledger.manualRevisionFor(targetScope, id)
      return {
        handled: true,
        ok: moved,
        id,
        scope: targetScope,
        beforeValue: beforeFormatted,
        value: afterFormatted,
        manualRevision: rev,
        changesCount: activePanelChangesCount(),
        changes: moved ? [{ controlId: id, scope: targetScope, beforeValue: beforeFormatted, afterValue: afterFormatted, manualRevision: rev }] : [],
      }
    },
    addControl: (spec: FloatPromptPanelAddControlSpec): FloatPromptPanelNudgeResult => {
      if (destroyed || !view) {
        return { handled: false, ok: false, error: "FloatPrompt panel is unavailable." }
      }
      const allowedTypes = new Set(["slider", "number", "color", "switch", "tabs", "choice", "select", "text"])
      const type = spec?.type
      if (!allowedTypes.has(type)) {
        return { handled: false, ok: false, error: `Unsupported control type "${String(type)}".` }
      }
      const slugify = (raw: string): string =>
        raw
          .trim()
          .toLowerCase()
          .replace(/^--/, "")
          .replace(/[^a-z0-9_-]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 64)
      const rawId = typeof spec.id === "string" && spec.id.trim() ? spec.id.trim() : ""
      const id = rawId
        ? (/^[A-Za-z0-9_-]{1,64}$/.test(rawId) ? rawId : slugify(rawId))
        : slugify(spec.label || spec.property || type)
      if (!id) {
        return { handled: false, ok: false, error: "Control needs a valid id, label, or property." }
      }
      const plainLabel = (raw: string): string =>
        raw
          .replace(/[\u2014\u2013]+/g, "-")
          .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
          .replace(/[-_]+/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .replace(/\b\w/g, (ch) => ch.toUpperCase())
          .slice(0, 64)
      const label =
        (typeof spec.label === "string" && spec.label.trim()
          ? spec.label.replace(/[\u2014\u2013]+/g, "-").trim().slice(0, 64)
          : "") || plainLabel(id)
      const property = typeof spec.property === "string" && spec.property.trim() ? spec.property.trim() : undefined
      // Reject ad-hoc duplicates of FloatPrompt's built-in chrome (rules.md §1) when unbound to a CSS property.
      const BUILTIN_CHROME = new Set(["reset", "compare", "grid", "rulers", "xray", "x-ray", "comments", "versions", "filter", "settings", "appearance"])
      if (!property && (BUILTIN_CHROME.has(id.toLowerCase()) || BUILTIN_CHROME.has(slugify(label)))) {
        return { handled: true, ok: false, error: `"${label}" is already a built-in FloatPrompt tool.` }
      }
      if (property !== undefined) {
        if (!/^[a-zA-Z-][a-zA-Z0-9-]{0,63}$/.test(property) || !knownProperty(doc.defaultView, property)) {
          return { handled: true, ok: false, error: `CSS property "${property}" is not supported.` }
        }
      }
      const explicitSelector = typeof spec.selector === "string" && spec.selector.trim() ? spec.selector.trim() : undefined
      const target = explicitSelector ?? (property ? (property.startsWith("--") ? ":root" : scopeNow) : undefined)
      if (target) {
        const found = findTargets(doc, target)
        if ("error" in found && !found.missing) {
          return { handled: true, ok: false, error: found.error }
        }
      }

      // Idempotent path: if this control already exists in the declared store (or active store when no target differs),
      // optionally update its value instead of adding a duplicate row.
      if (ledger.declaredStore.has(id) || (!explicitSelector && store.has(id))) {
        if (spec.openPanel !== false) view.setOpen(true)
        if (spec.value !== undefined) {
          return panelBridge.setControl(id, spec.value)
        }
        const existing = store.get(id) ?? ledger.declaredStore.get(id)!
        return {
          handled: true,
          ok: true,
          id,
          value: formatPanelValue(existing.page, existing.unit),
          changesCount: activePanelChangesCount(),
        }
      }

      // Parse optional desired initial value so bounds can accommodate it and setControl can apply it after mount.
      const parseNumInput = (raw: string | number | boolean | undefined, targetUnit: string): number | undefined => {
        if (raw === undefined || typeof raw === "boolean") return undefined
        if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined
        const m = /^\s*(-?(?:\d+\.?\d*|\.\d+))\s*(px|rem|em|%|deg|ms|s)?\s*$/i.exec(String(raw))
        if (!m?.[1]) return undefined
        let num = Number.parseFloat(m[1])
        const fromUnit = (m[2] ?? "").toLowerCase()
        const rPx = rootFontPx()
        if (fromUnit && targetUnit && fromUnit !== targetUnit) {
          if (fromUnit === "px" && (targetUnit === "rem" || targetUnit === "em")) num = num / rPx
          else if ((fromUnit === "rem" || fromUnit === "em") && targetUnit === "px") num = num * rPx
        }
        return Number.isFinite(num) ? Math.round(num * 100) / 100 : undefined
      }

      const defaultUnitForProp = (prop: string | undefined): string => {
        if (!prop) return "px"
        const lower = prop.toLowerCase()
        if (["opacity", "line-height", "font-weight", "z-index", "flex-grow", "flex-shrink", "scale"].includes(lower)) return ""
        if (lower.includes("rotate")) return "deg"
        if (lower.includes("duration") || lower.includes("delay")) return "ms"
        return "px"
      }
      const defaultBoundsForProp = (prop: string | undefined): { min: number; max: number; step: number } => {
        const lower = (prop ?? "").toLowerCase()
        if (lower === "opacity") return { min: 0, max: 1, step: 0.05 }
        if (lower === "line-height") return { min: 0.8, max: 3, step: 0.05 }
        if (lower === "font-weight") return { min: 100, max: 900, step: 100 }
        if (lower === "border-width" || lower.endsWith("-width") && lower.startsWith("border-")) return { min: 0, max: 16, step: 1 }
        if (lower === "letter-spacing") return { min: -4, max: 20, step: 0.5 }
        if (lower === "border-radius") return { min: 0, max: 64, step: 1 }
        return { min: 0, max: 100, step: 1 }
      }

      let control: Control
      let applyDesiredAfterMount = false

      switch (type) {
        case "slider":
        case "number": {
          const unit = spec.unit !== undefined ? String(spec.unit).trim().slice(0, 12) : defaultUnitForProp(property)
          const defaults = defaultBoundsForProp(property)
          let min = typeof spec.min === "number" && Number.isFinite(spec.min) ? spec.min : defaults.min
          let max = typeof spec.max === "number" && Number.isFinite(spec.max) ? spec.max : defaults.max
          if (max <= min) max = min + 100
          const step = typeof spec.step === "number" && Number.isFinite(spec.step) && spec.step > 0 ? spec.step : defaults.step
          const desired = parseNumInput(spec.value, unit)
          if (spec.value !== undefined && desired === undefined) {
            return { handled: true, ok: false, error: `Expected a numeric value for "${id}".` }
          }
          if (desired !== undefined && type === "slider") {
            const expandedBounds = roomBounds(min, max, desired)
            min = expandedBounds.min
            max = expandedBounds.max
          }
          const probeControl: Control = {
            id,
            label,
            type,
            min,
            max,
            step,
            ...(unit ? { unit } : {}),
            ...(target ? { target } : {}),
            ...(property ? { property } : {}),
            value: desired ?? min,
          }
          let pageVal: number | undefined
          if (target && property) {
            const found = findTargets(doc, target)
            if ("elements" in found && found.elements[0]) {
              const read = ledger.withoutAll(() => readCode(probeControl, found.elements[0]!))
              if ("value" in read && typeof read.value === "number" && Number.isFinite(read.value)) {
                pageVal = read.value
              }
            }
          }
          if (pageVal !== undefined && type === "slider") {
            const expandedBounds = roomBounds(min, max, pageVal)
            min = expandedBounds.min
            max = expandedBounds.max
          }
          control = {
            id,
            label,
            type,
            min,
            max,
            step,
            ...(unit ? { unit } : {}),
            ...(target ? { target } : {}),
            ...(property ? { property } : {}),
            value: pageVal ?? desired ?? min,
          }
          if (pageVal !== undefined && desired !== undefined && !sameValue(pageVal, desired)) {
            applyDesiredAfterMount = true
          }
          break
        }
        case "color": {
          const strVal = spec.value !== undefined ? String(spec.value).trim() : undefined
          if (strVal !== undefined && (!strVal || strVal.length > 80 || /[;{}\r\n]|url\s*\(|expression\s*\(/i.test(strVal))) {
            return { handled: true, ok: false, error: `Unsafe color value for "${id}".` }
          }
          const probeControl: Control = {
            id,
            label,
            type: "color",
            ...(target ? { target } : {}),
            ...(property ? { property } : {}),
            value: strVal ?? "#3B82F6",
          }
          let pageColor: string | undefined
          if (target && property) {
            const found = findTargets(doc, target)
            if ("elements" in found && found.elements[0]) {
              const read = ledger.withoutAll(() => readCode(probeControl, found.elements[0]!))
              if ("value" in read && typeof read.value === "string" && read.value) {
                pageColor = read.value
              }
            }
          }
          control = {
            id,
            label,
            type: "color",
            ...(target ? { target } : {}),
            ...(property ? { property } : {}),
            value: pageColor ?? strVal ?? "#3B82F6",
          }
          if (pageColor !== undefined && strVal !== undefined && pageColor.toLowerCase() !== strVal.toLowerCase()) {
            applyDesiredAfterMount = true
          }
          break
        }
        case "switch": {
          let boolVal = false
          if (typeof spec.value === "boolean") boolVal = spec.value
          else if (spec.value !== undefined) {
            const lower = String(spec.value).trim().toLowerCase()
            if (["true", "on", "yes", "1", "enabled"].includes(lower)) boolVal = true
            else if (["false", "off", "no", "0", "disabled"].includes(lower)) boolVal = false
            else return { handled: true, ok: false, error: `Expected true/false for switch "${id}".` }
          }
          control = { id, label, type: "switch", value: boolVal }
          break
        }
        case "tabs":
        case "choice":
        case "select": {
          const opts = Array.isArray(spec.options)
            ? spec.options.map((o) => String(o ?? "").replace(/[\u2014\u2013]+/g, "-").trim()).filter((o) => o.length > 0 && o.length <= 48).slice(0, 12)
            : []
          if (opts.length < 2) {
            return { handled: true, ok: false, error: `Option control "${id}" requires at least 2 options.` }
          }
          const initial = spec.value !== undefined && opts.includes(String(spec.value).trim()) ? String(spec.value).trim() : opts[0]!
          // Enforce rules.md §3 canonical thresholds automatically: 2 short (<=9) -> tabs, 7+ -> select, else choice.
          const resolvedType: "tabs" | "choice" | "select" =
            opts.length >= 7 ? "select" : opts.length === 2 && opts.every((o) => o.length <= 9) ? "tabs" : "choice"
          control = {
            id,
            label,
            type: resolvedType,
            options: opts,
            ...(target ? { target } : {}),
            ...(property ? { property } : {}),
            value: initial,
          }
          break
        }
        case "text": {
          const strVal = spec.value !== undefined ? String(spec.value) : undefined
          if (strVal !== undefined && strVal.length > 400) {
            return { handled: true, ok: false, error: `Text value for "${id}" is too long.` }
          }
          let pageText: string | undefined
          if (target && property === TEXT_PROPERTY) {
            const found = findTargets(doc, target)
            if ("elements" in found && found.elements[0]) {
              const read = ledger.withoutAll(() => readCode({ id, label, type: "text", target, property, value: "" }, found.elements[0]!))
              if ("value" in read && typeof read.value === "string") pageText = read.value
            }
          }
          control = {
            id,
            label,
            type: "text",
            ...(target ? { target } : {}),
            ...(property ? { property } : {}),
            value: pageText ?? strVal ?? "",
          }
          if (pageText !== undefined && strVal !== undefined && pageText !== strVal) {
            applyDesiredAfterMount = true
          }
          break
        }
      }

      const inferCanonicalGroup = (prop: string | undefined): string => {
        const lower = (prop ?? "").toLowerCase()
        if (!lower) return "Controls"
        if (lower === TEXT_PROPERTY) return "Content"
        if (lower.startsWith("border-radius") || lower === "corner-shape" || lower === "width" || lower === "height" || lower.startsWith("max-") || lower.startsWith("min-")) return "Layout"
        if (lower.startsWith("padding") || lower.startsWith("margin") || lower === "gap" || lower.endsWith("-gap")) return "Spacing"
        if (lower.startsWith("font") || lower === "letter-spacing" || lower === "line-height" || lower === "text-align") return "Typography"
        if (lower.startsWith("background") || lower === "color" || lower === "fill") return "Fill"
        if (lower.startsWith("border") || lower.startsWith("outline") || lower === "stroke") return "Stroke"
        if (lower.includes("shadow") || lower.includes("filter") || lower === "opacity") return "Effects"
        return "Controls"
      }
      const explicitGroup = typeof spec.group === "string" && spec.group.trim() ? spec.group.replace(/[\u2014\u2013]+/g, "-").trim().slice(0, 48) : undefined
      const groupLabel = explicitGroup ?? inferCanonicalGroup(property)
      const registered = ledger.addDeclaredControl(control, [groupLabel])
      if (!registered.ok) {
        return { handled: true, ok: false, error: registered.error ?? `Could not register control "${id}".` }
      }

      // Always place added controls inside a named collapsible group in `expanded.groups` (rules.md §4: never bare at root).
      const groups: TopGroup[] = Array.isArray(expanded.groups) ? expanded.groups : (expanded.groups = [])
      let group = groups.find((g) => g.label.toLowerCase() === groupLabel.toLowerCase())
      if (!group) {
        group = { label: groupLabel, open: true, controls: [] }
        groups.push(group)
      }
      if (Array.isArray(group.controls)) {
        group.controls.push(control)
      } else if (group.controls && typeof group.controls === "object") {
        group.controls[id] = control
      } else {
        group.controls = [control]
      }

      addedControlIds.add(id)
      redrawNow()
      if (spec.openPanel !== false) view?.setOpen(true)

      if (applyDesiredAfterMount && spec.value !== undefined) {
        const applied = panelBridge.setControl(id, spec.value)
        return { ...applied, id }
      }

      schedulePanelStatePush()
      const mounted = store.get(id) ?? ledger.declaredStore.get(id)
      try {
        const row = view?.root.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
        row?.scrollIntoView?.({ block: "nearest", behavior: "smooth" })
      } catch { /* ignore */ }
      return {
        handled: true,
        ok: true,
        id,
        scope: DECLARED_SCOPE,
        value: mounted ? formatPanelValue(mounted.page, mounted.unit) : String(spec.value ?? ""),
        manualRevision: ledger.manualRevision,
        changesCount: activePanelChangesCount(),
      }
    },
    revertEffect: (targets: FloatPromptPanelRevertTarget[]): FloatPromptPanelRevertResult => {
      if (destroyed || !view) {
        return {
          ok: false,
          reverted: [],
          skipped: targets.map((t) => ({ controlId: t.controlId, reason: "panel-unavailable" })),
          changesCount: 0,
          manualRevision: ledger.manualRevision,
        }
      }
      const reverted: string[] = []
      const skipped: Array<{ controlId: string; reason: string }> = []
      const parseForRec = (rec: FloatValue, raw: string | number | boolean): PlainValue | undefined => {
        if (rec.type === "slider" || rec.type === "number") {
          if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined
          const m = /^\s*(-?(?:\d+\.?\d*|\.\d+))/.exec(String(raw ?? ""))
          return m ? Number.parseFloat(m[1]!) : undefined
        }
        if (rec.type === "switch") {
          if (typeof raw === "boolean") return raw
          const lower = String(raw ?? "").trim().toLowerCase()
          if (["true", "on", "yes", "1", "enabled"].includes(lower)) return true
          if (["false", "off", "no", "0", "disabled"].includes(lower)) return false
          return undefined
        }
        return String(raw ?? "")
      }
      ledger.setReplaying(true)
      replaying = true
      try {
        for (const item of targets) {
          const targetScope = item.scope ?? ledger.activeScope
          const cur = targetScope === ledger.activeScope ? store.get(item.controlId) : ledger.getScopeValue(targetScope, item.controlId)
          if (!cur) {
            skipped.push({ controlId: item.controlId, reason: "control-not-found" })
            continue
          }
          const curManualRev = ledger.manualRevisionFor(targetScope, item.controlId)
          if (typeof item.expectedManualRevision === "number" && curManualRev !== item.expectedManualRevision) {
            skipped.push({ controlId: item.controlId, reason: "manual-edit-conflict" })
            continue
          }
          if (cur.changed && cur.setBy === "person") {
            skipped.push({ controlId: item.controlId, reason: "owned-by-person" })
            continue
          }
          if (item.afterValue !== undefined) {
            const expectedAfter = parseForRec(cur, item.afterValue)
            const curFormatted = formatPanelValue(cur.page, cur.unit)
            if (expectedAfter !== undefined && !sameValue(cur.page, expectedAfter) && curFormatted !== String(item.afterValue)) {
              skipped.push({ controlId: item.controlId, reason: "value-drifted" })
              continue
            }
          }
          const nextVal = parseForRec(cur, item.beforeValue)
          if (nextVal === undefined) {
            skipped.push({ controlId: item.controlId, reason: "invalid-before-value" })
            continue
          }
          let ok = false
          if (sameValue(cur.page, nextVal)) {
            ok = true
          } else if (targetScope === ledger.activeScope) {
            ok = setValue(item.controlId, nextVal, "agent")
          } else if (targetScope === DECLARED_SCOPE) {
            ok = ledger.setDeclaredValue(item.controlId, nextVal, "agent")
          } else {
            ok = ledger.setPickedValue(targetScope, item.controlId, nextVal, "agent")
          }
          if (ok) reverted.push(item.controlId)
          else skipped.push({ controlId: item.controlId, reason: "apply-failed" })
        }
      } finally {
        replaying = false
        ledger.setReplaying(false)
      }
      if (reverted.length > 0) {
        view.recount()
        schedulePanelStatePush()
      }
      return {
        ok: reverted.length > 0 && skipped.length === 0,
        reverted,
        skipped,
        changesCount: activePanelChangesCount(),
        manualRevision: ledger.manualRevision,
      }
    },
    undo: () => {
      if (destroyed) return { ok: false, changesCount: 0 }
      const undone = replay(false)
      view?.recount()
      if (undone) schedulePanelStatePush()
      return { ok: undone, changesCount: activePanelChangesCount() }
    },
    reset: (resetOptions) => {
      if (destroyed) return { ok: false, changesCount: 0 }
      if (typeof resetOptions?.expectedManualRevision === "number" && ledger.manualRevision !== resetOptions.expectedManualRevision) {
        return {
          ok: false,
          conflict: true,
          manualRevision: ledger.manualRevision,
          changesCount: activePanelChangesCount(),
          error: "Manual edit superseded agent reset.",
        }
      }
      clearVoiceSpacingTimer()
      clearSpacingPreview()
      if (scopeNow) {
        ledger.resetScope(scopeNow, "agent")
        unpick(true)
      } else {
        const hadPromoted = Boolean(view?.root.querySelector("[data-promoted]"))
        emitCompareDiffs(ledger.setCompareHidden(new Set(), false))
        view?.clearCompare()
        for (const { id } of store.all()) {
          const cur = store.get(id)
          if (cur?.changed) setValue(id, cur.code, "agent")
        }
        ledger.resetOtherScopes("agent")
        if (hadPromoted) redrawNow()
        else view?.recount()
      }
      schedulePanelStatePush()
      return { ok: true, changesCount: activePanelChangesCount() }
    },
    diff: () => {
      const identity = chosen
        ? identifyElement(doc.defaultView as (Window & FloatPromptPage) | null, chosen, options.floatprompt !== false)
        : undefined
      const loc = parseSourceLoc(identity?.source)
      return {
        selector: scopeNow,
        ...loc,
        changes: exportPanelDiffChanges(),
      }
    },
    setOpen: (open) => {
      if (destroyed || !view) return false
      if (expanded.header === false) return open === true
      view.setOpen(open)
      schedulePanelStatePush()
      return view.isOpen() === open
    },
    setPicking: (on) => {
      if (destroyed || !view || expanded.pick !== true) return false
      const toggle = view.root.querySelector<HTMLElement>('floatprompt-toggle.floatprompt-modebox[data-mode="target"]') as
        | (HTMLElement & { api?: { getPressed?: () => boolean; setPressed?: (v: boolean) => void } })
        | null
      if (toggle?.api?.setPressed) {
        toggle.api.setPressed(on)
      } else {
        const btn = toggle?.querySelector<HTMLButtonElement>("button")
        if (btn && isTargetModeActive() !== on) btn.click()
      }
      if (!on) {
        clearVoiceSpacingTimer()
        clearSpacingPreview()
        unhoverPromoted()
        unhoverPromoted = () => {}
        select(false)
        if (chosen) unpick(true)
      }
      schedulePanelStatePush()
      return true
    },
    setTool: (tool: FloatPromptPanelToolName, on: boolean) => {
      if (destroyed || !view) {
        return { ok: false, tool, active: false, error: "FloatPrompt panel is unavailable." }
      }
      switch (tool) {
        case "editAll": {
          sameOn = Boolean(on)
          cancelSameFrame()
          if (chosen?.isConnected && current) {
            pick(current, chosen, current.pick === true && Boolean(stopGripsActive()))
          }
          schedulePanelStatePush()
          return { ok: true, tool, active: sameOn }
        }
        case "grid": {
          const ok = view.setGrid(Boolean(on))
          schedulePanelStatePush()
          return { ok, tool, active: view.isGridOn(), ...(ok ? {} : { error: "Grid tool is unavailable on this panel." }) }
        }
        case "xray": {
          const ok = view.setXray(Boolean(on))
          schedulePanelStatePush()
          return { ok, tool, active: view.isXrayOn(), ...(ok ? {} : { error: "X-Ray tool is unavailable on this panel." }) }
        }
        case "compareHidden": {
          const ok = view.setCompareHidden(Boolean(on))
          schedulePanelStatePush()
          return { ok, tool, active: ledger.compareHiddenAll }
        }
      }
    },
    versions: {
      list: () => view?.versions?.list() ?? { activeId: "", items: [] },
      select: (idOrName) => {
        if (destroyed || !view?.versions) return { ok: false, activeId: "" }
        const res = view.versions.select(idOrName, "agent")
        if (res.ok) {
          view.recount()
          schedulePanelStatePush()
        }
        return res
      },
      save: (verName) => {
        if (destroyed || !view?.versions) return { ok: false }
        const res = view.versions.save(verName)
        if (res.ok) schedulePanelStatePush()
        return res
      },
      rename: (idOrName, verName) => {
        if (destroyed || !view?.versions) return false
        const ok = view.versions.rename(idOrName, verName)
        if (ok) schedulePanelStatePush()
        return ok
      },
      remove: (idOrName) => {
        if (destroyed || !view?.versions) return false
        const ok = view.versions.remove(idOrName, "agent")
        if (ok) {
          view.recount()
          schedulePanelStatePush()
        }
        return ok
      },
    },
    comments: {
      list: () => snapshotComments(doc, false),
      add: (spec) => {
        if (destroyed) return { ok: false, error: "FloatPrompt panel is unavailable." }
        const targetEl = spec.selector ? doc.querySelector(spec.selector) : (chosen?.isConnected ? chosen : null)
        if (!targetEl) return { ok: false, error: "No target element available for comment." }
        const created = pageComments(doc).addProgrammatic(targetEl, spec.text, spec.selectedText ? { selectedText: spec.selectedText } : undefined)
        if (!created) return { ok: false, error: "Could not create comment." }
        schedulePanelStatePush()
        return { ok: true, comment: created }
      },
      remove: (id) => {
        if (destroyed) return false
        const review = pageComments(doc)
        const before = review.snapshot(false).length
        review.remove(id)
        const removed = review.snapshot(false).length < before
        if (removed) schedulePanelStatePush()
        return removed
      },
      clear: () => {
        if (destroyed) return 0
        const review = pageComments(doc)
        const count = review.snapshot(false).length
        review.clear()
        if (count > 0) schedulePanelStatePush()
        return count
      },
      setMode: (on) => {
        if (destroyed) return false
        pageComments(doc).mode(Boolean(on))
        schedulePanelStatePush()
        return true
      },
      setPinsHidden: (hidden) => {
        if (destroyed) return false
        pageComments(doc).setPinsHidden(Boolean(hidden))
        schedulePanelStatePush()
        return true
      },
    },
    exportFloatData: (exportOpts): FloatPromptPanelExportEnvelope => {
      const full = ledger.floatData()
      const floatData = exportOpts?.changedOnly
        ? { ...full, values: full.values.filter((v) => v.changed || addedControlIds.has(v.id)) }
        : full
      const comments = snapshotComments(doc, true)
      const added = [...addedControlIds]
      return {
        floatData,
        comments,
        ...(added.length ? { addedControlIds: added } : {}),
      }
    },
    snapshot: buildPanelSnapshot,
    subscribe: (listener) => {
      panelStateListeners.add(listener)
      return () => {
        panelStateListeners.delete(listener)
      }
    },
    currentElement: () => (chosen?.isConnected ? chosen : null),
    changesCount: activePanelChangesCount,
    manualRevision: () => ledger.manualRevision,
  }
  const bridgeHost = doc.defaultView as (Window & FloatPromptPage) | null
  if (bridgeHost && !problems.length) {
    registerPanelBridge(bridgeHost, panelBridge)
  }

  return {
    name,
    drawn: true,
    get values() {
      return ledger.values()
    },
    get records() {
      return ledger.records()
    },
    get declaredRecords() {
      return ledger.declaredRecords()
    },
    problems,
    get element() {
      return view?.root ?? root
    },
    get launcher() {
      return view?.launcher
    },
    get store() {
      return store
    },
    subscribe: (listener) => {
      listeners.get(listener)?.()
      listeners.set(listener, store.subscribe(wrapListener(listener, ledger.activeScope)))
      return () => {
        listeners.get(listener)?.()
        listeners.delete(listener)
      }
    },
    setValue: (id, value) => setValue(id, value, "person"),
    setDeclaredValue: (id, value) => setDeclaredValue(id, value, "person"),
    setValues: (values) => {
      for (const [id, value] of Object.entries(values)) setValue(id, value)
    },
    resetValues: () => {
      const hadPromoted = Boolean(view?.root.querySelector("[data-promoted]"))
      emitCompareDiffs(ledger.setCompareHidden(new Set(), false))
      view?.clearCompare()
      // Resetting a shared token can change the code value of its linked sliders.
      for (const { id } of store.all()) {
        const current = store.get(id)
        if (current?.changed) setValue(id, current.code)
      }
      ledger.resetOtherScopes()
      if (hadPromoted) redrawNow()
      else view?.recount()
    },
    setOpen: (open) => view?.setOpen(open),
    get open() {
      return view?.isOpen() ?? true
    },
    get corner() {
      return view?.corner()
    },
    setCorner: (corner) => view?.setCorner(corner) ?? false,
    setStatus: (status) => view?.setStatus(status),
    floatData: (opts) => ledger.floatData(opts),
    get storageKey() {
      return ledger.storageKey
    },
    destroy: () => {
      destroyed = true
      clearVoiceSpacingTimer()
      clearPanelStateTimer()
      panelStateListeners.clear()
      if (bridgeHost) {
        unregisterPanelBridge(bridgeHost, panelBridge)
      }
      clearPendingGetApp()
      cancelSameFrame()
      cancelUnpickFrame()
      clearSelectionIdle()
      doc.defaultView?.removeEventListener("keydown", undoKey, true)
      stopRouteWatch()
      unfollow()
      unselect()
      unhoverPromoted()
      clearSpacingPreview()
      stopGrips?.()
      unforward()
      for (const stop of listeners.values()) stop()
      listeners.clear()
      ledger.destroy()
      view?.destroy()
      motionHost.controller?.destroy()
      motionHost.controller = undefined
      if (owned) root.remove()
      else {
        root.replaceChildren()
        root.classList.remove(PANEL_UI_CLASS)
        root.removeAttribute("data-floatowner")
        root.removeAttribute("data-floatprompt")
        root.removeAttribute("data-theme")
      }
    },
  }
}
