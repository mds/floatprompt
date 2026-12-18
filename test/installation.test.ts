// The CLI must undo only the source and project instructions it added itself.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { expect, it, onTestFinished } from "vitest"
import { runInit, runRemove } from "../src/cli/init.ts"

function project(files: Record<string, string>) {
  const cwd = mkdtempSync(join(tmpdir(), "fp-install-"))
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }))
  const write = (rel: string, text: string) => {
    mkdirSync(dirname(join(cwd, rel)), { recursive: true })
    writeFileSync(join(cwd, rel), text)
  }
  for (const [rel, text] of Object.entries(files)) write(rel, text)
  const read = (rel: string) => readFileSync(join(cwd, rel), "utf8")
  const init = (dryRun = false) => runInit({ cwd, yes: true, noInstall: true, packageRoot: join(import.meta.dirname, ".."), dryRun })
  const remove = (dryRun = false) => runRemove({ cwd, yes: true, noUninstall: true, dryRun })
  return { cwd, read, write, init, remove }
}

const next = JSON.stringify({ dependencies: { next: "16", floatprompt: "^2.0.0" } })
const vite = JSON.stringify({ devDependencies: { vite: "8", floatprompt: "^2.0.0" } })

it.each([
  [next, "pages/_app.jsx", "export default function App({Component, pageProps}) { return <><nav>Site</nav><Component {...pageProps} /></> }\n"],
  [next, "src/app/layout.tsx", 'export default function Root({children}) {\n  return <html>\n    <body>\n      {children}\n    </body>\n  </html>\n}\n'],
  [vite, "vite.config.ts", '// example plugins: [vue()]\nexport default defineConfig({\n  plugins: [\n    react(),\n  ],\n})\n'],
  [vite, "vite.config.mts", "export default { plugins: [] }\r\n"],
  [vite, "src/main.ts", '"use strict";\r\nconsole.log("app")\r\n'],
  ["{}", "index.html", "<html><body>Hello</body></html>\n"],
])("restores %s / %s and both briefs byte for byte after repeated init", (pkg, rel, original) => {
  const agents = "    keep indentation\r\n\r\n\r\n    and trailing spaces    \r\n"
  const p = project({ "package.json": pkg, [rel]: original, "AGENTS.md": agents, "CLAUDE.md": "" })
  expect(p.init(true).wired).toBe(rel + " (would wire)")
  expect(p.read(rel)).toBe(original)
  expect(p.read("AGENTS.md")).toBe(agents)
  expect(p.init().wired).toBe(rel)
  const wired = p.read(rel)
  if (rel === "vite.config.ts") expect(wired).toContain("  plugins: [\n    floatprompt(),\n    react(),")
  if (rel === "index.html") {
    expect(wired).toMatch(/src\/floatprompt\.js[\s\S]*dist\/floatprompt\.global\.js/)
    expect(wired).not.toContain("data-package")
  }
  expect(p.init().agentsMd).toBe("unchanged")
  expect(p.remove(true).unwired).toBe(rel + " (would unwire)")
  expect(p.read(rel)).toBe(wired)
  expect(p.remove().unwired).toBe(rel)
  expect(p.read(rel)).toBe(original)
  expect(p.read("AGENTS.md")).toBe(agents)
  expect(p.read("CLAUDE.md")).toBe("")
  expect(existsSync(join(p.cwd, ".agents/skills/floatprompt-ui"))).toBe(false)
})

it.each([
  "export default {}",
  "export default { build: { rollupOptions: { plugins: [buildOnly()] } } }",
  "export default { build: { rollupOptions: { plugins: [buildOnly()] } }, plugins: [react()] }",
  "export default defineConfig({})\nconst other = { plugins: [otherPlugin()] }\n",
  'import { floatprompt } from "./local"\nexport default defineConfig({ plugins: [react()] })\n',
  "const floatprompt = () => ({})\nexport default defineConfig({ plugins: [react()] })\n",
])("uses the SPA entry when the Vite config is ambiguous: %s", (config) => {
  const p = project({ "package.json": vite, "vite.config.ts": config, "src/main.ts": "start()\n" })
  expect(p.init().wired).toBe("src/main.ts")
  expect(p.read("src/main.ts")).toBe('import "floatprompt";\nstart()\n')
  expect(p.read("vite.config.ts")).toBe(config)
  expect(p.remove().unwired).toBe("src/main.ts")
  expect(p.read("src/main.ts")).toBe("start()\n")
})

it("keeps the dependency and manual imports, including a manually added zero-config hook", () => {
  const manual = 'import { FloatPrompt } from "floatprompt/next";\nexport default () => <html><body><FloatPrompt /></body></html>\n'
  const p = project({ "package.json": next, "app/layout.tsx": manual })
  expect(p.init().wired).toContain("already wired")
  expect(runRemove({ cwd: p.cwd, dryRun: true }).uninstalled).toContain("kept")
  expect(p.remove().unwired).toBeNull()
  expect(p.read("app/layout.tsx")).toBe(manual)
})

