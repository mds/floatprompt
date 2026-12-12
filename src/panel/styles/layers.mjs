// Single source of truth for FloatPrompt's ordered CSS layers.
// Used by scripts/build.mjs to concatenate dist/floatprompt.css; mirrored in adopt.ts (verified by test/lint.test.ts).

export const STYLE_LAYERS = [
  "00-derived.css",
  "01-reset.css",
  "02-surfaces.css",
  "03-layout.css",
  "04-primitives.css",
  "05-controls.css",
  "06-overlays.css",
]
