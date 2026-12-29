// Keeps the consumer FloatPrompt skill, skills.sh.json, framework exports, and declaration.schema.json in lockstep.

import { existsSync, readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { checkRules } from "../src/panel/cli.ts"
import schema from "../src/panel/declaration.schema.json" with { type: "json" }
import { COMPONENT_PATTERNS, KNOWN_OPTION_ICONS, SECTION_ARCHETYPES } from "../src/panel/patterns.ts"
import * as primitives from "../src/panel/primitives/index.ts"
import { OPTION_ICONS } from "../src/panel/render/icons.ts"
import { expandShortForms } from "../src/panel/render/model.ts"
import { checkDeclaration } from "../src/panel/validate.ts"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
const skillDir = resolve(repoRoot, "skills/floatprompt-ui")

const CONSUMER_FILES = [
  "SKILL.md",
  "rules.md",
  "organizing.md",
  "setup.md",
  "references/build-panel.md",
  "references/apply-values.md",
  "references/report-a-bug.md",
]

const FRAMEWORK_ADAPTERS = [
  { pkg: "floatprompt/react", entry: "src/react.ts", fn: "useFloatPrompt" },
  { pkg: "floatprompt/next", entry: "src/next.ts", fn: "useFloatPrompt" },
  { pkg: "floatprompt/vue", entry: "src/vue.ts", fn: "useFloatPrompt" },
  { pkg: "floatprompt/svelte", entry: "src/svelte.svelte.ts", fn: "createFloatPrompt" },
  { pkg: "floatprompt/solid", entry: "src/solid.ts", fn: "createFloatPrompt" },
]

function relativeMarkdownLinks(md: string): string[] {
  const withoutCode = md.replace(/```[\s\S]*?```/g, "")
  const links: string[] = []
  for (const m of withoutCode.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const href = (m[1] ?? "").split("#")[0] ?? ""
    if (!href || /^(?:https?:|mailto:|#)/.test(href)) continue
    links.push(href)
  }
  return links
}

describe("Consumer skill and schema parity", () => {
  it("skills.sh.json points to a valid floatprompt-ui SKILL.md", () => {
    const configPath = resolve(repoRoot, "skills.sh.json")
    expect(existsSync(configPath)).toBe(true)
    const config = JSON.parse(readFileSync(configPath, "utf8")) as { paths?: string[] }
    expect(Array.isArray(config.paths) && config.paths.length > 0).toBe(true)
    const found = config.paths!.some((p) => existsSync(resolve(repoRoot, p, "floatprompt-ui/SKILL.md")))
    expect(found).toBe(true)
  })

  it("validates SKILL.md YAML front matter and stays within the 100-line size budget", () => {
    const md = readFileSync(resolve(skillDir, "SKILL.md"), "utf8")
    const lines = md.trimEnd().split(/\r?\n/)
    expect(lines.length, "SKILL.md must stay <= 100 lines").toBeLessThanOrEqual(100)
    const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(md)
    expect(fmMatch, "SKILL.md must start with YAML front matter delimited by ---").not.toBeNull()
    const frontMatter = fmMatch![1]!
    const nameMatch = /^name:\s*(.+)$/m.exec(frontMatter)
    expect(nameMatch?.[1]?.trim()).toBe("floatprompt-ui")
    const descMatch = /^description:\s*(.+)$/m.exec(frontMatter)
    const description = descMatch?.[1]?.trim() ?? ""
    expect(description.length, "SKILL.md description must be non-empty").toBeGreaterThan(0)
    expect(description.length, "SKILL.md description must be <= 700 chars").toBeLessThanOrEqual(700)
  })

  it("documents every control type from declaration.schema.json in build-panel.md", () => {
    const types = schema.$defs.control.properties.type.enum as string[]
    const text = readFileSync(resolve(skillDir, "references/build-panel.md"), "utf8")
    for (const type of types) {
      expect(text, `build-panel.md is missing control type "${type}"`).toContain(`\`${type}\``)
    }
  })

  it("matches each framework adapter's real exported function in build-panel.md", () => {
    const buildPanel = readFileSync(resolve(skillDir, "references/build-panel.md"), "utf8")
    for (const fw of FRAMEWORK_ADAPTERS) {
      const source = readFileSync(resolve(repoRoot, fw.entry), "utf8")
      expect(source, `${fw.pkg} source should export ${fw.fn}`).toContain(`export function ${fw.fn}`)
      const importLine = `import { ${fw.fn} } from "${fw.pkg}"`
      expect(buildPanel, `build-panel.md missing ${importLine}`).toContain(importLine)
    }
  })

  it("every JSON control snippet and the complete example in references/build-panel.md pass schema and rule checks", () => {
    const buildPanel = readFileSync(resolve(skillDir, "references/build-panel.md"), "utf8")
    const blocks = [...buildPanel.matchAll(/```json\s*([\s\S]*?)```/g)].map((m) => m[1]!)
    expect(blocks.length).toBeGreaterThanOrEqual(10)
    for (const [i, block] of blocks.entries()) {
      const parsed = JSON.parse(block) as Record<string, unknown>
      const decl = "panel" in parsed ? parsed : { panel: "Snippet", groups: [{ label: "Sample", controls: { sample: parsed } }] }
      const expandProblems: string[] = []
      const expanded = expandShortForms(decl, expandProblems)
      expect(expandProblems, `Snippet #${i + 1} failed short-form expansion`).toEqual([])
      expect(checkDeclaration(expanded), `Snippet #${i + 1} failed declaration schema`).toEqual([])
      expect(checkRules(expanded), `Snippet #${i + 1} triggered rule warnings`).toEqual([])
    }
  })

  it("resolves every relative markdown link across consumer skill docs", () => {
    for (const rel of CONSUMER_FILES) {
      const file = resolve(skillDir, rel)
      const md = readFileSync(file, "utf8")
      for (const href of relativeMarkdownLinks(md)) {
        const target = resolve(dirname(file), href)
        expect(existsSync(target), `Broken link "${href}" in skills/floatprompt-ui/${rel}`).toBe(true)
      }
    }
  })

  it("contains zero deprecated product-naming phrases or em dashes in public docs and skill", () => {
    const publicDocs = [
      ...CONSUMER_FILES.map((rel) => ({ label: `skills/floatprompt-ui/${rel}`, path: resolve(skillDir, rel) })),
      { label: "README.md", path: resolve(repoRoot, "README.md") },
      { label: "floatprompt.md", path: resolve(repoRoot, "floatprompt.md") },
    ]
    const legacyPackage = new RegExp(["Float", "Panel|@float", "panel|npx float", "panel"].join(""))
    const legacyProduct = new RegExp(["FloatPrompt ", "for Web|FloatPrompt ", "for Mac|FloatPrompt is open source"].join(""))
    for (const doc of publicDocs) {
      const md = readFileSync(doc.path, "utf8")
      expect(md, `${doc.label} should use canonical package naming`).not.toMatch(legacyPackage)
      expect(md, `${doc.label} should use canonical FloatPrompt naming`).not.toMatch(legacyProduct)
      expect(md, `${doc.label} should not contain em dashes`).not.toContain("\u2014")
    }
  })

  it("contains zero dead Set as default or Copy prompt workflow instructions in consumer setup and apply docs", () => {
    for (const rel of ["setup.md", "references/apply-values.md"]) {
      const md = readFileSync(resolve(skillDir, rel), "utf8")
      expect(md, `skills/floatprompt-ui/${rel} should not reference dead Set as default workflow`).not.toMatch(/Set as default/i)
      expect(md, `skills/floatprompt-ui/${rel} should not reference dead Copy prompt button`).not.toMatch(/Copy prompt/i)
    }
  })

  it("documents every built-in OPTION_ICONS name in references/build-panel.md", () => {
    const buildPanel = readFileSync(resolve(skillDir, "references/build-panel.md"), "utf8")
    for (const name of Object.keys(OPTION_ICONS)) {
      expect(buildPanel, `build-panel.md is missing OPTION_ICONS name "${name}"`).toContain(`\`${name}\``)
    }
  })

  it("documents every exported internal UI primitive in repo AGENTS.md", () => {
    const agentsPath = resolve(repoRoot, "AGENTS.md")
    expect(existsSync(agentsPath), "repo root AGENTS.md should exist").toBe(true)
    const agents = readFileSync(agentsPath, "utf8")
    const exportedFns = Object.keys(primitives)
    expect(exportedFns.length).toBeGreaterThanOrEqual(10)
    for (const name of exportedFns) {
      expect(agents, `AGENTS.md is missing primitive "${name}" from src/panel/primitives/index.ts`).toContain(`\`${name}\``)
    }
  })

  it("uses only valid OPTION_ICONS names in build-panel.md JSON examples", () => {
    const buildPanel = readFileSync(resolve(skillDir, "references/build-panel.md"), "utf8")
    const blocks = [...buildPanel.matchAll(/```json\s*([\s\S]*?)```/g)].map((m) => m[1]!)
    const walk = (node: unknown) => {
      if (!node || typeof node !== "object") return
      if (Array.isArray(node)) {
        for (const item of node) walk(item)
        return
      }
      const obj = node as Record<string, unknown>
      if (obj.icons && typeof obj.icons === "object" && !Array.isArray(obj.icons)) {
        for (const iconName of Object.values(obj.icons as Record<string, unknown>)) {
          if (typeof iconName === "string" && !iconName.trim().startsWith("<svg")) {
            expect(iconName in OPTION_ICONS, `Unknown icon "${iconName}" in build-panel.md`).toBe(true)
          }
        }
      }
      for (const icon of [obj.icon, obj.startIcon, obj.endIcon]) {
        if (typeof icon === "string" && !icon.trim().startsWith("<svg")) {
          expect(icon in OPTION_ICONS, `Unknown icon "${icon}" in build-panel.md`).toBe(true)
        }
      }
      for (const v of Object.values(obj)) walk(v)
    }
    for (const block of blocks) walk(JSON.parse(block))
  })

  it("keeps rules.md and COMPONENT_PATTERNS in lockstep with every canonical section and authored control type", () => {
    const rules = readFileSync(resolve(skillDir, "rules.md"), "utf8")
    for (const section of SECTION_ARCHETYPES) {
      expect(rules, `rules.md is missing canonical section "${section.id}"`).toContain(`\`${section.id}\``)
    }
    const patternTypes = new Set(COMPONENT_PATTERNS.map((p) => p.controlType))
    const authoredTypes = [
      "slider", "number", "switch", "tabs", "choice", "select", "color", "text", "textarea",
      "image", "playback", "pad", "spring", "gradient", "shadows", "border", "token", "switchgroup", "action",
    ]
    for (const type of authoredTypes) {
      expect(patternTypes.has(type), `COMPONENT_PATTERNS is missing control type "${type}"`).toBe(true)
    }
    for (const rel of CONSUMER_FILES) {
      const md = readFileSync(resolve(skillDir, rel), "utf8")
      expect(md, `skills/floatprompt-ui/${rel} must not mention Figma`).not.toMatch(/\bfigma\b/i)
    }
    expect([...KNOWN_OPTION_ICONS].sort()).toEqual(Object.keys(OPTION_ICONS).sort())
  })
})
