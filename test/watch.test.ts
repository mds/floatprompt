// What the page watcher counts as a change that can move a bound value (watch.ts), on plain mutation records. The
// browser test (late-and-reload.spec.ts) runs the real observer on a page.

import { describe, expect, it } from "vitest"
import { sortMutations } from "../src/panel/watch.ts"

/** A stand-in element: its tag, its rel, and whether it's FloatPrompt's own. */
const el = (localName: string, options: { rel?: string; own?: boolean } = {}) =>
  ({ nodeType: 1, localName, own: options.own ?? false, getAttribute: (n: string) => (n === "rel" ? (options.rel ?? null) : null), parentElement: null }) as unknown as Element
const text = (parent: Element) => ({ nodeType: 3, parentElement: parent }) as unknown as Node
const own = (e: Element) => (e as unknown as { own: boolean }).own
const record = (r: Partial<MutationRecord>) => ({ type: "childList", addedNodes: [], removedNodes: [], attributeName: null, ...r }) as unknown as MutationRecord

describe("the page watcher", () => {
  const body = el("body")

  it("an element added outside FloatPrompt may be a late target", () => {
    expect(sortMutations([record({ target: body, addedNodes: [el("div")] as unknown as NodeList })], own)).toEqual({ elements: true, styles: false })
  })

  it("a class or id change may make a selector match", () => {
    expect(sortMutations([record({ type: "attributes", target: el("div"), attributeName: "class" })], own).elements).toBe(true)
  })

  it("a <style> rewritten, or a stylesheet link added or swapped, is a style change", () => {
    const style = el("style")
    expect(sortMutations([record({ type: "characterData", target: text(style) })], own)).toEqual({ elements: false, styles: true })
    expect(sortMutations([record({ target: style, addedNodes: [text(style)] as unknown as NodeList })], own).styles).toBe(true)
    expect(sortMutations([record({ target: el("head"), addedNodes: [el("link", { rel: "stylesheet" })] as unknown as NodeList })], own)).toEqual({ elements: false, styles: true })
    expect(sortMutations([record({ type: "attributes", target: el("link", { rel: "stylesheet" }), attributeName: "href" })], own).styles).toBe(true)
  })

  it("nothing FloatPrompt does to itself counts", () => {
    const root = el("div", { own: true })
    expect(sortMutations([record({ target: root, addedNodes: [el("span", { own: true })] as unknown as NodeList })], own)).toEqual({ elements: false, styles: false })
    expect(sortMutations([record({ type: "characterData", target: text(el("script", { own: true })) })], own)).toEqual({ elements: false, styles: false })
  })

  it("a removed element outside FloatPrompt counts so detached targets are pruned", () => {
    expect(sortMutations([record({ target: body, removedNodes: [el("div")] as unknown as NodeList })], own)).toEqual({ elements: true, styles: false })
    expect(sortMutations([record({ target: body, removedNodes: [el("div", { own: true })] as unknown as NodeList })], own)).toEqual({ elements: false, styles: false })
  })

  it("words typed into the page and a link that isn't a stylesheet move nothing", () => {
    expect(sortMutations([record({ type: "characterData", target: text(el("p")) })], own)).toEqual({ elements: false, styles: false })
    expect(sortMutations([record({ target: el("head"), addedNodes: [el("link", { rel: "icon" })] as unknown as NodeList })], own).styles).toBe(false)
  })
})
