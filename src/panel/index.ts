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
  claimPanelCommentToken,
  followFloatPrompt,
  type FloatPromptPage,
} from "./floatprompt.ts"
import { PANEL_UI_CLASS } from "./gate.ts"
import { pageStorage } from "./persist.ts"
import { likeSelector, pickedName, showSelection } from "./pick.ts"
import { findTargets, TEXT_PROPERTY } from "./bind.ts"
import type { Corner } from "./parts/move.ts"
import { notice } from "./render/controls.ts"
import { fragment } from "./render/html.ts"
import { adoptStyles } from "./styles/adopt.ts"
import { healDeclaration } from "./heal.ts"
import { checkDeclaration } from "./validate.ts"
import { declareFrom, selectorFor } from "./declare-from.ts"
import { mountSharedPanel } from "./host.ts"
import { inertPanel } from "./inert.ts"
import type { Control, Declaration, PlainValue } from "./types.ts"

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
export type { FloatPromptIdentity, FloatPromptIndicator, FloatPromptPage, FloatPromptPageBridge, FloatPromptState } from "./floatprompt.ts"
export { countWords, setAsDefaultWords, STATUS_WORDS } from "./render/header.ts"
export { checkDeclaration, explainProblems } from "./validate.ts"
export { healDeclaration } from "./heal.ts"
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

  // Runtime auto-healing: fix common authoring slips (3+ text tabs -> choice, missing slider bounds,
  // `default` -> `value`, unknown keys) and isolate any remaining broken control into a single-row notice instead of
  // refusing to draw the entire panel. `strict: true` and `checkDeclaration()` remain strict.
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

interface HistoryHook {
  listeners: Set<() => void>
  origPush: History["pushState"]
  origReplace: History["replaceState"]
  wrappedPush: History["pushState"]
  wrappedReplace: History["replaceState"]
}

// Shared on globalThis so multiple panel instances share a single ref-counted History patch per window.
const HISTORY_HOOKS_KEY = "__floatpromptHistoryHooks__"
const historyHooks: WeakMap<Window, HistoryHook> =
  ((globalThis as Record<string, unknown>)[HISTORY_HOOKS_KEY] as WeakMap<Window, HistoryHook> | undefined) ??
  (((globalThis as Record<string, unknown>)[HISTORY_HOOKS_KEY] = new WeakMap<Window, HistoryHook>()) as WeakMap<Window, HistoryHook>)

/** Watches SPA route changes via popstate + Navigation API (or ref-counted history.pushState/replaceState fallback). */
function watchRouteChanges(win: Window | null | undefined, onRoute: () => void): () => void {
  if (!win) return () => {}
  const cleanups: Array<() => void> = []
  win.addEventListener("popstate", onRoute)
  cleanups.push(() => win.removeEventListener("popstate", onRoute))

  const nav = (win as Window & { navigation?: EventTarget }).navigation
  if (nav && typeof nav.addEventListener === "function") {
    nav.addEventListener("navigatesuccess", onRoute)
    nav.addEventListener("currententrychange", onRoute)
    cleanups.push(() => {
      nav.removeEventListener("navigatesuccess", onRoute)
      nav.removeEventListener("currententrychange", onRoute)
    })
  } else if (win.history && typeof win.history.pushState === "function" && typeof win.history.replaceState === "function") {
    let hook = historyHooks.get(win)
    if (!hook) {
      const origPush = win.history.pushState
      const origReplace = win.history.replaceState
      const listeners = new Set<() => void>()
      const notify = () => {
        for (const fn of [...listeners]) {
          try {
            fn()
          } catch {
            // One panel's route handler never blocks navigation or sibling panels.
          }
        }
      }
      const wrappedPush: History["pushState"] = function (this: History, ...args) {
        const res = origPush.apply(this, args)
        notify()
        return res
      }
      const wrappedReplace: History["replaceState"] = function (this: History, ...args) {
        const res = origReplace.apply(this, args)
        notify()
        return res
      }
      try {
        // Fallback when Navigation API is unavailable: wrap pushState/replaceState once per window.
        win.history.pushState = wrappedPush
        win.history.replaceState = wrappedReplace
        hook = { listeners, origPush, origReplace, wrappedPush, wrappedReplace }
        historyHooks.set(win, hook)
      } catch {
        hook = undefined
      }
    }
    if (hook) {
      const activeHook = hook
      activeHook.listeners.add(onRoute)
      cleanups.push(() => {
        activeHook.listeners.delete(onRoute)
        if (activeHook.listeners.size === 0 && historyHooks.get(win) === activeHook) {
          historyHooks.delete(win)
          try {
            // Only unhook if still at the top of the chain so downstream SPA routers are preserved.
            if (win.history.pushState === activeHook.wrappedPush) win.history.pushState = activeHook.origPush
            if (win.history.replaceState === activeHook.wrappedReplace) win.history.replaceState = activeHook.origReplace
          } catch {
            // History may be read-only or detached.
          }
        }
      })
    }
  }
  return () => {
    for (const stop of cleanups.splice(0)) stop()
  }
}

