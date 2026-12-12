// The real ghost: FloatPrompt's own moving ghost (src/vendor/ghost-live.js, from FloatPrompt's brand assets), drawn
// into every [data-ghost-live] spot a panel draws. Never redrawn here (SKILL.md, "Never").
//
// The script runs itself on a page's whole document once. FloatPrompt draws later and more than once, so the build hands
// it in as a function (the ?scoped import) and this runs it on one panel's new spots only:
// - its document sees only those spots, and is always ready, so it draws at once;
// - each spot's mask id is unique on the page (FloatPrompt's own prefix), so two ghosts never share eyes;
// - its frames stop when the panel goes, so nothing keeps running after destroy;
// - a spot it drew is marked, so a second run (a second copy of FloatPrompt, a redraw) never draws it twice.
// Reduced motion is the script's own: the still frame. Its color is the ghost token, through currentColor (floatprompt.css).
//
// The launcher's ghost holds still unless FloatPrompt is recording: ghostMotion draws it still (as reduced motion does)
// and animates it only while the status is Recording.

/// <reference path="../vendor/scoped.d.ts" />
import runGhostLive from "../vendor/ghost-live.js?scoped"

const SPOT = "[data-ghost-live]"
/** What a drawn spot's data-ghost-live becomes. */
export const GHOST_DRAWN = "drawn"

const GHOST_SEQ_KEY = "__floatpromptGhostSeq__"
const nextGhostId = (): number => {
  const g = globalThis as Record<string, unknown>
  const n = typeof g[GHOST_SEQ_KEY] === "number" ? (g[GHOST_SEQ_KEY] as number) : 0
  g[GHOST_SEQ_KEY] = n + 1
  return n
}

/** Draws the moving ghost into every spot in scope that has none yet. Returns the way to stop their motion. */
export function drawGhosts(scope: ParentNode & Node, { still = false }: { still?: boolean } = {}): () => void {
  const doc = scope.ownerDocument ?? (scope as Document)
  const win = doc.defaultView
  if (!win) return () => {}
  const spots = [...scope.querySelectorAll<HTMLElement>(SPOT)].filter((el) => el.dataset.ghostLive !== GHOST_DRAWN)
  if (!spots.length) return () => {}
  let running = true
  runGhostLive(
    {
      readyState: "complete",
      querySelectorAll: () => ({
        forEach: (fn) =>
          spots.forEach((el) => {
            el.dataset.ghostLive = GHOST_DRAWN
            fn(el, `-floatprompt-${nextGhostId()}`)
          }),
      }),
      createElement: (tag: string) => doc.createElement(tag),
    } as Parameters<typeof runGhostLive>[0],
    // Held still, the script hears reduced motion and draws its still frame.
    (query) => (still && query.includes("prefers-reduced-motion") ? ({ matches: true } as MediaQueryList) : win.matchMedia(query)),
    () => {},
    (callback) => (running ? win.requestAnimationFrame(callback) : 0),
  )
  return () => {
    running = false
  }
}

/**
 * The launcher's ghosts, still until moving is set: each change draws them again, still or moving. Returns the setter and
 * the way to stop them.
 */
export function ghostMotion(scope: ParentNode & Node): { setMoving: (moving: boolean) => void; stop: () => void } {
  let moving = false
  let stop = drawGhosts(scope, { still: true })
  return {
    setMoving: (next) => {
      if (next === moving) return
      moving = next
      stop()
      for (const el of scope.querySelectorAll<HTMLElement>(SPOT)) {
        el.replaceChildren()
        el.dataset.ghostLive = ""
      }
      stop = drawGhosts(scope, { still: !moving })
    },
    stop: () => stop(),
  }
}
