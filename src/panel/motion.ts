// Non-invasive page motion detection and playback control.
// Watches CSS @keyframes animations, WAAPI el.animate(), playing <video> elements, and window.gsap.globalTimeline
// (never patching rAF or setTimeout, and always ignoring FloatPrompt's own [data-floatprompt] UI animations).

export interface MotionState {
  paused: boolean
  speed: number
}

export interface MotionController {
  detected: () => boolean
  duration: () => number
  currentTime: () => number
  setPaused: (paused: boolean) => void
  seek: (seconds: number) => void
  setSpeed: (speed: number) => void
  destroy: () => void
}

interface GsapTimelineLike {
  pause?: () => unknown
  play?: () => unknown
  paused?: () => boolean
  time?: (value?: number) => number
  duration?: () => number
  timeScale?: (value?: number) => number | unknown
  getChildren?: (nested?: boolean, tweens?: boolean, timelines?: boolean) => Array<{ isActive?: () => boolean; duration?: () => number; time?: () => number }>
}

interface GsapLike {
  globalTimeline?: GsapTimelineLike
}

const FREEZE_ATTR = "motion-freeze"
// Uses !important so paused playback overrides host animation-play-state declarations while excluding FloatPrompt UI.
const FREEZE_CSS = `*:not([data-floatprompt]):not([data-floatprompt] *) { animation-play-state: paused !important; }`

function isElementNode(node: unknown): node is Element {
  return Boolean(node && typeof node === "object" && (node as Node).nodeType === 1)
}

function targetOf(anim: Animation): Element | null {
  const effect = anim.effect as KeyframeEffect | null
  const target = effect?.target
  return isElementNode(target) ? target : null
}

/** True when an animation belongs to the host page rather than FloatPrompt's own UI. */
export function isPageAnimation(anim: Animation): boolean {
  const el = targetOf(anim)
  return !el || !el.closest("[data-floatprompt]")
}

/** True for real motion (CSS @keyframes or explicit WAAPI), ignoring transient hover CSS transitions. */
export function isDetectableMotion(anim: Animation): boolean {
  if ("transitionProperty" in anim) return false
  return anim.playState === "running"
}

function pageAnimations(doc: Document): Animation[] {
  if (typeof doc.getAnimations !== "function") return []
  return doc.getAnimations().filter(isPageAnimation)
}

function pageVideos(doc: Document): HTMLVideoElement[] {
  return [...doc.querySelectorAll("video")].filter((v) => !v.closest("[data-floatprompt]"))
}

function pageGsap(doc: Document): GsapTimelineLike | undefined {
  const win = doc.defaultView as (Window & { gsap?: GsapLike }) | null
  const tl = win?.gsap?.globalTimeline
  return tl && typeof tl.pause === "function" && typeof tl.play === "function" ? tl : undefined
}

/** True when the host page currently has active CSS @keyframes, WAAPI, <video>, or GSAP motion. */
export function hasPageMotion(doc: Document): boolean {
  if (pageAnimations(doc).some(isDetectableMotion)) return true
  if (pageVideos(doc).some((v) => !v.paused && !v.ended)) return true
  const tl = pageGsap(doc)
  if (tl?.getChildren?.(true, true, true)?.some((child) => child.isActive?.())) return true
  return false
}