it("keeps a hook the developer customized after init", () => {
  const p = project({ "package.json": next, "app/layout.tsx": "export default () => <html><body>Hello</body></html>" })
  p.init()
  const edited = p.read("app/layout.tsx").replace("<FloatPrompt />", "<FloatPrompt controls={{a: 1}} />")
  p.write("app/layout.tsx", edited)
  expect(runRemove({ cwd: p.cwd, dryRun: true }).uninstalled).toContain("kept")
  expect(p.remove().unwired).toBeNull()
  expect(p.read("app/layout.tsx")).toBe(edited)
})

it("never points public HTML at node_modules", () => {
  const html = "<html><body>Hello</body></html>"
  const p = project({ "package.json": "{}", "public/index.html": html })
  expect(p.init().wired).toContain("manual")
  expect(p.read("public/index.html")).toBe(html)
})

it("retains the package for custom controls outside the generated hook and ignores build output", () => {
  const config = "export default { plugins: [react()] }\n"
  const control = 'import { useFloatPrompt } from "floatprompt/react"\n'
  const p = project({ "package.json": vite, "vite.config.ts": config, "src/dist/example.js": control })
  p.init()
  expect(runRemove({ cwd: p.cwd, dryRun: true }).uninstalled).toContain("would run")
  p.write("src/components/Card.tsx", control)
  expect(runRemove({ cwd: p.cwd, dryRun: true }).uninstalled).toContain("kept")
  expect(p.read("vite.config.ts")).toContain("floatprompt()")
  expect(runRemove({ cwd: p.cwd, yes: true }).uninstalled).toContain("kept")
  expect(p.read("vite.config.ts")).toBe(config)
  expect(p.read("src/components/Card.tsx")).toBe(control)
  expect(p.read("package.json")).toBe(vite)
})

it("distinguishes the Svelte Vite starter from SvelteKit", () => {
  const p = project({
    "package.json": JSON.stringify({ devDependencies: { svelte: "5", vite: "8" } }),
    "svelte.config.js": "export default {}",
    "vite.config.ts": "export default defineConfig({ plugins: [svelte()] })",
  })
  expect(p.init().wired).toBe("vite.config.ts")
  expect(p.remove().unwired).toBe("vite.config.ts")
  p.write("package.json", JSON.stringify({ devDependencies: { svelte: "5", vite: "8", "@sveltejs/kit": "^2" } }))
  expect(p.init().wired).toContain("manual (SvelteKit")
})

it("wires HTML mentioning FloatPrompt in prose and skips commented-out tags in HTML and Next.js entries", () => {
  // Title mentioning FloatPrompt is NOT falsely marked already wired
  const titleHtml = "<html><head><title>FloatPrompt Demo</title></head><body>Hi</body></html>\n"
  const pHtml = project({ "package.json": "{}", "index.html": titleHtml })
  expect(pHtml.init().wired).toBe("index.html")
  expect(pHtml.read("index.html")).toContain("floatprompt.global.js")
  expect(pHtml.init().wired).toBe("index.html (already wired)")
  expect(pHtml.remove().unwired).toBe("index.html")
  expect(pHtml.read("index.html")).toBe(titleHtml)

  // HTML comments containing </body> are skipped
  const commentedHtml = "<html><!-- </body> --><body>Hi</body></html>\n"
  const pHtmlComment = project({ "package.json": "{}", "index.html": commentedHtml })
  expect(pHtmlComment.init().wired).toBe("index.html")
  expect(pHtmlComment.read("index.html")).toMatch(/<!-- <\/body> --><body>Hi[\s\S]*floatprompt\.global\.js[\s\S]*<\/body>/)

  const onlyCommentedHtml = "<html><!-- </body> --></html>\n"
  const pHtmlOnlyComment = project({ "package.json": "{}", "index.html": onlyCommentedHtml })
  expect(pHtmlOnlyComment.init().wired).toBe("index.html (manual)")
  expect(pHtmlOnlyComment.read("index.html")).toBe(onlyCommentedHtml)

  // Next.js App Router skips commented-out </body>
  const nextLayout =
    "export default function Root({ children }) {\n  // </body>\n  {/* </body> */}\n  return <html><body>{children}</body></html>\n}\n"
  const pNextLayout = project({ "package.json": next, "app/layout.tsx": nextLayout })
  expect(pNextLayout.init().wired).toBe("app/layout.tsx")
  expect(pNextLayout.read("app/layout.tsx")).toContain("// </body>\n  {/* </body> */}\n  return <html><body>{children}<FloatPrompt /></body></html>")

  const nextLayoutOnlyComment = "export default function Root({ children }) {\n  {/* </body> */}\n  return <main>{children}</main>\n}\n"
  const pNextLayoutManual = project({ "package.json": next, "app/layout.tsx": nextLayoutOnlyComment })
  expect(pNextLayoutManual.init().wired).toBe("app/layout.tsx (manual)")

  // Next.js Pages Router skips commented-out <Component {...pageProps} />
  const pagesApp =
    "export default function App({ Component, pageProps }) {\n  // return <Component {...pageProps} />\n  return <main><Component {...pageProps} /></main>\n}\n"
  const pPages = project({ "package.json": next, "pages/_app.tsx": pagesApp })
  expect(pPages.init().wired).toBe("pages/_app.tsx")
  expect(pPages.read("pages/_app.tsx")).toContain("// return <Component {...pageProps} />\n  return <main><><Component {...pageProps} /><FloatPrompt /></></main>")

  const pagesOnlyComment = "export default function App({ Component, pageProps }) {\n  {/* <Component {...pageProps} /> */}\n  return null\n}\n"
  const pPagesManual = project({ "package.json": next, "pages/_app.tsx": pagesOnlyComment })
  expect(pPagesManual.init().wired).toBe("pages/_app.tsx (manual)")
})

