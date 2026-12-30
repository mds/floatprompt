// renderPanel: a declaration goes in, UI SDK parts come out, and every value goes into one store. State moves one
// way: a UI SDK change event carries it into the store. Anything outside the panel (a controller, a reset) moves a
// value by calling the part's own api, which fires the same events, so the store hears every change the same way.

import { clearRoom } from "../parts/page-room.ts"
import { sidesModeOf } from "../declare-from.ts"
import { copyReview } from "../comment-data.ts"
import { pageComments, snapshotComments } from "../comments.ts"
import { bindThumbnail } from "../primitives/index.ts"
import { bindComments, commentListMarkup } from "./bind-comments.ts"
import { floatDataRecord, type FloatData, type FloatDefault } from "../floatdata.ts"
import { detectPageGrid, matchesPageGrid } from "../grid.ts"
import { INCREMENT_DEFAULTS, isSpacing, keptIncrements, lockedStep, nextIncrement, onIncrement, type IncrementSettings } from "../increments.ts"
import { pickedProxyOf } from "../related.ts"
import { createMotionController, type MotionController, type MotionState } from "../motion.ts"
import type { Corner } from "../parts/move.ts"
import { defineSizer } from "../parts/sizer.ts"
import { defineUiElements } from "../parts/ui.ts"
import type { KnownValue } from "../session.ts"
import {
  GRID_DEFAULTS,
  hasKeptGrid,
  keepGroupOpen,
  keptGrid,
  keptGroups,
  keptPanelSize,
  keptSettingsInlineOpen,
  keptSettingsPosition,
  keptTargeting,
  PANEL_SIZE_DEFAULT,
  type GridSettings,
  type PanelSize,
  type TargetingSettings,
} from "../settings.ts"
import { pageStorage } from "../persist.ts"
import { versionsKey } from "../versions.ts"
import { FloatStore, sameValue, type SetBy } from "../store.ts"
import { PANEL_UI_CLASS } from "../gate.ts"
import { adoptStyles } from "../styles/adopt.ts"
import type { Control, Declaration, PlainValue, SidesMode } from "../types.ts"
import { stampBands } from "./bands.ts"
import { bindFoot, changedCount, copiedTime, FOOT_FOLDED_KEY, SIDE } from "./bind-foot.ts"
import { applyKeptGroups, bindGroups, bindLabels, bindLists, bindPlayback, bindTypingAll } from "./bind-groups.ts"
import { bindLauncher, COMMENTS_TOOL_KEY, FILTER_KEY, GET_THE_APP_KEY, GRID_SECTION_KEY, GRID_TOOL_KEY, isDevHost, keptCommentsTool, keptDevGetApp, keptFilter, keptGridSection, keptGridTool, keptTheme, keptVersions, resolveTheme, THEME_KEY, VERSIONS_KEY } from "./bind-launcher.ts"
import { bindPicking } from "./bind-picking.ts"
import { bindSettings } from "./bind-settings.ts"
import { bindVersions, versionsSectionMarkup, type VersionsBinding } from "./bind-versions.ts"
import { control, groupMarkup, notice, plainLabel, type Place } from "./controls.ts"
import {
  appearanceMarkup,
  AUTO_FILTER_ID,
  FILTER_AUTO_ITEMS,
  FILTER_TOGGLE_ID,
  footMarkup,
  GRID_SECTION_TOGGLE_ID,
  gridSectionMarkup,
  motionSectionMarkup,
  SETTINGS_IDS,
  VERSIONS_TOGGLE_ID,
  headerMarkup,
  incrementsMarkup,
  waitMarkup,
  type Status,
  type ThemeChoice,
} from "./header.ts"
import { attr, fragment } from "./html.ts"
import { createLauncher, startCorner, storedOpen, type Launcher } from "./launcher.ts"
import { buildModel, codeValue, gripsControl, isGripsRow, SAME_ID, slug, VALUE_TYPES, type PanelModel } from "./model.ts"
import {
  applyControlValue,
  bindControlValues,
  contrastLine,
  CONTROL_REGISTRY,
  currentApplySetBy,
  detailOf,
  PREVIEW_REASONS,
  pullTo,
  valueType,
  withApplySetBy,
  type Listen,
  type ValueControlType,
} from "./registry.ts"
import { makeRoom } from "./room.ts"
import { commitCorners, linkedSideSliders } from "./typing.ts"

export { changedCount, contrastLine, copiedTime, FOOT_FOLDED_KEY, GET_THE_APP_KEY, pullTo, SIDE, THEME_KEY }

/** Shared host holding one live MotionController across pick/unpick scope redraws so picking never unpauses host motion. */
export interface MotionHost {
  controller?: MotionController
  detected?: boolean
  paused?: boolean
  speed?: number
  onDetect?: () => void
}

export interface RenderOptions {
  /** Dark is the default. */
  theme?: "dark" | "light"
  /** An action row's work. Return a promise to keep its button pending until it settles. */
  onAction?: (id: string) => void | Promise<unknown>
  /** The Spacing grips switch or the header's Spacing mode turned on or off. UI state, never a FloatValue. */
  onGrips?: (on: boolean) => void
  /** The panel opened or closed from its ghost. */
  onOpenChange?: (open: boolean) => void
  /** The launcher moved to another corner: dragged, keyed or set. */
  onCornerChange?: (corner: Corner) => void
  /** Start picking at once, Target on: a picked element's panel keeps picking until the person turns it off. */
  picking?: boolean
  /** Start with Spacing on: a grip's pick keeps the mode on. */
  spacing?: boolean
  /** Copy handler: returns the formatted FloatData text to write to the clipboard. */
  copyText?: () => string
  /** Read the full ledger, including scopes selected earlier, for the review handoff. */
  reviewValues?: () => FloatData
  /** Set as default was pressed: receives the saved FloatDefault record. */
  onSetAsDefault?: (record: FloatDefault) => void
  /**
   * Before anything draws, every control that holds a value, as the model's own copies: floatPrompt() reads bound
   * values from the page and brings back stored ones here (session.ts). What it returns is each value's code.
   */
  beforeDraw?: (controls: Control[]) => Map<string, KnownValue>
  /** Makes Set as default's record. floatPrompt() keeps it in FloatData; alone, the renderer makes a bare one. */
  floatDefault?: (at: Date) => FloatDefault
  /** Takes back the last Set as default, or undefined when there's none. */
  undoDefault?: () => FloatDefault | undefined
  /** A person picked an element with Pick element (pick.ts). floatPrompt() draws its panel in this one's place. */
  onPick?: (element: Element) => void
  /** The element picked now: picking's outline leaves it to its own selection (pick.ts). */
  selected?: () => Element | undefined
  /** Changes outside this panel's own values that Values counts too: the elements picked before. */
  otherChanges?: () => number
  /** Reset was pressed, after this panel's own values went back: the page's other changes go back too. */
  onReset?: () => void
  /** The picked element's All like it switch turned on or off. */
  onSame?: (on: boolean) => void
  /** Highlights the specified spacing bands on the page while a spacing slider is hovered or dragged. */
  onLight?: (ids: string[], scope?: string) => void
  /** Settings -> Targeting changed (grips, padding, margin, element tag, or outline). */
  onTargetingChange?: () => void
  /** Built-in Motion section paused, resumed, or changed playback speed. */
  onMotion?: (state: MotionState) => void
  /** Optional shared Motion host preserved across pick/unpick scope redraws. */
  motionHost?: MotionHost
  /** Initial footer compare-eye state carried across scope redraws. */
  compareAll?: boolean
  /** Compare eye toggled on a section or the footer: temporarily hide these active-scope ids (or all scopes) on the page. */
  onCompareChange?: (hiddenIds: ReadonlySet<string>, hideAll: boolean, elementHidden?: boolean) => void
  /** A promoted edited-element row's Reset button was pressed. */
  onResetPromoted?: (scope: string) => void
  /** Pointer entered or left a promoted edited-element row's header. */
  onHoverPromoted?: (scope: string | undefined) => void
  /** Shows or hides the active picked element's canvas selection outline; `hold` pauses idle auto-hide during drags. */
  onSelectionVisible?: (visible: boolean, hold?: boolean) => void
  /** A promoted edited-element row folded after all of its controls returned to code. */
  onCloseEmptyPromoted?: (scope: string) => void
}

export interface PanelView {
  /** What couldn't be drawn, in plain words. Empty when everything drew. */
  problems: string[]
  /** The [data-floatprompt] root: the target itself, or for a panel with a header, its launcher's content. */
  root: HTMLElement
  /** The launcher (floatprompt-move), for a panel with a header. */
  launcher?: HTMLElement
  /** Moves a value through its part's own api, as a person or agent, so the store hears it with the right owner. */
  applyValue: (id: string, value: PlainValue, options?: { linkCorners?: boolean; emit?: boolean; setBy?: SetBy }) => boolean
  /** Moves a slider as a step of a drag: the part and the page follow, nothing is committed yet. */
  previewValue: (id: string, value: number) => boolean
  /** The linked value id(s) a side moves with in All or X/Y mode, or undefined in Each side mode. */
  linkedTo: (id: string) => string[] | undefined
  /** Opens the sides that differ and closes the ones that are one value, as the element shows them now. */
  settleSides: () => void
  /** How spacing moves, for a panel with Increments; undefined for one without. */
  increments: () => IncrementSettings | undefined
  /** Live targeting overlay settings (grips, padding, margin, tag, outline). */
  targeting: () => TargetingSettings
  setOpen: (open: boolean) => void
  isOpen: () => boolean
  /** The launcher's corner, or the declaration's for a panel with no launcher. */
  corner: () => Corner | undefined
  /** Moves the launcher to a corner, with its settle. False with no launcher, or no change. */
  setCorner: (corner: Corner) => boolean
  setStatus: (status: Status) => void
  /** Stamps the bands again (after something shows or hides). */
  restamp: () => void
  /** Counts Values' changes again (after changes outside the store came or went). */
  recount: () => void
  /** Clears footer and section compare-eye toggles without firing compare diffs. */
  clearCompare: () => void
  /** Turns viewport Grid overlay on or off. */
  setGrid: (on: boolean) => boolean
  /** Turns X-Ray wireframe overlay on or off. */
  setXray: (on: boolean) => boolean
  /** True when the regular or page CSS grid overlay is active. */
  isGridOn: () => boolean
  /** True when X-Ray wireframe overlay is actively rendered. */
  isXrayOn: () => boolean
  /** Toggles footer Compare-eye (temporarily hiding all edits on the page). */
  setCompareHidden: (hidden: boolean) => boolean
  /** Programmatic access to the root panel's Versions book when mounted. */
  versions?: VersionsBinding
  destroy: (keepMotion?: boolean) => void
}

/** The headings that pin as the panel scrolls: a top-level group's, and a group's inside it. */
const PINNING_ROWS =
  ':scope > .floatprompt-band:is([data-kind="group"], [data-kind="comments"]) > .floatprompt-headrow, :scope > .floatprompt-band > floatprompt-collapsible-panel > floatprompt-collapsible.floatprompt-well > .floatprompt-headrow'

/**
 * Draws a declaration with UI SDK's parts, its values in the store. A panel with no header draws into target. A panel
 * with a header is the launcher: it's drawn in target's place (launcher.ts), and its root is the launcher's content.
 */
