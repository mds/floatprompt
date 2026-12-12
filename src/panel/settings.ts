// Panel tool settings kept per origin, never FloatValues: Targeting overlays (grips, padding/margin, element tag,
// selection outline) and the page Grid overlay (regular px grid or live CSS display:grid tracks).

/** Overlay visibility while targeting and editing elements on the page. */
export interface TargetingSettings {
  /** Master switch for live spacing grips on the page. */
  grips: boolean
  /** Padding grips (pink) when grips are on. */
  padding: boolean
  /** Margin grips (blue) when grips are on. */
  margin: boolean
  /** Floating element tag pill on hover and selection outlines. */
  tag: boolean
  /** Bounding-box stroke on hover and selection outlines. */
  outline: boolean
}

export const TARGETING_DEFAULTS: TargetingSettings = {
  grips: true,
  padding: true,
  margin: true,
  tag: true,
  outline: true,
}

export const TARGETING_KEY = "floatprompt:targeting"

export function keptTargeting(win: Window | null | undefined): TargetingSettings {
  try {
    const kept = JSON.parse(win?.localStorage.getItem(TARGETING_KEY) ?? "null") as Partial<TargetingSettings> | null
    return {
      grips: typeof kept?.grips === "boolean" ? kept.grips : TARGETING_DEFAULTS.grips,
      padding: typeof kept?.padding === "boolean" ? kept.padding : TARGETING_DEFAULTS.padding,
      margin: typeof kept?.margin === "boolean" ? kept.margin : TARGETING_DEFAULTS.margin,
      tag: typeof kept?.tag === "boolean" ? kept.tag : TARGETING_DEFAULTS.tag,
      outline: typeof kept?.outline === "boolean" ? kept.outline : TARGETING_DEFAULTS.outline,
    }
  } catch {
    return { ...TARGETING_DEFAULTS }
  }
}

export function keepTargeting(win: Window | null | undefined, settings: TargetingSettings): void {
  try {
    win?.localStorage.setItem(TARGETING_KEY, JSON.stringify(settings))
  } catch {
    // Storage is off: defaults return next load.
  }
}

/** Viewport layout guide mode: uniform pixel grid, or Figma-style columns or rows. */
export type GridType = "grid" | "columns" | "rows"
/** Alignment for Columns (Stretch / Center / Left / Right) and Rows (Stretch / Center / Top / Bottom). */
export type GridAlign = "stretch" | "center" | "start" | "end"
/** Color preset for layout guides and CSS grids (Pink default, Blue, or Custom hex). */
export type GridColorMode = "pink" | "blue" | "custom"

export interface GridGuide {
  /** "x" is a vertical guide line; "y" is horizontal from the visible page's top edge. */
  axis: "x" | "y"
  /** Position in px: from the visible page edge by default, or from the centered content container when `ref === "content"`. */
  at: number
  /** Optional coordinate origin for vertical guides so they track centered content across docking and resize. */
  ref?: "edge" | "content"
}

export interface GridSettings {
  on: boolean
  type: GridType
  /** Independent toggle highlighting live CSS display:grid containers on the page. */
  pageGrids: boolean
  /** Overlay color mode: Pink (default), Blue, or Custom hex. */
  color: GridColorMode
  /** Custom hex color when color === "custom". */
  customColor: string
  /** Cell size in px for the uniform pixel grid ("grid"). */
  size: number
  /** Column or row count for "columns" / "rows". */
  count: number
  /** Alignment for "columns" / "rows". */
  align: GridAlign
  /** Fixed column width or row height in px when align !== "stretch". */
  trackSize: number
  /** Outer margin (Stretch) or offset (Left / Right / Top / Bottom) in px. */
  margin: number
  /** Gap between columns or rows in px. */
  gutter: number
  /** Whether the grid bands / pixel grid are temporarily hidden while keeping rulers and guides visible. */
  gridHidden: boolean
  /** Whether top and left viewport rulers are shown along the visible page edges. */
  rulers: boolean
  /** Whether X-Ray wireframe mode is active (Grid -> X-Ray, Shift+O). */
  xray: boolean
  /** Whether dragged ruler guides are temporarily hidden without deleting them. */
  guidesHidden: boolean
  /** User-dragged ruler guides (persisted per origin). */
  guides: GridGuide[]
}

