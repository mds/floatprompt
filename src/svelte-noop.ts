// Production no-op for floatprompt/svelte.

import { declarationValues } from "./panel/code-values.ts"
import type { FloatPromptAutoOptions } from "./panel/auto.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"

export type { Declaration, FloatPromptAutoOptions, PlainValue }

export function createFloatPrompt(_name: string, declaration: Declaration | Record<string, unknown>, _options?: FloatPromptAutoOptions): Record<string, PlainValue> {
  return declarationValues(declaration)
}
