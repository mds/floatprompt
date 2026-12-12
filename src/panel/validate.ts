// Checks a declaration against declaration.schema.json before anything draws, and says what's wrong in plain words.
// The validator is compiled from the schema at build time (scripts/build-validator.mjs).

import { validate } from "./generated/declaration-validator.js"

/** One schema problem, as the validator reports it. */
export interface SchemaProblem {
  instancePath: string
  keyword: string
  message?: string
  params: Record<string, unknown>
}

/** Each problem as "where: what", like "/controls/radius: must have required property 'max'". Drops noisy AJV `if/then` wrappers and cascading `unevaluatedProperties` side effects when a specific leaf error exists, and deduplicates identical lines. */
export function explainProblems(errors: readonly SchemaProblem[] | null | undefined): string[] {
  const list = errors ?? []
  const primary = list.filter((e) => e.keyword !== "if" && e.keyword !== "unevaluatedProperties")
  const kept = list.filter((e) => {
    if (e.keyword !== "if" && e.keyword !== "unevaluatedProperties") return true
    const p = e.instancePath
    return !primary.some((s) => s.instancePath === p || s.instancePath.startsWith(`${p}/`))
  })
  const seen = new Set<string>()
  const out: string[] = []
  for (const e of kept) {
    const extra =
      e.keyword === "unevaluatedProperties"
        ? ` (${String(e.params.unevaluatedProperty)})`
        : e.keyword === "additionalProperties"
          ? ` (${String(e.params.additionalProperty)})`
          : ""
    const line = `${e.instancePath || "/"}: ${e.message ?? e.keyword}${extra}`
    if (!seen.has(line)) {
      seen.add(line)
      out.push(line)
    }
  }
  return out
}

/** Checks a declaration. An empty list means it's valid. */
export function checkDeclaration(declaration: unknown): string[] {
  if (validate(declaration)) return []
  return explainProblems(validate.errors as SchemaProblem[] | null | undefined)
}
