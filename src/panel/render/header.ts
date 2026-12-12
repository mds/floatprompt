// The header and the foot: the panel's first and last bands.

import type { Declaration, Foot, GroupControl, PlaybackControl, SelectControl, SliderControl, SwitchControl, SwitchGroupControl, TabsControl } from "../types.ts"
import { iconActionMarkup, swatchEdge } from "../primitives/index.ts"
import { attr, esc, flag } from "./html.ts"
import { COMMENT, CLOSE_ICON, EDIT, EYE_CLOSED, EYE_OPEN, GRID_ICON, NORTHEAST, PLUS, RESET_ICON, SECTION_RESET_ICON, SLIDERS, SPACING } from "./icons.ts"
import { colorPickerMarkup } from "./color-picker.ts"
import { control, groupMarkup, slider, type Place } from "./controls.ts"
import { INCREMENT_DEFAULTS, INCREMENT_RANGE, type IncrementSettings } from "../increments.ts"
import {
  GRID_COUNT_RANGE,
  GRID_DEFAULTS,
  GRID_GUTTER_RANGE,
  GRID_MARGIN_RANGE,
  GRID_RANGE,
  GRID_TRACK_RANGE,
  PANEL_SIZE_DEFAULT,
  type GridSettings,
  type PanelSize,
  type SettingsPosition,
  type TargetingSettings,
} from "../settings.ts"

/**
 * FloatPrompt's states. Connected and Recording mean FloatPrompt answered; Hidden (the app's helper is up) shows the ghost
 * alone; anything else shows Get the app.
 */
export type Status = NonNullable<Declaration["status"]>

export const answered = (status: Status): boolean => status === "connected" || status === "recording"

/** FloatPrompt's state in words, for the ghost's name. The header shows no status pill. */
export const STATUS_WORDS: Record<"connected" | "recording", string> = { connected: "Connected", recording: "Recording" }

export const GET_THE_APP = {
  href: "https://floatprompt.com/download?utm_source=panel",
  settingsHref: "https://floatprompt.com/download?utm_source=panel",
  label: "Get the Mac app",
  name: "Get the Mac app",
  hide: "Hide Get the Mac app",
  show: "Show Get the Mac app",
}

/**
 * The launcher's trigger: the ghost open/close toggle inside the chip it collapses into. It sits outside the panel's
 * content because closed content is hidden and a trigger inside it could not reopen it. UI SDK's trigger manages
 * aria-expanded. The spot is filled
 * by FloatPrompt's real ghost (ghost-live.js, src/render/ghost.ts), never drawn here. The ghost's data-move-handle is what
 * floatprompt-move drags.
 */
export const chipMarkup = (): string =>
  `<floatprompt-popover-trigger class="floatprompt-chip" data-move-box><button type="button" class="floatprompt-ghost" data-move-handle aria-label="FloatPrompt"><span class="floatprompt-ghostmark" data-ghost-live></span></button></floatprompt-popover-trigger>`

/** The header's modes. Target picks an element; Spacing shows the grips; Comment drops review pins. */
export const MODES = { target: "Target", spacing: "Spacing grips", comment: "Comment" }

/**
 * The header row: the ghost's place (the ghost itself is the launcher's trigger, drawn over it), Get the app while
 * FloatPrompt doesn't answer, then the mode at the right end: Edit for a panel that picks, or Spacing grips for a
 * panel with only the grips. Connection state is reflected by the ghost itself (still at rest, animated while
 * recording), without a separate status pill or dot.
 */
