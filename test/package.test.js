import { test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { fileURLToPath } from "node:url"

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"))
const cli = path.join(root, "bin/floatprompt.js")

test("manual release verification must cover every check and the exact public tree", (t) => {
  if (!fs.existsSync(path.join(root, ".git"))) return t.skip("source archive has no commit to verify")
  const listener = fs.readFileSync(path.join(root, "src/floatprompt.js"))
  const attestation = {
    schema: "floatprompt-release-attestation/1", package: pkg.name, version: pkg.version,
    listenerBuild: /build ([0-9a-f]{12})/.exec(listener.toString())[1],
    listenerSha256: createHash("sha256").update(listener).digest("hex"),
    treeHash: execFileSync("git", ["rev-parse", "HEAD^{tree}"], { cwd: root, encoding: "utf8" }).trim(),
    checks: {
      listenerEquality: true, sharedPanelClass: true, bridgeVersion: true, commentTokenHooks: true,
      packageCheck: "passed", frameworks: "passed", macProofs: "passed",
    },
  }
  const verify = (changes) => spawnSync(process.execPath, ["scripts/release-preflight.mjs", "--allow-dirty", "--check-attestation"], {
    cwd: root, encoding: "utf8",
    env: { ...process.env, FLOATPROMPT_VERIFICATION: JSON.stringify({ ...attestation, ...changes }) },
  })
  const good = verify({})
  assert.equal(good.status, 0, good.stderr)
  for (const changes of [
    { treeHash: "different" }, { listenerSha256: "different" }, { version: "different" },
    { checks: { ...attestation.checks, macProofs: undefined } },
  ]) {
    const res = verify(changes)
    assert.equal(res.status, 1)
    assert.match(res.stderr, /FLOATPROMPT_VERIFICATION/)
    assert.doesNotMatch(res.stderr, /release-attestation\.json/)
  }
})

test("release-local.mjs reports a missing path for bare --mac-repo", () => {
  const res = spawnSync(process.execPath, ["scripts/release-local.mjs", "--mac-repo"], {
    cwd: root, encoding: "utf8",
  })
  assert.equal(res.status, 1)
  assert.match(res.stderr, /Missing path after --mac-repo/)
  assert.doesNotMatch(res.stderr, /Unknown argument/)
})

// Prerelease versions must never publish to "latest" by accident; stable versions use "latest" or omit publishConfig.tag.
test("publishConfig.tag matches version stability, and every export points at a file", () => {
  const isPrerelease = /-(?:alpha|beta|rc)(?:\.|$)|^\d+\.\d+\.\d+-/.test(pkg.version)
  const tag = pkg.publishConfig?.tag
  if (isPrerelease) {
    assert.ok(tag && tag !== "latest", `Prerelease ${pkg.version} must set a non-latest publishConfig.tag (got ${tag})`)
  } else {
    assert.ok(tag === undefined || tag === "latest", `Stable ${pkg.version} must use "latest" or unset publishConfig.tag (got ${tag})`)
  }
  for (const [key, value] of Object.entries(pkg.exports)) {
    for (const target of typeof value === "string" ? [value] : Object.values(value)) {
      assert.ok(fs.existsSync(path.join(root, target)), `${key} -> ${target}`)
    }
  }
})

test("production resolves to code that starts nothing", async () => {
  const noop = await import(path.join(root, "dist/noop.js"))
  assert.equal(typeof noop.start, "function")
  assert.equal(noop.start(), undefined)
  assert.equal(noop.asksForFloat("http://localhost:3000/?float"), false)
  const ctrl = noop.floatPrompt("card", { controls: { padding: [24, 0, 64] } })
  assert.equal(ctrl.drawn, false)
  assert.equal(ctrl.values.padding, 24)
  const { FloatPrompt, useFloatPrompt } = await import(path.join(root, "dist/react-noop.js"))
  assert.equal(FloatPrompt(), null)
  assert.equal(useFloatPrompt("card", { controls: { radius: [12, 0, 32] } }).radius, 12)
})

test("the page client is the Mac app's build: local addresses always, any dev site when the package loads it", () => {
  const client = fs.readFileSync(path.join(root, "src/floatprompt.js"), "utf8")
  assert.match(client, /FloatPrompt page client \(build [0-9a-f]{12}\)/)
  assert.match(client, /localhost\|127/)
  assert.match(client, /(?:const viaPackage =|viaPackage:) script\?\.hasAttribute\("data-package"\) \|\| globalThis\.__FLOATPROMPT_PACKAGE__ === true/)
})

test("every development entry marks the client as the package's; production stays a no-op", async () => {
  for (const file of ["dist/index.js", "dist/react.js", "dist/next.js"]) {
    assert.match(fs.readFileSync(path.join(root, file), "utf8"), /__FLOATPROMPT_PACKAGE__\s*=\s*true/, file)
  }
  for (const file of ["dist/noop.js", "dist/react-noop.js", "dist/vue-noop.js", "dist/svelte-noop.js", "dist/solid-noop.js"]) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), "utf8"), /__FLOATPROMPT_PACKAGE__/, file)
  }
  const { floatprompt } = await import(path.join(root, "dist/vite.js"))
  const served = floatprompt().transformIndexHtml("<html></html>", { server: {} })
  assert.equal(served.length, 1)
  assert.match(served[0].children, /\/@floatprompt\/floatprompt\.js/)
  assert.match(served[0].children, /data-package/)
  assert.match(served[0].children, /\/@floatprompt\/panel\.js/)
  assert.deepEqual(floatprompt().transformIndexHtml("<html></html>", {}), [])
})