export function renderPanel(target: HTMLElement, declaration: Declaration, store: FloatStore = new FloatStore(), options: RenderOptions = {}): PanelView {
  defineUiElements()
  defineSizer()
  adoptStyles(target)
  const problems: string[] = []
  const hasHeader = declaration.header === true
  const win = target.ownerDocument.defaultView
  const clientCorner = hasHeader ? startCorner(win, declaration.corner) : undefined
  const themeChoice: ThemeChoice = (hasHeader ? keptTheme(win) : undefined) ?? options.theme ?? "dark"
  const theme: "light" | "dark" = resolveTheme(win, themeChoice)
  const panelSize: PanelSize = hasHeader ? keptPanelSize(win) : PANEL_SIZE_DEFAULT
  const startOpen = hasHeader ? (storedOpen(win) ?? true) : true
  const launcher: Launcher | undefined = hasHeader ? createLauncher(target, theme, startOpen) : undefined
  const root = launcher?.content ?? target
  const model = buildModel(declaration, problems)
  const drawnControls = valueControls(model)
  const known = options.beforeDraw?.(drawnControls) ?? new Map<string, KnownValue>()
  const cleanups: Array<() => void> = []
  const listen: Listen = (el, type, fn, capture = false) => {
    el.addEventListener(type, fn, capture)
    cleanups.push(() => el.removeEventListener(type, fn, capture))
  }

  // The markup.
  root.classList.add(PANEL_UI_CLASS)
  root.setAttribute("data-floatprompt", "")
  root.dataset.theme = theme
  if (panelSize !== PANEL_SIZE_DEFAULT) root.dataset.size = String(panelSize)
  else delete root.dataset.size
  if (launcher) {
    if (panelSize !== PANEL_SIZE_DEFAULT) launcher.element.dataset.size = String(panelSize)
    else delete launcher.element.dataset.size
  }
  root.dataset.labels = declaration.labels ?? "cut"
  root.toggleAttribute("data-header", hasHeader)
  root.toggleAttribute("data-alone", hasHeader && model.sections.length === 1)
  const spacingOn = options.spacing === true
  const increments: IncrementSettings = keptIncrements(win)
  const targeting: TargetingSettings = keptTargeting(win)
  const hasGridSection =
    hasHeader &&
    declaration.grid !== false &&
    !(declaration.groups ?? []).some((g) => g.label.toLowerCase() === "grid")
  const baseKeptGrid = keptGrid(win)
  const gridToolOn = hasGridSection ? keptGridTool(win) : undefined
  const commentsToolOn = hasHeader ? keptCommentsTool(win) : undefined
  const keptGridVis = keptGridSection(win)
  const gridOn: boolean | undefined = hasGridSection ? (gridToolOn === false ? false : (keptGridVis ?? (baseKeptGrid.on || baseKeptGrid.pageGrids))) : undefined
  let gridSectionVisible = gridOn === true
  const gridDeferred = hasGridSection && !gridSectionVisible
  const detectedGrid = hasGridSection && !gridDeferred ? detectPageGrid(target.ownerDocument) : undefined
  const baseGrid: GridSettings = !hasKeptGrid(win) && detectedGrid ? { ...GRID_DEFAULTS, ...detectedGrid } : baseKeptGrid
  const hasDeclaredMotion =
    (declaration.groups ?? []).some((g) => g.label.toLowerCase() === "motion") ||
    valueControls(model).some((c) => c.type === "playback")
  const hasMotionSection =
    hasHeader && !declaration.picked && declaration.motion !== false && !hasDeclaredMotion
  let motionDetected = Boolean(options.motionHost?.detected)
  const grid: GridSettings = hasGridSection && !gridSectionVisible ? { ...baseGrid, on: false, pageGrids: false } : baseGrid
  const hasPageGrid = gridDeferred ? hasGridSection : Boolean(detectedGrid)
  const matchPageGrid = Boolean(detectedGrid && matchesPageGrid(grid, detectedGrid))
  // Clear any legacy "flyout" preference; Settings always renders inline as the pinned bottom drawer.
  keptSettingsPosition(win)
  const settingsInlineOpen = hasHeader ? keptSettingsInlineOpen(win) : false
  const leafCount = countControls(model)
  const hasFilterDecl = model.sections.some((s) => s.kind === "top" && s.controls.some((c) => c.type === "filter"))
  const filterOn: boolean | undefined =
    hasHeader && leafCount > 0 ? (keptFilter(win) ?? (hasFilterDecl || leafCount >= FILTER_AUTO_ITEMS)) : undefined
  const hasPresets = Boolean(declaration.presets && Object.keys(declaration.presets).length > 0)
  const hasDeclaredVersions = (declaration.groups ?? []).some((g) => g.label.toLowerCase() === "versions")
  const hasVersionsSection =
    !declaration.picked &&
    declaration.versions !== false &&
    !hasDeclaredVersions &&
    (declaration.versions === true || hasPresets || (hasHeader && leafCount > 0))
  const versionsOn: boolean | undefined =
    hasVersionsSection && hasHeader && leafCount > 0
      ? (keptVersions(win) ?? (declaration.versions === true || hasPresets))
      : undefined
  let versionsSectionVisible =
    hasVersionsSection && (versionsOn !== undefined ? versionsOn : declaration.versions === true || hasPresets)
  const scopedVersions: ScopedVersionsSpec[] = []
  const surfaceMarkup = `<div class="floatprompt-surface">${sectionsMarkup(model, problems, spacingOn, increments, filterOn, hasFilterDecl, settingsInlineOpen, grid, hasPageGrid, hasGridSection, gridSectionVisible, hasMotionSection, matchPageGrid, gridToolOn === false, commentsToolOn === false, hasVersionsSection, versionsSectionVisible, scopedVersions)}</div>`
  const panelGroupsKey = declaration.picked ? "__picked__" : (declaration.panel ?? "default")
  const panelFragment = fragment(hasHeader ? scrollMarkup(surfaceMarkup, declaration.panel ?? "FloatPrompt") : surfaceMarkup)
  if (hasHeader) applyKeptGroups(panelFragment, keptGroups(win, panelGroupsKey))
  root.replaceChildren(panelFragment)
  const surface = root.querySelector(".floatprompt-surface") as HTMLElement
  const incrementsRow = surface.querySelector<HTMLElement>(".floatprompt-row[data-increments]")
  const hasIncrements = incrementsRow !== null

  // Settings always lives inline inside the pinned bottom drawer above the footbar.
  const inlineSettingsDrawer = surface.querySelector<HTMLElement>("[data-settings-inline]")
  const settingsSurface: HTMLElement | null = inlineSettingsDrawer
  if (hasHeader && inlineSettingsDrawer) {
    const settingsFrag = fragment(
      appearanceMarkup({
        theme: themeChoice,
        size: panelSize,
        ...(filterOn !== undefined ? { filterOn } : {}),
        ...(versionsOn !== undefined ? { versionsOn } : {}),
        ...(gridOn !== undefined ? { gridOn } : {}),
        ...(gridToolOn !== undefined ? { gridToolOn } : {}),
        ...(commentsToolOn !== undefined ? { commentsToolOn } : {}),
        hasControls: leafCount > 0,
        hasPick: declaration.pick === true,
        increments,
        targeting,
        dev: isDevHost(win),
        devGetApp: keptDevGetApp(win),
      }),
    )
    const inlineBody = inlineSettingsDrawer.querySelector<HTMLElement>(".floatprompt-settings-body")
    const srcBody = settingsFrag.querySelector<HTMLElement>(".floatprompt-settings-body")
    if (inlineBody && srcBody) inlineBody.replaceChildren(...srcBody.children)
  }

  // Values the store holds, each at its code value, plus each id's control type & declaration for the registry.
  const typeById = new Map<string, ValueControlType>()
  const controlById = new Map<string, Control>()
  const knownOf = (id: string, drawn: PlainValue) => {
    const k = known.get(id)
    return { code: k?.code ?? drawn, page: drawn, ...(k?.setBy ? { setBy: k.setBy } : {}), ...(k?.error ? { error: k.error } : {}) }
  }
  const meta = (c: Control, path: string[]) => ({
    ...(path.length ? { group: path.join(" › ") } : {}),
    ...(c.target ? { target: c.target } : {}),
    ...(c.property ? { property: c.property } : {}),
    ...(c.unit ? { unit: c.unit } : {}),
    ...(c.source ? { source: c.source } : {}),
    ...((c.type === "slider" || c.type === "color") && c.snaps?.length ? { snaps: c.snaps } : {}),
    ...(c.token ? { token: c.token } : {}),
    ...(c.via ? { via: c.via } : {}),
    ...(c.rule ? { rule: c.rule } : {}),
    ...(c.tokenUses ? { tokenUses: c.tokenUses } : {}),
    ...(c.tokenRaw ? { tokenRaw: c.tokenRaw } : {}),
    ...(c.tokenAlias ? { tokenAlias: c.tokenAlias } : {}),
    ...(c.tokenMedia ? { tokenMedia: c.tokenMedia } : {}),
    ...(c.fromBrowser ? { fromBrowser: c.fromBrowser } : {}),
    ...(c.tokenUnthemed ? { tokenUnthemed: c.tokenUnthemed } : {}),
    ...(c.tokenSheet ? { tokenSheet: c.tokenSheet } : {}),
    ...(c.element ? { element: c.element } : {}),
    ...(c.tokenAlso ? { tokenAlso: c.tokenAlso } : {}),
    ...(c.inline ? { inline: c.inline } : {}),
    ...(c.instances ? { instances: c.instances } : {}),
  })
  const addValue = (c: Control, path: string[]) => {
    const drawn = codeValue(c)
    if (c.id === SAME_ID) return
    if (drawn === undefined || !c.id || (c.type === "color" && (c.follows || c.expr))) return
    if (store.has(c.id)) return
    if (c.type in CONTROL_REGISTRY) typeById.set(c.id, c.type as ValueControlType)
    controlById.set(c.id, c)
    store.add({ id: c.id, label: c.label ?? c.id, type: valueType(c), ...knownOf(c.id, drawn), ...meta(c, path) })
  }
  const register = (c: Control, path: string[]) => {
    if (c.type === "group" || c.type === "switchgroup") {
      const next = c.label ? [...path, c.label] : path
      if (c.type === "switchgroup") addValue(c, path)
      for (const inner of (c.controls as Control[]) ?? []) register(inner, next)
      return
    }
    addValue(c, path)
    if (c.type === "slider" && c.sides) for (const side of c.sides) addValue(side, path)
  }
  for (const section of model.sections) {
    if (section.kind === "top" || section.kind === "rows") section.controls.forEach((c) => (isGripsRow(c) ? undefined : register(c, [])))
    if (section.kind === "group") section.group.controls.forEach((c) => register(c, [section.group.label]))
  }

  // Live variables: colors, thumbnails and a zero point come from the declaration as custom properties.
  for (const el of surface.querySelectorAll<HTMLElement>("[data-swatch]")) el.style.setProperty("--fp-live-swatch", el.dataset.swatch ?? "")
  for (const el of surface.querySelectorAll<HTMLElement>("[data-thumb]")) bindThumbnail(el)
  for (const el of surface.querySelectorAll<HTMLElement>("[data-floatprompt-zero]")) el.style.setProperty("--fp-live-zero", `${el.dataset.floatpromptZero}%`)
  for (const el of surface.querySelectorAll<HTMLElement>("[data-cap]")) el.style.setProperty("--fp-live-cap", el.dataset.cap ?? "")
  for (const el of surface.querySelectorAll<HTMLElement>("[data-face]")) el.style.fontFamily = el.dataset.face ?? ""

  // Which input came last, so focus rings show for the keyboard only.
  listen(root, "pointerdown", () => root.setAttribute("data-pointer", ""), true)
  listen(root.ownerDocument, "keydown", () => root.removeAttribute("data-pointer"), true)

  let syncingFromStore = false
  const applyValue = (id: string, value: PlainValue, options?: { linkCorners?: boolean; emit?: boolean; setBy?: SetBy }): boolean => {
    return withApplySetBy(options?.setBy, () => {
      const moved = applyControlValue(surface, id, value, typeById, options?.emit ?? true)
      // An explicit controller set unifies corners like typed input. History and reset replay each value separately.
      const control = controlById.get(id)
      if (options?.linkCorners && typeof value === "number" && control?.type === "slider" && control.sides) {
        const slider = surface.querySelector<HTMLElement>(`floatprompt-slider[data-id="${CSS.escape(id)}"]`)
        const commit = slider && commitCorners.get(slider)
        if (commit && (moved || slider.hasAttribute("data-mixed"))) {
          commit(Number(store.get(id)?.page ?? value))
          return true
        }
      }
      return moved
    })
  }
  const previewValue = (id: string, value: number): boolean => {
    const el = surface.querySelector<HTMLElement>(`floatprompt-slider[data-id="${CSS.escape(id)}"]`)
    if (el) makeRoom(el, value)
    const slider = el as (HTMLElementTagNameMap["floatprompt-slider"] & { api?: { setValue: (v: number, o?: { reason?: "drag" }) => boolean } }) | null
    return slider?.api ? slider.api.setValue(value, { reason: "drag" }) : false
  }

  // Scrolling, pinned headers/headings, and foot covering shadow.
  const scroller = root.querySelector<HTMLElement>(".floatprompt-scroller")
  const viewport = root.querySelector<HTMLElement>(".floatprompt-viewport")
  let edgeFrame = 0
  let lastHeaderH = -1
  let lastFilterH = -1
  let lastFootH = -1
  function pin(): void {
    if (!scroller) return
    const band = (kind: string) => surface.querySelector<HTMLElement>(`:scope > [data-kind="${kind}"]:not([hidden])`)
    const header = band("header")
    const filterBand = surface.querySelector<HTMLElement>(':scope > [data-filter-band]:not([hidden])')
    const headerH = header?.offsetHeight ?? 0
    const filterH = header && filterBand ? filterBand.offsetHeight : 0
    const footH = band("foot")?.offsetHeight ?? 0
    if (headerH === lastHeaderH && filterH === lastFilterH && footH === lastFootH) return
    const prevFootH = lastFootH
    lastHeaderH = headerH
    lastFilterH = filterH
    lastFootH = footH
    scroller.style.setProperty("--fp-live-header-h", `${headerH}px`)
    scroller.style.setProperty("--fp-live-pin-top", `${headerH + filterH}px`)
    scroller.style.setProperty("--fp-live-pin-bottom", `${footH}px`)
    if (prevFootH >= 0 && footH > prevFootH) launcher?.keepInside(false)
  }
  function markEdges(): void {
    edgeFrame = 0
    if (destroying || !viewport || !viewport.isConnected) return
    pin()
    const vr = viewport.getBoundingClientRect()
    // Effective CSS zoom on the viewport (Small = 1, Medium = 13/11, Large = 15/11): getComputedStyle().top
    // is in unzoomed panel px while getBoundingClientRect() is in window px, so scale the sticky top line by k.
    const k = viewport.offsetWidth > 0 ? vr.width / viewport.offsetWidth : 1
    const tol = Math.max(0.75, k)
    const top = vr.top
    let pinned: HTMLElement | undefined
    const stuck = new Set<HTMLElement>()
    let bottom = -Infinity
    if (viewport.scrollTop > 0.5) {
      pinned =
        surface.querySelector<HTMLElement>(':scope > [data-filter-band]:not([hidden])') ??
        surface.querySelector<HTMLElement>(':scope > [data-kind="header"]') ??
        undefined
      bottom = pinned?.getBoundingClientRect().bottom ?? -Infinity
      for (const row of surface.querySelectorAll<HTMLElement>(PINNING_ROWS)) {
        const r = row.getBoundingClientRect()
        if (!r.height || r.bottom < bottom - tol) continue
        const line = top + (parseFloat(getComputedStyle(row).top) || 0) * k
        const start = row.parentElement?.getBoundingClientRect().top ?? r.top
        if (Math.abs(r.top - line) < tol && start < r.top - 0.5) {
          stuck.add(row)
          pinned = row
          bottom = r.bottom
        }
      }
    }
    for (const el of surface.querySelectorAll<HTMLElement>("[data-pinned]")) if (el !== pinned) el.removeAttribute("data-pinned")
    pinned?.setAttribute("data-pinned", "")
    for (const el of surface.querySelectorAll<HTMLElement>("[data-stuck]")) if (!stuck.has(el)) el.removeAttribute("data-stuck")
    for (const el of stuck) el.setAttribute("data-stuck", "")
    const foot = surface.querySelector<HTMLElement>(':scope > [data-kind="foot"]')
    foot?.toggleAttribute("data-covering", viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 0.5)
  }
  function edges(): void {
    if (viewport && win && !edgeFrame) edgeFrame = win.requestAnimationFrame(markEdges)
  }
  const restamp = () => {
    stampBands(surface)
    pin()
    edges()
  }

  // Value controls, groups, typing, long lists, playback, and label columns.
  const activeIncrements = (id?: string): IncrementSettings | undefined => {
    if (!hasHeader && !hasIncrements) return undefined
    if (increments.scope === "global") return increments
    if (id === undefined) return increments
    if (pickedProxyOf(id) !== undefined) return increments
    const el = surface.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
    return el?.closest("[data-element], [data-promoted]") ? increments : undefined
  }
  let filteringGroups = false
  bindControlValues(surface, store, typeById, listen, problems, activeIncrements, controlById, (fn) => cleanups.push(fn), () => syncingFromStore)
  bindGroups(
    surface,
    listen,
    (fn) => cleanups.push(fn),
    hasHeader ? { isSuppressed: () => filteringGroups, onToggle: (path, open) => keepGroupOpen(win, panelGroupsKey, path, open) } : undefined,
  )
  bindTypingAll(surface, listen, (fn) => cleanups.push(fn))
  bindLists(surface, listen, (fn) => cleanups.push(fn))
  bindPlayback(surface, listen, (fn) => cleanups.push(fn))
  bindLabels(root, declaration, (fn) => cleanups.push(fn))

  // 3-mode spacing sides (All, X/Y axes, Each side): mode switch swaps visible sliders and sets how page grips link.
  let settling = false
  let syncingAxis = false
  const findModeSwitch = (set: HTMLElement): HTMLElementTagNameMap["floatprompt-segmented-control"] | null =>
    set.querySelector<HTMLElementTagNameMap["floatprompt-segmented-control"]>(":scope > .floatprompt-row > .floatprompt-sidesmode")
  const syncAxisSliders = (set: HTMLElement) => {
    const base = set.dataset.base ?? ""
    const axes = set.querySelector<HTMLElement>(":scope > .floatprompt-sides-axes")
    if (!base || !axes) return
    const xEl = axes.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>('floatprompt-slider[data-axis="x"]')
    const yEl = axes.querySelector<HTMLElementTagNameMap["floatprompt-slider"]>('floatprompt-slider[data-axis="y"]')
    const leftVal = store.get(`${base}-left`)?.page
    const topVal = store.get(`${base}-top`)?.page
    syncingAxis = true
    try {
      if (xEl && typeof leftVal === "number" && Number(xEl.api?.getValue()) !== leftVal) {
        makeRoom(xEl, leftVal)
        xEl.api?.setValue(leftVal)
      }
      if (yEl && typeof topVal === "number" && Number(yEl.api?.getValue()) !== topVal) {
        makeRoom(yEl, topVal)
        yEl.api?.setValue(topVal)
      }
    } finally {
      syncingAxis = false
    }
  }
  const showSidesMode = (set: HTMLElement, mode: SidesMode) => {
    set.dataset.sidesMode = mode
    const allBox = set.querySelector<HTMLElement>(":scope > .floatprompt-sides-all")
    const axesBox = set.querySelector<HTMLElement>(":scope > .floatprompt-sides-axes")
    const sidesBox = set.querySelector<HTMLElement>(":scope > .floatprompt-sides")
    if (allBox) allBox.hidden = mode !== "all"
    if (axesBox) axesBox.hidden = mode !== "axes"
    if (sidesBox) sidesBox.hidden = mode !== "sides"
    if (mode === "axes") syncAxisSliders(set)
  }

  for (const set of surface.querySelectorAll<HTMLElement>(".floatprompt-sideset")) {
    const base = set.dataset.base ?? ""
    const tokenAll = set.hasAttribute("data-token-all")
    const modeSwitch = findModeSwitch(set)
    const inlineToggle = set.querySelector<HTMLElementTagNameMap["floatprompt-toggle"]>(":scope > .floatprompt-sides-all [data-sides-toggle]")
    const sides = set.querySelector<HTMLElement>(":scope > .floatprompt-sides")
    const axes = set.querySelector<HTMLElement>(":scope > .floatprompt-sides-axes")
    const all = set.querySelector<HTMLElement>(":scope > .floatprompt-sides-all floatprompt-slider[data-id]")

    if (inlineToggle && sides) {
      listen(inlineToggle, "pressedchange", (e) => {
        const on = detailOf(e).value === true
        sides.hidden = !on
        set.dataset.sidesMode = on ? "sides" : "all"
        restamp()
      })
    }

    if (modeSwitch && sides) {
      listen(modeSwitch, "valuechange", (e) => {
        const next = String(detailOf(e).value ?? "") as SidesMode
        if (next !== "all" && next !== "axes" && next !== "sides") return
        const prev = (set.dataset.sidesMode as SidesMode | undefined) ?? "all"
        showSidesMode(set, next)
        if (!settling) {
          const allId = all?.dataset.id
          if (next === "all" && allId) {
            if (tokenAll) {
              // Token-backed All (--card-pad): clear individual side overrides so the token drives every side again.
              for (const side of sides.querySelectorAll<HTMLElement>("floatprompt-slider[data-id]")) {
                const sid = side.dataset.id ?? ""
                const sv = store.get(sid)
                if (sv?.changed) applyValue(sid, sv.code)
              }
            } else {
              const chosen = prev === "all" ? store.get(allId)?.page : (store.get(`${base}-top`)?.page ?? store.get(allId)?.page)
              if (typeof chosen === "number") {
                if (store.get(allId)?.page !== chosen) applyValue(allId, chosen)
                for (const side of sides.querySelectorAll<HTMLElement>("floatprompt-slider[data-id]")) {
                  const sid = side.dataset.id ?? ""
                  if (store.get(sid)?.page !== chosen) applyValue(sid, chosen)
                }
              }
            }
          } else if (next === "axes" && base) {
            if (prev === "sides") {
              const leftVal = store.get(`${base}-left`)?.page
              const topVal = store.get(`${base}-top`)?.page
              if (typeof leftVal === "number" && store.get(`${base}-right`)?.page !== leftVal) applyValue(`${base}-right`, leftVal)
              if (typeof topVal === "number" && store.get(`${base}-bottom`)?.page !== topVal) applyValue(`${base}-bottom`, topVal)
            }
            syncAxisSliders(set)
          }
        }
        restamp()
      })
    }

    if (all && sides) {
      const linked = linkedSideSliders(sides)
      let linking = false
      const showMixed = (mixed: boolean) => {
        all.toggleAttribute("data-mixed", mixed)
        // The SDK installs its range input and formats its value after a slider change.
        queueMicrotask(() => {
          const thumb = all.querySelector('[role="slider"]')
          if (all.hasAttribute("data-mixed")) thumb?.setAttribute("aria-valuetext", "Mixed")
          else if (thumb?.getAttribute("aria-valuetext") === "Mixed") thumb.removeAttribute("aria-valuetext")
        })
      }
      if (inlineToggle) {
        const ids = linked.map((side) => side.dataset.id ?? "")
        const syncRadius = (commit: boolean) => {
          const values = ids.map((id) => store.get(id)?.page)
          const first = values[0]
          const mixed = values.some((value) => value !== first)
          showMixed(mixed)
          // Release the shorthand while mixed. Otherwise returning one corner to its authored value
          // exposes the last all-around override instead of the page's original corner.
          const radius = mixed ? store.get(base)?.code : first
          if (!tokenAll && typeof radius === "number") {
            linking = true
            try {
              if (commit) {
                if (!applyValue(base, radius)) store.set(base, radius, currentApplySetBy() ?? "person")
              } else previewValue(base, radius)
            } finally {
              linking = false
            }
          }
        }
        syncRadius(false)
        cleanups.push(store.subscribe(({ id, committed, code, value }) => {
          if (linking) return
          if (ids.includes(id)) syncRadius(committed && !code)
          // Rebase every corner on the shared token. Overrides retain their own values until explicitly cleared.
          if (tokenAll && id === base && committed && typeof value === "number") {
            for (const corner of ids) store.recode(corner, value)
          }
        }))
      }
      const moveSides = (nextVal: number, dragging: boolean) => {
        linking = true
        try {
          for (const side of linked) {
            const id = side.dataset.id ?? ""
            // A shared token already drives untouched sides without inline overrides.
            if (tokenAll) {
              const sideValue = store.get(id)
              if (!sideValue) continue
              if (!sideValue.changed) store.recode(id, nextVal)
              else if (inlineToggle) {
                if (dragging) previewValue(id, nextVal)
                else applyValue(id, nextVal)
              }
            } else if (dragging) previewValue(id, nextVal)
            else if (!applyValue(id, nextVal) && inlineToggle) store.set(id, nextVal, currentApplySetBy() ?? "person")
          }
          if (inlineToggle) showMixed(false)
          syncAxisSliders(set)
        } finally {
          linking = false
        }
      }
      if (inlineToggle) {
        commitCorners.set(all, (value) => moveSides(value, false))
        cleanups.push(() => commitCorners.delete(all))
      }
      const follow = (e: Event) => {
        if (linking) return
        const d = detailOf(e)
        const reason = String(d.reason ?? "")
        const dragging = e.type === "valuechange" && reason === "drag"
        if (e.type === "valuechange" && !dragging && !reason.endsWith("-key")) return
        moveSides(Number(d.value), dragging)
      }
      listen(all, "valuecommit", follow)
      listen(all, "valuechange", follow)
    }

    // Bind X (left+right) and Y (top+bottom) pair sliders.
    if (axes && base) {
      for (const axisEl of axes.querySelectorAll<HTMLElementTagNameMap["floatprompt-slider"]>("floatprompt-slider[data-axis]")) {
        const axis = axisEl.dataset.axis
        const pairIds = axis === "x" ? [`${base}-left`, `${base}-right`] : axis === "y" ? [`${base}-top`, `${base}-bottom`] : []
        if (!pairIds.length) continue
        ;(axisEl as unknown as { format: unknown }).format = { useGrouping: false, maximumFractionDigits: 3 }
        const bound = (name: "min" | "max") => {
          const n = Number(axisEl.getAttribute(name))
          return axisEl.hasAttribute(name) && Number.isFinite(n) ? n : undefined
        }
        const snaps = store.get(pairIds[0] ?? "")?.snaps
        const axisProp = store.get(base)?.property ?? pickedProxyOf(base)?.id ?? base
        const axisStepped = isSpacing(axisProp) && (store.get(base)?.unit ?? "px") === "px"
        listen(
          axisEl,
          "keydown",
          (e) => {
            const k = e as KeyboardEvent
            const step = axisStepped ? lockedStep(activeIncrements(base)) : undefined
            if (!step || k.altKey || k.metaKey || k.ctrlKey) return
            const up = k.key === "ArrowUp" || k.key === "ArrowRight" || k.key === "PageUp"
            const down = k.key === "ArrowDown" || k.key === "ArrowLeft" || k.key === "PageDown"
            if (!up && !down) return
            k.preventDefault()
            k.stopPropagation()
            if (!axisEl.api) return
            const steps = k.shiftKey || k.key.startsWith("Page") ? 10 : 1
            axisEl.api.setValue(nextIncrement(Number(axisEl.api.getValue()), up ? 1 : -1, step, steps, bound("min"), bound("max")), { reason: "keyboard" as never })
          },
          true,
        )
        listen(axisEl, "valuechange", (e) => {
          if (syncingAxis) return
          const d = detailOf(e)
          const value = Number(d.value)
          const reason = String(d.reason ?? "")
          const step = axisStepped && (d as { event?: unknown }).event instanceof Event ? lockedStep(activeIncrements(base)) : undefined
          if (step && PREVIEW_REASONS.has(reason)) {
            const on = onIncrement(value, step, bound("min"), bound("max"))
            if (on !== value) {
              queueMicrotask(() => {
                if (destroying || !axisEl.isConnected || !axisEl.api) return
                if (Number(axisEl.api.getValue()) === value) axisEl.api.setValue(on, { reason: reason as "drag" })
              })
              return
            }
          } else if (snaps?.length && PREVIEW_REASONS.has(reason)) {
            const near = pullTo(snaps, value)
            if (near !== undefined && near !== value) {
              queueMicrotask(() => {
                if (destroying || !axisEl.isConnected || !axisEl.api) return
                if (Number(axisEl.api.getValue()) === value) axisEl.api.setValue(near, { reason: reason as "drag" })
              })
              return
            }
          }
          const dragging = PREVIEW_REASONS.has(reason)
          for (const pid of pairIds) {
            if (dragging) previewValue(pid, value)
            else applyValue(pid, value)
          }
        })
        listen(axisEl, "valuecommit", (e) => {
          if (syncingAxis) return
          const d = detailOf(e)
          const raw = Number(d.value)
          const step = axisStepped && (d as { event?: unknown }).event instanceof Event ? lockedStep(activeIncrements(base)) : undefined
          const value = step ? onIncrement(raw, step, bound("min"), bound("max")) : raw
          if (value !== raw) {
            queueMicrotask(() => {
              if (destroying || !axisEl.isConnected || !axisEl.api) return
              if (Number(axisEl.api.getValue()) === raw) axisEl.api.setValue(value, { reason: "drag" })
            })
          }
          for (const pid of pairIds) applyValue(pid, value)
        })
      }
      // Keep X/Y sliders in sync when left/top change from grips, undo, or Reset.
      cleanups.push(
        store.subscribe((change) => {
          if (change.id === `${base}-left` || change.id === `${base}-top` || change.id === base) syncAxisSliders(set)
        }),
      )
    }
  }

  let destroying = false
  let keepingMotion = false
  let syncFootGrid: (active: boolean) => void = () => undefined
  let stopPickingMode: (() => void) | undefined
  let onMotionPanelOpen: ((open: boolean) => void) | undefined
  let gridToolEnabled = gridToolOn !== false
  const settingsApi = bindSettings({
    root,
    surface,
    settingsSurface,
    inlineDrawer: inlineSettingsDrawer,
    settingsInlineOpen,
    ...(launcher?.element ?? root ? { before: launcher?.element ?? root } : {}),
    win,
    increments,
    incrementsRow,
    targeting,
    grid,
    gridDeferred,
    ...(detectedGrid ? { initialDetectedGrid: detectedGrid } : {}),
    listen,
    cleanups,
    restamp,
    ...(options.onTargetingChange ? { onTargetingChange: options.onTargetingChange } : {}),
    onGridChange: (active) => syncFootGrid(active),
    isGridToolOn: () => gridToolEnabled,
  })
  const review = hasHeader && win ? pageComments(root.ownerDocument) : undefined
  const copy = () => {
    const comments = snapshotComments(root.ownerDocument, true)
    const viewport = win ? `${win.innerWidth}×${win.innerHeight}` : ""
    if (options.copyText) {
      const custom = options.copyText()
      if (!comments.length) return custom
      const values = options.reviewValues
        ? options.reviewValues()
        : floatDataRecord(store.all(), { id: declaration.panel ?? "Page", revision: 0, address: comments[0]!.page, viewport })
      const reviewText = copyReview(values, comments)
      return custom ? `${custom}\n\n${reviewText}` : reviewText
    }
    if (options.reviewValues) return copyReview(options.reviewValues(), comments)
    if (!comments.length) return JSON.stringify(store.values(), null, 2)
    const values = floatDataRecord(store.all(), { id: declaration.panel ?? "Page", revision: 0, address: comments[0]!.page, viewport })
    return copyReview(values, comments)
  }
  const launcherApi = bindLauncher({
    root,
    surface,
    settingsSurface,
    declaration,
    launcher,
    clientCorner,
    win,
    themeChoice,
    panelSize,
    listen,
    cleanups,
    onOpenChange: (open) => {
      if (!open) {
        review?.mode(false)
        review?.finish(false)
        stopPickingMode?.()
      }
      onMotionPanelOpen?.(open)
      options.onOpenChange?.(open)
    },
    ...(options.onCornerChange ? { onCornerChange: options.onCornerChange } : {}),
  })
  let allOff = Boolean(options.compareAll)
  const offSections = new Set<Element>()
  let syncingSectionEye = false
  type EyeToggleEl = HTMLElement & { api?: { isPressed?: () => boolean; setPressed?: (v: boolean) => void } }

  const sectionOf = (el: Element): Element | null => el.closest("floatprompt-collapsible, .floatprompt-well[data-switchwell]")
  const sectionNameOf = (section: Element): string =>
    section.querySelector(":scope > .floatprompt-headrow .floatprompt-headname, :scope > .floatprompt-row .floatprompt-labeltext")?.textContent?.trim() || "section"
  const sectionIds = (section: Element): Set<string> => {
    const ids = new Set<string>()
    for (const ctrl of section.querySelectorAll<HTMLElement>("[data-id]")) {
      const id = ctrl.dataset.id
      if (id) ids.add(id)
    }
    return ids
  }
  const sectionEyeOf = (section: Element): EyeToggleEl | null =>
    section.querySelector<EyeToggleEl>(":scope > .floatprompt-headrow > .floatprompt-eyewrap floatprompt-toggle[data-eye='section'], :scope > .floatprompt-row .floatprompt-switchend > .floatprompt-eyewrap floatprompt-toggle[data-eye='section']")
  const updateSectionEyeWords = (toggle: HTMLElement, off: boolean) => {
    const section = sectionOf(toggle)
    const words = `${off ? "Show" : "Hide"} changes in ${section ? sectionNameOf(section) : "section"}`
    toggle.querySelector<HTMLButtonElement>("button")?.setAttribute("aria-label", words)
    const tip = toggle.closest("floatprompt-tooltip")?.querySelector<HTMLElement>(".floatprompt-tip")
    if (tip) tip.textContent = words
  }
  const setSectionEye = (toggle: EyeToggleEl | null, off: boolean) => {
    if (!toggle) return
    const cur = toggle.api?.isPressed?.() ?? toggle.querySelector("button")?.getAttribute("aria-pressed") === "true"
    updateSectionEyeWords(toggle, off)
    if (cur === off) return
    syncingSectionEye = true
    try {
      toggle.api?.setPressed?.(off)
    } finally {
      syncingSectionEye = false
    }
  }
  let hoveredPromoted: string | undefined
  let heldPromoted: string | undefined
  let activePromoted: string | undefined
  const syncPromotedHover = () => {
    const next = heldPromoted ?? hoveredPromoted
    const section = next ? surface.querySelector<HTMLElement>(`.floatprompt-band[data-promoted="${CSS.escape(next)}"]`) : null
    const suppressed = !next || allOff || (section !== null && offSections.has(section))
    const shown = suppressed ? undefined : next
    if (shown === activePromoted) return
    activePromoted = shown
    options.onHoverPromoted?.(shown)
  }
  const settleCompare = () => {
    const hiddenIds = new Set<string>()
    for (const s of [...offSections]) {
      if (!s.isConnected) {
        offSections.delete(s)
        continue
      }
      for (const id of sectionIds(s)) if (store.get(id)?.changed) hiddenIds.add(id)
    }
    const elementBand = surface.querySelector<HTMLElement>(".floatprompt-band[data-element]")
    const elementHidden = allOff || (elementBand !== null && offSections.has(elementBand))
    syncPromotedHover()
    options.onCompareChange?.(hiddenIds, allOff, elementHidden)
  }

  const clearCompare = () => {
    allOff = false
    footApi.setFootEye(false)
    for (const s of [...offSections]) {
      offSections.delete(s)
      setSectionEye(sectionEyeOf(s), false)
    }
  }

  const fitReview = () => {
    restamp()
    launcher?.keepInside(true)
  }
  const footApi = bindFoot({
    root,
    surface,
    declaration,
    store,
    win,
    listen,
    cleanups,
    restamp: review ? fitReview : restamp,
    applyValue,
    initialFootEye: allOff,
    onFootEye: (hidden) => {
      allOff = hidden
      settleCompare()
    },
    ...(options.otherChanges ? { otherChanges: options.otherChanges } : {}),
    copyText: copy,
    onReset: () => {
      clearCompare()
      settleCompare()
      options.onReset?.()
    },
    ...(options.floatDefault ? { floatDefault: options.floatDefault } : {}),
    ...(options.undoDefault ? { undoDefault: options.undoDefault } : {}),
    ...(options.onSetAsDefault ? { onSetAsDefault: options.onSetAsDefault } : {}),
  })
  const { pickButton, stopPicking } = bindPicking({
    root,
    surface,
    declaration,
    model,
    launcher,
    theme,
    win,
    increments,
    incrementsRow,
    targeting: () => targeting,
    onIncrementsChange: () => settingsApi.syncIncrements(),
    listen,
    cleanups,
    restamp,
    isDestroying: () => destroying,
    ...(options.picking !== undefined ? { picking: options.picking } : {}),
    ...(options.spacing !== undefined ? { spacing: options.spacing } : {}),
    ...(options.onPick ? { onPick: options.onPick } : {}),
    ...(options.selected ? { selected: options.selected } : {}),
    ...(options.onGrips ? { onGrips: options.onGrips } : {}),
    ...(options.onSame ? { onSame: options.onSame } : {}),
    ...(options.onLight ? { onLight: options.onLight } : {}),
    store,
  })
  stopPickingMode = stopPicking

  if (review) {
    review.syncLook(theme, panelSize)
    cleanups.push(bindComments(surface, review, listen, copy, fitReview))
  }

  for (const action of surface.querySelectorAll<HTMLElement>("floatprompt-button[data-action]")) {
    if (action === pickButton) continue
    listen(action, "action", (e) => {
      const work = options.onAction?.(action.dataset.action ?? "")
      if (work && typeof (work as Promise<unknown>).then === "function") {
        ;(e as CustomEvent<{ waitUntil?: (p: Promise<unknown>) => void }>).detail?.waitUntil?.(work as Promise<unknown>)
      }
    })
  }

  interface SectionResetEntry {
    wrap: HTMLElement
    section: Element | null
    eyeWrap: HTMLElement | null
    alwaysReset: boolean
    promoted: boolean
    ids: string[]
    lastDirty: boolean | undefined
  }
  const sectionResetEntries: SectionResetEntry[] = []
  for (const wrap of surface.querySelectorAll<HTMLElement>(".floatprompt-resetwrap")) {
    if (wrap.matches("[data-grid-guides-reset-wrap], [data-comment-clear-wrap], [data-reset-action]")) continue
    const section = sectionOf(wrap)
    const eyeWrap = section?.querySelector<HTMLElement>(":scope > .floatprompt-headrow > .floatprompt-eyewrap, :scope > .floatprompt-row .floatprompt-switchend > .floatprompt-eyewrap") ?? null
    const alwaysReset = wrap.hasAttribute("data-always-reset")
    const ids: string[] = []
    if (!alwaysReset && section) {
      const seen = new Set<string>()
      for (const ctrl of section.querySelectorAll<HTMLElement>("[data-id]")) {
        const id = ctrl.dataset.id
        if (id && !seen.has(id)) {
          seen.add(id)
          ids.push(id)
        }
      }
    }
    sectionResetEntries.push({
      wrap,
      section,
      eyeWrap,
      alwaysReset,
      promoted: Boolean(section?.hasAttribute("data-promoted")),
      ids,
      lastDirty: undefined,
    })
  }
  const syncSectionResets = () => {
    let compareMoved = false
    for (const item of sectionResetEntries) {
      if (item.alwaysReset) {
        if (item.lastDirty !== true) {
          item.lastDirty = true
          item.wrap.hidden = false
          if (item.eyeWrap) item.eyeWrap.hidden = false
        }
        continue
      }
      let dirty = false
      for (const id of item.ids) {
        if (store.get(id)?.changed) {
          dirty = true
          break
        }
      }
      if (dirty !== item.lastDirty) {
        item.lastDirty = dirty
        item.wrap.hidden = !dirty
        if (item.eyeWrap) item.eyeWrap.hidden = !dirty
        if (item.promoted && item.section) item.section.toggleAttribute("data-clean", !dirty)
      }
      if (!dirty && item.section && offSections.has(item.section)) {
        offSections.delete(item.section)
        setSectionEye(sectionEyeOf(item.section), false)
        compareMoved = true
      }
    }
    if (allOff) {
      const activeChanged = store.changedCount() > 0 ? changedCount(store.all()) : 0
      const total = activeChanged + (options.otherChanges?.() ?? 0)
      if (total === 0) {
        allOff = false
        footApi.setFootEye(false)
        compareMoved = true
      }
    }
    if (compareMoved) settleCompare()
  }
  syncSectionResets()
  cleanups.push(
    store.subscribe((change) => {
      if (!change.code) {
        let reveal = false
        if (allOff) {
          allOff = false
          footApi.setFootEye(false)
          reveal = true
        }
        for (const s of [...offSections]) {
          if (!s.isConnected || sectionIds(s).has(change.id)) {
            offSections.delete(s)
            setSectionEye(sectionEyeOf(s), false)
            reveal = true
          }
        }
        if (reveal) settleCompare()
      }
      syncSectionResets()
    }),
  )

  for (const eyeToggle of surface.querySelectorAll<EyeToggleEl>("floatprompt-toggle[data-eye='section']")) {
    listen(eyeToggle, "click", (e) => e.stopPropagation())
    listen(eyeToggle, "pressedchange", (e) => {
      if (syncingSectionEye) return
      const section = sectionOf(eyeToggle)
      if (!section) return
      const off = detailOf(e).value === true
      if (off) offSections.add(section)
      else offSections.delete(section)
      updateSectionEyeWords(eyeToggle, off)
      settleCompare()
    })
  }

  for (const reset of surface.querySelectorAll("floatprompt-button.floatprompt-reset:not([data-action])")) {
    listen(reset, "action", () => {
      const section = sectionOf(reset)
      if (section && offSections.has(section)) {
        offSections.delete(section)
        setSectionEye(sectionEyeOf(section), false)
      }
      const promotedScope = section?.getAttribute("data-promoted")
      if (promotedScope) {
        settleCompare()
        options.onResetPromoted?.(promotedScope)
        return
      }
      const seen = new Set<string>()
      for (const el of section?.querySelectorAll<HTMLElement>("[data-id]") ?? []) {
        const id = el.dataset.id ?? ""
        if (!id || seen.has(id)) continue
        seen.add(id)
        const v = store.get(id)
        if (v?.changed && !sameValue(v.page, v.code)) applyValue(v.id, v.code)
      }
      if (section?.querySelector(".floatprompt-sideset")) settleSides()
      syncSectionResets()
      settleCompare()
    })
  }

  const PANEL_INTERACTIVE =
    'button, input, textarea, select, a[href], [role="slider"], [role="switch"], [role="radio"], [role="tab"], [role="checkbox"], [role="combobox"], floatprompt-slider, floatprompt-switch, floatprompt-toggle, floatprompt-button, floatprompt-tabs, floatprompt-select, floatprompt-input, floatprompt-color-picker, .floatprompt-colorfield, .floatprompt-head'
  const PROMOTED_IDLE_MS = 1200
  let promotedIdleTimer = 0
  const clearPromotedIdle = () => {
    if (!promotedIdleTimer) return
    win?.clearTimeout(promotedIdleTimer)
    promotedIdleTimer = 0
  }
  const bumpPromotedIdle = () => {
    clearPromotedIdle()
    if (!win) return
    promotedIdleTimer = win.setTimeout(() => {
      promotedIdleTimer = 0
      if (heldPromoted) return
      hoveredPromoted = undefined
      syncPromotedHover()
    }, PROMOTED_IDLE_MS)
  }
  if (options.onHoverPromoted) cleanups.push(clearPromotedIdle)

  for (const section of surface.querySelectorAll<HTMLElement>('.floatprompt-band[data-promoted]')) {
    const scope = section.dataset.promoted
    if (!scope) continue
    if (options.onHoverPromoted) {
      let lastPromotedX = Number.NaN
      let lastPromotedY = Number.NaN
      listen(section, "pointerenter", (e) => {
        const pe = e as PointerEvent
        lastPromotedX = pe.clientX
        lastPromotedY = pe.clientY
        hoveredPromoted = scope
        syncPromotedHover()
        if (!heldPromoted) bumpPromotedIdle()
      })
      listen(section, "pointermove", (e) => {
        const pe = e as PointerEvent
        const movedEnough = !Number.isFinite(lastPromotedX) || Math.hypot(pe.clientX - lastPromotedX, pe.clientY - lastPromotedY) >= 2
        if (!movedEnough) return
        lastPromotedX = pe.clientX
        lastPromotedY = pe.clientY
        hoveredPromoted = scope
        syncPromotedHover()
        if (!heldPromoted) bumpPromotedIdle()
      })
      listen(section, "pointerleave", () => {
        if (hoveredPromoted === scope) hoveredPromoted = undefined
        if (!heldPromoted) clearPromotedIdle()
        syncPromotedHover()
      })
      listen(section, "pointerdown", (e) => {
        const pe = e as PointerEvent
        lastPromotedX = pe.clientX
        lastPromotedY = pe.clientY
        const target = e.target instanceof Element ? e.target : null
        if (target?.closest(PANEL_INTERACTIVE)) {
          heldPromoted = scope
          hoveredPromoted = scope
          clearPromotedIdle()
          syncPromotedHover()
        } else {
          if (hoveredPromoted === scope) hoveredPromoted = undefined
          heldPromoted = undefined
          clearPromotedIdle()
          syncPromotedHover()
        }
      })
      listen(section, "keydown", () => {
        hoveredPromoted = scope
        syncPromotedHover()
        if (!heldPromoted) bumpPromotedIdle()
      })
    }
    if (options.onCloseEmptyPromoted) {
      listen(section, "openchangecomplete", () => {
        if (section.hasAttribute("data-open")) return
        let dirty = false
        for (const ctrl of section.querySelectorAll<HTMLElement>("[data-id]")) {
          if (store.get(ctrl.dataset.id ?? "")?.changed) {
            dirty = true
            break
          }
        }
        if (!dirty) options.onCloseEmptyPromoted?.(scope)
      })
    }
  }
  if (declaration.picked && options.onSelectionVisible) {
    const elementBand = surface.querySelector<HTMLElement>(".floatprompt-band[data-element]")
    let activeControlDrag = false
    let insideBand = false
    let lastSelX = Number.NaN
    let lastSelY = Number.NaN
    listen(surface, "pointermove", (e) => {
      const pe = e as PointerEvent
      const hasCoords = typeof pe.clientX === "number" && typeof pe.clientY === "number"
      const movedEnough = !hasCoords || !Number.isFinite(lastSelX) || Math.hypot(pe.clientX - lastSelX, pe.clientY - lastSelY) >= 2
      const inBand = Boolean(elementBand && e.target instanceof Node && elementBand.contains(e.target))
      if (activeControlDrag) {
        insideBand = inBand
        options.onSelectionVisible?.(true, true)
        return
      }
      if (!inBand) {
        if (insideBand || movedEnough) {
          insideBand = false
          options.onSelectionVisible?.(false)
        }
        if (hasCoords) (lastSelX = pe.clientX), (lastSelY = pe.clientY)
        return
      }
      if (insideBand && !movedEnough) return
      insideBand = true
      if (hasCoords) (lastSelX = pe.clientX), (lastSelY = pe.clientY)
      options.onSelectionVisible?.(true, false)
    })
    listen(surface, "pointerdown", (e) => {
      const pe = e as PointerEvent
      if (typeof pe.clientX === "number" && typeof pe.clientY === "number") {
        lastSelX = pe.clientX
        lastSelY = pe.clientY
      }
      const target = e.target instanceof Element ? e.target : null
      const inBand = Boolean(elementBand && target && elementBand.contains(target))
      const isControl = Boolean(inBand && target?.closest(PANEL_INTERACTIVE))
      if (isControl) {
        activeControlDrag = true
        insideBand = true
        options.onSelectionVisible?.(true, true)
      } else {
        activeControlDrag = false
        insideBand = inBand
        options.onSelectionVisible?.(false)
      }
    })
    listen(surface, "pointerleave", () => {
      if (activeControlDrag) return
      insideBand = false
      options.onSelectionVisible?.(false)
    })
    if (elementBand) {
      listen(elementBand, "keydown", () => {
        options.onSelectionVisible?.(true, false)
      })
    }
    if (win) {
      const endControlDrag = (e: Event) => {
        if (!activeControlDrag) return
        activeControlDrag = false
        const pe = e as PointerEvent
        const overNow =
          typeof pe.clientX === "number" && typeof pe.clientY === "number"
            ? surface.ownerDocument.elementFromPoint(pe.clientX, pe.clientY)
            : (e.target instanceof Element ? e.target : null)
        const stillInBand = Boolean(elementBand && overNow && elementBand.contains(overNow))
        insideBand = stillInBand
        if (stillInBand) options.onSelectionVisible?.(true, false)
        else options.onSelectionVisible?.(false)
      }
      listen(win, "pointerup", endControlDrag)
      listen(win, "pointercancel", endControlDrag)
    }
  }
  if (options.onHoverPromoted && win) {
    listen(win, "pointerup", () => {
      if (!heldPromoted) return
      heldPromoted = undefined
      if (hoveredPromoted) bumpPromotedIdle()
      syncPromotedHover()
    })
  }
  if (options.onHoverPromoted) cleanups.push(() => options.onHoverPromoted?.(undefined))

  // Return on any single-line panel input commits and deselects it.
  const blurOnEnter = (targetRoot: HTMLElement | null) => {
    if (!targetRoot) return
    listen(targetRoot, "keydown", (e) => {
      const k = e as KeyboardEvent
      if (k.key !== "Enter" || k.isComposing) return
      const el = k.target
      if (!(el instanceof HTMLInputElement)) return
      if (el.classList.contains("floatprompt-typein") || el.classList.contains("floatprompt-veredit")) return
      if (["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"].includes(el.type)) return
      el.blur()
    })
  }
  blurOnEnter(surface)
  blurOnEnter(settingsSurface)

  const filter = surface.querySelector<HTMLElementTagNameMap["floatprompt-input"]>("floatprompt-input[data-filter]")
  const clearFilterInput = () => {
    if (!filter) return
    const inputEl = filter.querySelector<HTMLInputElement>("input")
    if (!inputEl?.value) return
    filter.api?.setValue?.("")
    if (inputEl.value) {
      inputEl.value = ""
      inputEl.dispatchEvent(new Event("input", { bubbles: true }))
    }
  }
  const filterToggle = (settingsSurface ?? surface).querySelector<HTMLElement>(`floatprompt-switch[data-id="${FILTER_TOGGLE_ID}"]`) ?? surface.querySelector<HTMLElement>(`floatprompt-switch[data-id="${FILTER_TOGGLE_ID}"]`)
  if (filterToggle) {
    listen(filterToggle, "checkedchange", (e) => {
      const on = detailOf(e).value === true
      try {
        win?.localStorage.setItem(FILTER_KEY, on ? "1" : "0")
      } catch {
        // Storage is off.
      }
      if (!on) clearFilterInput()
      const band = surface.querySelector<HTMLElement>(":scope > [data-filter-band]")
      if (band) band.hidden = !on
      restamp()
    })
  }
  const versionScope = target.dataset.floatowner || declaration.panel || "panel"
  const versionsBand = hasVersionsSection ? surface.querySelector<HTMLElement>(":scope > [data-versions-section]") : null
  let rootVersionsApi: VersionsBinding | undefined
  if (versionsBand) {
    const defaults: Record<string, PlainValue> = {}
    for (const r of store.all()) defaults[r.id] = r.code
    const verApi = bindVersions({
      band: versionsBand,
      storage: pageStorage(win),
      storageKey: versionsKey(versionScope, win?.location?.href ?? ""),
      defaults,
      ...(declaration.presets ? { presets: declaration.presets } : {}),
      getSnapshot: () => store.values(),
      applySnapshot: (values, setBy = "person") => {
        for (const [id, val] of Object.entries(values)) {
          if (!applyValue(id, val, { setBy }) && store.has(id)) store.set(id, val, setBy)
        }
      },
      listen,
      restamp,
    })
    rootVersionsApi = verApi
    cleanups.push(
      store.subscribe((change) => {
        if (change.committed && !change.code) verApi.syncFromStore()
      }),
    )
  }
  const escAttr = (v: string) => (typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(v) : v.replace(/["\\]/g, "\\$&"))
  for (const spec of scopedVersions) {
    const scopedBand = surface.querySelector<HTMLElement>(`[data-versions-scope="${escAttr(spec.scopeKey)}"]`)
    if (!scopedBand) continue
    const leafSet = new Set(spec.leafIds)
    const defaults: Record<string, PlainValue> = {}
    for (const r of store.all()) {
      if (leafSet.has(r.id)) defaults[r.id] = r.code
    }
    const verApi = bindVersions({
      band: scopedBand,
      storage: pageStorage(win),
      storageKey: versionsKey(`${versionScope}::${spec.scopeKey}`, win?.location?.href ?? ""),
      defaults,
      ...(spec.presets ? { presets: spec.presets } : {}),
      getSnapshot: () => {
        const all = store.values()
        const sub: Record<string, PlainValue> = {}
        for (const id of spec.leafIds) {
          if (id in all) sub[id] = all[id]!
        }
        return sub
      },
      applySnapshot: (values) => {
        for (const [id, val] of Object.entries(values)) {
          if (!leafSet.has(id)) continue
          if (!applyValue(id, val) && store.has(id)) store.set(id, val, "person")
        }
      },
      listen,
      restamp,
    })
    cleanups.push(
      store.subscribe((change) => {
        if (change.committed && !change.code && leafSet.has(change.id)) verApi.syncFromStore()
      }),
    )
  }
  const versionsToggle =
    (settingsSurface ?? surface).querySelector<HTMLElement>(`floatprompt-switch[data-id="${VERSIONS_TOGGLE_ID}"]`) ??
    surface.querySelector<HTMLElement>(`floatprompt-switch[data-id="${VERSIONS_TOGGLE_ID}"]`)
  if (versionsToggle) {
    listen(versionsToggle, "checkedchange", (e) => {
      const on = detailOf(e).value === true
      versionsSectionVisible = on
      try {
        win?.localStorage.setItem(VERSIONS_KEY, on ? "1" : "0")
      } catch {
        // Storage is off.
      }
      if (versionsBand) {
        versionsBand.hidden = !on
        if (on) {
          const coll = versionsBand as HTMLElementTagNameMap["floatprompt-collapsible"]
          if (!coll.api?.isOpen?.()) coll.api?.setOpen?.(true)
        }
      }
      restamp()
    })
  }
  const gridToggle =
    (settingsSurface ?? surface).querySelector<HTMLElement & { api?: { setChecked?: (v: boolean) => void; getChecked?: () => boolean } }>(
      `floatprompt-switch[data-id="${GRID_SECTION_TOGGLE_ID}"]`,
    ) ??
    surface.querySelector<HTMLElement & { api?: { setChecked?: (v: boolean) => void; getChecked?: () => boolean } }>(
      `floatprompt-switch[data-id="${GRID_SECTION_TOGGLE_ID}"]`,
    )
  const footGridToggle = surface.querySelector<HTMLElementTagNameMap["floatprompt-toggle"]>('floatprompt-toggle[data-foot="grid"]')
  let syncingFootGrid = false
  syncFootGrid = (active: boolean) => {
    if (!footGridToggle) return
    const cur = footGridToggle.api?.isPressed?.() ?? footGridToggle.querySelector("button")?.getAttribute("aria-pressed") === "true"
    if (cur === active) return
    syncingFootGrid = true
    try {
      footGridToggle.api?.setPressed?.(active)
    } finally {
      syncingFootGrid = false
    }
  }
  const setGridSection = (on: boolean, openAndShowGrid: boolean) => {
    gridSectionVisible = on
    try {
      win?.localStorage.setItem(GRID_SECTION_KEY, on ? "1" : "0")
    } catch {
      // Storage is off.
    }
    const band = surface.querySelector<HTMLElementTagNameMap["floatprompt-collapsible"]>(":scope > [data-grid-section]")
    if (band) {
      band.hidden = !on
      if (on && openAndShowGrid && !band.api?.isOpen?.()) band.api?.setOpen?.(true)
    }
    if (on && openAndShowGrid) {
      settingsApi.setGridOn(true)
    } else if (on) {
      settingsApi.syncPageGrid()
    } else {
      settingsApi.setGridOn(false)
    }
    if (gridToggle?.api && gridToggle.api.getChecked?.() !== on) gridToggle.api.setChecked?.(on)
    syncFootGrid(grid.on || grid.pageGrids)
    restamp()
  }
  if (gridToggle) {
    listen(gridToggle, "checkedchange", (e) => {
      const on = detailOf(e).value === true
      if (on === gridSectionVisible) return
      setGridSection(on, false)
    })
  }
  if (footGridToggle) {
    listen(footGridToggle, "pressedchange", (e) => {
      if (syncingFootGrid) return
      const on = detailOf(e).value === true
      setGridSection(on, on)
    })
  }
  const gridToolSwitch =
    (settingsSurface ?? surface).querySelector<HTMLElement>(`floatprompt-switch[data-id="${SETTINGS_IDS.gridTool}"]`) ??
    surface.querySelector<HTMLElement>(`floatprompt-switch[data-id="${SETTINGS_IDS.gridTool}"]`)
  if (gridToolSwitch && footGridToggle) {
    const gridBtnWrap = footGridToggle.closest<HTMLElement>("floatprompt-tooltip") ?? footGridToggle
    listen(gridToolSwitch, "checkedchange", (e) => {
      const on = detailOf(e).value === true
      gridToolEnabled = on
      try {
        win?.localStorage.setItem(GRID_TOOL_KEY, on ? "1" : "0")
      } catch {
        // Storage is off.
      }
      gridBtnWrap.toggleAttribute("data-tool-hidden", !on)
      gridBtnWrap.hidden = !on
      if (!on) setGridSection(false, false)
    })
  }
  const commentsToolSwitch =
    (settingsSurface ?? surface).querySelector<HTMLElement>(`floatprompt-switch[data-id="${SETTINGS_IDS.commentsTool}"]`) ??
    surface.querySelector<HTMLElement>(`floatprompt-switch[data-id="${SETTINGS_IDS.commentsTool}"]`)
  const commentModeToggle = surface.querySelector<HTMLElementTagNameMap["floatprompt-toggle"]>('floatprompt-toggle[data-mode="comment"]')
  if (commentsToolSwitch && commentModeToggle) {
    const commentBtnWrap = commentModeToggle.closest<HTMLElement>("floatprompt-tooltip") ?? commentModeToggle
    listen(commentsToolSwitch, "checkedchange", (e) => {
      const on = detailOf(e).value === true
      try {
        win?.localStorage.setItem(COMMENTS_TOOL_KEY, on ? "1" : "0")
      } catch {
        // Storage is off.
      }
      commentBtnWrap.toggleAttribute("data-tool-hidden", !on)
      commentBtnWrap.hidden = !on
      if (!on && commentModeToggle.api?.isPressed?.()) commentModeToggle.api.setPressed(false)
    })
  }
  if (hasMotionSection) {
    const motionBand = surface.querySelector<HTMLElement>(":scope > [data-motion-section]")
    const playRow = motionBand?.querySelector<HTMLElement>(".floatprompt-play")
    const playToggle = playRow?.querySelector<HTMLElement & { api?: { setPressed?: (v: boolean) => void } }>("floatprompt-toggle")
    const playBtn = playToggle?.querySelector<HTMLButtonElement>("button")
    const scrubEl = playRow?.querySelector<HTMLElement & { api?: { setValue?: (v: number, o?: { reason?: "drag" }) => boolean } }>(
      `floatprompt-slider[data-id="${SETTINGS_IDS.motionState}"]`,
    )
    const speedEl = motionBand?.querySelector<HTMLElement & { api?: { setValue?: (v: number) => boolean } }>(`floatprompt-slider[data-id="${SETTINGS_IDS.motionSpeed}"]`)
    const timeEl = playRow?.querySelector<HTMLElement>(".floatprompt-time")
    const host = options.motionHost
    let syncingMotion = false
    let motionPlaying = !(host?.paused === true)
    let motionBandOpen = motionBand ? motionBand.hasAttribute("default-open") || motionBand.hasAttribute("data-open") : false
    let panelOpenNow = startOpen
    let motionFrame = 0
    const stopMotionLoop = () => {
      if (motionFrame && win) win.cancelAnimationFrame(motionFrame)
      motionFrame = 0
    }
    const shouldTickMotion = () =>
      !destroying && motionPlaying && motionDetected && motionBandOpen && panelOpenNow && Boolean(motionBand && !motionBand.hidden && win && root.isConnected)
    const paintTime = (sec: number) => {
      if (timeEl) timeEl.textContent = `${sec.toFixed(2)}s`
      if (scrubEl && scrubEl.isConnected) {
        syncingMotion = true
        try {
          scrubEl.api?.setValue?.(sec, { reason: "drag" })
        } finally {
          syncingMotion = false
        }
      }
    }
    const tickMotion = () => {
      if (!shouldTickMotion() || !win) {
        motionFrame = 0
        return
      }
      const dur = motion.duration()
      if (scrubEl && Number(scrubEl.getAttribute("max")) !== dur) scrubEl.setAttribute("max", String(dur))
      paintTime(motion.currentTime())
      motionFrame = win.requestAnimationFrame(tickMotion)
    }
    const startMotionLoop = () => {
      if (!motionFrame && shouldTickMotion() && win) motionFrame = win.requestAnimationFrame(tickMotion)
    }
    const setToggleVisual = (playing: boolean) => {
      motionPlaying = playing
      playBtn?.setAttribute("aria-label", playing ? "Pause" : "Play")
      syncingMotion = true
      try {
        playToggle?.api?.setPressed?.(playing)
      } finally {
        syncingMotion = false
      }
    }
    const revealMotion = () => {
      motionDetected = true
      if (host) host.detected = true
      const dur = motion.duration()
      if (scrubEl) scrubEl.setAttribute("max", String(dur))
      setToggleVisual(!(host?.paused === true))
      paintTime(motion.currentTime())
      if (speedEl && host?.speed !== undefined && host.speed !== 1) speedEl.api?.setValue?.(host.speed)
      if (motionBand && !(filter?.value.trim())) {
        motionBand.hidden = false
        restamp()
      }
      startMotionLoop()
    }
    if (host) host.onDetect = revealMotion
    const motion =
      host?.controller ??
      createMotionController(target.ownerDocument, {
        onDetect: () => {
          if (host) {
            host.detected = true
            host.onDetect?.()
          } else {
            revealMotion()
          }
        },
        onMotion: (state) => {
          if (host) {
            host.paused = state.paused
            host.speed = state.speed
          }
          options.onMotion?.(state)
        },
      })
    if (host) host.controller = motion
    if (motion.detected()) revealMotion()
    onMotionPanelOpen = (open) => {
      panelOpenNow = open
      if (shouldTickMotion()) startMotionLoop()
      else stopMotionLoop()
    }
    if (motionBand) {
      listen(motionBand, "openchange", (e) => {
        motionBandOpen = detailOf(e).value === true
        if (motionBandOpen && motionDetected) {
          const dur = motion.duration()
          if (scrubEl && Number(scrubEl.getAttribute("max")) !== dur) scrubEl.setAttribute("max", String(dur))
          paintTime(motion.currentTime())
        }
        if (shouldTickMotion()) startMotionLoop()
        else stopMotionLoop()
      })
    }
    cleanups.push(() => {
      stopMotionLoop()
      if (host && host.onDetect === revealMotion) host.onDetect = undefined
      // Keep host MotionController alive across pick/unpick scope redraws (keepMotion) so picking never unpauses animations.
      if (!keepingMotion) {
        motion.destroy()
        if (host && host.controller === motion) host.controller = undefined
      }
    })
    if (playToggle) {
      listen(playToggle, "pressedchange", (e) => {
        if (syncingMotion) return
        const playing = detailOf(e).value === true
        motionPlaying = playing
        playBtn?.setAttribute("aria-label", playing ? "Pause" : "Play")
        motion.setPaused(!playing)
        if (playing) startMotionLoop()
        else stopMotionLoop()
      })
    }
    if (scrubEl) {
      listen(scrubEl, "valuechange", (e) => {
        if (syncingMotion) return
        const sec = Number(detailOf(e).value)
        if (!Number.isFinite(sec)) return
        stopMotionLoop()
        if (motionPlaying) setToggleVisual(false)
        if (timeEl) timeEl.textContent = `${sec.toFixed(2)}s`
        motion.seek(sec)
      })
    }
    if (speedEl) {
      ;(speedEl as unknown as { format: unknown }).format = { useGrouping: false, maximumFractionDigits: 1 }
      listen(speedEl, "valuechange", (e) => {
        motion.setSpeed(Number(detailOf(e).value))
      })
    }
  }
  if (filter) {
    // Filter matches group headings AND control labels (including full-width inputs, playback, actions, and sided
    // sliders). Matching folded groups expand automatically while filtering and restore their prior open state when
    // Filter is cleared (or Escape is pressed).
    type Collapsible = HTMLElementTagNameMap["floatprompt-collapsible"]
    const savedOpen = new Map<Collapsible, boolean>()
    const collapsibles = (): Collapsible[] =>
      [...surface.querySelectorAll<Collapsible>("floatprompt-collapsible")].filter(
        (el) => el.dataset.kind !== "wait" && el.dataset.kind !== "foot" && el.dataset.kind !== "comments" && !el.closest(".floatprompt-settings-band[data-appearance], .floatprompt-inlinesettings[data-appearance]"),
      )
    const rowWords = (el: HTMLElement): string => {
      const label = el.querySelector(".floatprompt-labeltext")?.textContent?.trim()
      if (label) return label.toLowerCase()
      const aria = el.querySelector<HTMLElement>("input[aria-label], textarea[aria-label], [aria-label]")?.getAttribute("aria-label")
      if (aria) return aria.toLowerCase()
      return (el.textContent ?? "").trim().toLowerCase()
    }
    listen(filter, "keydown", (e) => {
      const ke = e as KeyboardEvent
      if (ke.key !== "Escape") return
      const inputEl = filter.querySelector<HTMLInputElement>("input")
      if (!inputEl?.value) return
      ke.preventDefault()
      ke.stopPropagation()
      clearFilterInput()
    })
    listen(filter, "valuechange", (e) => {
      const words = String(detailOf(e).value ?? "").trim().toLowerCase()
      filteringGroups = true
      try {
        if (words && !savedOpen.size) {
          for (const el of collapsibles()) savedOpen.set(el, el.api?.isOpen?.() ?? el.hasAttribute("data-open"))
        }
        let shown = 0
        let total = 0

        const walkStack = (container: HTMLElement, keepAll: boolean): number => {
          let localShown = 0
          for (const child of [...container.children] as HTMLElement[]) {
            if (child.classList.contains("floatprompt-filter")) continue
            if (child.localName === "floatprompt-collapsible") {
              if (child.dataset.kind === "wait" || child.hasAttribute("data-appearance")) continue
              if (child.hasAttribute("data-grid-section") && !gridSectionVisible) {
                child.hidden = true
                continue
              }
              if (child.classList.contains("floatprompt-tokenbox")) {
                total++
                const head = child.querySelector(":scope > .floatprompt-tokenrow .floatprompt-headname")?.textContent?.toLowerCase() ?? ""
                const selfMatch = Boolean(words) && head.includes(words)
                let optHits = 0
                for (const opt of child.querySelectorAll<HTMLElement>(".floatprompt-tokopt")) {
                  const hit = !words || keepAll || selfMatch || (opt.dataset.tokSearch ?? "").includes(words)
                  opt.hidden = !hit
                  if (hit) optHits++
                }
                for (const h of child.querySelectorAll<HTMLElement>("[data-tok-head]")) {
                  h.hidden = Boolean(words) && !keepAll && !selfMatch
                }
                const showToken = !words || keepAll || selfMatch || optHits > 0
                child.hidden = !showToken
                if (words && showToken && !keepAll && !selfMatch) (child as Collapsible).api?.setOpen?.(true)
                if (showToken) {
                  shown++
                  localShown++
                }
                continue
              }
              const head = child.querySelector(":scope > .floatprompt-headrow .floatprompt-headname")?.textContent?.toLowerCase() ?? ""
              const selfMatch = Boolean(words) && head.includes(words)
              const stack = child.querySelector<HTMLElement>(":scope > floatprompt-collapsible-panel")
              const childShown = stack ? walkStack(stack, keepAll || selfMatch) : 0
              const showGroup = !words || keepAll || selfMatch || childShown > 0
              child.hidden = !showGroup
              if (words && showGroup) (child as Collapsible).api?.setOpen?.(true)
              if (showGroup) localShown += childShown || (selfMatch ? 1 : 0)
              continue
            }
            if (child.hasAttribute("data-switchwell")) {
              const headRow = child.querySelector<HTMLElement>(":scope > .floatprompt-row")
              const body = child.querySelector<HTMLElement>(":scope > .floatprompt-wellbody")
              const selfMatch = Boolean(words) && headRow ? rowWords(headRow).includes(words) : false
              const childShown = body ? walkStack(body, keepAll || selfMatch) : 0
              total++
              const showWell = !words || keepAll || selfMatch || childShown > 0
              child.hidden = !showWell
              if (showWell) {
                if (keepAll || selfMatch) shown++
                localShown += childShown || 1
              }
              continue
            }
            if (child.classList.contains("floatprompt-sideset")) {
              total++
              const hit =
                keepAll ||
                [...child.querySelectorAll<HTMLElement>(".floatprompt-labeltext")].some((l) => (l.textContent?.toLowerCase() ?? "").includes(words))
              child.hidden = !hit
              if (hit) {
                shown++
                localShown++
              }
              continue
            }
            if (child.classList.contains("floatprompt-row") || child.classList.contains("floatprompt-buttonbox")) {
              total++
              const hit = keepAll || rowWords(child).includes(words)
              child.hidden = !hit
              if (hit) {
                shown++
                localShown++
              }
              continue
            }
            if (child.classList.contains("floatprompt-note") || child.classList.contains("floatprompt-notice")) {
              child.hidden = Boolean(words) && !keepAll
            }
          }
          return localShown
        }

        for (const band of [...surface.children] as HTMLElement[]) {
          const kind = band.dataset.kind
          if (kind === "header" || kind === "foot" || kind === "wait" || kind === "settings") continue
          if (band.localName === "floatprompt-collapsible") {
            if (band.hasAttribute("data-appearance")) continue
            if (band.hasAttribute("data-grid-section") && !gridSectionVisible) {
              band.hidden = true
              continue
            }
            if (band.hasAttribute("data-motion-section") && !motionDetected) {
              band.hidden = true
              continue
            }
            if (band.hasAttribute("data-versions-section") && !versionsSectionVisible) {
              band.hidden = true
              continue
            }
            const head = band.querySelector(":scope > .floatprompt-headrow .floatprompt-headname")?.textContent?.toLowerCase() ?? ""
            const selfMatch = Boolean(words) && head.includes(words)
            const stack = band.querySelector<HTMLElement>(":scope > floatprompt-collapsible-panel")
            const childShown = stack ? walkStack(stack, !words || selfMatch) : 0
            const showBand = !words || selfMatch || childShown > 0
            band.hidden = !showBand
            if (words && showBand) (band as Collapsible).api?.setOpen?.(true)
          } else {
            walkStack(band, !words)
          }
        }

        if (!words && savedOpen.size) {
          for (const [el, wasOpen] of savedOpen) el.api?.setOpen?.(wasOpen)
          savedOpen.clear()
        }

        const countEl = surface.querySelector(".floatprompt-filtercount")
        if (countEl) countEl.textContent = words ? `${shown} of ${total}` : ""
        restamp()
      } finally {
        filteringGroups = false
      }
    })
  }

  if (scroller) {
    const observer = new ResizeObserver(() => {
      pin()
      edges()
    })
    for (const kind of ["header", "foot"]) {
      const el = surface.querySelector(`:scope > [data-kind="${kind}"]`)
      if (el) observer.observe(el)
    }
    const fb = surface.querySelector(":scope > [data-filter-band]")
    if (fb) observer.observe(fb)
    cleanups.push(() => observer.disconnect())
  }
  if (viewport && win) {
    listen(viewport, "scroll", edges)
    listen(root, "floatprompt-size-change", () => {
      pin()
      edges()
    })
    if (launcher) {
      listen(launcher.element, "dockchange", () => {
        pin()
        edges()
      })
    }
    const sized = new ResizeObserver(edges)
    sized.observe(surface)
    sized.observe(viewport)
    const footBand = surface.querySelector<HTMLElement>(':scope > [data-kind="foot"]')
    if (footBand) sized.observe(footBand)
    cleanups.push(() => sized.disconnect(), () => win.cancelAnimationFrame(edgeFrame))
  }
  restamp()

  // The code moved under the panel (hot reload, or a target that appeared after it drew).
  const dimmedByError = new Set([...known].filter(([, k]) => k.error).map(([id]) => id))
  const controlOf = new Map(drawnControls.filter((c) => c.id).map((c) => [c.id as string, c]))
  cleanups.push(
    store.subscribe((change) => {
      if (!change.code) return
      const v = store.get(change.id)
      const part = surface.querySelector<HTMLElement>(`[data-id="${CSS.escape(change.id)}"]`)
      const c = controlOf.get(change.id)
      if (v && part && c && dimmedByError.has(change.id) && !v.error) {
        dimmedByError.delete(change.id)
        const row = part.closest<HTMLElement>(".floatprompt-row")
        row?.removeAttribute("data-dimmed")
        part.removeAttribute("disabled")
        const tip = row?.querySelector("floatprompt-tooltip:has(> floatprompt-tooltip-trigger > .floatprompt-tiplabel)")
        const labelPart = tip?.closest(".floatprompt-label") ?? tip
        if (labelPart && !c.help) labelPart.replaceWith(fragment(plainLabel(c)))
      }
      if (v) {
        syncingFromStore = true
        try {
          applyValue(change.id, v.page, { emit: false })
        } finally {
          syncingFromStore = false
        }
      }
    }),
  )

  const settleSides = () => {
    let moved = false
    settling = true
    try {
      for (const set of surface.querySelectorAll<HTMLElement>(".floatprompt-sideset")) {
        const base = set.dataset.base ?? ""
        const modeSwitch = findModeSwitch(set)
        const sides = set.querySelector<HTMLElement>(":scope > .floatprompt-sides")
        if (!modeSwitch || !sides) continue
        const hasAxes = Boolean(set.querySelector(":scope > .floatprompt-sides-axes"))
        const sideEls = [...sides.querySelectorAll<HTMLElement>("floatprompt-slider[data-id]")]
        const tokenAll = set.hasAttribute("data-token-all")
        let next: SidesMode
        if (tokenAll && !sideEls.some((s) => store.get(s.dataset.id ?? "")?.changed)) {
          const allVal = Number(store.get(base)?.page ?? 0)
          // Keep untouched sides in sync with a restored token value (e.g. --card-pad restored to 32px).
          for (const s of sideEls) {
            const sid = s.dataset.id ?? ""
            if (store.get(sid)?.code !== allVal) store.recode(sid, allVal)
          }
          next = allVal === 0 ? "sides" : "all"
        } else if (hasAxes && base) {
          const val = (side: string) => Number(store.get(`${base}-${side}`)?.page ?? 0)
          next = sidesModeOf(val("top"), val("right"), val("bottom"), val("left"))
        } else {
          const values = sideEls.map((s) => Number(store.get(s.dataset.id ?? "")?.page ?? 0))
          const allEqual = values.every((v) => v === values[0])
          next = allEqual && values[0] !== 0 ? "all" : "sides"
        }
        if (set.dataset.sidesMode === next) {
          if (next === "axes") syncAxisSliders(set)
          continue
        }
        modeSwitch.setAttribute("default-value", next)
        modeSwitch.api?.setValue?.(next)
        showSidesMode(set, next)
        moved = true
      }
    } finally {
      settling = false
    }
    if (moved) restamp()
  }

  const linkedTo = (id: string): string[] | undefined => {
    const side = surface.querySelector<HTMLElement>(`.floatprompt-sides floatprompt-slider[data-id="${CSS.escape(id)}"]`)
    const set = side?.closest<HTMLElement>(".floatprompt-sideset")
    if (!set) return undefined
    const mode = (set.dataset.sidesMode as SidesMode | undefined) ?? "all"
    const base = set.dataset.base ?? ""
    if (mode === "all") {
      const allId = set.querySelector<HTMLElement>(":scope > .floatprompt-sides-all floatprompt-slider[data-id]")?.dataset.id
      return allId ? [allId] : undefined
    }
    if (mode === "axes" && base) {
      if (id === `${base}-left` || id === `${base}-right`) return [`${base}-left`, `${base}-right`]
      if (id === `${base}-top` || id === `${base}-bottom`) return [`${base}-top`, `${base}-bottom`]
    }
    return undefined
  }

  return {
    problems,
    root,
    applyValue,
    previewValue,
    linkedTo,
    increments: () => (hasIncrements || hasHeader ? { ...increments } : undefined),
    targeting: () => ({ ...targeting }),
    settleSides,
    launcher: launcher?.element,
    setOpen: launcherApi.setOpen,
    isOpen: () => launcher?.popover.api?.isOpen?.() ?? true,
    corner: () => launcher?.corner(),
    setCorner: (corner) => launcher?.setCorner(corner) ?? false,
    setStatus: launcherApi.setStatus,
    restamp,
    recount: () => {
      footApi.recount()
      syncSectionResets()
    },
    clearCompare,
    setGrid: (on) => {
      if (!hasGridSection) return false
      setGridSection(on, on)
      return true
    },
    setXray: (on) => {
      if (!hasGridSection) return false
      if (on && !gridSectionVisible) setGridSection(true, false)
      settingsApi.setXrayOn(on)
      return true
    },
    isGridOn: () => settingsApi.isGridOverlayOn(),
    isXrayOn: () => settingsApi.isXrayOn(),
    setCompareHidden: (hidden) => {
      footApi.setFootEye(hidden, true)
      return true
    },
    ...(rootVersionsApi ? { versions: rootVersionsApi } : {}),
    destroy: (keepMotion = false) => {
      destroying = true
      keepingMotion = keepMotion
      // Taken down for good: the page gets its full width back now. A redraw hands the room to the next launcher.
      if (!keepMotion && launcher) clearRoom(launcher.element)
      for (const fn of cleanups.splice(0)) fn()
      for (const v of store.all()) if (surface.querySelector(`[data-id="${CSS.escape(v.id)}"]`)) store.remove(v.id)
      root.replaceChildren()
      for (const attrName of [
        "data-floatprompt",
        "data-theme",
        "data-size",
        "data-labels",
        "data-header",
        "data-alone",
        "data-pointer",
        "data-picking",
        "data-spacing",
        "data-waiting",
        "data-collapsed",
      ]) {
        root.removeAttribute(attrName)
      }
      root.style.removeProperty("--fp-label-col")
      root.style.removeProperty("--fp-live-wait-height")
      launcher?.element.replaceWith(target)
    },
  }
}

/** Every control that holds a value, in the order the store adds them: groups' rows, a switch group and its rows. */
function valueControls(model: PanelModel): Control[] {
  const out: Control[] = []
  const walk = (c: Control) => {
    if (c.type === "group" || c.type === "switchgroup") {
      if (c.type === "switchgroup") out.push(c)
      for (const inner of (c.controls as Control[]) ?? []) walk(inner)
      return
    }
    if (c.id === SAME_ID) return
    out.push(c)
    if (c.type === "slider" && c.sides) out.push(...c.sides)
  }
  for (const section of model.sections) {
    if (section.kind === "top" || section.kind === "rows") section.controls.filter((c) => !isGripsRow(c)).forEach(walk)
    if (section.kind === "group") section.group.controls.forEach(walk)
  }
  return out
}

/** Counts leaf controls in the model (excluding filter/grips/side children) for Filter's auto threshold. */
function countControls(model: PanelModel): number {
  let n = 0
  const walk = (c: Control) => {
    if (c.type === "filter" || c.id === SAME_ID || isGripsRow(c)) return
    if (c.type === "group" || c.type === "switchgroup") {
      if (c.type === "switchgroup") n++
      if (c.type === "group" && c.open === false) return
      for (const inner of (c.controls as Control[]) ?? []) walk(inner)
      return
    }
    n++
  }
  for (const section of model.sections) {
    if (section.kind === "top" || section.kind === "rows") section.controls.forEach(walk)
    if (section.kind === "group") section.group.controls.forEach(walk)
  }
  return n
}

/** A launcher's panel inside UI SDK's scroll area. */
function scrollMarkup(surface: string, name: string): string {
  return `<floatprompt-scroll-area class="floatprompt-scroller"><floatprompt-scroll-area-viewport class="floatprompt-viewport"${attr("aria-label", name)}><floatprompt-scroll-area-content class="floatprompt-scrollcontent">${surface}</floatprompt-scroll-area-content></floatprompt-scroll-area-viewport></floatprompt-scroll-area>`
}

interface ScopedVersionsSpec {
  scopeKey: string
  leafIds: string[]
  presets?: Record<string, Record<string, PlainValue>>
}

/** Collects every leaf value control id inside a group's subtree (including slider.sides and nested groups). */
function collectGroupLeafIds(controls: Control[], out: string[] = []): string[] {
  for (const c of controls) {
    if (c.type === "group") {
      collectGroupLeafIds((c.controls as Control[]) ?? [], out)
      continue
    }
    if (c.type === "switchgroup") {
      if (c.id) out.push(c.id)
      collectGroupLeafIds((c.controls as Control[]) ?? [], out)
      continue
    }
    if (VALUE_TYPES.has(c.type) && c.id) {
      out.push(c.id)
      if (c.type === "slider" && Array.isArray(c.sides)) {
        for (const side of c.sides) {
          if (side.id) out.push(side.id)
        }
      }
    }
  }
  return out
}

/** Every section's markup, in order. */
function sectionsMarkup(
  model: PanelModel,
  problems: string[],
  spacingOn = false,
  increments: IncrementSettings = INCREMENT_DEFAULTS,
  filterOn?: boolean,
  hasFilterDecl = false,
  settingsInlineOpen = false,
  grid: GridSettings = GRID_DEFAULTS,
  hasPageGrid = false,
  hasGridSection = false,
  gridSectionVisible = true,
  hasMotionSection = false,
  matchPageGrid = false,
  gridToolHidden = false,
  commentsToolHidden = false,
  hasVersionsSection = false,
  versionsSectionVisible = false,
  scopedVersions: ScopedVersionsSpec[] = [],
): string {
  const usedVersionScopes = new Set<string>()
  const versionsForGroup: NonNullable<Place["versionsForGroup"]> = (group, depth) => {
    const hasGroupPresets = Boolean(group.presets && Object.keys(group.presets).length > 0)
    if (group.versions === false || (group.versions !== true && !hasGroupPresets)) return ""
    const leafIds = collectGroupLeafIds(group.controls)
    if (!leafIds.length) return ""
    const base = slug(group.id || group.label || "group") || "group"
    let scopeKey = base
    let n = 2
    while (usedVersionScopes.has(scopeKey)) scopeKey = `${base}-${n++}`
    usedVersionScopes.add(scopeKey)
    scopedVersions.push({
      scopeKey,
      leafIds,
      ...(hasGroupPresets ? { presets: group.presets } : {}),
    })
    return versionsSectionMarkup(false, true, { nested: true, depth, scope: scopeKey })
  }
  const { declaration } = model
  const place = (depth: number): Place => ({ depth, sliderIcons: declaration.labels === "icons", problem: (m) => problems.push(m), versionsForGroup })
  const grips = gripsControl(declaration)
  const needsAutoFilter = filterOn !== undefined && !hasFilterDecl
  const autoFilterMarkup = needsAutoFilter
    ? `<section class="floatprompt-band" data-kind="top" data-filter-band${filterOn ? "" : " hidden"}>${control({ type: "filter", id: AUTO_FILTER_ID }, place(0))}</section>`
    : ""
  const versionsMarkup = hasVersionsSection ? versionsSectionMarkup(!versionsSectionVisible, true) : ""
  const builtinSections =
    (hasGridSection ? gridSectionMarkup(grid, hasPageGrid, !gridSectionVisible, matchPageGrid) : "") +
    (declaration.header ? commentListMarkup : "") +
    (hasMotionSection ? motionSectionMarkup(true) : "") +
    versionsMarkup
  const builtinsAfterFilter = hasFilterDecl
  const standaloneVersions = !declaration.header && hasVersionsSection ? versionsMarkup : ""
  return (
    standaloneVersions +
    model.sections
      .map((s) => {
      switch (s.kind) {
        case "header":
          return (
            headerMarkup({
              grid: hasGridSection,
              gridOn: grid.on || grid.pageGrids,
              gridToolHidden,
              commentsToolHidden,
              target: declaration.pick === true,
              spacing: declaration.pick !== true && Boolean(grips),
              spacingOn: spacingOn || (grips?.type === "switch" && grips.value === true),
            }) +
            autoFilterMarkup +
            (builtinsAfterFilter ? "" : builtinSections)
          )
        case "wait":
          return waitMarkup()
        case "top": {
          const isFilter = s.controls.some((c) => c.type === "filter")
          const hidden = isFilter && filterOn === false ? " hidden" : ""
          return (
            `<section class="floatprompt-band" data-kind="top"${isFilter ? " data-filter-band" : ""}${hidden}>${s.controls.map((c) => control(c, place(0))).join("")}</section>` +
            (isFilter && builtinsAfterFilter ? builtinSections : "")
          )
        }
        case "rows":
          return `<section class="floatprompt-band" data-kind="rows">${s.controls.map((c) => control(c, place(0))).join("")}</section>`
        case "group": {
          const stepping = s.group.picked && declaration.header === true && (declaration.pick === true || Boolean(grips))
          const incHtml = stepping ? incrementsMarkup(increments, 1) : ""
          const hasSame = stepping && s.group.controls.some((c) => c.id === SAME_ID)
          const scopedVerHtml = s.group.picked ? "" : versionsForGroup(s.group, 1)
          const soloChild = s.group.controls.length === 1 && !scopedVerHtml && !stepping
          const childPlace = soloChild ? { ...place(1), solo: true } : place(1)
          const body =
            scopedVerHtml +
            (stepping && !hasSame ? incHtml : "") +
            s.group.controls.map((c) => control(c, childPlace) + (stepping && c.id === SAME_ID ? incHtml : "")).join("")
          return groupMarkup(s.group, body, false, place(0), {
            ...(s.group.picked ? { marks: ["data-element"] } : {}),
            ...(s.group.promoted ? { attrs: { "data-promoted": s.group.promoted } } : {}),
          })
        }
        case "foot": {
          const foot = declaration.foot ?? { buttons: false }
          return footMarkup(
            foot,
            foot.notice ? notice(foot.notice.text, foot.notice.detail, 0) : "",
            declaration.header === true,
            settingsInlineOpen,
          )
        }
      }
    })
    .join("")
  )
}