export function headerMarkup(modes: {
  grid?: boolean
  gridOn?: boolean
  gridToolHidden?: boolean
  commentsToolHidden?: boolean
  target: boolean
  spacing: boolean
  spacingOn?: boolean
}): string {
  const ghost = `<span class="floatprompt-ghostspot" aria-hidden="true"></span>`
  // Each mode is a UI SDK toggle: hover brightens the icon without a fill; active applies the fill tint behind it.
  const mode = (name: keyof typeof MODES, icon: string, on = false, hidden = false) =>
    iconActionMarkup({
      toggle: true,
      pressed: on,
      icon,
      label: MODES[name],
      boxClass: "floatprompt-modebox",
      boxAttrs: attr("data-mode", name),
      buttonClass: "floatprompt-mode",
      tipAttrs: hidden ? " data-tool-hidden hidden" : "",
    })
  const gridBtn = modes.grid
    ? iconActionMarkup({
        toggle: true,
        pressed: modes.gridOn,
        icon: GRID_ICON,
        label: "Grid",
        boxClass: "floatprompt-modebox",
        boxAttrs: ' data-foot="grid"',
        buttonClass: "floatprompt-mode",
        tipAttrs: modes.gridToolHidden ? " data-tool-hidden hidden" : "",
      })
    : ""
  // Header right modes (left to right): Grid, Comment, Target, with Target at the far right.
  const icons = `${gridBtn}${mode("comment", COMMENT, false, modes.commentsToolHidden === true)}${modes.target ? mode("target", EDIT) : ""}${modes.spacing ? mode("spacing", SPACING, modes.spacingOn) : ""}`
  // The entire header row drags the panel while keeping its mode buttons clickable.
  return `<section class="floatprompt-band" data-kind="header"><div class="floatprompt-header" data-tone="closed" data-move-handle>${ghost}<span class="floatprompt-status"></span>${icons ? `<span class="floatprompt-modes">${icons}</span>` : ""}</div></section>`
}

/** Increments' parts: its step's slider and its lock. Panel state, never values. */
export const INCREMENTS_IDS = { step: "floatprompt-increments-step", lock: "floatprompt-increments-lock" }
export const INCREMENTS_WORDS = { step: "Increments", lock: "Lock increments" }

/**
 * Per-element Increments row at the top of a picked element (shown when Settings -> Increments -> Scope is Per element):
 * step slider over 1, 2, 4, 8, 12, 16, 20, 24 (1 = free 1px movement, no redundant lock toggle).
 */
export function incrementsMarkup(settings: IncrementSettings, depth: number): string {
  const step: SliderControl = { type: "slider", id: INCREMENTS_IDS.step, label: INCREMENTS_WORDS.step, value: settings.step, min: INCREMENT_RANGE.min, max: Math.max(INCREMENT_RANGE.max, settings.step), step: 1, unit: "px" }
  const row = slider(step, { depth, problem: () => undefined })
  return row.replace(
    '<floatprompt-field class="floatprompt-row"',
    `<floatprompt-field class="floatprompt-row" data-increments${flag("hidden", settings.scope !== "element")}`,
  )
}

/** Placeholder copy shown under the Element heading until an element is picked. */
export const WAIT_WORDS = "Select an element…"
/** Heading shown while Target mode waits for a pick (replaced by the picked element's name). */
export const WAIT_HEADING = "Element"

/**
 * Collapsible placeholder band shown under the header while Target mode is active and nothing is picked yet.
 */
export const waitMarkup = (): string =>
  groupMarkup({ label: WAIT_HEADING, reset: false }, `<span class="floatprompt-waithint" data-tone="open">${WAIT_WORDS}</span>`, false, { depth: 0, noReset: true, problem: () => undefined }, {
    kind: "wait",
    marks: ["data-fold"],
    hidden: true,
  })

/** Label on the footer Copy button. */
export const COPY_WORD = "Copy"

/** The panel's light or dark look: System follows the Mac's, live. */
export type ThemeChoice = "system" | "light" | "dark"
export const THEME_ID = "floatprompt-theme"
/** Appearance's built-in Filter toggle: shows or hides the Filter bar per origin. */
export const FILTER_TOGGLE_ID = "floatprompt-filter-toggle"
/** Settings' built-in Versions toggle: shows or hides the top-level Versions section per origin. */
export const VERSIONS_TOGGLE_ID = "floatprompt-versions-toggle"
/** Settings' built-in Grid toggle: shows or hides the top-level Grid section per origin. */
export const GRID_SECTION_TOGGLE_ID = "floatprompt-grid-section-toggle"
/** Built-in Filter control id when auto-mounted under the header. */
export const AUTO_FILTER_ID = "floatprompt-filter"
/** Control count at which Filter turns on by default (~2x a full scroll window). */
export const FILTER_AUTO_ITEMS = 25

