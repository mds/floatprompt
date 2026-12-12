// The lint for the Never lists works: Stylelint allows only tokens, and the copy and markup check finds em dashes,
// title attributes and role attributes.

import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import stylelint from "stylelint"
import { describe, expect, it } from "vitest"
import config from "../stylelint.config.mjs"
import { checkDir, findProblems } from "../scripts/check-markup.mjs"
import { STYLE_LAYERS } from "../src/panel/styles/layers.mjs"

async function lintCss(code: string): Promise<string[]> {
  const result = await stylelint.lint({ code, config, codeFilename: "src/sample.css" })
  return (result.results[0]?.warnings ?? []).map((w) => w.text)
}

describe("Stylelint: only tokens", () => {
  it("allows tokens, mixes of tokens and the bare keywords", async () => {
    const css = `[data-floatprompt] .x {
      color: var(--fp-text);
      background: var(--fp-control);
      background-color: color-mix(in srgb, var(--fp-control), var(--fp-hover) 40%);
      border-radius: var(--fp-radius);
      gap: var(--fp-gap);
      padding: 0 var(--fp-indent);
      margin: 0;
      margin-left: auto;
      font-size: var(--fp-text-size);
      box-shadow: none;
      border-color: currentColor;
      outline-color: transparent;
      fill: inherit;
      transition: background var(--fp-fast) var(--fp-ease);
      transition-duration: var(--fp-fast);
      width: 236px;
    }`
    expect(await lintCss(css)).toEqual([])
  })

  it.each([
    ["color", "#fff"],
    ["background", "rgb(0 0 0)"],
    ["background-color", "color-mix(in srgb, #fff, var(--fp-hover))"],
    ["border-radius", "6px"],
    ["border-top-left-radius", "6px"],
    ["gap", "4px"],
    ["row-gap", "4px"],
    ["padding", "8px var(--fp-gap)"],
    ["padding-left", "8px"],
    ["margin", "8px auto"],
    ["font-size", "11px"],
    ["box-shadow", "0 0 0 1px var(--fp-surface)"],
    ["transition", "background 120ms ease"],
    ["transition-duration", ".2s"],
    ["animation-duration", "1s"],
    ["color", "var(--site-text)"],
  ])("%s: %s fails", async (property, value) => {
    const warnings = await lintCss(`[data-floatprompt] .x { ${property}: ${value}; }`)
    expect(warnings.length).toBeGreaterThan(0)
    expect(warnings[0]).toContain("Use a FloatPrompt token")
  })
})

describe("the copy and markup check", () => {
  it("finds an em dash", () => {
    expect(findProblems("const label = \"Round 8 \u2014 pages\"", "a.ts")).toEqual([
      { file: "a.ts", line: 1, rule: "em-dash", message: expect.any(String) },
    ])
  })
  it("finds a title attribute in markup", () => {
    expect(findProblems('return `<span class="x" title="${label}">`', "a.ts").map((p) => p.rule)).toEqual(["title-attribute"])
  })
  it("finds a hand-written role", () => {
    expect(findProblems('<div class="list" role="listbox">', "a.ts").map((p) => p.rule)).toEqual(["role-attribute"])
  })
  it("passes plain code, aria-label and data attributes", () => {
    expect(findProblems('<button aria-label="Play" data-role="x">Play, then pause</button>\nconst title = "Card"', "a.ts")).toEqual([])
  })
  it("gives each problem its line", () => {
    expect(findProblems('ok\nok\n<i role="img">', "a.ts")[0]?.line).toBe(3)
  })
  it("finds unprefixed <ui-*> tags, internal @ui-sdk imports, @ui-sdk/web/* imports, shadow roots, and explorations imports", () => {
    expect(findProblems('<ui-slider class="x"></ui-slider>', "a.ts").map((p) => p.rule)).toEqual(["raw-ui-tag"])
    expect(findProblems('import { x } from "@ui-sdk/core/internal/foo"', "a.ts").map((p) => p.rule)).toEqual(["ui-sdk-internal-import"])
    expect(findProblems('import "@ui-sdk/web/slider"', "a.ts").map((p) => p.rule)).toEqual(["ui-sdk-unprefixed-import"])
    expect(findProblems("el.attachShadow({ mode: 'open' })", "a.ts").map((p) => p.rule)).toEqual(["no-shadow-root"])
    expect(findProblems('import x from "../../../explorations/foo.js"', "a.ts").map((p) => p.rule)).toEqual(["no-explorations-import"])
  })
  it("blocks hand-authored primitive markup outside src/panel/primitives/", () => {
    expect(findProblems('<floatprompt-slider min="0" max="10"></floatprompt-slider>', "src/panel/render/foo.ts").map((p) => p.rule)).toEqual(["raw-primitive-slider"])
    expect(findProblems("<floatprompt-tooltip></floatprompt-tooltip>", "src/panel/render/foo.ts").map((p) => p.rule)).toEqual(["raw-primitive-tooltip"])
    expect(findProblems("<floatprompt-segmented-control></floatprompt-segmented-control>", "src/panel/render/foo.ts").map((p) => p.rule)).toEqual(["raw-primitive-segmented"])
    expect(findProblems('<i class="floatprompt-swatch"></i>', "src/panel/render/foo.ts").map((p) => p.rule)).toEqual(["raw-primitive-swatch"])
    expect(findProblems('<floatprompt-slider min="0" max="10"></floatprompt-slider>', "src/panel/primitives/scrub-slider.ts")).toEqual([])
    expect(findProblems('<floatprompt-slider class="floatprompt-scrubber"></floatprompt-slider>', "src/panel/render/controls.ts")).toEqual([])
  })

  it("src has no problems", () => {
    expect(checkDir(fileURLToPath(new URL("../src", import.meta.url)))).toEqual([])
  })
})

