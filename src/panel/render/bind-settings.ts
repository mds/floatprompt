// Built-in Settings wiring: Snapping (lock, step, scope), Targeting (grips, padding, margin, element tag, outline),
// and page Grid overlay (regular px grid or live CSS display:grid tracks).

import { detectPageGrid, matchesPageGrid, startGrid } from "../grid.ts"
import { keepIncrements, nearestStop, nextStop, stepOf, type IncrementSettings } from "../increments.ts"
import { applyOverlayTargeting, PICK_OUTLINE, PICK_SELECTION } from "../pick.ts"
import { GRIPS_OUTLINE } from "../grips.ts"
import {
  GRID_DEFAULTS,
  gridCountOf,
  gridGutterOf,
  gridMarginOf,
  gridSizeOf,
  gridTrackSizeOf,
  hasKeptGrid,
  keepGrid,
  keepSettingsInlineOpen,
  keepTargeting,
  type GridAlign,
  type GridColorMode,
  type GridSettings,
  type TargetingSettings,
} from "../settings.ts"
import { stampBands } from "./bands.ts"
import { bindColorPicker } from "./color-picker.ts"
import { swatchEdge } from "./controls.ts"
import { INCREMENTS_IDS, SETTINGS_IDS } from "./header.ts"
import { detailOf, PREVIEW_REASONS, type Listen } from "./registry.ts"

export interface BindSettingsOptions {
  root: HTMLElement
  surface: HTMLElement
  settingsSurface: HTMLElement | null
  inlineDrawer: HTMLElement | null
  settingsInlineOpen: boolean
  before?: Element
  win: Window | null
  increments: IncrementSettings
  incrementsRow: HTMLElement | null
  targeting: TargetingSettings
  grid: GridSettings
  /** True when initial page-grid detection was deferred because Grid is closed on mount/pick. */
  gridDeferred?: boolean
  /** Pre-detected page grid from renderPanel when eager detection ran, avoiding a duplicate DOM scan. */
  initialDetectedGrid?: Partial<GridSettings>
  listen: Listen
  cleanups: Array<() => void>
  restamp: () => void
  onTargetingChange?: () => void
  onGridChange?: (active: boolean) => void
  /** Returns false when the Grid tool has been turned off in Settings, disabling the Shift+O X-Ray hotkey. */
  isGridToolOn?: () => boolean
}

export interface SettingsBinding {
  /** Syncs Settings -> Snapping controls after a picked element's Units row changes. */
  syncIncrements: () => void
  /** Opens or closes the pinned inline Settings drawer. */
  setOpen: (open: boolean) => void
  /** Turns the viewport grid overlay on or off (and clears CSS grids when turned off). */
  setGridOn: (on: boolean) => void
  /** Turns X-Ray wireframe overlay on or off (enabling grid overlay when turning on). */
  setXrayOn: (on: boolean) => void
  /** True when the regular or page CSS grid overlay is active (excluding X-Ray-only state). */
  isGridOverlayOn: () => boolean
  /** True when X-Ray wireframe overlay is actively rendered. */
  isXrayOn: () => boolean
  /** Lazily detects the page grid and reveals/syncs the Page switch when the Grid section opens. */
  syncPageGrid: () => void
}

/** Walks open shadow roots to find the deepest active element in `doc`. */
function deepActiveElement(doc: Document): Element | null {
  let cur: Element | null = doc.activeElement
  while (cur && cur.shadowRoot?.activeElement && cur.shadowRoot.activeElement !== cur) {
    cur = cur.shadowRoot.activeElement
  }
  return cur
}

/** True when a keyboard event targets or originates inside an editable field (including Shadow DOM). */
function isEditableTarget(e: KeyboardEvent, doc: Document, includeSelect: boolean): boolean {
  const selector = includeSelect
    ? 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
    : 'input, textarea, [contenteditable]:not([contenteditable="false"])'
  const matchesNode = (node: unknown): boolean => {
    if (!node || typeof node !== "object" || (node as Node).nodeType !== 1) return false
    const el = node as HTMLElement
    if (el.isContentEditable) return true
    const ce = el.getAttribute?.("contenteditable")
    if (ce !== null && ce !== undefined) return ce.toLowerCase() !== "false"
    const tag = el.localName
    if (tag === "input" || tag === "textarea" || (includeSelect && tag === "select")) return true
    return typeof el.closest === "function" && el.closest(selector) !== null
  }
  if (typeof e.composedPath === "function") {
    for (const node of e.composedPath()) {
      if (matchesNode(node)) return true
    }
  }
  if (matchesNode(e.target)) return true
  if (matchesNode(deepActiveElement(doc))) return true
  return false
}

