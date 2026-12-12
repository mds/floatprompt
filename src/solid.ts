// floatprompt/solid: createFloatPrompt() for Solid. Production builds resolve to ./solid-noop.js.
// Imports only the lightweight runtime (gate + code values); auto.js and panel.js load dynamically on demand.

import { createSignal, onCleanup, onMount, type Accessor } from "solid-js"
import { declarationValues, mountLazyAdapter } from "./panel/runtime.ts"
import type { FloatPromptAutoOptions } from "./panel/auto.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"

export type { Declaration, FloatPromptAutoOptions, PlainValue }

/** Solid helper that mounts a dev-gated panel declaration and returns a signal accessor of live control values. */
export function createFloatPrompt(
  name: string,
  declaration: Declaration | Record<string, unknown>,
  options: FloatPromptAutoOptions = {},
): Accessor<Record<string, PlainValue>> {
  const [values, setValues] = createSignal<Record<string, PlainValue>>(declarationValues(declaration))
  let cleanup: (() => void) | undefined
  onMount(() => {
    cleanup = mountLazyAdapter(name, declaration, options, setValues)
  })
  onCleanup(() => {
    cleanup?.()
    cleanup = undefined
  })
  return values
}