/** Built-in Settings control ids (panel preferences kept per origin, never FloatValues). */
export const SETTINGS_IDS = {
  size: "floatprompt-size",
  position: "floatprompt-settings-position",
  snap: "floatprompt-snap",
  snapStep: "floatprompt-snap-step",
  snapScope: "floatprompt-snap-scope",
  grips: "floatprompt-targeting-grips",
  padding: "floatprompt-targeting-padding",
  margin: "floatprompt-targeting-margin",
  tag: "floatprompt-targeting-tag",
  outline: "floatprompt-targeting-outline",
  grid: "floatprompt-grid",
  gridType: "floatprompt-grid-type",
  gridPage: "floatprompt-grid-page",
  gridColor: "floatprompt-grid-color",
  gridCustomColor: "floatprompt-grid-custom-color",
  gridSize: "floatprompt-grid-size",
  gridCount: "floatprompt-grid-count",
  gridAlignCol: "floatprompt-grid-align-col",
  gridAlignRow: "floatprompt-grid-align-row",
  gridTrackSize: "floatprompt-grid-track-size",
  gridMargin: "floatprompt-grid-margin",
  gridGutter: "floatprompt-grid-gutter",
  gridMatch: "floatprompt-grid-match",
  gridEye: "floatprompt-grid-eye",
  gridRulers: "floatprompt-grid-rulers",
  gridXray: "floatprompt-grid-xray",
  gridGuidesEye: "floatprompt-grid-guides-eye",
  gridGuidesReset: "floatprompt-grid-guides-reset",
  gridTool: "floatprompt-tool-grid",
  commentsTool: "floatprompt-tool-comments",
  motionState: "floatprompt-motion-state",
  motionSpeed: "floatprompt-motion-speed",
  getApp: "floatprompt-get-app-toggle",
  devGetApp: "floatprompt-dev-getapp",
} as const

export interface SettingsMarkupOptions {
  position?: SettingsPosition
  theme: ThemeChoice
  size?: PanelSize
  filterOn?: boolean
  versionsOn?: boolean
  gridOn?: boolean
  gridToolOn?: boolean
  commentsToolOn?: boolean
  hasControls?: boolean
  hasPick?: boolean
  increments?: IncrementSettings
  targeting?: TargetingSettings
  getAppVisible?: boolean
  dev?: boolean
  devGetApp?: boolean
}

/**
 * Settings panel markup:
 * - Position: Flyout (default, beside the panel) or Inline (collapsible group above the foot).
 * - Theme: 3-icon segmented tabs (monitor / sun / moon for System / Light / Dark, matching Sides and Align).
 * - Filter: on/off switch overriding the auto threshold (shown on panels with controls).
 * - Snapping: switch well with Scope tabs (Element / Global) above Step slider (1..24px).
 * - Grips: switch well (when pick: true) with Padding and Margin switches.
 * FloatPrompt's own settings, never FloatValues. Page-level views like Grid live under the Page top heading.
 */