export const GRID_RANGE = { min: 4, max: 64, step: 4, most: 256 } as const
export const GRID_COUNT_RANGE = { min: 1, max: 24, step: 1, most: 64 } as const
export const GRID_TRACK_RANGE = { min: 8, max: 320, step: 4, most: 2000 } as const
export const GRID_MARGIN_RANGE = { min: 0, max: 240, step: 4, most: 2000 } as const
export const GRID_GUTTER_RANGE = { min: 0, max: 120, step: 4, most: 500 } as const
export const GRID_CUSTOM_COLOR_DEFAULT = "#FF24BD"

export const GRID_DEFAULTS: GridSettings = {
  on: false,
  type: "grid",
  pageGrids: false,
  color: "pink",
  customColor: GRID_CUSTOM_COLOR_DEFAULT,
  size: 8,
  count: 12,
  align: "stretch",
  trackSize: 64,
  margin: 0,
  gutter: 20,
  gridHidden: false,
  rulers: true,
  xray: false,
  guidesHidden: false,
  guides: [],
}
export const GRID_KEY = "floatprompt:grid"

const clampRange = (value: unknown, min: number, max: number): number | undefined => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined
}
const HEX_COLOR = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i

export const gridSizeOf = (value: unknown): number | undefined => clampRange(value, GRID_RANGE.min, GRID_RANGE.most)
export const gridCountOf = (value: unknown): number | undefined => clampRange(value, GRID_COUNT_RANGE.min, GRID_COUNT_RANGE.most)
export const gridTrackSizeOf = (value: unknown): number | undefined => clampRange(value, GRID_TRACK_RANGE.min, GRID_TRACK_RANGE.most)
export const gridMarginOf = (value: unknown): number | undefined => clampRange(value, GRID_MARGIN_RANGE.min, GRID_MARGIN_RANGE.most)
export const gridGutterOf = (value: unknown): number | undefined => clampRange(value, GRID_GUTTER_RANGE.min, GRID_GUTTER_RANGE.most)

export function hasKeptGrid(win: Window | null | undefined): boolean {
  try {
    return win?.localStorage.getItem(GRID_KEY) !== null && win?.localStorage.getItem(GRID_KEY) !== undefined
  } catch {
    return false
  }
}

export function keptGrid(win: Window | null | undefined): GridSettings {
  try {
    const kept = JSON.parse(win?.localStorage.getItem(GRID_KEY) ?? "null") as (Omit<Partial<GridSettings>, "type" | "color"> & { type?: string; color?: string }) | null
    const legacyPage = kept?.type === "page"
    const rawType = kept?.type === "regular" || legacyPage ? "grid" : kept?.type
    const type: GridType = rawType === "grid" || rawType === "columns" || rawType === "rows" ? rawType : GRID_DEFAULTS.type
    const align: GridAlign =
      kept?.align === "stretch" || kept?.align === "center" || kept?.align === "start" || kept?.align === "end"
        ? kept.align
        : GRID_DEFAULTS.align
    const color: GridColorMode =
      kept?.color === "pink" || kept?.color === "blue" || kept?.color === "custom" ? kept.color : GRID_DEFAULTS.color
    const customColor =
      typeof kept?.customColor === "string" && HEX_COLOR.test(kept.customColor)
        ? kept.customColor.toUpperCase()
        : GRID_DEFAULTS.customColor
    const on = typeof kept?.on === "boolean" ? (legacyPage ? false : kept.on) : GRID_DEFAULTS.on
    const pageGrids =
      typeof kept?.pageGrids === "boolean" ? kept.pageGrids : legacyPage ? kept?.on === true : GRID_DEFAULTS.pageGrids
    const gridHidden = typeof kept?.gridHidden === "boolean" ? kept.gridHidden : GRID_DEFAULTS.gridHidden
    const rulers = typeof kept?.rulers === "boolean" ? kept.rulers : GRID_DEFAULTS.rulers
    const xray = typeof kept?.xray === "boolean" ? kept.xray : GRID_DEFAULTS.xray
    const guidesHidden = typeof kept?.guidesHidden === "boolean" ? kept.guidesHidden : GRID_DEFAULTS.guidesHidden
    const guides: GridGuide[] = Array.isArray(kept?.guides)
      ? kept.guides
          .filter((g): g is GridGuide => {
            if (!g || (g.axis !== "x" && g.axis !== "y")) return false
            const n = Number(g.at)
            if (!Number.isFinite(n)) return false
            return g.axis === "x" && g.ref === "content" ? true : n >= 0
          })
          .map((g) =>
            g.axis === "x" && g.ref === "content"
              ? { axis: g.axis, at: Math.round(Number(g.at)), ref: "content" as const }
              : { axis: g.axis, at: Math.round(Number(g.at)) },
          )
      : []
    return {
      on,
      type,
      pageGrids,
      color,
      customColor,
      size: gridSizeOf(kept?.size) ?? GRID_DEFAULTS.size,
      count: gridCountOf(kept?.count) ?? GRID_DEFAULTS.count,
      align,
      trackSize: gridTrackSizeOf(kept?.trackSize) ?? GRID_DEFAULTS.trackSize,
      margin: gridMarginOf(kept?.margin) ?? GRID_DEFAULTS.margin,
      gutter: gridGutterOf(kept?.gutter) ?? GRID_DEFAULTS.gutter,
      gridHidden,
      rulers,
      xray,
      guidesHidden,
      guides,
    }
  } catch {
    return { ...GRID_DEFAULTS, guides: [] }
  }
}

