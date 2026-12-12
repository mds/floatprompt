import { describe, expect, it } from "vitest"
import type { ValueStorage } from "../src/panel/persist.ts"
import {
  addVersion,
  buildVersionsBook,
  removeVersion,
  renameVersion,
  updateActiveVersion,
  versionsKey,
  writeVersionsBook,
} from "../src/panel/versions.ts"

const memStorage = (): ValueStorage => {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v)
    },
    removeItem: (k) => {
      map.delete(k)
    },
  }
}

describe("built-in Versions state & persistence", () => {
  it("seeds locked Version 1 from defaults when no presets exist, and saves/renames/deletes user versions", () => {
    const storage = memStorage()
    const key = versionsKey("Capture", "http://127.0.0.1:8799/lab.html?float")
    const defaults = { wait: 0.5, blur: 8 }
    const book = buildVersionsBook(defaults, undefined, storage, key)

    expect(book.items).toHaveLength(1)
    expect(book.items[0]?.name).toBe("Version 1")
    expect(book.items[0]?.locked).toBe(true)

    // Editing while on locked Version 1 does not mutate baseline
    expect(updateActiveVersion(book, { wait: 1.2, blur: 12 })).toBe(false)
    expect(book.items[0]?.values).toEqual({ wait: 0.5, blur: 8 })

    // Saving a new version adds Version 2 and selects it
    const v2 = addVersion(book, { wait: 1.2, blur: 12 })
    expect(v2.name).toBe("Version 2")
    expect(book.activeId).toBe(v2.id)

    // Tweaking while on Version 2 updates Version 2 live
    expect(updateActiveVersion(book, { wait: 1.5, blur: 16 })).toBe(true)
    expect(v2.values).toEqual({ wait: 1.5, blur: 16 })

    // Rename any version (including baselines) & persist across reload
    expect(renameVersion(book, v2.id, "Snappy")).toBe(true)
    expect(renameVersion(book, book.items[0]!.id, "Baseline")).toBe(true)
    expect(renameVersion(book, v2.id, "   ")).toBe(false)
    writeVersionsBook(storage, key, book)

    const reloaded = buildVersionsBook(defaults, undefined, storage, key)
    expect(reloaded.items.map((x) => x.name)).toEqual(["Baseline", "Snappy"])
    expect(reloaded.activeId).toBe(v2.id)
    expect(reloaded.items[1]?.values).toEqual({ wait: 1.5, blur: 16 })

    // Deleting Version 1 is blocked; deleting Snappy succeeds and selects Version 1
    expect(removeVersion(reloaded, reloaded.items[0]!.id)).toBe(false)
    expect(removeVersion(reloaded, v2.id)).toBe(true)
    expect(reloaded.items).toHaveLength(1)
    expect(reloaded.activeId).toBe(reloaded.items[0]!.id)
  })

  it("seeds Default plus declared presets as locked baselines", () => {
    const storage = memStorage()
    const key = versionsKey("Card", "http://localhost:3000/")
    const book = buildVersionsBook(
      { pad: 16, rad: 8 },
      { Crisp: { pad: 16, rad: 8 }, Airy: { pad: 32, rad: 20 } },
      storage,
      key,
    )
    expect(book.items.map((x) => x.name)).toEqual(["Default", "Crisp", "Airy"])
    expect(book.items.every((x) => x.locked)).toBe(true)
    expect(book.items[2]?.values).toEqual({ pad: 32, rad: 20 })
  })

  it("isolates storage keys per panel owner and strips query/hash", () => {
    const a = versionsKey("hero-panel", "http://localhost:3000/page?float=1#top")
    const b = versionsKey("footer-panel", "http://localhost:3000/page?float=1#bottom")
    expect(a).toBe("floatprompt:versions:hero-panel:http://localhost:3000/page")
    expect(b).toBe("floatprompt:versions:footer-panel:http://localhost:3000/page")
    expect(a).not.toBe(b)
  })
})
