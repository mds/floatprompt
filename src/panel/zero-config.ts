// Zero-config panel boot on local dev pages: opens FloatPrompt with Target, Comments, Grid/Rulers, Motion, and Copy even
// when a page declares zero custom controls. If the app mounts its own floatPrompt() / useFloatPrompt() panel, the
// auto shell yields immediately so the page always has one panel.

import { floatPrompt, type FloatPromptAutoOptions } from "./auto.ts"
import type { FloatPromptController } from "./index.ts"

const AUTO_KEY = "__floatpromptAutoPanel"
const REFS_KEY = "__floatpromptAutoRefs"
const AUTO_NAME = "__floatprompt_page__"
const PANEL_SELECTOR = '[data-floatprompt=""], [data-floatprompt="launcher"]'

interface AutoHost {
  [AUTO_KEY]?: FloatPromptController
  [REFS_KEY]?: number
}

function isControllerConnected(controller: FloatPromptController): boolean {
  if (!controller.drawn) return false
  if (controller.element && controller.element.isConnected === false) return false
  if (controller.launcher && controller.launcher.isConnected === false) return false
  return true
}

/** Whether the auto-mounted zero-config panel is currently mounted and connected to the DOM. */
export function isZeroConfigPanelMounted(): boolean {
  const host = globalThis as unknown as AutoHost
  const existing = host[AUTO_KEY]
  return Boolean(existing && isControllerConnected(existing))
}

/** Releases one caller's hold on the auto-mounted zero-config panel; destroys it when the last caller releases. */
export function releaseZeroConfigPanel(): void {
  const host = globalThis as unknown as AutoHost
  const existing = host[AUTO_KEY]
  if (!existing) {
    delete host[REFS_KEY]
    return
  }
  const nextRefs = Math.max(0, (host[REFS_KEY] ?? 1) - 1)
  if (nextRefs > 0) {
    host[REFS_KEY] = nextRefs
    return
  }
  delete host[REFS_KEY]
  delete host[AUTO_KEY]
  existing.destroy()
}

/** Mounts a zero-config panel when tools are visible and no custom FloatPrompt panel is already drawn. */
export function mountZeroConfigPanel(options: FloatPromptAutoOptions = {}): FloatPromptController | undefined {
  if (typeof window === "undefined" || typeof document === "undefined") return undefined
  if (!floatPrompt.enabled(options)) return undefined
  const host = globalThis as unknown as AutoHost
  const existing = host[AUTO_KEY]
  if (existing) {
    if (isControllerConnected(existing)) {
      host[REFS_KEY] = (host[REFS_KEY] ?? 0) + 1
      return existing
    }
    delete host[AUTO_KEY]
    delete host[REFS_KEY]
    existing.destroy()
  }
  if (document.querySelector(PANEL_SELECTOR)) return undefined
  const controller = floatPrompt(
    AUTO_NAME,
    {
      panel: "FloatPrompt",
      header: true,
      pick: true,
      foot: { count: 0 },
      controls: {},
    },
    options,
  )
  if (!controller.drawn) return undefined
  host[AUTO_KEY] = controller
  host[REFS_KEY] = 1
  return controller
}
