// FloatPrompt production entrypoint ("production" export condition of floatprompt/auto): draws nothing and bundles zero
// UI code. floatPrompt() returns an inert handle exposing the declaration's code values. Exports match
// src/auto.ts 1:1 so any consumer import from floatprompt/auto builds cleanly in production.

import { declarationValues } from "./code-values.ts"
import { springToCss, springToCssTiming, springToMotion } from "./spring.ts"
import type { FloatPromptAutoOptions } from "./auto.ts"
import type { DeclareFromOptions } from "./declare-from.ts"
import type { GateOptions } from "./gate.ts"
import type { FloatChangeEventDetail, FloatPromptController, FloatPromptOptions } from "./index.ts"
import { inertPanel } from "./inert.ts"
import type { Declaration } from "./types.ts"

export { declarationValues, springToCss, springToCssTiming, springToMotion }
export type { DeclareFromOptions, FloatChangeEventDetail, FloatPromptAutoOptions, FloatPromptController, FloatPromptOptions, GateOptions }
export type * from "./types.ts"

/** Never asks for `?float` in a production build. */
export function asksForFloat(_href?: string): boolean {
  return false
}

/** Inert stub in a production build: never inspects the DOM or bundles declareFrom's engine. */
export function declareFrom(_element?: Element | null, _options?: DeclareFromOptions): Declaration {
  return { panel: "Element", controls: {} }
}

/** Draws nothing in a production build, and returns the declaration's code values. */
export function floatPrompt(name: string, declaration: Declaration | Record<string, unknown>, _options?: FloatPromptAutoOptions): FloatPromptController {
  return inertPanel(name, declaration)
}

/** Never in a production build. */
floatPrompt.enabled = (_options?: GateOptions): boolean => false
