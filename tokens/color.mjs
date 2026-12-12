// Works out a CSS color-mix() in srgb, the only kind the tokens use, to a hex. Used for the flat JSON's resolved
// values; the CSS itself always keeps the color-mix.

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

export function parseHex(text) {
  const m = HEX.exec(text.trim())
  if (!m) return null
  let h = m[1]
  if (h.length <= 4) h = [...h].map((c) => c + c).join("")
  const n = (i) => parseInt(h.slice(i, i + 2), 16)
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 }
}

// Split a function's arguments on top-level commas.
function args(inner) {
  const out = []
  let depth = 0, start = 0
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]
    if (c === "(") depth++
    else if (c === ")") depth--
    else if (c === "," && depth === 0) { out.push(inner.slice(start, i).trim()); start = i + 1 }
  }
  out.push(inner.slice(start).trim())
  return out
}

// "<color> <p>%" or "<color>": the color and its percentage, if given.
function part(text) {
  const m = /^(.*\S)\s+(-?[\d.]+)%$/.exec(text)
  return m ? { color: evaluate(m[1]), p: Number(m[2]) } : { color: evaluate(text), p: null }
}

export function evaluate(text) {
  text = text.trim()
  const hex = parseHex(text)
  if (hex) return hex
  if (!text.startsWith("color-mix(") || !text.endsWith(")")) throw new Error(`can't work out the color ${text}`)
  const [space, first, second] = args(text.slice("color-mix(".length, -1))
  if (space !== "in srgb") throw new Error(`only srgb mixes are worked out: ${text}`)
  const a = part(first), b = part(second)
  let p1 = a.p, p2 = b.p
  if (p1 == null && p2 == null) { p1 = 50; p2 = 50 }
  else if (p1 == null) p1 = 100 - p2
  else if (p2 == null) p2 = 100 - p1
  const sum = p1 + p2
  const w1 = p1 / sum, w2 = p2 / sum
  // CSS mixes with premultiplied alpha.
  const alpha = a.color.a * w1 + b.color.a * w2
  const ch = (k) => (alpha === 0 ? 0 : (a.color[k] * a.color.a * w1 + b.color[k] * b.color.a * w2) / alpha)
  const scale = sum < 100 ? sum / 100 : 1
  return { r: ch("r"), g: ch("g"), b: ch("b"), a: alpha * scale }
}

export function toHex({ r, g, b, a }) {
  const two = (n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0")
  return `#${two(r)}${two(g)}${two(b)}${a < 1 ? two(a * 255) : ""}`
}

export const mixToHex = (text) => toHex(evaluate(text))
