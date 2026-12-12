// Production no-op for floatprompt/vue.

import { computed, type ComputedRef } from "vue"
import { declarationValues } from "./panel/code-values.ts"
import type { FloatPromptAutoOptions } from "./panel/auto.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"

export type { Declaration, FloatPromptAutoOptions, PlainValue }

export function useFloatPrompt(_name: string, declaration: Declaration | Record<string, unknown>, _options?: FloatPromptAutoOptions): ComputedRef<Record<string, PlainValue>> {
  const staticValues = declarationValues(declaration)
  return computed(() => staticValues)
}
