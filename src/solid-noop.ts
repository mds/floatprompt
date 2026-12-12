// Production no-op for floatprompt/solid.

import type { Accessor } from "solid-js"
import { declarationValues } from "./panel/code-values.ts"
import type { FloatPromptAutoOptions } from "./panel/auto.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"

export type { Declaration, FloatPromptAutoOptions, PlainValue }

export function createFloatPrompt(_name: string, declaration: Declaration | Record<string, unknown>, _options?: FloatPromptAutoOptions): Accessor<Record<string, PlainValue>> {
  const staticValues = declarationValues(declaration)
  return () => staticValues
}