export function createMotionController(
  doc: Document,
  opts: {
    onDetect: () => void
    onMotion?: (state: MotionState) => void
  },
): MotionController {
  let detected = false
  let paused = false
  let speed = 1
  let pausedGsap = false
  let freezeSheet: CSSStyleSheet | undefined
  let freezeStyle: HTMLStyleElement | undefined
  const pausedAnims = new Set<Animation>()
  const pausedVideos = new Set<HTMLVideoElement>()
  const savedAnims = new Map<Animation, { wasRunning: boolean; playbackRate: number }>()
  const savedVideos = new Map<HTMLVideoElement, { wasPlaying: boolean; playbackRate: number }>()
  let savedGsap: { wasPlaying: boolean; timeScale: number } | undefined

  const rememberAnim = (anim: Animation) => {
    let saved = savedAnims.get(anim)
    if (!saved) {
      saved = {
        wasRunning: anim.playState === "running",
        playbackRate: Number.isFinite(anim.playbackRate) ? anim.playbackRate : 1,
      }
      savedAnims.set(anim, saved)
    }
    return saved
  }

  const rememberVideo = (v: HTMLVideoElement, playingOverride?: boolean) => {
    let saved = savedVideos.get(v)
    if (!saved) {
      saved = {
        wasPlaying: playingOverride ?? (!v.paused && !v.ended),
        playbackRate: Number.isFinite(v.playbackRate) ? v.playbackRate : 1,
      }
      savedVideos.set(v, saved)
    }
    return saved
  }

  const rememberGsap = (tl: GsapTimelineLike) => {
    if (!savedGsap) {
      const rawScale = Number(tl.timeScale?.())
      const isPaused = typeof tl.paused === "function" ? Boolean(tl.paused()) : false
      savedGsap = {
        wasPlaying: !isPaused,
        timeScale: Number.isFinite(rawScale) && rawScale !== 0 ? rawScale : 1,
      }
    }
    return savedGsap
  }

  const notifyDetect = () => {
    if (detected) return
    detected = true
    stopPoll()
    opts.onDetect()
  }

  const ensureFreezeStyle = () => {
    if (freezeSheet && doc.adoptedStyleSheets?.includes(freezeSheet)) return
    if (freezeStyle?.isConnected) return
    const view = doc.defaultView
    const Sheet = view?.CSSStyleSheet ?? (typeof CSSStyleSheet !== "undefined" ? CSSStyleSheet : undefined)
    if (Sheet && Array.isArray(doc.adoptedStyleSheets)) {
      try {
        if (!freezeSheet) {
          freezeSheet = new Sheet()
          freezeSheet.replaceSync(FREEZE_CSS)
        }
        if (!doc.adoptedStyleSheets.includes(freezeSheet)) {
          doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, freezeSheet]
        }
        return
      } catch {
        freezeSheet = undefined
      }
    }
    freezeStyle = doc.createElement("style")
    freezeStyle.setAttribute("data-floatprompt", FREEZE_ATTR)
    freezeStyle.textContent = FREEZE_CSS
    ;(doc.head ?? doc.documentElement).append(freezeStyle)
  }

  const removeFreezeStyle = () => {
    if (freezeSheet && Array.isArray(doc.adoptedStyleSheets) && doc.adoptedStyleSheets.includes(freezeSheet)) {
      doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== freezeSheet)
    }
    freezeStyle?.remove()
    freezeStyle = undefined
  }

  const applyPauseToCurrent = () => {
    for (const anim of pageAnimations(doc)) {
      if (anim.playState === "running") {
        try {
          rememberAnim(anim)
          anim.pause()
          pausedAnims.add(anim)
        } catch {
          // Ignore finished or unpausable animations.
        }
      }
    }
    for (const v of pageVideos(doc)) {
      if (!v.paused && !v.ended) {
        try {
          rememberVideo(v, true)
          v.pause()
          pausedVideos.add(v)
        } catch {
          // Ignore detached media elements.
        }
      }
    }
    const tl = pageGsap(doc)
    if (tl) {
      const saved = rememberGsap(tl)
      if (saved.wasPlaying && !pausedGsap) {
        tl.pause?.()
        pausedGsap = true
      }
    }
  }

  const scan = () => {
    if (paused) {
      applyPauseToCurrent()
      return
    }
    if (!detected && hasPageMotion(doc)) notifyDetect()
  }

  const onAnimStart = (e: Event) => {
    const t = e.target
    if (isElementNode(t) && t.closest("[data-floatprompt]")) return
    notifyDetect()
    if (paused) applyPauseToCurrent()
    else if (speed !== 1) applySpeed(speed)
  }

  const onVideoPlay = (e: Event) => {
    const t = e.target
    if (!isElementNode(t) || t.tagName !== "VIDEO" || t.closest("[data-floatprompt]")) return
    const video = t as HTMLVideoElement
    notifyDetect()
    const saved = rememberVideo(video, true)
    if (paused) {
      video.pause()
      pausedVideos.add(video)
    } else if (speed !== 1) {
      video.playbackRate = saved.playbackRate * speed
    }
  }

  const applySpeed = (next: number) => {
    for (const anim of pageAnimations(doc)) {
      try {
        const saved = rememberAnim(anim)
        anim.playbackRate = saved.playbackRate * next
      } catch {
        // Ignore animations that reject playbackRate changes.
      }
    }
    for (const v of pageVideos(doc)) {
      try {
        const saved = rememberVideo(v)
        v.playbackRate = saved.playbackRate * next
      } catch {
        // Ignore media elements that reject playbackRate changes.
      }
    }
    const tl = pageGsap(doc)
    if (tl) {
      const saved = rememberGsap(tl)
      tl.timeScale?.(saved.timeScale * next)
    }
  }

  doc.addEventListener("animationstart", onAnimStart, true)
  doc.addEventListener("play", onVideoPlay, true)

  const win = doc.defaultView
  let destroyed = false
  let timer: ReturnType<typeof setInterval> | undefined
  const stopPoll = () => {
    if (timer !== undefined) {
      clearInterval(timer)
      timer = undefined
    }
  }
  queueMicrotask(() => {
    if (destroyed) return
    scan()
    if (!detected && win) timer = setInterval(scan, 1000)
  })

  let cachedDuration: number | undefined
  const computeDuration = (): number => {
    if (cachedDuration !== undefined) return cachedDuration
    let maxSec = 0
    for (const anim of pageAnimations(doc)) {
      if ("transitionProperty" in anim) continue
      const d = Number(anim.effect?.getTiming?.().duration)
      if (Number.isFinite(d) && d > 0) maxSec = Math.max(maxSec, d / 1000)
    }
    for (const v of pageVideos(doc)) {
      if (Number.isFinite(v.duration) && v.duration > 0) maxSec = Math.max(maxSec, v.duration)
    }
    const tl = pageGsap(doc)
    const active = tl?.getChildren?.(true, true, true)?.filter((c) => c.isActive?.()) ?? []
    for (const child of active) {
      const d = Number(child.duration?.())
      if (Number.isFinite(d) && d > 0 && d < 3600) maxSec = Math.max(maxSec, d)
    }
    const value = maxSec > 0 ? Number(maxSec.toFixed(2)) : 2
    cachedDuration = value
    queueMicrotask(() => {
      cachedDuration = undefined
    })
    return value
  }

  const readCurrentTime = (): number => {
    const dur = computeDuration()
    for (const anim of pageAnimations(doc)) {
      if ("transitionProperty" in anim) continue
      const ct = Number(anim.currentTime)
      if (Number.isFinite(ct)) {
        const sec = ct / 1000
        return dur > 0 ? ((sec % dur) + dur) % dur : Math.max(0, sec)
      }
    }
    for (const v of pageVideos(doc)) {
      if (Number.isFinite(v.currentTime)) return Math.min(dur, Math.max(0, v.currentTime))
    }
    const tl = pageGsap(doc)
    const t = Number(tl?.time?.())
    if (Number.isFinite(t) && dur > 0) return ((t % dur) + dur) % dur
    return 0
  }

  return {
    detected: () => detected,
    duration: computeDuration,
    currentTime: readCurrentTime,
    setPaused(next: boolean) {
      if (paused === next) return
      paused = next
      if (paused) {
        applyPauseToCurrent()
        ensureFreezeStyle()
      } else {
        removeFreezeStyle()
        for (const anim of pausedAnims) {
          const saved = savedAnims.get(anim)
          if (saved && !saved.wasRunning) continue
          try {
            anim.playbackRate = (saved?.playbackRate ?? 1) * speed
            anim.play()
          } catch {
            // Ignore removed animations.
          }
        }
        pausedAnims.clear()
        for (const v of pausedVideos) {
          const saved = savedVideos.get(v)
          if (saved && !saved.wasPlaying) continue
          try {
            v.playbackRate = (saved?.playbackRate ?? 1) * speed
            void v.play()
          } catch {
            // Ignore autoplay-blocked resumes.
          }
        }
        pausedVideos.clear()
        if (pausedGsap) {
          const tl = pageGsap(doc)
          const saved = savedGsap
          tl?.timeScale?.((saved?.timeScale ?? 1) * speed)
          if (!saved || saved.wasPlaying) tl?.play?.()
          pausedGsap = false
        }
      }
      opts.onMotion?.({ paused, speed })
    },
    seek(seconds: number) {
      const sec = Math.max(0, seconds)
      if (!paused) {
        paused = true
        applyPauseToCurrent()
        ensureFreezeStyle()
        opts.onMotion?.({ paused, speed })
      }
      const ms = sec * 1000
      for (const anim of pageAnimations(doc)) {
        if ("transitionProperty" in anim) continue
        try {
          const saved = rememberAnim(anim)
          anim.pause()
          if (saved.wasRunning) pausedAnims.add(anim)
          anim.currentTime = ms
        } catch {
          // Ignore unseekable animations.
        }
      }
      for (const v of pageVideos(doc)) {
        try {
          const saved = rememberVideo(v)
          v.pause()
          if (saved.wasPlaying) pausedVideos.add(v)
          v.currentTime = sec
        } catch {
          // Ignore unseekable media.
        }
      }
      const tl = pageGsap(doc)
      if (tl) {
        const saved = rememberGsap(tl)
        tl.pause?.()
        tl.time?.(sec)
        if (saved.wasPlaying) pausedGsap = true
      }
    },
    setSpeed(next: number) {
      const clamped = Math.min(2, Math.max(0.1, Number(next.toFixed(2))))
      if (!Number.isFinite(clamped) || clamped === speed) return
      speed = clamped
      applySpeed(speed)
      opts.onMotion?.({ paused, speed })
    },
    destroy() {
      destroyed = true
      stopPoll()
      doc.removeEventListener("animationstart", onAnimStart, true)
      doc.removeEventListener("play", onVideoPlay, true)
      removeFreezeStyle()
      for (const [anim, saved] of savedAnims) {
        try {
          anim.playbackRate = saved.playbackRate
          if (paused && pausedAnims.has(anim) && saved.wasRunning) anim.play()
        } catch {}
      }
      for (const [v, saved] of savedVideos) {
        try {
          v.playbackRate = saved.playbackRate
          if (paused && pausedVideos.has(v) && saved.wasPlaying) void v.play()
        } catch {}
      }
      if (savedGsap) {
        const tl = pageGsap(doc)
        tl?.timeScale?.(savedGsap.timeScale)
        if (paused && pausedGsap && savedGsap.wasPlaying) tl?.play?.()
      }
      savedAnims.clear()
      savedVideos.clear()
      savedGsap = undefined
      pausedAnims.clear()
      pausedVideos.clear()
      pausedGsap = false
      paused = false
      speed = 1
    },
  }
}
