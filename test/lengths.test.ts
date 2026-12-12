import { describe, expect, it } from "vitest"
import { px, tokenPx, TOKEN_LENGTH } from "../src/panel/lengths.ts"
import { moduleClass, settersOf, shorthandsOf } from "../src/panel/css-shorthands.ts"

describe("lengths: one parser for every length FloatPrompt reads", () => {
  it("reads px and rem in any case, with exponents (analyzer round 6: a copy lost both)", () => {
    expect(px("16PX")).toBe(16)
    expect(px("1e1px")).toBe(10)
    expect(tokenPx("1.5REM", 16)).toBe(24)
    expect(tokenPx("calc(1rem + 2px)", 16)).toBeUndefined()
    expect(TOKEN_LENGTH.test("0.625rem")).toBe(true)
    expect(TOKEN_LENGTH.test("2EM")).toBe(true)
  })
})

describe("css-shorthands: which properties set which", () => {
  it("names a side's shorthands nearest first, and every setter of a shorthand read through one part", () => {
    expect(shorthandsOf("padding-top")).toEqual(["padding-block-start", "padding-block", "padding"])
    expect(shorthandsOf("border-left-color")).toEqual(["border-color", "border"])
    expect(settersOf("padding")).toEqual(["padding", "padding-top", "padding-block-start", "padding-block"])
  })
})

describe("moduleClass: a CSS Modules class's own name", () => {
  it("reads css-loader's and Vite's forms (analyzer round 8: Vite's wasn't recognized)", () => {
    expect(moduleClass("Card_card__x7f2a")).toEqual({ local: "card", module: "Card" })
    expect(moduleClass("_title_1x2ab_13", "/src/components/Card.module.css")).toEqual({ local: "title", module: "Card" })
    expect(moduleClass("card")).toBeUndefined()
  })
})

