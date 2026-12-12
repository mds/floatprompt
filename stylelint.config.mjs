// Stylelint for FloatPrompt's stylesheet (src/**/*.css): no color, size, space, radius, shadow or duration outside a
// token. These properties take only var(--fp-*) tokens, a color-mix() of tokens, or one of a few keywords. The tokens
// come from packages/tokens (docs/build-plan.md, "Lint for the Never lists").

const TOKEN = String.raw`var\(--fp-[a-z0-9-]+\)`
const PERCENT = String.raw`(?:\s+\d+(?:\.\d+)?%)?`
const MIX = String.raw`color-mix\(\s*in\s+(?:srgb|oklab|oklch)\s*,\s*${TOKEN}${PERCENT}\s*,\s*${TOKEN}${PERCENT}\s*\)`
const KEYWORD = String.raw`0|inherit|currentcolor|transparent|none|auto`
const ITEM = String.raw`(?:${TOKEN}|${MIX}|${KEYWORD})`

/** The keywords allowed bare, beside tokens. */
export const ALLOWED_KEYWORDS = ["0", "inherit", "currentColor", "transparent", "none", "auto"]

/** A whole value made only of tokens, mixes of tokens and the allowed keywords, separated by spaces or commas. */
export const TOKENS_ONLY = `/^${ITEM}(?:[\\s,]+${ITEM})*$/i`

/** A transition or animation shorthand with no duration written as a raw number (its times must be tokens). */
export const NO_RAW_DURATION = String.raw`/^(?!.*(?:^|[\s,(])[+-]?(?:\d+\.?\d*|\.\d+)m?s(?:$|[\s,)])).+$/i`

export const STRICT_PROPERTIES = [
  "/color$/",
  "background",
  "fill",
  "stroke",
  "/radius$/",
  "/^(?:row-|column-)?gap$/",
  "/^padding/",
  "/^margin/",
  "font-size",
  "box-shadow",
  "/^(?:transition|animation)-duration$/",
  "/^(?:transition|animation)$/",
]

export default {
  plugins: ["stylelint-declaration-strict-value"],
  rules: {
    "scale-unlimited/declaration-strict-value": [
      STRICT_PROPERTIES,
      {
        ignoreVariables: false,
        ignoreFunctions: false,
        ignoreValues: {
          "": [TOKENS_ONLY],
          "/^(?:transition|animation)$/": [TOKENS_ONLY, NO_RAW_DURATION],
        },
        disableFix: true,
        message: 'Use a FloatPrompt token, var(--fp-*), for ${property}, not "${value}". Bare values allowed: 0, inherit, currentColor, transparent, none, auto.',
      },
    ],
  },
}