export function appearanceMarkup(choice: ThemeChoice | SettingsMarkupOptions, filterOn?: boolean): string {
  const opts: SettingsMarkupOptions = typeof choice === "string" ? { theme: choice, filterOn } : choice
  const place: Place = { depth: 1, noReset: true, problem: () => undefined }
  const inc = opts.increments ?? INCREMENT_DEFAULTS

  const modeTabs: TabsControl = {
    type: "tabs",
    id: THEME_ID,
    label: "Mode",
    options: [
      { label: "System", value: "system" },
      { label: "Light", value: "light" },
      { label: "Dark", value: "dark" },
    ],
    icons: { system: "monitor", light: "sun", dark: "moon" },
    value: opts.theme,
  }
  const sizeTabs: TabsControl = {
    type: "tabs",
    id: SETTINGS_IDS.size,
    label: "Size",
    options: [
      { label: "Small", value: "11" },
      { label: "Medium", value: "13" },
      { label: "Large", value: "15" },
    ],
    icons: { "11": "size-sm", "13": "size-md", "15": "size-lg" },
    value: String(opts.size ?? PANEL_SIZE_DEFAULT),
  }
  const appearanceWell = control(
    {
      type: "group",
      label: "Appearance",
      open: true,
      controls: [modeTabs, sizeTabs],
    } satisfies GroupControl,
    place,
  )

  const snappingWell =
    opts.hasControls === false
      ? ""
      : control(
          {
            type: "group",
            label: "Increments",
            open: true,
            controls: [
              {
                type: "tabs",
                id: SETTINGS_IDS.snapScope,
                label: "Scope",
                options: [
                  { label: "Per element", value: "element" },
                  { label: "Global", value: "global" },
                ],
                icons: { element: "focus", global: "globe" },
                value: inc.scope ?? "global",
              } satisfies TabsControl,
              {
                type: "slider",
                id: SETTINGS_IDS.snapStep,
                label: "Step",
                value: inc.step,
                min: INCREMENT_RANGE.min,
                max: Math.max(INCREMENT_RANGE.max, inc.step),
                step: 1,
                unit: "px",
              } satisfies SliderControl,
            ],
          } satisfies GroupControl,
          place,
        )

  const headerControls: SwitchControl[] = []
  if (opts.gridToolOn !== undefined) {
    headerControls.push({ type: "switch", id: SETTINGS_IDS.gridTool, label: "Grid", value: opts.gridToolOn })
  }
  if (opts.commentsToolOn !== undefined) {
    headerControls.push({ type: "switch", id: SETTINGS_IDS.commentsTool, label: "Comments", value: opts.commentsToolOn })
  }
  if (opts.filterOn !== undefined) {
    headerControls.push({ type: "switch", id: FILTER_TOGGLE_ID, label: "Filter", value: opts.filterOn })
  }
  if (opts.versionsOn !== undefined) {
    headerControls.push({ type: "switch", id: VERSIONS_TOGGLE_ID, label: "Versions", value: opts.versionsOn })
  }
  const headerWell = headerControls.length
    ? control(
        {
          type: "group",
          label: "Header",
          open: true,
          controls: headerControls,
        } satisfies GroupControl,
        place,
      )
    : ""

  const devWell = !opts.dev
    ? ""
    : control(
        {
          type: "group",
          label: "Dev",
          open: false,
          controls: [
            { type: "switch", id: SETTINGS_IDS.devGetApp, label: "Get the app", value: opts.devGetApp === true } satisfies SwitchControl,
          ],
        } satisfies GroupControl,
        place,
      )

  const head = `<div class="floatprompt-settings-head" data-tone="closed"><span class="floatprompt-settings-title">Settings</span><floatprompt-button data-close-settings-box><button type="button" class="floatprompt-mode floatprompt-settings-close" data-close-settings aria-label="Close settings">${CLOSE_ICON}</button></floatprompt-button></div>`
  const body = `<div class="floatprompt-stack floatprompt-settings-body">${appearanceWell}${snappingWell}${headerWell}${devWell}</div>`
  return `<div class="floatprompt-surface"><section class="floatprompt-band floatprompt-settings-band" data-kind="settings" data-appearance>${head}${body}</section></div>`
}

/**
 * Built-in top-level Grid layout guide section:
 * - Viewport guide (toggled by the Grid icon button) with 3 frameless icon modes:
 *   - Grid (uniform px grid): Size
 *   - Columns (vertical bands): Count, Align (Stretch / Center / Left / Right), Width, Margin/Offset, Gutter
 *   - Rows (horizontal bands): Count, Align (Stretch / Center / Top / Bottom), Height, Margin/Offset, Gutter
 * - Color selector (Pink default, Blue, or Custom color picker) applied across all guides and CSS grids.
 * - Independent `CSS grids` switch highlighting live CSS display:grid containers on the page.
 * Folded by default; removable via declaration `grid: false`.
 */
