"use client"
// floatprompt/next: the same React tools for the Next.js App and Pages Routers, behind a client boundary.

import { useFloatPrompt as useReactFloatPrompt, type Declaration, type FloatPromptAutoOptions, type PlainValue } from "./react.ts"

export { default, FloatPrompt } from "./react.ts"
export type { Declaration, FloatPromptAutoOptions, FloatPromptProps, GateOptions, PlainValue } from "./react.ts"

/** Mounts a panel declaration in development and returns its live control values. */
export function useFloatPrompt(name: string, declaration: Declaration | Record<string, unknown>, options: FloatPromptAutoOptions = {}): Record<string, PlainValue> {
  return useReactFloatPrompt(name, declaration, options)
}