test("floatprompt check fails on a build holding the client or panel, passes on a clean build", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fp-check-"))
  fs.writeFileSync(path.join(dir, "app.js"), "console.log('hello')")
  assert.match(execFileSync("node", [cli, "check", dir], { encoding: "utf8" }), /No FloatPrompt page client/)
  fs.writeFileSync(path.join(dir, "chunk.js"), "/*! FloatPrompt page client (build abc) */")
  assert.throws(() => execFileSync("node", [cli, "check", dir], { stdio: "pipe" }), /status 1|Command failed/)
  fs.rmSync(path.join(dir, "chunk.js"))
  fs.writeFileSync(path.join(dir, "panel-leak.js"), 'el.setAttribute("data-floatprompt", "panel")')
  assert.throws(() => execFileSync("node", [cli, "check", dir], { stdio: "pipe" }), /status 1|Command failed/)
})

test("entry bundles load auto and panel dynamically with zero static ./panel.js or ./auto.js imports", () => {
  for (const file of ["dist/index.js", "dist/react.js", "dist/next.js", "dist/vue.js", "dist/svelte.svelte.js", "dist/solid.js", "dist/runtime.js"]) {
    const src = fs.readFileSync(path.join(root, file), "utf8")
    assert.doesNotMatch(src, /^\s*import\b[^;\n]*["']\.\/(?:auto|panel)\.js["']/m, `${file} must not statically import ./auto.js or ./panel.js`)
  }
})

test("built runtime fails closed when process is undefined and no dev signal is present", async () => {
  const runtime = await import(path.join(root, "dist/runtime.js"))
  const origProcess = globalThis.process
  try {
    Object.defineProperty(globalThis, "process", { value: undefined, configurable: true, writable: true })
    assert.equal(runtime.isProductionEnv(), true)
  } finally {
    Object.defineProperty(globalThis, "process", { value: origProcess, configurable: true, writable: true })
  }
})

test("Mac app CLI commands print the Mac binary path and exit non-zero", () => {
  for (const cmd of ["event", "at", "view", "find", "app", "pull", "schema"]) {
    let stderr = ""
    let status = 0
    try {
      execFileSync("node", [cli, cmd], { encoding: "utf8", stdio: "pipe" })
    } catch (err) {
      status = err.status
      stderr = String(err.stderr ?? "")
    }
    assert.notEqual(status, 0, `${cmd} must exit non-zero`)
    assert.match(stderr, new RegExp(`That's a FloatPrompt Mac app command: run ~/.floatprompt/bin/floatprompt ${cmd}`))
  }
})

test("the 2.0.0 skill export resolves to the single FloatPrompt UI skill", () => {
  const ui = import.meta.resolve("floatprompt/skills/floatprompt-ui/SKILL.md")
  assert.equal(import.meta.resolve("floatprompt/skills/floatprompt-panel/SKILL.md"), ui)
  assert.equal(fileURLToPath(ui), path.join(root, "skills/floatprompt-ui/SKILL.md"))
  assert.match(fs.readFileSync(new URL(ui), "utf8"), /^name: floatprompt-ui$/m)
  assert.equal(fs.existsSync(path.join(root, "skills/floatprompt-panel")), false)
})

test("floatprompt init -y --no-install wires Next.js, Vite, AGENTS.md brief, refreshes skill, and remove undoes it cleanly", () => {
  // Next.js App Router fixture
  const nextDir = fs.mkdtempSync(path.join(os.tmpdir(), "fp-init-next-"))
  fs.writeFileSync(path.join(nextDir, "package.json"), JSON.stringify({ name: "demo", dependencies: { next: "15.0.0", react: "19.0.0" } }))
  fs.mkdirSync(path.join(nextDir, "app"), { recursive: true })
  const origLayout = "export default function RootLayout({ children }) { return <html><body>{children}</body></html> }\n"
  fs.writeFileSync(path.join(nextDir, "app/layout.tsx"), origLayout)
  const out = execFileSync("node", [cli, "init", "-y", "--no-install", "--dir", nextDir], { encoding: "utf8" })
  assert.match(out, /FloatPrompt initialized/)
  const layout = fs.readFileSync(path.join(nextDir, "app/layout.tsx"), "utf8")
  assert.match(layout, /import \{ FloatPrompt \} from "floatprompt\/next"/)
  assert.match(layout, /<FloatPrompt \/>/)
  const agents = fs.readFileSync(path.join(nextDir, "AGENTS.md"), "utf8")
  assert.match(agents, /floatprompt:begin/)
  assert.match(agents, /\?float=hide/)
  assert.doesNotMatch(agents, /@beta/)
  assert.ok(fs.existsSync(path.join(nextDir, ".agents/skills/floatprompt-ui/SKILL.md")))
  assert.match(agents, /\.agents\/skills\/floatprompt-ui\/SKILL\.md/)
  assert.doesNotMatch(agents, /floatprompt-panel/)
  assert.equal(fs.existsSync(path.join(nextDir, ".agents/skills/floatprompt-panel")), false)
  // Second run is idempotent
  execFileSync("node", [cli, "init", "-y", "--no-install", "--dir", nextDir], { encoding: "utf8" })
  assert.equal(fs.readFileSync(path.join(nextDir, "app/layout.tsx"), "utf8"), layout)
  assert.equal(fs.readFileSync(path.join(nextDir, "AGENTS.md"), "utf8"), agents)
  // Remove cleanly undoes init
  const rmOut = execFileSync("node", [cli, "remove", "-y", "--no-uninstall", "--dir", nextDir], { encoding: "utf8" })
  assert.match(rmOut, /FloatPrompt removed/)
  assert.equal(fs.readFileSync(path.join(nextDir, "app/layout.tsx"), "utf8"), origLayout)
  assert.equal(fs.existsSync(path.join(nextDir, "AGENTS.md")), false)
  assert.equal(fs.existsSync(path.join(nextDir, ".agents/skills/floatprompt-ui")), false)

  // Vite fixture
  const viteDir = fs.mkdtempSync(path.join(os.tmpdir(), "fp-init-vite-"))
  fs.writeFileSync(path.join(viteDir, "package.json"), JSON.stringify({ name: "vite-demo", devDependencies: { vite: "6.0.0" } }))
  fs.writeFileSync(path.join(viteDir, "vite.config.ts"), "export default { plugins: [react()] }\n")
  execFileSync("node", [cli, "init", "-y", "--no-install", "--dir", viteDir], { encoding: "utf8" })
  const viteCfg = fs.readFileSync(path.join(viteDir, "vite.config.ts"), "utf8")
  assert.match(viteCfg, /import \{ floatprompt \} from "floatprompt\/vite"/)
  assert.match(viteCfg, /plugins: \[floatprompt\(\), /)
})
