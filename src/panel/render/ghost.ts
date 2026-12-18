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
 * Ghost wave geometry matching the vendored ghost-live.js mark, parameterized by `amp` (0 = rest, 1 = full motion)
 * so recording starts and stops smoothly rather than snapping on or off.
 */
const GM = { loop: 1.05, scallops: 1, travel: 4, waveHeight: 1.2, bob: 0.5, bobsPerLoop: 2, lean: 2, tailWeight: 0.15 }
const HEM: readonly (readonly (readonly [number, number])[])[] = [
  [[5, 16], [5, 17.7], [4.5, 19.1], [3.5, 20.5]],
  [[3.5, 20.5], [5.9, 20.5], [7.7, 19.2], [9.9, 19.2]],
  [[9.9, 19.2], [12.4, 19.2], [13.3, 20.5], [15.5, 20.5]],
  [[15.5, 20.5], [17.6, 20.5], [19, 19.2], [19, 16.9]],
]
const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const env = (s: number): number => smoothstep(0, 0.2, s) * smoothstep(1, 0.8, s)
const tailEnv = (s: number): number => (s < 0.25 ? smoothstep(0.02, 0.25, s) : 1 - smoothstep(0.25, 0.5, s))
const bez = (c: readonly (readonly [number, number])[], u: number): [number, number] => {
  const v = 1 - u
  const a = v * v * v
  const b = 3 * v * v * u
  const d = 3 * v * u * u
  const e = u * u * u
  return [a * c[0]![0] + b * c[1]![0] + d * c[2]![0] + e * c[3]![0], a * c[0]![1] + b * c[1]![1] + d * c[2]![1] + e * c[3]![1]]
}
const f3 = (v: number): string => (Math.round(v * 1000) / 1000).toString()

function ghostWaveFrame(t: number, amp: number): { d: string; tr: string } {
  const k = (((t % GM.loop) + GM.loop) % GM.loop) / GM.loop
  const ph = 2 * Math.PI * GM.travel * k
  const pt = (seg: number, u: number): [number, number] => {
    const r = bez(HEM[seg]!, u)
    const s = Math.min(1, Math.max(0, (seg + u) / 4))
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * (r[0] - 3.5) * GM.scallops) / 15.5 + ph))
    return [r[0], r[1] - amp * GM.waveHeight * env(s) * (1 + GM.tailWeight * tailEnv(s)) * w]
  }
  let d = "M12 3.5C7.9 3.5 5 6.6 5 10.6L5 16"
  const h = 1e-4
  for (let s = 0; s < 4; s++) {
    for (let j = 0; j < 8; j++) {
      const u0 = j / 8
      const u1 = (j + 1) / 8
      const du = u1 - u0
      const tan = (u: number): [number, number] => {
        const a = pt(s, u - h)
        const b = pt(s, u + h)
        return [(b[0] - a[0]) / (2 * h), (b[1] - a[1]) / (2 * h)]
      }
      const p0 = pt(s, u0)
      const p3 = pt(s, u1)
      const t0 = tan(u0)
      const t3 = tan(u1)
      d += `C${f3(p0[0] + (t0[0] * du) / 3)} ${f3(p0[1] + (t0[1] * du) / 3)} ${f3(p3[0] - (t3[0] * du) / 3)} ${f3(p3[1] - (t3[1] * du) / 3)} ${f3(p3[0])} ${f3(p3[1])}`
    }
  }
  d += "L19 10.6C19 6.6 16.1 3.5 12 3.5Z"
  const bobY = -amp * GM.bob * 0.5 * (1 - Math.cos(2 * Math.PI * GM.bobsPerLoop * k))
  return { d, tr: `translate(0 ${f3(bobY)}) rotate(${GM.lean} 12 10)` }
}

const REST_FRAME = ghostWaveFrame(0, 0)

/**
 * The launcher's ghosts, drawn once via ghost-live.js and eased smoothly into motion while recording and gently back
 * to a halt when recording ends (matching FloatPrompt Mac's indicator deceleration curve).
 */
export function ghostMotion(scope: ParentNode & Node): { setMoving: (moving: boolean) => void; stop: () => void } {
  const stopDraw = drawGhosts(scope, { still: true })
  const doc = scope.ownerDocument ?? (scope as Document)
  const win = doc.defaultView
  const reduce = win?.matchMedia?.("(prefers-reduced-motion: reduce)")
  const parts = (): Array<{ body: SVGPathElement; eyes: SVGGElement }> =>
    [...scope.querySelectorAll<HTMLElement>(SPOT)]
      .map((el) => ({ body: el.querySelector<SVGPathElement>("path.gb"), eyes: el.querySelector<SVGGElement>("g.ge") }))
      .filter((p): p is { body: SVGPathElement; eyes: SVGGElement } => Boolean(p.body && p.eyes))

  const paint = (frame: { d: string; tr: string }) => {
    for (const { body, eyes } of parts()) {
      body.setAttribute("d", frame.d)
      body.setAttribute("transform", frame.tr)
      eyes.setAttribute("transform", frame.tr)
    }
  }

  paint(REST_FRAME)

  let destroyed = false
  let target = 0
  let phase = 0
  let speed = 0
  let amp = 0
  let raf = 0
  let last = 0

  const tick = (now: number) => {
    raf = 0
    if (destroyed || !win) return
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016
    last = now
    const goal = reduce?.matches ? 0 : target
    // Ramp up in ~0.45s on start, ease gently to a halt over ~0.9s on stop.
    const blend = 1 - Math.exp(-(3 / (goal > amp ? 0.45 : 0.9)) * dt)
    speed += (goal - speed) * blend
    amp += (goal - amp) * blend
    if (goal === 0 && amp < 0.002 && speed < 0.002) {
      amp = 0
      speed = 0
      last = 0
      paint(REST_FRAME)
      return
    }
    phase += speed * dt
    paint(ghostWaveFrame(phase, amp))
    raf = win.requestAnimationFrame(tick)
  }

  return {
    setMoving: (next) => {
      if (destroyed) return
      target = next ? 1 : 0
      if (!win) return
      if (reduce?.matches) {
        if (raf) win.cancelAnimationFrame(raf)
        raf = 0
        amp = 0
        speed = 0
        last = 0
        paint(REST_FRAME)
        return
      }
      if (!raf && (target > 0 || amp > 0 || speed > 0)) {
        last = 0
        raf = win.requestAnimationFrame(tick)
      }
    },
    stop: () => {
      destroyed = true
      if (raf && win) win.cancelAnimationFrame(raf)
      raf = 0
      stopDraw()
    },
  }
}
