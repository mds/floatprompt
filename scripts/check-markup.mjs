// Copy and markup linter. Scans src/**/*.{ts,js,css,json} and fails on:
// - an em dash anywhere: panel copy, comments and code alike use plain punctuation;
// - a title attribute in markup: hover hints are ui-tooltip. The one exception is a cut label's own full words:
//   a title whose value is the label's words, on a line drawing the label part itself
//   (class="floatprompt-label ...") and nothing else;
// - a role attribute in markup: UI SDK's parts carry every role, so a hand-written one beside them is a bug.
// Run it with `npm run lint:markup`. Exits 1 and lists each problem with its file and line.

import { readFileSync, readdirSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

const EM_DASH = "\u2014"

/** A cut label's title: exactly one title on the line, written as title="${words}", inside a tag whose class starts
 * with floatprompt-label. Anything else with a title still fails. */
export function isCutLabelTitle(line) {
  const titles = line.match(/\stitle=["']/g) ?? []
  return titles.length === 1 && /<[a-z-]+ class="floatprompt-label[^"]*" title="\$\{words\}"/.test(line)
}

/** Whether a file is allowed to author raw primitive markup directly (only primitives/ and custom-element definitions). */
const isPrimitiveOwner = (file) => {
  const norm = file.replace(/\\/g, "/")
  return /(?:^|\/)primitives\//.test(norm) || /(?:^|\/)parts\/ui\.ts$/.test(norm)
}

/** Whether a line is a plain TypeScript/JS comment (not authored markup). */
const isCommentLine = (line) => /^\s*(?:\/\/|\/\*|\*)/.test(line)

/** Each rule: what it finds, and what to do instead. */
export const RULES = [
  { name: "em-dash", test: (line) => line.includes(EM_DASH), message: "An em dash. Use a comma, a colon, a period or parentheses." },
  { name: "title-attribute", test: (line) => /\stitle=["']/.test(line) && !isCutLabelTitle(line), message: "A title attribute. Hover hints are ui-tooltip." },
  { name: "role-attribute", test: (line) => /\srole=["']/.test(line), message: "A role attribute. UI SDK's parts carry every role." },
  { name: "raw-ui-tag", test: (line) => /<\/?ui-[a-z]/.test(line), message: "An unprefixed <ui-*> tag. Use FloatPrompt's prefixed <floatprompt-*> parts from src/parts/ui.ts." },
  { name: "ui-sdk-internal-import", test: (line) => /from\s+["']@ui-sdk\/[^"']*\/internal\b/.test(line), message: "An @ui-sdk internal import. Use public @ui-sdk/core/* or @ui-sdk/web exports only." },
  { name: "ui-sdk-unprefixed-import", test: (line) => /(?:import|from)\s+["']@ui-sdk\/web\/[^"']+["']/.test(line), message: "Direct @ui-sdk/web/* side-effect import registers unprefixed ui-* tags. Register floatprompt-* parts in src/parts/ui.ts." },
  { name: "no-shadow-root", test: (line) => /\.attachShadow\s*\(/.test(line), message: "Shadow root creation. FloatPrompt draws directly into document.body under [data-floatprompt]." },
  { name: "no-explorations-import", test: (line) => /\b(?:import|from)\s+["'][^"']*explorations\//.test(line), message: "Import from explorations/. Nothing in src/ may depend on local explorations/." },
  {
    name: "raw-primitive-slider",
    test: (line, file) => !isPrimitiveOwner(file) && !isCommentLine(line) && /<floatprompt-slider(?:\s|>)/.test(line) && !line.includes("floatprompt-scrubber"),
    message: "Hand-authored <floatprompt-slider> outside src/panel/primitives/. Use sliderMarkup() or inlineSliderRowMarkup().",
  },
  {
    name: "raw-primitive-tooltip",
    test: (line, file) => !isPrimitiveOwner(file) && !isCommentLine(line) && /<floatprompt-tooltip(?:\s|>)/.test(line),
    message: "Hand-authored <floatprompt-tooltip> outside src/panel/primitives/. Use tip() or iconActionMarkup().",
  },
  {
    name: "raw-primitive-segmented",
    test: (line, file) => !isPrimitiveOwner(file) && !isCommentLine(line) && /<floatprompt-segmented-control(?:\s|>)/.test(line),
    message: "Hand-authored <floatprompt-segmented-control> outside src/panel/primitives/. Use segmentedMarkup().",
  },
  {
    name: "raw-primitive-swatch",
    test: (line, file) => !isPrimitiveOwner(file) && !isCommentLine(line) && /class="floatprompt-swatch(?:\s|")/.test(line),
    message: "Hand-authored .floatprompt-swatch outside src/panel/primitives/. Use swatchMarkup().",
  },
]

export const EXTENSIONS = [".ts", ".js", ".css", ".json"]

/** The problems in one file's text, each with its line number. */
export function findProblems(text, file = "") {
  const problems = []
  text.split("\n").forEach((line, i) => {
    for (const rule of RULES) {
      if (rule.test(line, file)) problems.push({ file, line: i + 1, rule: rule.name, message: rule.message })
    }
  })
  return problems
}

/** Every file under dir with one of the extensions (excluding synced src/floatprompt.js). */
export function listFiles(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listFiles(path))
    else if (EXTENSIONS.some((ext) => entry.name.endsWith(ext))) {
      const norm = path.replace(/\\/g, "/")
      if (norm === "src/floatprompt.js" || norm.endsWith("/src/floatprompt.js")) continue
      files.push(path)
    }
  }
  return files
}

/** Checks every file under dir and returns the problems. */
export function checkDir(dir) {
  return listFiles(dir).flatMap((file) => findProblems(readFileSync(file, "utf8"), file))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url))
  const src = join(root, "src")
  const problems = checkDir(src)
  for (const p of problems) console.error(`${relative(root, p.file)}:${p.line}  ${p.rule}  ${p.message}`)
  if (problems.length) {
    console.error(`\n${problems.length} problem${problems.length === 1 ? "" : "s"}.`)
    process.exit(1)
  }
  console.log(`Copy and markup check: ${listFiles(src).length} files, no problems.`)
}