/** Toggles a switchgroup well's open/closed body to match its header switch. */
function toggleSwitchWell(sw: HTMLElement, on: boolean): void {
  const well = sw.closest<HTMLElement>(".floatprompt-well[data-switchwell]")
  if (!well) return
  well.toggleAttribute("data-off", !on)
  const body = well.querySelector<HTMLElement>(":scope > .floatprompt-wellbody")
  if (body) body.hidden = !on
}

/** Wires built-in inline Settings drawer and controls (Snapping, Grips, Grid). */
export function bindSettings(opts: BindSettingsOptions): SettingsBinding {
  const { root, surface, settingsSurface, inlineDrawer, win, increments, incrementsRow, targeting, grid, listen, cleanups, restamp } = opts
  const doc = root.ownerDocument
  const scope = settingsSurface ?? surface
  const inlineBody = inlineDrawer?.querySelector<HTMLElement>(".floatprompt-settings-body") ?? null
  let dead = false
  cleanups.push(() => {
    dead = true
  })

  // 0. Pinned inline Settings bottom drawer toggle, close button, and Escape.
  const settingsToggle = surface.querySelector<HTMLElementTagNameMap["floatprompt-toggle"]>('floatprompt-toggle[data-foot="settings"]')
  const inlineCloseBtn = inlineDrawer?.querySelector<HTMLElement>("[data-close-settings-box]") ?? inlineDrawer?.querySelector<HTMLElement>("[data-close-settings]") ?? null
  let settingsOpen = opts.settingsInlineOpen
  let syncingToggle = false

  const syncTogglePressed = (pressed: boolean) => {
    if (!settingsToggle || syncingToggle || settingsToggle.api?.isPressed?.() === pressed) return
    syncingToggle = true
    try {
      settingsToggle.api?.setPressed?.(pressed)
    } finally {
      syncingToggle = false
    }
  }

  const resetGripsClosed = () => {
    const grips = [...(inlineBody?.querySelectorAll<HTMLElement>("floatprompt-collapsible.floatprompt-well") ?? [])].find((el) => {
      const name = el.querySelector(":scope > .floatprompt-headrow .floatprompt-headname")?.textContent?.trim()
      return name === "Target grips" || name === "Grips"
    }) as (HTMLElement & { api?: { isOpen?: () => boolean; setOpen?: (open: boolean) => void } }) | undefined
    if (grips?.api?.isOpen?.()) grips.api.setOpen?.(false)
  }

  const setOpen = (open: boolean) => {
    if (!inlineDrawer) return
    settingsOpen = open
    if (open) resetGripsClosed()
    inlineDrawer.hidden = !open
    keepSettingsInlineOpen(win, open)
    syncTogglePressed(open)
    restamp()
  }

  if (inlineDrawer && settingsToggle) {
    listen(settingsToggle, "pressedchange", (e) => {
      if (syncingToggle) return
      setOpen(detailOf(e).value === true)
    })
  }
  if (inlineCloseBtn) {
    listen(inlineCloseBtn, inlineCloseBtn.localName === "floatprompt-button" ? "action" : "click", () => {
      setOpen(false)
      settingsToggle?.querySelector<HTMLElement>("button")?.focus()
    })
  }
  if (inlineDrawer) {
    listen(
      win ?? doc,
      "keydown",
      (e) => {
        if (!root.isConnected || !settingsOpen || root.hasAttribute("data-collapsed")) return
        const k = e as KeyboardEvent
        if (k.isComposing || k.key !== "Escape") return
        if (isEditableTarget(k, doc, false)) return
        k.preventDefault()
        k.stopImmediatePropagation()
        setOpen(false)
      },
      true,
    )
  }

  // 1. Snapping (switch well: Step slider + Global/Element scope tabs), synced with picked Units row.
  type SwitchEl = HTMLElementTagNameMap["floatprompt-switch"]
  type SliderEl = HTMLElementTagNameMap["floatprompt-slider"]
  const snapSwitch = scope.querySelector<SwitchEl>(`floatprompt-switch[data-id="${SETTINGS_IDS.snap}"]`)
  const snapStep = scope.querySelector<SliderEl>(`floatprompt-slider[data-id="${SETTINGS_IDS.snapStep}"]`)
  const snapScope = scope.querySelector<HTMLElement>(`[data-id="${SETTINGS_IDS.snapScope}"]`)
  let syncingInc = false

  const syncPickedIncrementsRow = () => {
    if (!incrementsRow || syncingInc) return
    syncingInc = true
    try {
      const lock = incrementsRow.querySelector<HTMLElementTagNameMap["floatprompt-toggle"]>(`floatprompt-toggle[data-id="${INCREMENTS_IDS.lock}"]`)
      const step = incrementsRow.querySelector<SliderEl>(`floatprompt-slider[data-id="${INCREMENTS_IDS.step}"]`)
      incrementsRow.toggleAttribute("data-unlocked", !increments.lock)
      if (lock?.api?.isPressed?.() !== increments.lock) lock?.api?.setPressed?.(increments.lock)
      if (step && Number(step.api?.getValue?.()) !== increments.step) step.api?.setValue?.(increments.step)
    } finally {
      syncingInc = false
    }
  }

  const syncIncrements = () => {
    if (syncingInc) return
    syncingInc = true
    try {
      if (snapSwitch) {
        if (snapSwitch.api?.getChecked?.() !== increments.lock) snapSwitch.api?.setChecked?.(increments.lock)
        toggleSwitchWell(snapSwitch, increments.lock)
      }
      if (snapStep && Number(snapStep.api?.getValue?.()) !== increments.step) snapStep.api?.setValue?.(increments.step)
    } finally {
      syncingInc = false
    }
  }

  if (snapSwitch) {
    listen(snapSwitch, "checkedchange", (e) => {
      const on = detailOf(e).value === true
      toggleSwitchWell(snapSwitch, on)
      if (syncingInc) return
      increments.lock = on
      keepIncrements(win, increments)
      syncPickedIncrementsRow()
      restamp()
    })
  }
  if (snapStep) {
    ;(snapStep as unknown as { format: unknown }).format = { useGrouping: false, maximumFractionDigits: 0 }
    listen(snapStep, "valuechange", (e) => {
      if (syncingInc) return
      const d = detailOf(e)
      const value = Number(d.value)
      if ((d as { event?: unknown }).event instanceof Event && PREVIEW_REASONS.has(String(d.reason ?? ""))) {
        const stop = nearestStop(value)
        if (stop !== value) {
          queueMicrotask(() => {
            if (dead || !snapStep.isConnected || !snapStep.api) return
            if (Number(snapStep.api.getValue()) === value) snapStep.api.setValue(stop, { reason: "drag" })
          })
          return
        }
      }
      const n = stepOf(value)
      if (n === undefined || n === increments.step) return
      increments.step = n
      increments.lock = n > 1
      keepIncrements(win, increments)
      syncPickedIncrementsRow()
    })
    listen(
      snapStep,
      "keydown",
      (e) => {
        const k = e as KeyboardEvent
        if (k.altKey || k.metaKey || k.ctrlKey || k.shiftKey) return
        const up = k.key === "ArrowUp" || k.key === "ArrowRight"
        if (!up && k.key !== "ArrowDown" && k.key !== "ArrowLeft") return
        k.preventDefault()
        k.stopPropagation()
        if (!snapStep.api) return
        snapStep.api.setValue(nextStop(Number(snapStep.api.getValue()), up ? 1 : -1), { reason: "keyboard" as never })
      },
      true,
    )
  }
  if (snapScope) {
    listen(snapScope, "valuechange", (e) => {
      const next = String(detailOf(e).value ?? "")
      if (next !== "element" && next !== "global") return
      increments.scope = next
      keepIncrements(win, increments)
      if (incrementsRow) {
        incrementsRow.hidden = next !== "element"
        restamp()
      }
    })
  }

  // 2. Targeting (Grips collapsible well -> Padding, Margin; Element tag; Outline).
  const applyTargetingOverlays = () => {
    const boxes = doc.querySelectorAll<HTMLElement>(
      `[data-floatprompt="${PICK_OUTLINE}"], [data-floatprompt="${PICK_SELECTION}"], [data-floatprompt="${GRIPS_OUTLINE}"]`,
    )
    for (const box of boxes) {
      const siblingOnly = box.hasAttribute("data-sibling")
      applyOverlayTargeting(box, targeting, siblingOnly)
    }
    opts.onTargetingChange?.()
  }

  for (const well of scope.querySelectorAll<HTMLElement>("floatprompt-collapsible.floatprompt-well")) {
    listen(well, "openchange", restamp)
    listen(well, "openchangecomplete", restamp)
  }

  const wireTargetingSwitch = (id: string, key: keyof TargetingSettings) => {
    const sw = scope.querySelector<SwitchEl>(`floatprompt-switch[data-id="${id}"]`)
    if (!sw) return
    listen(sw, "checkedchange", (e) => {
      const on = detailOf(e).value === true
      targeting[key] = on
      if (key === "padding" || key === "margin") targeting.grips = targeting.padding || targeting.margin
      keepTargeting(win, targeting)
      applyTargetingOverlays()
    })
  }
  wireTargetingSwitch(SETTINGS_IDS.padding, "padding")
  wireTargetingSwitch(SETTINGS_IDS.margin, "margin")
  wireTargetingSwitch(SETTINGS_IDS.tag, "tag")
  wireTargetingSwitch(SETTINGS_IDS.outline, "outline")

  // 3. Layout guide overlay (top-level Grid section: Grid / Columns / Rows + Color + independent CSS grids).
  type SelectEl = HTMLElementTagNameMap["floatprompt-select"]
  const findGridEl = <T extends Element>(id: string): T | null =>
    surface.querySelector<T>(`[data-id="${id}"]`) ?? scope.querySelector<T>(`[data-id="${id}"]`)

  const gridPageSwitch = findGridEl<SwitchEl>(SETTINGS_IDS.gridPage)
  const gridEye = findGridEl<HTMLElementTagNameMap["floatprompt-toggle"]>(SETTINGS_IDS.gridEye)
  const gridType = findGridEl<HTMLElement>(SETTINGS_IDS.gridType)
  const gridColor = findGridEl<HTMLElement>(SETTINGS_IDS.gridColor)
  const gridCustomColor = findGridEl<HTMLElement>(SETTINGS_IDS.gridCustomColor)
  const gridSize = findGridEl<SliderEl>(SETTINGS_IDS.gridSize)
  const gridCount = findGridEl<SliderEl>(SETTINGS_IDS.gridCount)
  const gridAlignCol = findGridEl<SelectEl>(SETTINGS_IDS.gridAlignCol)
  const gridAlignRow = findGridEl<SelectEl>(SETTINGS_IDS.gridAlignRow)
  const gridTrackSize = findGridEl<SliderEl>(SETTINGS_IDS.gridTrackSize)
  const gridMargin = findGridEl<SliderEl>(SETTINGS_IDS.gridMargin)
  const gridGutter = findGridEl<SliderEl>(SETTINGS_IDS.gridGutter)

  const rowOf = (el: Element | null) => el?.closest<HTMLElement>(".floatprompt-row") ?? null
  const gridSizeRow = rowOf(gridSize)
  const gridCountRow = rowOf(gridCount)
  const gridAlignColRow = rowOf(gridAlignCol)
  const gridAlignRowRow = rowOf(gridAlignRow)
  const gridTrackSizeRow = rowOf(gridTrackSize)
  const gridMarginRow = rowOf(gridMargin)
  const gridGutterRow = rowOf(gridGutter)
  const gridCustomSwatch = gridColor?.querySelector<HTMLElement>('[data-grid-swatch="custom"]') ?? null
  const gridColorPopover = gridCustomColor?.closest<HTMLElement>("floatprompt-popover") ?? null

  const setRowLabel = (row: HTMLElement | null, words: string) => {
    const label = row?.querySelector<HTMLElement>(".floatprompt-labeltext")
    if (label && label.textContent !== words) label.textContent = words
  }

  const syncGridRows = () => {
    const isGrid = grid.type === "grid"
    const isCols = grid.type === "columns"
    const isRows = grid.type === "rows"
    const isBands = isCols || isRows
    if (gridSizeRow) gridSizeRow.hidden = !isGrid
    if (gridCountRow) gridCountRow.hidden = !isBands
    if (gridAlignColRow) gridAlignColRow.hidden = !isCols
    if (gridAlignRowRow) gridAlignRowRow.hidden = !isRows
    if (gridTrackSizeRow) gridTrackSizeRow.hidden = !isBands || grid.align === "stretch"
    if (gridMarginRow) gridMarginRow.hidden = !isBands || grid.align === "center"
    if (gridGutterRow) gridGutterRow.hidden = !isBands
    if (gridCustomSwatch && grid.color === "custom") gridCustomSwatch.hidden = false
    setRowLabel(gridTrackSizeRow, isRows ? "Height" : "Width")
    setRowLabel(gridMarginRow, grid.align === "stretch" ? "Margin" : "Offset")
  }
  syncGridRows()

  let pageMode = false
  let cachedDetectedGrid: Partial<GridSettings> | undefined = opts.gridDeferred ? undefined : (opts.initialDetectedGrid ?? detectPageGrid(doc))
  let hasDetectedGrid = !opts.gridDeferred
  const refreshDetectedGrid = () => {
    cachedDetectedGrid = detectPageGrid(doc)
    hasDetectedGrid = true
    return cachedDetectedGrid
  }
  const getCachedDetectedGrid = () => (hasDetectedGrid ? cachedDetectedGrid : refreshDetectedGrid())
  let resyncPageGrid: (() => void) | undefined
  let syncGuidesControls: (() => void) | undefined
  const gridOverlay =
    gridType || gridPageSwitch || grid.on || grid.pageGrids
      ? startGrid(doc, {
          ...(opts.before ? { before: opts.before } : {}),
          theme: () => (root.dataset.theme === "light" ? "light" : "dark"),
          settings: () => grid,
          onAreaChange: () => resyncPageGrid?.(),
          onGuidesChange: (guides) => {
            const added = guides.length > grid.guides.length
            grid.guides = guides
            if (guides.length === 0 || (added && grid.guidesHidden)) grid.guidesHidden = false
            keepGrid(win, grid)
            syncGuidesControls?.()
          },
        })
      : undefined
  if (gridOverlay) cleanups.push(() => gridOverlay.destroy())

  const setGridOn = (on: boolean) => {
    const turningOn = on && !grid.on
    grid.on = on
    if (!on && grid.pageGrids) {
      grid.pageGrids = false
      if (gridPageSwitch?.isConnected && gridPageSwitch.api?.getChecked?.() === true) gridPageSwitch.api.setChecked(false)
    }
    if (turningOn && gridMatchSwitch) {
      const detected = refreshDetectedGrid()
      if (gridMatchRow) gridMatchRow.hidden = !detected
      if (detected) {
        if (!matchesPageGrid(grid, detected)) customGrid = gridLayoutOf(grid)
        pageMode = true
        applyGridLayout(detected, false)
        syncingMatch = true
        try {
          if (gridMatchSwitch.api?.getChecked?.() !== true) gridMatchSwitch.api?.setChecked?.(true)
        } finally {
          syncingMatch = false
        }
        opts.onGridChange?.(grid.on || grid.pageGrids)
        return
      }
    }
    if (on && pageMode) resyncPageGrid?.()
    keepGrid(win, grid)
    gridOverlay?.refresh()
    opts.onGridChange?.(grid.on || grid.pageGrids)
  }
  if (gridPageSwitch) {
    listen(gridPageSwitch, "checkedchange", (e) => {
      const on = detailOf(e).value === true
      grid.pageGrids = on
      keepGrid(win, grid)
      gridOverlay?.refresh()
      opts.onGridChange?.(grid.on || grid.pageGrids)
    })
  }
  if (gridType) {
    listen(gridType, "valuechange", (e) => {
      const next = String(detailOf(e).value ?? "")
      if (next !== "grid" && next !== "columns" && next !== "rows") return
      grid.type = next
      syncGridRows()
      syncMatchSwitch()
      keepGrid(win, grid)
      gridOverlay?.refresh()
      restamp()
    })
  }
  if (gridColor) {
    listen(gridColor, "valuechange", (e) => {
      const next = String(detailOf(e).value ?? "")
      if (next !== "pink" && next !== "blue" && next !== "custom") return
      grid.color = next as GridColorMode
      syncGridRows()
      keepGrid(win, grid)
      gridOverlay?.refresh()
      restamp()
    })
  }
  if (gridCustomColor) {
    const cp = bindColorPicker({ el: gridCustomColor, listen, onDestroy: (fn) => cleanups.push(fn) })
    const showCustom = (value: string) => {
      cp.sync(value)
      if (!gridCustomSwatch) return
      gridCustomSwatch.style.setProperty("--fp-live-swatch", value)
      const edge = swatchEdge(value)
      if (edge) gridCustomSwatch.setAttribute("data-swatch-edge", edge)
      else gridCustomSwatch.removeAttribute("data-swatch-edge")
    }
    const activateCustom = () => {
      if (gridCustomSwatch) gridCustomSwatch.hidden = false
      if (grid.color !== "custom") {
        grid.color = "custom"
        ;(gridColor as (HTMLElement & { api?: { setValue?: (v: string) => void } }) | null)?.api?.setValue?.("custom")
        keepGrid(win, grid)
        gridOverlay?.refresh()
      }
    }
    showCustom(grid.customColor)
    if (gridColorPopover) {
      listen(gridColorPopover, "openchange", (e) => {
        if (detailOf(e).value === true) activateCustom()
      })
    }
    listen(gridCustomColor, "valuechange", (e) => {
      const next = String(detailOf(e).value ?? "").trim().toUpperCase()
      if (!/^#[0-9A-F]{6}([0-9A-F]{2})?$/.test(next)) return
      showCustom(next)
      grid.customColor = next
      activateCustom()
      keepGrid(win, grid)
      gridOverlay?.refresh()
    })
  }

  let syncingAlign = false
  const wireAlign = (el: SelectEl | null, peer: SelectEl | null) => {
    if (!el) return
    listen(el, "valuechange", (e) => {
      if (syncingAlign) return
      const next = String(detailOf(e).value ?? "")
      if (next !== "stretch" && next !== "center" && next !== "start" && next !== "end") return
      grid.align = next as GridAlign
      if (peer) {
        syncingAlign = true
        try {
          peer.api?.setValue?.(next)
        } finally {
          syncingAlign = false
        }
      }
      syncGridRows()
      syncMatchSwitch()
      keepGrid(win, grid)
      gridOverlay?.refresh()
      restamp()
    })
  }
  wireAlign(gridAlignCol, gridAlignRow)
  wireAlign(gridAlignRow, gridAlignCol)

  const wireGridSlider = (
    el: SliderEl | null,
    parse: (v: unknown) => number | undefined,
    key: "size" | "count" | "trackSize" | "margin" | "gutter",
  ) => {
    if (!el) return
    ;(el as unknown as { format: unknown }).format = { useGrouping: false, maximumFractionDigits: 0 }
    listen(el, "valuechange", (e) => {
      const d = detailOf(e)
      const n = parse(d.value)
      if (n === undefined || n === grid[key]) return
      grid[key] = n
      syncMatchSwitch()
      const reason = String(d.reason ?? "")
      if (!PREVIEW_REASONS.has(reason)) keepGrid(win, grid)
      gridOverlay?.refresh({ bandsOnly: true })
    })
    listen(el, "valuecommit", (e) => {
      const n = parse(detailOf(e).value)
      if (n !== undefined && n !== grid[key]) {
        grid[key] = n
        syncMatchSwitch()
        gridOverlay?.refresh({ bandsOnly: true })
      }
      keepGrid(win, grid)
    })
  }
  wireGridSlider(gridSize, gridSizeOf, "size")
  wireGridSlider(gridCount, gridCountOf, "count")
  wireGridSlider(gridTrackSize, gridTrackSizeOf, "trackSize")
  wireGridSlider(gridMargin, gridMarginOf, "margin")
  wireGridSlider(gridGutter, gridGutterOf, "gutter")

  type GridLayout = Pick<GridSettings, "type" | "size" | "count" | "align" | "trackSize" | "margin" | "gutter">
  const gridLayoutOf = (g: GridSettings): GridLayout => ({
    type: g.type,
    size: g.size,
    count: g.count,
    align: g.align,
    trackSize: g.trackSize,
    margin: g.margin,
    gutter: g.gutter,
  })
  const gridMatchSwitch = surface.querySelector<SwitchEl>(`floatprompt-switch[data-id="${SETTINGS_IDS.gridMatch}"]`)
  const gridMatchRow = rowOf(gridMatchSwitch)
  let syncingMatch = false
  const initialDetected = cachedDetectedGrid
  if (opts.gridDeferred && gridMatchRow) gridMatchRow.hidden = true
  pageMode = Boolean(gridMatchSwitch && initialDetected && matchesPageGrid(grid, initialDetected))
  let customGrid: GridLayout = pageMode ? gridLayoutOf(GRID_DEFAULTS) : gridLayoutOf(grid)
  const syncPageGrid = () => {
    if (!gridMatchSwitch) return
    const detected = refreshDetectedGrid()
    if (gridMatchRow) gridMatchRow.hidden = !detected
    if (detected && !hasKeptGrid(win)) {
      pageMode = true
      applyGridLayout(detected, false)
      syncingMatch = true
      try {
        if (gridMatchSwitch.api?.getChecked?.() !== true) gridMatchSwitch.api?.setChecked?.(true)
      } finally {
        syncingMatch = false
      }
      return
    }
    const matched = Boolean(detected && matchesPageGrid(grid, detected))
    pageMode = matched
    if (!matched) customGrid = gridLayoutOf(grid)
    if (gridMatchSwitch.api?.getChecked?.() !== matched) {
      syncingMatch = true
      try {
        gridMatchSwitch.api?.setChecked?.(matched)
      } finally {
        syncingMatch = false
      }
    }
    restamp()
  }
  function syncMatchSwitch() {
    if (syncingMatch || !gridMatchSwitch) return
    const matched = matchesPageGrid(grid, getCachedDetectedGrid())
    pageMode = matched
    if (!matched) customGrid = gridLayoutOf(grid)
    if (gridMatchSwitch.api?.getChecked?.() !== matched) {
      syncingMatch = true
      try {
        gridMatchSwitch.api?.setChecked?.(matched)
      } finally {
        syncingMatch = false
      }
    }
  }
  const applyGridLayout = (next: Partial<GridSettings>, turnOn: boolean) => {
    syncingMatch = true
    try {
      Object.assign(grid, next, turnOn ? { on: true } : {})
      const setSlider = (el: SliderEl | null, value: number) => {
        if (!el) return
        const curMax = Number(el.getAttribute("max") ?? 0)
        if (value > curMax) el.setAttribute("max", String(value))
        el.api?.setValue?.(value)
      }
      ;(gridType as (HTMLElement & { api?: { setValue?: (v: string) => void } }) | null)?.api?.setValue?.(grid.type)
      syncingAlign = true
      try {
        gridAlignCol?.api?.setValue?.(grid.align)
        gridAlignRow?.api?.setValue?.(grid.align)
      } finally {
        syncingAlign = false
      }
      setSlider(gridSize, grid.size)
      setSlider(gridCount, grid.count)
      setSlider(gridTrackSize, grid.trackSize)
      setSlider(gridMargin, grid.margin)
      setSlider(gridGutter, grid.gutter)
      syncGridRows()
      keepGrid(win, grid)
      gridOverlay?.refresh()
      if (turnOn) opts.onGridChange?.(grid.on || grid.pageGrids)
      restamp()
    } finally {
      syncingMatch = false
    }
  }
  resyncPageGrid = () => {
    if (!pageMode || syncingMatch) return
    const detected = refreshDetectedGrid()
    if (!detected || matchesPageGrid(grid, detected)) return
    applyGridLayout(detected, false)
  }
  if (gridMatchSwitch) {
    listen(gridMatchSwitch, "checkedchange", (e) => {
      if (syncingMatch) return
      const on = detailOf(e).value === true
      if (on) {
        const detected = refreshDetectedGrid()
        // A breakpoint may have removed the layout since this row was drawn.
        if (!detected) {
          // Let the switch finish committing the click before resetting its checked state.
          queueMicrotask(() => {
            if (!dead && root.isConnected) syncPageGrid()
          })
          return
        }
        if (!matchesPageGrid(grid, detected)) customGrid = gridLayoutOf(grid)
        pageMode = true
        applyGridLayout(detected, true)
        // An explicit request to see the page grid also reveals a hidden overlay.
        if (grid.gridHidden) gridEye?.api?.setPressed?.(false)
      } else {
        pageMode = false
        applyGridLayout(customGrid, false)
      }
    })
  }

  if (gridEye) {
    const eyeBtn = gridEye.querySelector<HTMLButtonElement>("button")
    const eyeTip = gridEye.closest("floatprompt-tooltip")?.querySelector<HTMLElement>(".floatprompt-tip")
    listen(gridEye, "click", (e) => e.stopPropagation())
    listen(gridEye, "pressedchange", (e) => {
      const hidden = detailOf(e).value === true
      grid.gridHidden = hidden
      const words = hidden ? "Show grid" : "Hide grid"
      eyeBtn?.setAttribute("aria-label", words)
      if (eyeTip) eyeTip.textContent = words
      keepGrid(win, grid)
      gridOverlay?.refresh()
    })
  }

  const gridRulersSwitch = findGridEl<SwitchEl>(SETTINGS_IDS.gridRulers)
  const gridGuidesEye = findGridEl<HTMLElementTagNameMap["floatprompt-toggle"]>(SETTINGS_IDS.gridGuidesEye)
  const gridGuidesReset = findGridEl<HTMLElementTagNameMap["floatprompt-button"]>(SETTINGS_IDS.gridGuidesReset)
  const gridGuidesEyeWrap = surface.querySelector<HTMLElement>("[data-grid-guides-eye-wrap]")
  const gridGuidesResetWrap = surface.querySelector<HTMLElement>("[data-grid-guides-reset-wrap]")
  let syncingGuidesEye = false
  const paintGuidesEye = () => {
    const hasGuides = grid.guides.length > 0
    if (gridGuidesEyeWrap) gridGuidesEyeWrap.hidden = !hasGuides
    if (gridGuidesResetWrap) gridGuidesResetWrap.hidden = !hasGuides
    if (!gridGuidesEye) return
    const words = grid.guidesHidden ? "Show guides" : "Hide guides"
    gridGuidesEye.querySelector<HTMLButtonElement>("button")?.setAttribute("aria-label", words)
    const tip = gridGuidesEye.closest("floatprompt-tooltip")?.querySelector<HTMLElement>(".floatprompt-tip")
    if (tip) tip.textContent = words
    if (gridGuidesEye.api?.isPressed?.() !== grid.guidesHidden) {
      syncingGuidesEye = true
      try {
        gridGuidesEye.api?.setPressed?.(grid.guidesHidden)
      } finally {
        syncingGuidesEye = false
      }
    }
  }
  syncGuidesControls = paintGuidesEye
  paintGuidesEye()
  if (gridGuidesEye) {
    listen(gridGuidesEye, "click", (e) => e.stopPropagation())
    listen(gridGuidesEye, "pressedchange", (e) => {
      if (syncingGuidesEye) return
      grid.guidesHidden = detailOf(e).value === true
      paintGuidesEye()
      keepGrid(win, grid)
      gridOverlay?.refresh()
    })
  }
  if (gridGuidesReset) {
    listen(gridGuidesReset, "action", (e) => {
      e.stopPropagation()
      grid.guides = []
      grid.guidesHidden = false
      paintGuidesEye()
      keepGrid(win, grid)
      gridOverlay?.refresh()
    })
  }
  if (gridRulersSwitch) {
    listen(gridRulersSwitch, "checkedchange", (e) => {
      const on = detailOf(e).value === true
      grid.rulers = on
      if (on && !grid.on) grid.on = true
      keepGrid(win, grid)
      gridOverlay?.refresh()
      opts.onGridChange?.(grid.on || grid.pageGrids)
    })
  }

  const gridXraySwitch = findGridEl<SwitchEl>(SETTINGS_IDS.gridXray)
  let syncingXray = false
  const setXrayOn = (on: boolean, fromSwitch = false) => {
    grid.xray = on
    if (on && !grid.on) grid.on = true
    if (!fromSwitch && gridXraySwitch && gridXraySwitch.api?.getChecked?.() !== on) {
      syncingXray = true
      try {
        gridXraySwitch.api?.setChecked?.(on)
      } finally {
        syncingXray = false
      }
    }
    keepGrid(win, grid)
    gridOverlay?.refresh()
    opts.onGridChange?.(grid.on || grid.pageGrids)
  }
  if (gridXraySwitch) {
    listen(gridXraySwitch, "checkedchange", (e) => {
      if (syncingXray) return
      setXrayOn(detailOf(e).value === true, true)
    })
  }
  if (gridOverlay) {
    // Shift+O toggles X-Ray wireframe mode.
    listen(doc, "keydown", (e) => {
      const k = e as KeyboardEvent
      if (k.isComposing || !root.isConnected || root.hasAttribute("data-collapsed") || opts.isGridToolOn?.() === false) return
      if (!k.shiftKey || k.metaKey || k.ctrlKey || k.altKey || k.key.toLowerCase() !== "o") return
      if (isEditableTarget(k, doc, true)) return
      k.preventDefault()
      const xrayActive = grid.xray && (grid.on || grid.pageGrids)
      setXrayOn(!xrayActive)
    })
  }

  if (inlineDrawer) {
    inlineDrawer.hidden = !settingsOpen
    syncTogglePressed(settingsOpen)
    restamp()
  }

  return {
    syncIncrements,
    setOpen,
    setGridOn,
    setXrayOn: (on: boolean) => setXrayOn(on, false),
    isGridOverlayOn: () => Boolean((grid.on && !grid.xray) || grid.pageGrids),
    isXrayOn: () => Boolean(grid.xray && (grid.on || grid.pageGrids)),
    syncPageGrid,
  }
}
