// Verifies the canonical FloatPrompt UI component patterns, section archetypes, CLI section/catalog commands,
// and advisory section-level checks.

import { describe, expect, it } from "vitest"
import { runUnifiedCli } from "../src/cli/index.ts"
import { CHOICE_MAX_OPTIONS } from "../src/panel/choose-control.ts"
import { checkRules, EXIT, run as runPanelCli } from "../src/panel/cli.ts"
import { COMPONENT_PATTERNS, listSectionIds, resolveSection, SECTION_ARCHETYPES, THRESHOLDS } from "../src/panel/patterns.ts"
import { expandShortForms } from "../src/panel/render/model.ts"
import { checkDeclaration } from "../src/panel/validate.ts"

function panelCli(...argv: string[]): { code: number; out: string; err: string } {
  const out: string[] = []
  const err: string[] = []
  const code = runPanelCli(argv, { cwd: process.cwd(), out: (l) => out.push(l), err: (l) => err.push(l) })
  return { code, out: out.join("\n"), err: err.join("\n") }
}

describe("Canonical component patterns and section archetypes", () => {
  it("aligns shared thresholds with chooseControl and keeps pattern priorities strictly sequential", () => {
    expect(CHOICE_MAX_OPTIONS).toBe(6)
    expect(THRESHOLDS.choiceMaxPlainOptions).toBe(CHOICE_MAX_OPTIONS)
    expect(COMPONENT_PATTERNS.map((p) => p.priority)).toEqual(COMPONENT_PATTERNS.map((_, i) => i + 1))
  })

  it("every component pattern example passes schema and rule checks with zero warnings", () => {
    for (const pattern of COMPONENT_PATTERNS) {
      if (!pattern.example) continue
      const decl = { panel: "Pattern", groups: [{ label: "Sample", open: true, controls: { sample: pattern.example } }] }
      const expandProblems: string[] = []
      const expanded = expandShortForms(decl, expandProblems)
      expect(expandProblems, `Pattern "${pattern.id}" expansion failed`).toEqual([])
      expect(checkDeclaration(expanded), `Pattern "${pattern.id}" schema failed`).toEqual([])
      expect(checkRules(expanded), `Pattern "${pattern.id}" rule warnings`).toEqual([])
    }
  })

  it("every section archetype group passes schema and rule checks with zero warnings", () => {
    expect(SECTION_ARCHETYPES.length).toBeGreaterThanOrEqual(15)
    for (const section of SECTION_ARCHETYPES) {
      const decl = { panel: section.label, header: true, pick: true, foot: { count: 0 }, groups: [section.group] }
      const expandProblems: string[] = []
      const expanded = expandShortForms(decl, expandProblems)
      expect(expandProblems, `Section "${section.id}" expansion failed`).toEqual([])
      expect(checkDeclaration(expanded), `Section "${section.id}" schema failed`).toEqual([])
      expect(checkRules(expanded), `Section "${section.id}" triggered rule warnings`).toEqual([])
    }
  })

  it("resolves canonical ids, labels, and aliases deterministically", () => {
    expect(resolveSection("typography")?.id).toBe("typography")
    expect(resolveSection("font")?.id).toBe("typography")
    expect(resolveSection("shadow")?.id).toBe("effects")
    expect(resolveSection("elevation")?.id).toBe("effects")
    expect(resolveSection("border")?.id).toBe("stroke")
    expect(resolveSection("radius")?.id).toBe("corners")
    expect(resolveSection("flex")?.id).toBe("auto-layout")
    expect(resolveSection("canvas")?.id).toBe("view")
    expect(resolveSection("rounds")?.id).toBe("navigation")
    expect(resolveSection("Design Tokens")?.id).toBe("tokens")
    expect(resolveSection("nonexistent")).toBeUndefined()
  })
})

describe("CLI section and catalog commands (zero fail modes)", () => {
  it("lists all sections when run with no name", () => {
    const res = panelCli("section")
    expect(res.code).toBe(EXIT.done)
    for (const id of listSectionIds()) {
      expect(res.out).toContain(id)
    }
  })

  it("emits valid TopGroup JSON for a named section or alias via both panel and unified CLI", () => {
    const res = runUnifiedCli(["section", "shadow"])
    expect(res.code).toBe(0)
    const group = JSON.parse(res.out) as { label: string; controls: Record<string, { type: string }> }
    expect(group.label).toBe("Effects")
    expect(group.controls.shadows?.type).toBe("shadows")
  })

  it("never fails harshly on an unknown section name, returning guidance with exit 0 (and valid JSON with --json)", () => {
    const res = panelCli("section", "mystery-panel")
    expect(res.code).toBe(EXIT.done)
    expect(res.out).toContain("Available sections:")
    expect(res.out).toContain("typography")

    const jsonRes = panelCli("section", "mystery-panel", "--json")
    expect(jsonRes.code).toBe(EXIT.done)
    expect(JSON.parse(jsonRes.out)).toMatchObject({ found: false, query: "mystery-panel" })
  })

  it("supports bare --token values and defaults value to first option when --options is given in choose", () => {
    const tok = panelCli("choose", "--space-4", "--options", "--space-2,--space-4,--space-6")
    expect(tok.code).toBe(EXIT.done)
    expect(JSON.parse(tok.out)).toMatchObject({ type: "token", value: "--space-4" })

    const inferred = panelCli("choose", "--options", "Cozy,Tight", "--label", "Density")
    expect(inferred.code).toBe(EXIT.done)
    expect(JSON.parse(inferred.out)).toEqual({ type: "tabs", label: "Density", value: "Cozy", options: ["Cozy", "Tight"] })
  })

  it("prints the full Need -> Component -> Section catalog in text and JSON", () => {
    const text = runUnifiedCli(["catalog"])
    expect(text.code).toBe(0)
    expect(text.out).toContain("NEED -> COMPONENT ROUTER")
    expect(text.out).toContain("CANONICAL SECTIONS")

    const json = runUnifiedCli(["catalog", "--json"])
    expect(json.code).toBe(0)
    const parsed = JSON.parse(json.out) as { components: unknown[]; sections: unknown[]; thresholds: Record<string, number> }
    expect(parsed.components.length).toBe(COMPONENT_PATTERNS.length)
    expect(parsed.sections.length).toBe(SECTION_ARCHETYPES.length)
    expect(parsed.thresholds.choiceMaxPlainOptions).toBe(6)
  })
})

describe("Advisory section checks in checkRules", () => {
  it("nudges on single-row chevron wells, repeated well prefixes, and copy inside Typography", () => {
    const warnings = checkRules({
      panel: "Audit",
      groups: [
        {
          label: "Card",
          controls: {
            lonely: {
              type: "group",
              label: "Padding",
              controls: {
                pad: { type: "slider", label: "Padding size", value: 16, min: 0, max: 64 },
              },
            },
          },
        },
        {
          label: "Typography",
          controls: {
            headline: { type: "text", label: "Headline", value: "Hello" },
          },
        },
      ],
    })
    const combined = warnings.map((w) => w.words).join("\n")
    expect(combined).toContain("Single-row chevron well")
    expect(combined).toContain('Drop repeated group or well name "Padding"')
    expect(combined).toContain("separate from Typography styling")
  })
})
