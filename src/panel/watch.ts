// Page observer under an open panel: one MutationObserver scoped strictly to mutations that can move a bound value.
//
// - Elements: nodes added anywhere outside FloatPrompt, or an element's class or id changed, so a target that wasn't
//   there when the panel drew (a late render, a route, a component hot reload remounted) is found when it appears.
// - Styles: a <style> or stylesheet <link> added, removed or rewritten, or a stylesheet that finished loading, which is
//   what hot reload does to CSS (Vite rewrites a <style>'s text, Next.js swaps a <link>).
//
// Every change in one frame is looked at once, in the next frame. Mutations inside FloatPrompt itself (its root, its
// launcher, its state node) are never looked at, and FloatPrompt's own inline styles aren't watched at all.

/** What moved on the page since the last look. */
export interface PageChange {
  /** Elements appeared, or an element's class or id changed, so a selector may match something new. */
  elements: boolean
  /** The page's stylesheets changed, so a code value read from the page may have moved. */
  styles: boolean
}

/** The attributes that can make a selector match, or change a stylesheet. Inline style is FloatPrompt's own write. */
const ATTRIBUTES = ["class", "id", "href", "media", "disabled", "rel"]

const isStyleElement = (node: Node | null): node is Element =>
  Boolean(node && node.nodeType === 1 && (node as Element).localName === "style")

const isSheet = (node: Node | null): boolean => {
  if (!node || node.nodeType !== 1) return false
  const el = node as Element
  return el.localName === "style" || (el.localName === "link" && /\bstylesheet\b/i.test(el.getAttribute("rel") ?? ""))
}

const elementOf = (node: Node): Element | null => (node.nodeType === 1 ? (node as Element) : node.parentElement)

/**
 * Sorts one batch of mutation records into what they could move. `own` says whether a node is FloatPrompt's, so its
 * own redraws never count.
 */
export function sortMutations(records: readonly MutationRecord[], own: (el: Element) => boolean): PageChange {
  const change: PageChange = { elements: false, styles: false }
  for (const r of records) {
    const el = elementOf(r.target)
    if (!el || own(el)) continue
    if (r.type === "characterData") {
      if (isSheet(el)) change.styles = true
      continue
    }
    if (r.type === "attributes") {
      if (isSheet(el)) change.styles = true
      else if (r.attributeName === "class" || r.attributeName === "id") change.elements = true
      continue
    }
    if (isSheet(el)) change.styles = true
    for (const node of [...r.addedNodes, ...r.removedNodes]) {
      if (isSheet(node)) change.styles = true
      else if (node.nodeType === 1 && !own(node as Element)) change.elements = true
    }
  }
  return change
}

/**
 * Watches the page and calls `onChange` at most once a frame with what moved. Returns the way to stop, which
 * disconnects the observer and drops the frame it was waiting for.
 */
export function watchPage(doc: Document, own: (el: Element) => boolean, onChange: (change: PageChange) => void): () => void {
  const win = doc.defaultView
  const View = win?.MutationObserver
  if (!View) return () => {}
  let pending: PageChange = { elements: false, styles: false }
  let frame = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    frame = 0
    timer = undefined
    const change = pending
    pending = { elements: false, styles: false }
    if (change.elements || change.styles) onChange(change)
  }
  const later = (change: PageChange) => {
    pending.elements ||= change.elements
    pending.styles ||= change.styles
    if (!pending.elements && !pending.styles) return
    if (frame || timer) return
    // The next frame, or soon in a page that has no frames (a background tab waits for its next frame).
    if (win.requestAnimationFrame) frame = win.requestAnimationFrame(flush)
    else timer = setTimeout(flush, 0)
  }
  const watchedStyles = new WeakSet<Element>()
  const styleObserver = new View((records) => later(sortMutations(records, own)))
  const watchStyle = (node: Node) => {
    if (isStyleElement(node)) {
      if (!own(node) && !watchedStyles.has(node)) {
        watchedStyles.add(node)
        styleObserver.observe(node, { characterData: true, subtree: true })
      }
      return
    }
    if (node.nodeType === 1) {
      for (const st of (node as Element).querySelectorAll("style")) {
        if (!own(st) && !watchedStyles.has(st)) {
          watchedStyles.add(st)
          styleObserver.observe(st, { characterData: true, subtree: true })
        }
      }
    }
  }
  for (const st of doc.querySelectorAll("style")) watchStyle(st)
  const observer = new View((records) => {
    for (const r of records) {
      for (const node of r.addedNodes) watchStyle(node)
    }
    later(sortMutations(records, own))
  })
  // Observe characterData only on <style> elements via styleObserver so host text churn never wakes the observer.
  observer.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ATTRIBUTES })
  // A new stylesheet <link> applies only once it loads; its load event doesn't bubble, so it's heard on the way down.
  const loaded = (e: Event) => {
    const target = e.target as Node | null
    if (target && isSheet(target) && !own(target as Element)) later({ elements: false, styles: true })
  }
  doc.addEventListener("load", loaded, true)
  return () => {
    observer.disconnect()
    styleObserver.disconnect()
    doc.removeEventListener("load", loaded, true)
    if (frame) win.cancelAnimationFrame(frame)
    if (timer) clearTimeout(timer)
    frame = 0
    timer = undefined
  }
}
