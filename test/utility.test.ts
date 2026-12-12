import { describe, expect, it } from "vitest"
import { utilityChange } from "../src/panel/utility-class.ts"

const steps = Array.from({ length: 80 }, (_, m) => ({ value: m * 4, name: `spacing × ${m}`, css: `calc(var(--spacing) * ${m})` }))

describe("utilityChange: the className change for a value that came from a utility", () => {
  it("All replaces every class that set a side (analyzer round 8: it named only py-2)", () => {
    expect(utilityChange("padding", 12, ".py-2", [".px-6"], steps)).toEqual({ from: "py-2 px-6", to: "p-3" })
    expect(utilityChange("padding", 24, ".p-4", [], steps)).toEqual({ from: "p-4", to: "p-6" })
  })
  it("one side keeps a class that sets more sides, and adds its own after it", () => {
    expect(utilityChange("padding-left", 32, ".px-6", [], steps)).toEqual({ from: "px-6", to: "px-6 pl-8" })
    expect(utilityChange("padding-left", 32, ".pl-6", [], steps)).toEqual({ from: "pl-6", to: "pl-8" })
  })
  it("a value between steps is the value itself in brackets, with the nearest step", () => {
    expect(utilityChange("padding-left", 43, ".pl-6", [], steps)).toEqual({ from: "pl-6", to: "pl-[43px]", near: "pl-11" })
  })
  it("keeps a size utility's prefix, and says nothing for a rule that isn't a utility or a property none sets", () => {
    expect(utilityChange("width", 160, ".w-32", [], steps)).toEqual({ from: "w-32", to: "w-40" })
    expect(utilityChange("padding", 24, ".card", [], steps)).toBeUndefined()
    expect(utilityChange("color", 24, ".p-4", [], steps)).toBeUndefined()
  })
})

describe("utilityChange: round 12, variants, literal scales and half steps", () => {
  const steps = [0, 1, 2, 3, 4, 6, 8].map((m) => ({ value: m * 4, name: `spacing × ${m}`, css: `calc(var(--spacing) * ${m})` }))
  it("keeps a responsive variant on the class written", () => {
    expect(utilityChange("padding", 40, ".md\\:p-8", [], steps)).toEqual({ from: "md:p-8", to: "md:p-10" })
  })
  it("works out a literal utility's scale (shadcn's p-6 is 1.5rem)", () => {
    expect(utilityChange("padding", 32, ".p-6", [], [], 24)).toEqual({ from: "p-6", to: "p-8" })
    expect(utilityChange("padding", 31, ".p-6", [], [], 24)).toEqual({ from: "p-6", to: "p-[31px]", near: "p-8" })
  })
  it("writes a half step as Tailwind does", () => {
    expect(utilityChange("padding", 14, ".p-4", [], steps)).toEqual({ from: "p-4", to: "p-3.5" })
  })
  it("leaves a rule that isn't on a 4px literal scale alone", () => {
    expect(utilityChange("padding", 32, ".p-6", [], [], 20)).toBeUndefined()
  })
})

