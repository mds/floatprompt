// One schema validator for the tests, and a plain-words form of its errors.

import { Ajv2020, type ErrorObject } from "ajv/dist/2020.js"
import declarationSchema from "../src/panel/declaration.schema.json" with { type: "json" }

const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true, strictRequired: false })
export const validate = ajv.compile(declarationSchema)

/** Each error as "where: what", like "/controls/radius: must have required property 'max'". */
export function explain(errors: ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map((e) => {
    const extra = e.keyword === "unevaluatedProperties"
      ? ` (${String((e.params as { unevaluatedProperty?: string }).unevaluatedProperty)})`
      : e.keyword === "additionalProperties"
        ? ` (${String((e.params as { additionalProperty?: string }).additionalProperty)})`
        : ""
    return `${e.instancePath || "/"}: ${e.message ?? e.keyword}${extra}`
  })
}

/** Validates a declaration and returns its errors in plain words; an empty list means it's valid. */
export function check(declaration: unknown): string[] {
  return validate(declaration) ? [] : explain(validate.errors)
}
