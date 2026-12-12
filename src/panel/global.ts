// Browser IIFE entry (dist/floatprompt.global.js): exposes the full engine on window.FloatPrompt with floatPrompt()
// enabled by default on local hosts (auto.ts).

export * from "./index.ts"
export { floatPrompt, type FloatPromptAutoOptions } from "./auto.ts"