function createSinglePanel(
  name: string,
  expanded: Declaration,
  problems: string[],
  options: FloatPromptOptions,
  seedValues?: Record<string, PlainValue>,
): FloatPromptController {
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
      if (scopeNow) ledger.refreshScope(scopeNow)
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
  const clearSpacingPreview = () => {
    spacingPreview?.stop()
    spacingPreview = undefined
    spacingPreviewOutline()
    spacingPreviewOutline = () => {}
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
    spacingPreviewOutline()
    spacingPreviewOutline = () => {}
    if (targetScope && !view?.root.querySelector(`[data-promoted="${CSS.escape(targetScope)}"]`)) {
      const t = view?.targeting()
      const shared = { before: view?.launcher ?? view?.root, theme: lookNow(), outline: t?.outline !== false }
      const stops = [
        showSelection(primary, { ...shared, many: els.length, tag: t?.tag !== false }),
        ...els.slice(1).map((el) => showSelection(el, { ...shared, tag: false, sibling: true })),
      ]
      spacingPreviewOutline = () => stops.forEach((stop) => stop())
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
          if (!destroyed && chosen?.isConnected && current) pick(current, chosen, Boolean(stopGripsActive()))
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
    return view
  }

  /**
   * Cmd-Z undoes the last edit (from the panel or a grip) and Shift-Cmd-Z redoes it.
   * UI SDK's undo stack keeps the steps: each entry is the step that brought the panel to it, the changes made
   * together on one element, so stepping back takes that step's changes back and stepping forward puts the next
   * entry's on again. Typing keeps its own undo.
   */
  type Change = { id: string; before: PlainValue; after: PlainValue }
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
      if (change.setBy !== "person" || sameValue(was, change.value)) return
      const v = heardStore.get(change.id)
      if (scopeNow && v?.property && ledger.replaceOverlapping(scopeNow, v.property, v.target)) view?.recount()
      if (!batch) {
        const opened = { step: { changes: [], el: chosen, same: sameOn } as Step, group: `step-${++batches}` }
        batch = opened
        queueMicrotask(() => {
          if (batch !== opened) return
          batch = undefined
          history.seal()
        })
      }
      batch.step.changes.push({ id: change.id, before: was, after: change.value })
      now = { step: batch.step }
      history.record(now, { group: batch.group })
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
    try {
      for (const c of [...ordered.filter((c) => leads.has(c.id)), ...ordered.filter((c) => !leads.has(c.id))]) {
        const value = back ? c.before : c.after
        if (!view?.applyValue(c.id, value)) store.set(c.id, value, "person")
      }
    } finally {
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
      if (step && apply(step, !forwardDir)) return true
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
  /** Shows or hides the blue selection on the element picked now. */
  const select = (on: boolean) => {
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
        const value = pulled(id, raw)
        if (!view?.previewValue(id, value)) store.preview(id, value, "person")
      },
      commit: (id, raw) => {
        const value = pulled(id, raw)
        if (!view?.applyValue(id, value)) store.set(id, value, "person")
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
      pick: true,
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
    keepPicking = picking
    try {
      draw(next, target)
    } finally {
      keepPicking = false
    }
    selectionShown = picking
    if (picking) {
      showPicked()
    } else {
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

  const setValue = (id: string, value: PlainValue): boolean => {
    if (store.has(id)) {
      // An all-around value set from outside (the page's code, an agent) sets its sides unless it's token-backed
      // (a token like --card-pad already drives every side without writing inline overrides).
      if (typeof value === "number" && SIDED.has(id) && !store.get(id)?.token) {
        for (const side of ["top", "right", "bottom", "left"]) if (store.has(`${id}-${side}`) && !view?.applyValue(`${id}-${side}`, value)) store.set(`${id}-${side}`, value, "person")
      }
      if (view?.applyValue(id, value, { linkCorners: true })) return true
      return store.set(id, value, "person")
    }
    // While a picked element is open, a declared control can still be updated by id from code.
    if (ledger.activeScope !== DECLARED_SCOPE && ledger.declaredStore.has(id)) {
      const pid = proxyId(id)
      if (store.has(pid) && view?.applyValue(pid, value)) return true
      const moved = ledger.setDeclaredValue(id, value)
      view?.recount()
      return moved
    }
    return false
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
    setValue,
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
        if (current) setValue(id, current.code)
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
      clearPendingGetApp()
      cancelSameFrame()
      cancelUnpickFrame()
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
