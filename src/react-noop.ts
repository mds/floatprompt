"use client"
// Production no-op for floatprompt/react and floatprompt/next.

import { declarationValues } from "./panel/code-values.ts"
import type { FloatPromptAutoOptions } from "./panel/auto.ts"
import type { GateOptions } from "./panel/gate.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"
import type { FloatPromptProps } from "./react.ts"

export type { Declaration, FloatPromptAutoOptions, FloatPromptProps, GateOptions, PlainValue }

export function FloatPrompt(_props?: FloatPromptProps): null {
  return null
}

export function useFloatPrompt(_name: string, declaration: Declaration | Record<string, unknown>, _options?: FloatPromptAutoOptions): Record<string, PlainValue> {
  return declarationValues(declaration)
}

export default FloatPrompt
