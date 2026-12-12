import { describe, expect, it } from "vitest"
import { colorFormat, lightDarkParts, hexToHslChannels, hexToOklch, readableColor, tokenText, writeLength } from "../src/panel/token-format.ts"

describe("token-format: a token written back in its own form", () => {
  it("tells a token's color form from what it holds", () => {
    expect(colorFormat("oklch(0.62 0.19 250)")).toBe("oklch")
    expect(colorFormat("222.2 47.4% 11.2%")).toBe("hsl-channels")
    expect(colorFormat("222 47% 11% / 50%")).toBe("hsl-channels")
    expect(colorFormat("#3d5afe")).toBe("hex")
  })
  it("writes oklch as Chrome serializes it, within rounding of known values", () => {
    expect(hexToOklch("#FFFFFF")).toBe("oklch(1 0 0)")
    expect(hexToOklch("#000000")).toBe("oklch(0 0 0)")
    // #3D5AFE: L about 0.56, a strong blue around 268 degrees.
    const [, l, c, h] = /oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/.exec(hexToOklch("#3D5AFE")) ?? []
    expect(Number(l)).toBeCloseTo(0.556, 2)
    expect(Number(c)).toBeGreaterThan(0.2)
    expect(Number(h)).toBeCloseTo(268, -1)
  })
  it("writes bare HSL channels as shadcn does, and reads them through hsl()", () => {
    expect(hexToHslChannels("#0F1729")).toBe("221.5 46.4% 11%")
    expect(hexToHslChannels("#FFFFFF")).toBe("0 0% 100%")
    expect(readableColor("221.5 46.4% 11%", "hsl-channels")).toBe("hsl(221.5 46.4% 11%)")
  })
  it("writes a length into its token: its unit, the offset taken off", () => {
    expect(writeLength(8, { unit: "rem", offset: -2 }, 16, 16)).toBe("0.625rem")
    expect(writeLength(24, { unit: "px" }, 16, 16)).toBe("24px")
  })
  it("keeps alpha, and writes the token's own text for the record as for the page", () => {
    expect(hexToOklch("#3D5AFE80")).toMatch(/ \/ 0\.502\)$/)
    expect(hexToHslChannels("#0F172980")).toBe("221.5 46.4% 11% / 0.502")
    expect(tokenText(12, { unit: "rem", offset: -2 }, 16)).toBe("0.875rem")
    expect(tokenText("#FFFFFF", { format: "oklch" }, 16)).toBe("oklch(1 0 0)")
    expect(tokenText(12, { format: "oklch" }, 16)).toBeUndefined()
  })
})

describe("light-dark tokens (round 12)", () => {
  it("splits at the top-level comma", () => {
    expect(lightDarkParts("light-dark(oklch(0.5 0.1 200), #b4b4b4)")).toEqual(["oklch(0.5 0.1 200)", "#b4b4b4"])
    expect(lightDarkParts("#fff")).toBeUndefined()
  })
  it("writes the shown branch and keeps the other", () => {
    expect(tokenText("#FF0000", { format: "hex", lightDark: { side: 1, other: "#646464" } }, 16)).toBe("light-dark(#646464, #FF0000)")
    expect(tokenText("#FF0000", { format: "hex", lightDark: { side: 0, other: "#b4b4b4" } }, 16)).toBe("light-dark(#FF0000, #b4b4b4)")
  })
})

