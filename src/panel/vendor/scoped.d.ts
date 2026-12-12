// A script imported with ?scoped (scripts/scoped.mjs): its text wrapped in one function that takes the page globals
// it reads, so FloatPrompt runs it when it chooses, on what it chooses.

/** The part of `document` a scoped script sees: the spots it may fill, and the page's own createElement. */
interface ScopedDocument {
  readyState: DocumentReadyState
  querySelectorAll: (selectors: string) => { forEach: (fn: (el: Element, n: string) => void) => void }
  createElement: Document["createElement"]
}

declare module "*?scoped" {
  const run: (
    document: ScopedDocument,
    matchMedia: (query: string) => MediaQueryList,
    addEventListener: (type: string, listener: () => void) => void,
    requestAnimationFrame: (callback: FrameRequestCallback) => number,
  ) => void
  export default run
}
