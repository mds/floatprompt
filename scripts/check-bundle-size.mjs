// Verifies built bundle sizes in dist/ stay within budgeted ceilings (raw KB) and prints raw + gzip KB.

import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"

const root = fileURLToPath(new URL("..", import.meta.url))

/** @type {Array<{ file: string; maxKb: number }>} */
const BUDGETS = [
  { file: "dist/index.js", maxKb: 6 },
  { file: "dist/noop.js", maxKb: 18 },
  { file: "dist/auto.js", maxKb: 25 },
  { file: "dist/production.js", maxKb: 18 },
  { file: "dist/panel.js", maxKb: 1650 },
  { file: "dist/floatprompt.global.min.js", maxKb: 1350 },
  { file: "dist/floatprompt.css", maxKb: 165 },
  { file: "dist/cli.js", maxKb: 560 },
]

const rows = []
const failures = []

for (const { file, maxKb } of BUDGETS) {
  const fullPath = path.join(root, file)
  if (!existsSync(fullPath)) {
    failures.push(`Missing build artifact: ${file} (run npm run build first)`)
    rows.push({ file, raw: "MISSING", gzip: "-", ceiling: `${maxKb.toFixed(1)} KB`, status: "FAIL" })
    continue
  }

  const buf = readFileSync(fullPath)
  const rawKb = buf.length / 1024
  const gzipKb = gzipSync(buf).length / 1024
  const ok = rawKb <= maxKb
  if (!ok) {
    failures.push(`${file} is ${rawKb.toFixed(2)} KB raw, exceeding ceiling of ${maxKb.toFixed(1)} KB (+${(rawKb - maxKb).toFixed(2)} KB)`)
  }
  rows.push({
    file,
    raw: `${rawKb.toFixed(2)} KB`,
    gzip: `${gzipKb.toFixed(2)} KB`,
    ceiling: `${maxKb.toFixed(1)} KB`,
    status: ok ? "OK" : "OVER",
  })
}

const colWidths = {
  file: Math.max("File".length, ...rows.map((r) => r.file.length)),
  raw: Math.max("Raw".length, ...rows.map((r) => r.raw.length)),
  gzip: Math.max("Gzip".length, ...rows.map((r) => r.gzip.length)),
  ceiling: Math.max("Ceiling".length, ...rows.map((r) => r.ceiling.length)),
  status: Math.max("Status".length, ...rows.map((r) => r.status.length)),
}

const fmt = (r) =>
  `${r.file.padEnd(colWidths.file)}  ${r.raw.padStart(colWidths.raw)}  ${r.gzip.padStart(colWidths.gzip)}  ${r.ceiling.padStart(colWidths.ceiling)}  ${r.status.padEnd(colWidths.status)}`

console.log(fmt({ file: "File", raw: "Raw", gzip: "Gzip", ceiling: "Ceiling", status: "Status" }))
console.log(
  `${"-".repeat(colWidths.file)}  ${"-".repeat(colWidths.raw)}  ${"-".repeat(colWidths.gzip)}  ${"-".repeat(colWidths.ceiling)}  ${"-".repeat(colWidths.status)}`,
)
for (const row of rows) {
  console.log(fmt(row))
}

if (failures.length > 0) {
  console.error("\nBundle size gate failed:")
  for (const msg of failures) console.error(`  - ${msg}`)
  process.exit(1)
}

console.log(`\nBundle size gate passed (${rows.length}/${rows.length} artifacts within budget).`)
