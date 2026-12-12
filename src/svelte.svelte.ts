// floatprompt/svelte: createFloatPrompt() for Svelte 5 ($state). Production builds resolve to ./svelte-noop.js.
// Imports only the lightweight runtime (gate + code values); auto.js and panel.js load dynamically on demand.

import { onMount } from "svelte"
import { declarationValues, mountLazyAdapter } from "./panel/runtime.ts"
import type { FloatPromptAutoOptions } from "./panel/auto.ts"
import type { Declaration, PlainValue } from "./panel/types.ts"

export type { Declaration, FloatPromptAutoOptions, PlainValue }

/** Svelte 5 rune helper that mounts a dev-gated panel declaration and returns reactive `$state` values. */
export function createFloatPrompt(
  name: string,
  declaration: Declaration | Record<string, unknown>,
  options: FloatPromptAutoOptions = {},
): Record<string, PlainValue> {
  const values: Record<string, PlainValue> = $state(declarationValues(declaration))
  const show = (next: Record<string, PlainValue>) => {
    for (const [id, value] of Object.entries(next)) if (values[id] !== value) values[id] = value
  }
  onMount(() => mountLazyAdapter(name, declaration, options, show))
  return values
}
