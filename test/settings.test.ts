import { describe, expect, it } from "vitest"
import { computeGuideTracks, parseTracks, snapGuidePosition } from "../src/panel/grid.ts"
import { INCREMENT_DEFAULTS, keptIncrements, keepIncrements } from "../src/panel/increments.ts"
import {
  GRID_DEFAULTS,
  keepGroupOpen,
  keptGrid,
  keptGroups,
  keepGrid,
  keptSettingsInlineOpen,
  keepSettingsInlineOpen,
  keptSettingsPosition,
  keepSettingsPosition,
  keptTargeting,
  keepTargeting,
  SETTINGS_POSITION_DEFAULT,
  TARGETING_DEFAULTS,
} from "../src/panel/settings.ts"

function fakeWindow(): Window {
  const store = new Map<string, string>()
  return {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  } as unknown as Window
}

describe("Settings persistence and grid track parsing", () => {
  it("persists Targeting settings with clean defaults", () => {
    const win = fakeWindow()
    expect(keptTargeting(win)).toEqual(TARGETING_DEFAULTS)
    keepTargeting(win, { grips: true, padding: false, margin: true, tag: false, outline: true })
    expect(keptTargeting(win)).toEqual({ grips: true, padding: false, margin: true, tag: false, outline: true })
  })

  it("persists Grid settings (including Columns/Rows, color, and CSS grids), migrates legacy types, and clamps invalid values", () => {
    const win = fakeWindow()
    expect(keptGrid(win)).toEqual(GRID_DEFAULTS)
    keepGrid(win, {
      on: true,
      type: "columns",
      pageGrids: true,
      color: "custom",
      customColor: "#00C853",
      size: 16,
      count: 6,
      align: "center",
      trackSize: 80,
      margin: 32,
      gutter: 24,
      gridHidden: true,
      rulers: true,
      xray: true,
      guidesHidden: true,
      guides: [{ axis: "x", at: 120.5 }, { axis: "x", at: -24, ref: "content" }, { axis: "y", at: 80.5 }],
    })
    expect(keptGrid(win)).toEqual({
      on: true,
      type: "columns",
      pageGrids: true,
      color: "custom",
      customColor: "#00C853",
      size: 16,
      count: 6,
      align: "center",
      trackSize: 80,
      margin: 32,
      gutter: 24,
      gridHidden: true,
      rulers: true,
      xray: true,
      guidesHidden: true,
      guides: [{ axis: "x", at: 120.5 }, { axis: "x", at: -24, ref: "content" }, { axis: "y", at: 80.5 }],
    })
    win.localStorage.setItem("floatprompt:grid", JSON.stringify({ on: true, type: "regular", size: 2, count: 0, align: "bad", color: "nope" }))
    expect(keptGrid(win)).toEqual({ ...GRID_DEFAULTS, on: true, type: "grid" })
    win.localStorage.setItem("floatprompt:grid", JSON.stringify({ on: true, type: "page" }))
    expect(keptGrid(win)).toEqual({ ...GRID_DEFAULTS, on: false, pageGrids: true, type: "grid" })
  })

  it("computes Figma-style column/row guide tracks for stretch, center, start, and end alignments", () => {
    // Stretch: 1000px viewport, 4 cols, 40px margin each side, 20px gutter -> (1000 - 80 - 60) / 4 = 215px each
    expect(computeGuideTracks(1000, 4, "stretch", 64, 40, 20)).toEqual([
      { at: 40, size: 215 },
      { at: 275, size: 215 },
      { at: 510, size: 215 },
      { at: 745, size: 215 },
    ])
    // Center: 1000px viewport, 2 cols of 100px, 20px gutter -> span 220px, starts at 390px
    expect(computeGuideTracks(1000, 2, "center", 100, 99, 20)).toEqual([
      { at: 390, size: 100 },
      { at: 510, size: 100 },
    ])
    // Start (Left/Top): offset 32px, 2 tracks of 80px, 16px gutter
    expect(computeGuideTracks(1000, 2, "start", 80, 32, 16)).toEqual([
      { at: 32, size: 80 },
      { at: 128, size: 80 },
    ])
    // End (Right/Bottom): offset 32px, 2 tracks of 80px, 16px gutter -> span 176px, starts at 1000 - 32 - 176 = 792px
    expect(computeGuideTracks(1000, 2, "end", 80, 32, 16)).toEqual([
      { at: 792, size: 80 },
      { at: 888, size: 80 },
    ])
  })

  it("persists Snapping scope alongside lock and step", () => {
    const win = fakeWindow()
    expect(keptIncrements(win)).toEqual(INCREMENT_DEFAULTS)
    keepIncrements(win, { lock: true, step: 8, scope: "global" })
    expect(keptIncrements(win)).toEqual({ lock: true, step: 8, scope: "global" })
  })

  it("parses computed CSS grid-template track sizes into pixels", () => {
    expect(parseTracks("none")).toEqual([])
    expect(parseTracks("200px 200px 200px")).toEqual([200, 200, 200])
    expect(parseTracks("120.5px 0px 300px")).toEqual([120.5, 0, 300])
  })

  it("snaps guide positions magnetically within threshold and prefers edges/baselines over midpoints/centers", () => {
    const targets = [
      { at: 100, priority: 0 },
      { at: 101, priority: 2 },
      { at: 112, priority: 1 },
    ]
    expect(snapGuidePosition(98, targets, 5)).toEqual({ at: 100, snapped: true })
    expect(snapGuidePosition(100.5, targets, 5)).toEqual({ at: 100, snapped: true })
    expect(snapGuidePosition(114, targets, 5)).toEqual({ at: 112, snapped: true })
    expect(snapGuidePosition(140.4, targets, 5)).toEqual({ at: 140, snapped: false })
  })

  it("always resolves Settings position to inline and clears legacy flyout storage", () => {
    const win = fakeWindow()
    expect(keptSettingsPosition(win)).toBe(SETTINGS_POSITION_DEFAULT)
    win.localStorage.setItem("floatprompt:settings-position", "flyout")
    expect(keptSettingsPosition(win)).toBe("inline")
    expect(win.localStorage.getItem("floatprompt:settings-position")).toBeNull()
    keepSettingsPosition(win, "inline")
    expect(keptSettingsPosition(win)).toBe("inline")
    win.localStorage.setItem("floatprompt:settings-position", "invalid")
    expect(keptSettingsPosition(win)).toBe("inline")
  })

  it("persists inline Settings drawer open state with closed default", () => {
    const win = fakeWindow()
    expect(keptSettingsInlineOpen(win)).toBe(false)
    keepSettingsInlineOpen(win, true)
    expect(keptSettingsInlineOpen(win)).toBe(true)
    keepSettingsInlineOpen(win, false)
    expect(keptSettingsInlineOpen(win)).toBe(false)
  })

  it("persists expanded/collapsed group states per panel key", () => {
    const win = fakeWindow()
    expect(keptGroups(win, "Driftwood")).toEqual({})
    keepGroupOpen(win, "Driftwood", "Layout", false)
    keepGroupOpen(win, "Driftwood", "Page", true)
    keepGroupOpen(win, "Other", "Layout", true)
    expect(keptGroups(win, "Driftwood")).toEqual({ Layout: false, Page: true })
    expect(keptGroups(win, "Other")).toEqual({ Layout: true })
  })
})