export function gridSectionMarkup(grid: GridSettings = GRID_DEFAULTS, hasPageGrid = false, hidden = false, matchPageGrid = false): string {
  const place: Place = { depth: 1, noReset: true, problem: () => undefined }
  const typeRow = control(
    {
      type: "tabs",
      id: SETTINGS_IDS.gridType,
      label: "Type",
      options: [
        { label: "Grid", value: "grid" },
        { label: "Columns", value: "columns" },
        { label: "Rows", value: "rows" },
      ],
      icons: { grid: "grid-lines", columns: "cols-lines", rows: "rows-lines" },
      value: grid.type,
    } satisfies TabsControl,
    place,
  )
  const sizeRow = control(
    {
      type: "slider",
      id: SETTINGS_IDS.gridSize,
      label: "Size",
      value: grid.size,
      min: GRID_RANGE.min,
      max: Math.max(GRID_RANGE.max, grid.size),
      step: GRID_RANGE.step,
      unit: "px",
    } satisfies SliderControl,
    place,
  )
  const countRow = control(
    {
      type: "slider",
      id: SETTINGS_IDS.gridCount,
      label: "Count",
      value: grid.count,
      min: GRID_COUNT_RANGE.min,
      max: Math.max(GRID_COUNT_RANGE.max, grid.count),
      step: GRID_COUNT_RANGE.step,
    } satisfies SliderControl,
    place,
  )
  const alignColRow = control(
    {
      type: "select",
      id: SETTINGS_IDS.gridAlignCol,
      label: "Align",
      options: [
        { label: "Stretch", value: "stretch" },
        { label: "Center", value: "center" },
        { label: "Left", value: "start" },
        { label: "Right", value: "end" },
      ],
      value: grid.align,
    } satisfies SelectControl,
    place,
  )
  const alignRowRow = control(
    {
      type: "select",
      id: SETTINGS_IDS.gridAlignRow,
      label: "Align",
      options: [
        { label: "Stretch", value: "stretch" },
        { label: "Center", value: "center" },
        { label: "Top", value: "start" },
        { label: "Bottom", value: "end" },
      ],
      value: grid.align,
    } satisfies SelectControl,
    place,
  )
  const trackSizeRow = control(
    {
      type: "slider",
      id: SETTINGS_IDS.gridTrackSize,
      label: grid.type === "rows" ? "Height" : "Width",
      value: grid.trackSize,
      min: GRID_TRACK_RANGE.min,
      max: Math.max(GRID_TRACK_RANGE.max, grid.trackSize),
      step: GRID_TRACK_RANGE.step,
      unit: "px",
    } satisfies SliderControl,
    place,
  )
  const marginRow = control(
    {
      type: "slider",
      id: SETTINGS_IDS.gridMargin,
      label: grid.align === "stretch" ? "Margin" : "Offset",
      value: grid.margin,
      min: GRID_MARGIN_RANGE.min,
      max: Math.max(GRID_MARGIN_RANGE.max, grid.margin),
      step: GRID_MARGIN_RANGE.step,
      unit: "px",
    } satisfies SliderControl,
    place,
  )
  const gutterRow = control(
    {
      type: "slider",
      id: SETTINGS_IDS.gridGutter,
      label: "Gutter",
      value: grid.gutter,
      min: GRID_GUTTER_RANGE.min,
      max: Math.max(GRID_GUTTER_RANGE.max, grid.gutter),
      step: GRID_GUTTER_RANGE.step,
      unit: "px",
    } satisfies SliderControl,
    place,
  )
  const customShown = grid.color === "custom"
  const customEdge = swatchEdge(grid.customColor)
  const colorRow =
    `<div class="floatprompt-row" data-depth="1" data-tone="open">` +
    `<span class="floatprompt-label"><span class="floatprompt-labeltext">Color</span></span>` +
    `<span class="floatprompt-images">` +
    `<floatprompt-radio-group class="floatprompt-imageset floatprompt-gridcolors"${attr("data-id", SETTINGS_IDS.gridColor)} aria-label="Color"${attr("default-value", grid.color)}>` +
    `<label class="floatprompt-image floatprompt-colorswatch" data-grid-swatch="pink" aria-label="Pink"><floatprompt-radio value="pink"><floatprompt-radio-indicator></floatprompt-radio-indicator></floatprompt-radio></label>` +
    `<label class="floatprompt-image floatprompt-colorswatch" data-grid-swatch="blue" aria-label="Blue"><floatprompt-radio value="blue"><floatprompt-radio-indicator></floatprompt-radio-indicator></floatprompt-radio></label>` +
    `<label class="floatprompt-image floatprompt-colorswatch" data-grid-swatch="custom"${attr("data-swatch", grid.customColor)}${customEdge ? attr("data-swatch-edge", customEdge) : ""} aria-label="Custom"${flag("hidden", !customShown)}><floatprompt-radio value="custom"><floatprompt-radio-indicator></floatprompt-radio-indicator></floatprompt-radio></label>` +
    `</floatprompt-radio-group>` +
    `<floatprompt-popover class="floatprompt-color floatprompt-gridcolorpop">` +
    `<floatprompt-popover-trigger><button type="button" class="floatprompt-plus-button" data-grid-custom-trigger aria-label="Color: custom color">${PLUS}</button></floatprompt-popover-trigger>` +
    `<floatprompt-popover-content class="floatprompt-popup" side="right" align="start">` +
    `<floatprompt-popover-title class="floatprompt-hiddentitle">Grid color</floatprompt-popover-title>` +
    colorPickerMarkup({ id: SETTINGS_IDS.gridCustomColor, name: "Grid color", value: grid.customColor }) +
    `</floatprompt-popover-content>` +
    `</floatprompt-popover>` +
    `</span></div>`
  const matchRow = hasPageGrid
    ? control({ type: "switch", id: SETTINGS_IDS.gridMatch, label: "Page", value: matchPageGrid } satisfies SwitchControl, place)
    : ""
  const guidesEyeWords = grid.guidesHidden ? "Show guides" : "Hide guides"
  const guidesEyeWrap =
    `<span class="floatprompt-eyewrap" data-grid-guides-eye-wrap${flag("hidden", grid.guides.length === 0)}>` +
    iconActionMarkup({
      toggle: true,
      pressed: grid.guidesHidden,
      icon: `${EYE_OPEN}${EYE_CLOSED}`,
      label: guidesEyeWords,
      boxClass: "floatprompt-eyebox",
      boxAttrs: attr("data-id", SETTINGS_IDS.gridGuidesEye),
      buttonClass: "floatprompt-resetbtn floatprompt-eyebtn",
    }) +
    `</span>`
  const guidesResetWrap =
    `<span class="floatprompt-resetwrap" data-grid-guides-reset-wrap${flag("hidden", grid.guides.length === 0)}>` +
    iconActionMarkup({
      icon: SECTION_RESET_ICON,
      label: "Clear guides",
      boxClass: "floatprompt-reset",
      boxAttrs: attr("data-id", SETTINGS_IDS.gridGuidesReset),
    }) +
    `</span>`
  const rulersRowRaw = control({ type: "switch", id: SETTINGS_IDS.gridRulers, label: "Rulers", value: grid.rulers } satisfies SwitchControl, place)
  const rulersRow = rulersRowRaw
    .replace("<floatprompt-switch", `<span class="floatprompt-switchend">${guidesEyeWrap}${guidesResetWrap}<floatprompt-switch`)
    .replace("</floatprompt-switch>", "</floatprompt-switch></span>")
  const xrayRow = control({ type: "switch", id: SETTINGS_IDS.gridXray, label: "X-Ray", value: grid.xray } satisfies SwitchControl, place)
  const eyeWords = grid.gridHidden ? "Show grid" : "Hide grid"
  const eyeWrap =
    `<span class="floatprompt-eyewrap" data-grid-eye-wrap>` +
    iconActionMarkup({
      toggle: true,
      pressed: grid.gridHidden,
      icon: `${EYE_OPEN}${EYE_CLOSED}`,
      label: eyeWords,
      boxClass: "floatprompt-eyebox",
      boxAttrs: attr("data-id", SETTINGS_IDS.gridEye),
      buttonClass: "floatprompt-resetbtn floatprompt-eyebtn",
    }) +
    `</span>`
  const markup = groupMarkup(
    { label: "Grid", open: false, reset: false },
    `${matchRow}${typeRow}${sizeRow}${countRow}${alignColRow}${alignRowRow}${trackSizeRow}${marginRow}${gutterRow}${colorRow}${rulersRow}${xrayRow}`,
    false,
    { depth: 0, noReset: true, problem: () => undefined },
    { marks: ["data-grid-section"], hidden },
  )
  return markup.replace("</floatprompt-collapsible-trigger></div>", `</floatprompt-collapsible-trigger>${eyeWrap}</div>`)
}

