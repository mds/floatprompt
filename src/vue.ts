// floatprompt/vue: useFloatPrompt() composable for Vue 3. Production builds resolve to ./vue-noop.js.
// Imports only the lightweight runtime (gate + code values); auto.js and panel.js load dynamically on demand.

import { computed, onMounted, onUnmounted, shallowRef, type ComputedRef } from "vue"
import { declarationValues, mountLazyAdapter } from "./panel/runtime.ts"
import type { FloatPromptAutoOptions } from "./panel/auto.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"

export type { Declaration, FloatPromptAutoOptions, PlainValue }

/** Vue 3 composable that mounts a dev-gated panel declaration and returns a reactive ref of control values. */
export function useFloatPrompt(
  name: string,
  declaration: Declaration | Record<string, unknown>,
  options: FloatPromptAutoOptions = {},
): ComputedRef<Record<string, PlainValue>> {
  const values = shallowRef<Record<string, PlainValue>>(declarationValues(declaration))
  let cleanup: (() => void) | undefined
  onMounted(() => {
    cleanup = mountLazyAdapter(name, declaration, options, (next) => {
      values.value = next
    })
  })
  onUnmounted(() => {
    cleanup?.()
    cleanup = undefined
  })
  return computed(() => values.value)
}
