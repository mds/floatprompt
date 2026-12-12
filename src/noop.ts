// Production no-op for `floatprompt`: bundles zero client or panel code while preserving every exported type/symbol.

import { declarationValues } from "./panel/code-values.ts"
import { inertPanel } from "./panel/inert.ts"
import { springToCss, springToCssTiming, springToMotion } from "./panel/spring.ts"
import type { FloatPromptAutoOptions } from "./panel/auto.ts"
import type { DeclareFromOptions } from "./panel/declare-from.ts"
import type { GateOptions } from "./panel/gate.ts"
import type { FloatChangeEventDetail, FloatPromptController, FloatPromptOptions } from "./panel/index.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"
import type { StartOptions } from "./index.ts"

export { declarationValues, springToCss, springToCssTiming, springToMotion }
export type { Declaration, DeclareFromOptions, FloatChangeEventDetail, FloatPromptAutoOptions, FloatPromptController, FloatPromptOptions, GateOptions, PlainValue, StartOptions }
export type * from "./panel/types.ts"

export function start(_options?: StartOptions): void {}
export function asksForFloat(_href?: string): boolean {
  return false
}
export function declareFrom(_element?: Element | null, _options?: DeclareFromOptions): Declaration {
  return { panel: "Element", controls: {} }
}
export function floatPrompt(name: string, declaration: Declaration | Record<string, unknown>, _options?: FloatPromptAutoOptions): FloatPromptController {
  return inertPanel(name, declaration)
}
floatPrompt.enabled = (_options?: GateOptions): boolean => false