/**
 * Built-in top-level Motion section: hidden until FloatPrompt detects CSS
 * @keyframes, WAAPI animations, playing <video>, or active GSAP timelines on the host page. Uses FloatPrompt's native
 * `playback` scrubber row (play/pause toggle + timeline scrubber + time readout) above Speed. Never writes to FloatData.
 */
export function motionSectionMarkup(hidden = true): string {
  const place: Place = { depth: 1, noReset: true, problem: () => undefined }
  const playbackRow = control(
    {
      type: "playback",
      id: SETTINGS_IDS.motionState,
      label: "Time",
      value: 0,
      max: 2,
    } satisfies PlaybackControl,
    place,
  )
  const speedRow = control(
    {
      type: "slider",
      id: SETTINGS_IDS.motionSpeed,
      label: "Speed",
      value: 1,
      min: 0.1,
      max: 2,
      step: 0.1,
      unit: "x",
    } satisfies SliderControl,
    place,
  )
  return groupMarkup(
    { label: "Motion", open: false, reset: false },
    `${playbackRow}${speedRow}`,
    false,
    { depth: 0, noReset: true, problem: () => undefined },
    { marks: ["data-motion-section"], hidden },
  )
}

/** Hint shown in Settings explaining how to hide and show FloatPrompt design tools. */
export const SETTINGS_HIDE_HINT = "Hide or show with ?float=hide and ?float."