it("line-anchors AGENTS/CLAUDE markers and fails closed when a begin marker is unmatched", () => {
  // Unmatched begin marker leaves AGENTS.md and CLAUDE.md completely untouched on init and remove
  const brokenAgents = "# Notes\n<!-- floatprompt:begin -->\nKeep this user content\n"
  const pBroken = project({ "package.json": vite, "vite.config.ts": "export default { plugins: [react()] }\n", "AGENTS.md": brokenAgents, "CLAUDE.md": brokenAgents })
  const initRes = pBroken.init()
  expect(initRes.agentsMd).toBe("unchanged")
  expect(initRes.claudeMd).toBe("unchanged")
  expect(pBroken.read("AGENTS.md")).toBe(brokenAgents)
  expect(pBroken.read("CLAUDE.md")).toBe(brokenAgents)
  const rmRes = pBroken.remove()
  expect(rmRes.agentsMd).toBe("unchanged")
  expect(rmRes.claudeMd).toBe("unchanged")
  expect(pBroken.read("AGENTS.md")).toBe(brokenAgents)
  expect(pBroken.read("CLAUDE.md")).toBe(brokenAgents)

  // Inline mention of markers in prose is NOT treated as a managed block
  const proseAgents = "Docs explain `<!-- floatprompt:begin -->` and `<!-- floatprompt:end -->` inline.\n"
  const pProse = project({ "package.json": "{}", "index.html": "<html><body>Hi</body></html>\n", "AGENTS.md": proseAgents })
  expect(pProse.init().agentsMd).toBe("updated")
  expect(pProse.read("AGENTS.md")).toContain(proseAgents)
  expect(pProse.remove().agentsMd).toBe("updated")
  expect(pProse.read("AGENTS.md")).toBe(proseAgents)
})

it("scans non-ignored custom directories for other imports, handles .claude as a file, and skips -W for Yarn Berry remove", () => {
  // Custom non-hardcoded directory (e.g. client/) is scanned by hasOtherImports, while .output/build/.cache are ignored
  const config = "export default { plugins: [react()] }\n"
  const control = 'import { useFloatPrompt } from "floatprompt/react"\n'
  const p = project({
    "package.json": vite,
    "vite.config.ts": config,
    ".output/bundle.js": control,
    "build/bundle.js": control,
    ".cache/bundle.js": control,
    ".claude": "not-a-directory",
  })
  const initRes = p.init()
  expect(initRes.skills).toEqual([".agents/skills/floatprompt-ui"])
  expect(runRemove({ cwd: p.cwd, dryRun: true }).uninstalled).toContain("would run")

  p.write("client/CustomPanel.tsx", control)
  expect(runRemove({ cwd: p.cwd, dryRun: true }).uninstalled).toContain("kept")

  // Yarn Berry workspace root does not pass -W on remove
  const pBerry = project({
    "package.json": JSON.stringify({ workspaces: ["packages/*"], devDependencies: { vite: "8", floatprompt: "^2.0.0" } }),
    ".yarnrc.yml": "nodeLinker: node-modules\n",
    "vite.config.ts": config,
  })
  pBerry.init()
  const berryPlan = runRemove({ cwd: pBerry.cwd, dryRun: true })
  expect(berryPlan.uninstalled).toBe("yarn remove floatprompt (would run)")
})

