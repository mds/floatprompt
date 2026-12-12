// Spacing as state: the renderer stamps each section's state, and a handful of CSS rules map each state to its spacing
// so no rule guesses structure from neighbors.
//
// On each band (a section between lines):
// - data-line: "none" (the first band), "hidden" (the invisible line under a pill header), or "solid".
// - data-start, data-end: "open" when the band starts or ends with rows of controls, "closed" for a closed band
//   (a heading, a switch row, a hint, a notice, the header). A group band is always closed at its own edges; the
//   space its open rows need lives inside its collapsible panel.
// - data-first, data-last: next to the panel's edge, which works like a line.
// On each stack that opens (a group's panel, a well's body): data-tail, the space it adds after its last open row:
// "line" (to a line), "edge" (to the panel's edge) or "none" (it ends closed, in a well that carries its own, or it is
// a well's body with more of its stack below). Wells have no lines: a well sits in its stack like a row, and only the
// last well's body carries the space its stack ends with so it folds away with the well.

type Tone = "open" | "closed"
type Tail = "line" | "edge" | "closed-line" | "well-line" | "none"

const isWell = (el: Element): boolean => el.classList.contains("floatprompt-well")
const visible = (el: Element): boolean => !(el as HTMLElement).hidden
const toneOf = (el: Element): Tone => ((el as HTMLElement).dataset.tone === "closed" ? "closed" : "open")

/** The items of a stack that take part in the line model. */
function items(stack: Element): Element[] {
  return [...stack.children].filter((el) => visible(el) && (isWell(el) || (el as HTMLElement).dataset.tone !== undefined))
}

/** The stack inside a well that opens: a nested group's panel, or an on-or-off well's body. */
const wellBody = (well: Element): HTMLElement | null =>
  well.querySelector(":scope > floatprompt-collapsible-panel, :scope > .floatprompt-wellbody") as HTMLElement | null

/** Stamps a stack's wells and its tail. `outer` is where the stack's end meets: a line, the panel's edge, or more of
 * an outer stack ("none"). An open section above a solid line adds 4px ("closed-line", 8px total) even when it ends in
 * a closed sub-group or switch row, and an open last well adds the remaining 4px ("well-line", 12px total). */
function stampStack(stack: HTMLElement, outer: Tail, opens: boolean): void {
  const list = items(stack)
  list.forEach((el, i) => {
    if (!isWell(el)) return
    const body = wellBody(el)
    // A well with more of its stack below ends in that stack's 4px gap; the last well carries only the remaining open step
    // once its outer stack has already added the 4px closed-line cushion above a solid divider.
    const nextOuter: Tail = list[i + 1] ? "none" : outer === "line" ? "well-line" : outer
    if (body) stampStack(body, nextOuter, true)
  })
  if (!opens) return
  const last = list.at(-1)
  if (!last) {
    stack.dataset.tail = "none"
    return
  }
  if (isWell(last) || toneOf(last) === "closed") {
    stack.dataset.tail = outer === "line" ? "closed-line" : "none"
    return
  }
  stack.dataset.tail = outer
}

/** Stamps every band in a panel's surface. Run again after anything shows, hides or moves. */
export function stampBands(surface: HTMLElement): void {
  const bands = [...surface.children].filter((el) => el.classList.contains("floatprompt-band") && visible(el)) as HTMLElement[]
  bands.forEach((band, i) => {
    const prev = bands[i - 1]
    const next = bands[i + 1]
    const header = band.dataset.kind === "header"
    band.toggleAttribute("data-first", !prev)
    band.toggleAttribute("data-last", !next)
    // No line between the header (or a filter band under it) and the band below; a line between every other two.
    band.dataset.line = !prev ? "none" : header || prev.dataset.kind === "header" || prev.hasAttribute("data-filter-band") ? "hidden" : "solid"
    const outer: Tail = next ? "line" : "edge"
    // A group, Settings flyout band, and any folding band are closed at their own edges.
    if (band.dataset.kind === "group" || band.dataset.kind === "settings" || band.hasAttribute("data-fold")) {
      band.dataset.start = "closed"
      band.dataset.end = "closed"
      const panel = band.querySelector(":scope > floatprompt-collapsible-panel, :scope > .floatprompt-settings-body") as HTMLElement | null
      if (panel) stampStack(panel, outer, true)
      return
    }
    // A foot band may hold the pinned inline Settings drawer above the foot bar.
    const inlineBody = band.querySelector<HTMLElement>(":scope > .floatprompt-inlinesettings:not([hidden]) > .floatprompt-settings-body")
    if (inlineBody) stampStack(inlineBody, "line", true)
    const list = items(band)
    const first = list[0]
    const last = list.at(-1)
    // A well at a band's edge reads as closed there: its heading starts it, and its own body carries any open space.
    band.dataset.start = !first || isWell(first) ? "closed" : toneOf(first)
    band.dataset.end = !last || isWell(last) ? "closed" : toneOf(last)
    stampStack(band, outer, false)
  })
}
