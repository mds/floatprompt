// A page's own code, bundled by gate.spec.ts with and without the "production" export condition: it imports FloatPrompt
// by its package name, the way an app does, and says what floatPrompt() did.

import { floatPrompt } from "floatprompt/auto"

const panel = floatPrompt("card", { panel: "Card", controls: { radius: [12, 0, 32], visible: true } })
Object.assign(window, {
  result: { enabled: floatPrompt.enabled(), drawn: panel.drawn, values: panel.values, roots: document.querySelectorAll("[data-floatprompt]").length },
})