it("keeps AGENTS.md ownership and hook intact if package uninstall throws so retries succeed", () => {
  const config = "export default { plugins: [react()] }\n"
  const p = project({ "package.json": vite, "vite.config.ts": config })
  p.init()
  const agentsBefore = p.read("AGENTS.md")
  const viteBefore = p.read("vite.config.ts")

  // Create a fake npm binary that exits non-zero to simulate a failed uninstall
  const fakeBin = mkdtempSync(join(tmpdir(), "fp-fail-npm-"))
  onTestFinished(() => rmSync(fakeBin, { recursive: true, force: true }))
  const npmBin = join(fakeBin, "npm")
  writeFileSync(npmBin, "#!/bin/sh\nexit 1\n")
  chmodSync(npmBin, 0o755)

  const prevPath = process.env.PATH
  process.env.PATH = `${fakeBin}:${prevPath ?? ""}`
  try {
    expect(() => runRemove({ cwd: p.cwd, yes: true })).toThrow()
  } finally {
    process.env.PATH = prevPath
  }

  // Ownership marker, hook, and skill remain intact for a subsequent retry
  expect(p.read("AGENTS.md")).toBe(agentsBefore)
  expect(p.read("vite.config.ts")).toBe(viteBefore)
  expect(existsSync(join(p.cwd, ".agents/skills/floatprompt-ui"))).toBe(true)
  expect(runRemove({ cwd: p.cwd, dryRun: true }).unwired).toBe("vite.config.ts (would unwire)")
})

it("updates the UI skill and both briefs while keeping hand-edited panel and UI copies", () => {
  const panel = ".agents/skills/floatprompt-panel"
  const ui = ".agents/skills/floatprompt-ui"
  const oldBrief = "<!-- floatprompt:begin -->\nUse floatprompt-panel\n<!-- floatprompt:end -->\n"
  const custom = "---\nname: floatprompt-panel\n---\n\nMy custom instructions\n"
  const p = project({ "AGENTS.md": oldBrief, "CLAUDE.md": oldBrief, ".claude/config": "", [panel + "/SKILL.md"]: custom })
  expect(p.init(true).plan).toContain("would install")
  expect(p.read("AGENTS.md")).toBe(oldBrief)
  expect(existsSync(join(p.cwd, ui))).toBe(false)
  expect(p.init().skills.join()).toContain("floatprompt-panel (kept")
  for (const file of ["AGENTS.md", "CLAUDE.md"]) {
    expect(p.read(file)).toContain(".agents/skills/floatprompt-ui/SKILL.md")
    expect(p.read(file)).not.toContain("floatprompt-panel")
  }
  expect(p.read(ui + "/SKILL.md")).toContain("name: floatprompt-ui")
  expect(p.read(".claude/skills/floatprompt-ui/SKILL.md")).toBe(p.read(ui + "/SKILL.md"))
  p.write(ui + "/references/build-panel.md", "My custom reference")
  expect(p.init(true).plan).toContain("floatprompt-ui (kept")
  p.init()
  expect(p.remove(true).plan).toContain("floatprompt-ui (kept")
  p.remove()
  expect(p.read(panel + "/SKILL.md")).toBe(custom)
  expect(p.read(ui + "/references/build-panel.md")).toBe("My custom reference")
  expect(existsSync(join(p.cwd, ".claude/skills/floatprompt-ui"))).toBe(false)
})

it("refreshes an intact managed UI copy, including obsolete files from a previous install", () => {
  const source = "fixture/skills/floatprompt-ui/"
  const p = project({ [source + "SKILL.md"]: "prior version", [source + "obsolete.md"]: "out of date" })
  runInit({ cwd: p.cwd, yes: true, noInstall: true, packageRoot: join(p.cwd, "fixture") })
  expect(p.init(true).plan).toContain("would refresh")
  expect(p.read(".agents/skills/floatprompt-ui/obsolete.md")).toBe("out of date")
  p.init()
  expect(p.read(".agents/skills/floatprompt-ui/SKILL.md")).toContain("name: floatprompt-ui")
  expect(existsSync(join(p.cwd, ".agents/skills/floatprompt-ui/obsolete.md"))).toBe(false)
  p.remove()
  expect(existsSync(join(p.cwd, ".agents"))).toBe(false)
})

it("leaves unowned skills and linked folders alone, even on removal", () => {
  const local = ".agents/skills/floatprompt-ui/SKILL.md"
  const linked = ".claude/skills/floatprompt-ui/SKILL.md"
  const p = project({ [local]: "handwritten", ".claude/config": "", "shared/floatprompt-ui/SKILL.md": "shared" })
  symlinkSync(join(p.cwd, "shared"), join(p.cwd, ".claude/skills"), "junction")
  p.init()
  p.remove()
  expect(p.read(local)).toBe("handwritten")
  expect(p.read(linked)).toBe("shared")
})