/** Pinned inline Settings drawer rendered above the footbar with a top-right x close button. */
export function inlineSettingsShellMarkup(hidden: boolean): string {
  const head = `<div class="floatprompt-settings-head" data-tone="closed"><span class="floatprompt-settings-title">Settings</span><floatprompt-button data-close-settings-box><button type="button" class="floatprompt-mode floatprompt-settings-close" data-close-settings aria-label="Close settings">${CLOSE_ICON}</button></floatprompt-button></div>`
  const body = `<div class="floatprompt-stack floatprompt-settings-body"></div>`
  const foot = `<div class="floatprompt-settings-foot"><floatprompt-button class="floatprompt-hidebox" data-hide-tools-box><button type="button" class="floatprompt-hidebtn" data-hide-tools aria-label="Hide FloatPrompt">Hide tools</button></floatprompt-button><p class="floatprompt-settings-hint">${SETTINGS_HIDE_HINT}</p></div>`
  return `<div class="floatprompt-inlinesettings" data-appearance data-settings-inline${flag("hidden", hidden)}>${head}${body}${foot}</div>`
}

/** "1 changed", "3 changed", or "Matches code" when every value matches the code. */
export const countWords = (n: number): string => (n === 0 ? "Matches code" : `${n} changed`)

/** "Set as default at 6:42 PM". */
export const setAsDefaultWords = (at: Date): string =>
  `Set as default at ${at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`