export function keepGrid(win: Window | null | undefined, settings: GridSettings): void {
  try {
    win?.localStorage.setItem(GRID_KEY, JSON.stringify(settings))
  } catch {
    // Storage is off: defaults return next load.
  }
}

/** Settings always renders inline as the pinned bottom drawer above the footbar. */
export type SettingsPosition = "inline"

export const SETTINGS_POSITION_DEFAULT: SettingsPosition = "inline"
export const SETTINGS_POSITION_KEY = "floatprompt:settings-position"
export const SETTINGS_INLINE_OPEN_KEY = "floatprompt:settings-inline-open"

export function keptSettingsPosition(win: Window | null | undefined): SettingsPosition {
  try {
    if (win?.localStorage.getItem(SETTINGS_POSITION_KEY) === "flyout") {
      win.localStorage.removeItem(SETTINGS_POSITION_KEY)
    }
  } catch {
    // Storage is off.
  }
  return SETTINGS_POSITION_DEFAULT
}

export function keepSettingsPosition(win: Window | null | undefined, _position: SettingsPosition): void {
  try {
    win?.localStorage.removeItem(SETTINGS_POSITION_KEY)
  } catch {
    // Storage is off.
  }
}

export function keptSettingsInlineOpen(win: Window | null | undefined): boolean {
  try {
    return win?.localStorage.getItem(SETTINGS_INLINE_OPEN_KEY) === "1"
  } catch {
    return false
  }
}

export function keepSettingsInlineOpen(win: Window | null | undefined, open: boolean): void {
  try {
    win?.localStorage.setItem(SETTINGS_INLINE_OPEN_KEY, open ? "1" : "0")
  } catch {
    // Storage is off.
  }
}

/** Panel UI scale in base type pixels: Small (11), Medium (13), or Large (15). */
export type PanelSize = 11 | 13 | 15

export const PANEL_SIZE_DEFAULT: PanelSize = 11
export const PANEL_SIZE_KEY = "floatprompt:size"

export function keptPanelSize(win: Window | null | undefined): PanelSize {
  try {
    const raw = Number(win?.localStorage.getItem(PANEL_SIZE_KEY))
    return raw === 11 || raw === 13 || raw === 15 ? raw : PANEL_SIZE_DEFAULT
  } catch {
    return PANEL_SIZE_DEFAULT
  }
}

export function keepPanelSize(win: Window | null | undefined, size: PanelSize): void {
  try {
    win?.localStorage.setItem(PANEL_SIZE_KEY, String(size))
  } catch {
    // Storage is off.
  }
}

/** Stored expanded/collapsed states for collapsible sections, keyed by panel name and group path. */
export const GROUPS_KEY = "floatprompt:groups"

function readAllGroups(win: Window | null | undefined): Record<string, Record<string, boolean>> {
  try {
    const raw = JSON.parse(win?.localStorage.getItem(GROUPS_KEY) ?? "null")
    if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, Record<string, boolean>>
  } catch {
    // Storage is off or holds something else.
  }
  return {}
}

export function keptGroups(win: Window | null | undefined, panelKey: string): Record<string, boolean> {
  const entry = readAllGroups(win)[panelKey]
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return {}
  const out: Record<string, boolean> = {}
  for (const [k, v] of Object.entries(entry)) if (typeof v === "boolean") out[k] = v
  return out
}

export function keepGroupOpen(win: Window | null | undefined, panelKey: string, path: string, open: boolean): void {
  try {
    if (!win?.localStorage) return
    const all = readAllGroups(win)
    const map = all[panelKey] && typeof all[panelKey] === "object" && !Array.isArray(all[panelKey]) ? { ...all[panelKey] } : {}
    map[path] = open
    all[panelKey] = map
    win.localStorage.setItem(GROUPS_KEY, JSON.stringify(all))
  } catch {
    // Storage is off.
  }
}