describe("repo boundary invariants", () => {
  const pkgRoot = fileURLToPath(new URL("..", import.meta.url))

  it("pins every @ui-sdk/* dependency to one exact version", () => {
    const pkg = JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8")) as Record<string, Record<string, string> | undefined>
    const versions = new Set<string>()
    for (const section of ["dependencies", "devDependencies", "peerDependencies"]) {
      for (const [name, ver] of Object.entries(pkg[section] ?? {})) {
        if (!name.startsWith("@ui-sdk/")) continue
        expect(ver, `${name} must be pinned`).toMatch(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)
        versions.add(ver)
      }
    }
    expect(versions.size, "all @ui-sdk/* packages must share one pinned version").toBe(1)
  })

  it("never contains CLAUDE.md or CLAUDE.local.md anywhere in root", () => {
    expect(existsSync(join(pkgRoot, "CLAUDE.md"))).toBe(false)
    expect(existsSync(join(pkgRoot, "CLAUDE.local.md"))).toBe(false)
  })

  it("keeps framework adapters thin", () => {
    const adapters = [
      { name: "vue", entry: "src/vue.ts" },
      { name: "svelte", entry: "src/svelte.svelte.ts" },
      { name: "solid", entry: "src/solid.ts" },
    ]
    for (const a of adapters) {
      const src = readFileSync(resolve(pkgRoot, a.entry), "utf8")
      expect(src.split("\n").length, `${a.name} adapter should remain thin`).toBeLessThanOrEqual(80)
    }
  })

  it("keeps CSS layers in src/panel/styles/ aligned with layers.mjs and adopt.ts", () => {
    const stylesDir = join(pkgRoot, "src/panel/styles")
    const cssFiles = readdirSync(stylesDir).filter((f) => f.endsWith(".css")).sort()
    expect(cssFiles).toEqual([...STYLE_LAYERS])
    const adoptSrc = readFileSync(join(stylesDir, "adopt.ts"), "utf8")
    const imported = [...adoptSrc.matchAll(/from "\.\/([^"]+\.css)\?raw"/g)].map((m) => m[1])
    expect(imported).toEqual([...STYLE_LAYERS])
  })

  it("keeps every relative markdown link in README.md and floatprompt.md valid", () => {
    for (const rel of ["README.md", "floatprompt.md"]) {
      const md = readFileSync(join(pkgRoot, rel), "utf8").replace(/```[\s\S]*?```/g, "")
      for (const m of md.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
        const href = (m[1] ?? "").split("#")[0] ?? ""
        if (!href || /^(?:https?:|mailto:|#)/.test(href)) continue
        expect(existsSync(resolve(pkgRoot, href)), `Broken link "${href}" in ${rel}`).toBe(true)
      }
    }
  })
})