/**
 * The minimal single-row foot:
 * - Above the bar (when Position is Inline and open): pinned inline Settings drawer fixed with the footer, closed via x, toggle, or Escape.
 * - Left (on panels with a header, always visible in both Flyout and Inline modes): Settings toggle icon.
 * - Right: always-visible status + primary Copy button ("Matches code" at 0; "N changed" + Reset icon + Copy at N > 0).
 * - Below the row (only when active): clipboard-refused notice or status line.
 */
export function footMarkup(foot: Foot, notice: string, hasHeader = false, inlineOpen = false): string {
  const getAppBar = hasHeader
    ? `<div class="floatprompt-getapp-bar" data-pill="getapp" data-tone="closed" hidden><a class="floatprompt-getapp-link"${attr("href", GET_THE_APP.href)} target="_blank" rel="noopener noreferrer"><span class="floatprompt-getapptext">${esc(GET_THE_APP.label)}</span>${NORTHEAST}</a><floatprompt-button class="floatprompt-xbox"><button type="button" class="floatprompt-getapp-x"${attr("aria-label", GET_THE_APP.hide)}>${CLOSE_ICON}</button></floatprompt-button></div>`
    : ""
  const inlineDrawer = hasHeader ? inlineSettingsShellMarkup(!inlineOpen) : ""
  const settingsBtn = hasHeader
    ? iconActionMarkup({
        toggle: true,
        pressed: inlineOpen,
        icon: SLIDERS,
        label: "Settings",
        boxClass: "floatprompt-modebox floatprompt-footiconbox",
        boxAttrs: ' data-foot="settings"',
        buttonClass: "floatprompt-mode floatprompt-footicon",
      })
    : ""
  const leftTools = settingsBtn ? `<div class="floatprompt-foottools">${settingsBtn}</div>` : ""
  const showButtons = foot.buttons !== false
  const count = foot.count === undefined ? "" : `<span class="floatprompt-count"></span>`
  const eyeBtn =
    showButtons && foot.count !== undefined
      ? iconActionMarkup({
          toggle: true,
          icon: `${EYE_OPEN}${EYE_CLOSED}`,
          label: "Hide every change",
          boxClass: "floatprompt-footbtnbox floatprompt-eyebox",
          boxAttrs: ' data-foot="eye"',
          buttonClass: "floatprompt-mode floatprompt-eyebtn",
          tipClass: "floatprompt-footeye",
          tipAttrs: " hidden",
        })
      : ""
  const resetBtn =
    showButtons && foot.count !== undefined
      ? iconActionMarkup({
          icon: RESET_ICON,
          label: "Reset",
          boxClass: "floatprompt-footbtnbox",
          boxAttrs: ' data-foot="reset"',
          buttonClass: "floatprompt-mode floatprompt-footreset",
          tipAttrs: " hidden",
        })
      : ""
  const copyBtn = showButtons
    ? `<floatprompt-button class="floatprompt-footcopybox" data-foot="copy"><button type="button" class="floatprompt-footcopy" data-primary${flag("data-copied", foot.copied)}>${foot.copied ? "Copied" : COPY_WORD}</button></floatprompt-button>`
    : ""
  const actions =
    count || eyeBtn || resetBtn || copyBtn
      ? `<div class="floatprompt-footactions" data-clean>${count}${eyeBtn}${resetBtn}${copyBtn}</div>`
      : ""
  const barVisible = hasHeader || actions !== ""
  const bar = `<div class="floatprompt-footbar" data-tone="closed"${flag("hidden", !barVisible)}>${leftTools}<span class="floatprompt-footspacer" aria-hidden="true"></span>${actions}</div>`
  const status = `<span class="floatprompt-statusline" data-tone="open"${flag("hidden", !foot.status)}>${esc(foot.status ?? "")}</span>`
  const bandHidden = !barVisible && !notice && !foot.status
  return `<section class="floatprompt-band" data-kind="foot"${flag("hidden", bandHidden)}>${getAppBar}${inlineDrawer}${bar}${notice}${status}</section>`
}
