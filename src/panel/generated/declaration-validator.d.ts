// Types for the generated validator (scripts/build-validator.mjs).

export interface DeclarationValidator {
  (data: unknown): boolean
  errors?: Array<{ instancePath: string; keyword: string; message?: string; params: Record<string, unknown> }> | null
}

export declare const validate: DeclarationValidator
export default validate
