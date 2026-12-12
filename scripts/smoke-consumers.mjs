// Packs floatprompt into a clean temp directory, installs/unpacks the tarball into an isolated consumer workspace,
// runs strict TypeScript consumer checks across all 10 public subpaths under both nodenext and bundler resolution,
// and verifies production no-op runtime modules in Node.

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const tscBin = path.join(root, "node_modules/.bin/tsc")

if (!existsSync(tscBin)) {
  console.error("Consumer smoke check failed: node_modules/.bin/tsc not found (run npm ci first).")
  process.exit(1)
}

const tmpDir = mkdtempSync(path.join(os.tmpdir(), "floatprompt-smoke-"))

try {
  // 1. Pack exact publishable tarball into temp dir
  const packJson = execFileSync("npm", ["pack", "--pack-destination", tmpDir, "--json"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  })
  const [packInfo] = JSON.parse(packJson)
  const tarballPath = path.join(tmpDir, packInfo.filename)

  // 2. Unpack tarball into isolated consumer node_modules/floatprompt and link runtime + optional peer deps
  const consumerDir = path.join(tmpDir, "consumer")
  const consumerNodeModules = path.join(consumerDir, "node_modules")
  const fpInstallDir = path.join(consumerNodeModules, "floatprompt")
  mkdirSync(fpInstallDir, { recursive: true })

  execFileSync("tar", ["-xzf", tarballPath, "-C", fpInstallDir, "--strip-components=1"], {
    stdio: ["ignore", "pipe", "pipe"],
  })

  const peerAndRuntimeDeps = [
    "@ui-sdk",
    "@vue",
    "vue",
    "solid-js",
    "csstype",
    "seroval",
    "seroval-plugins",
    "react",
    "svelte",
  ]
  for (const dep of peerAndRuntimeDeps) {
    const src = path.join(root, "node_modules", dep)
    if (existsSync(src)) {
      symlinkSync(src, path.join(consumerNodeModules, dep))
    }
  }

  writeFileSync(
    path.join(consumerDir, "package.json"),
    JSON.stringify({ name: "floatprompt-consumer-smoke", private: true, type: "module" }, null, 2),
  )

  // 3. Consumer TypeScript file importing and exercising all 10 public subpaths
  const smokeTs = `import * as root from "floatprompt"
import * as auto from "floatprompt/auto"
import * as panel from "floatprompt/panel"
import * as production from "floatprompt/production"
import * as react from "floatprompt/react"
import * as next from "floatprompt/next"
import * as vite from "floatprompt/vite"
import * as vue from "floatprompt/vue"
import * as svelte from "floatprompt/svelte"
import * as solid from "floatprompt/solid"

const declaration: root.Declaration = {
  controls: [{ id: "gap", type: "number", value: 16, min: 0, max: 64 }],
}

export function verifyTypes() {
  root.start({ anyHost: true })
  const rootCtrl: root.FloatPromptController = root.floatPrompt("Root", declaration)
  const autoCtrl: auto.FloatPromptController = auto.floatPrompt("Auto", declaration, { anyHost: true })
  const panelCtrl: panel.FloatPromptController = panel.floatPrompt("Panel", declaration)
  const prodCtrl: production.FloatPromptController = production.floatPrompt("Prod", declaration)
  const reactNode: null = react.FloatPrompt({ anyHost: true })
  const reactValues: Record<string, react.PlainValue> = react.useFloatPrompt("React", declaration)
  const nextNode: null = next.FloatPrompt({ production: false })
  const nextValues: Record<string, next.PlainValue> = next.useFloatPrompt("Next", declaration)
  const vitePlugin: vite.ViteFloatPromptPlugin = vite.floatprompt({ production: false })
  const vueRef = vue.useFloatPrompt("Vue", declaration)
  const svelteValues: Record<string, svelte.PlainValue> = svelte.createFloatPrompt("Svelte", declaration)
  const solidAccessor = solid.createFloatPrompt("Solid", declaration)
  const springCss: { timing: string; duration: string; transition: string } = root.springToCss({
    type: "spring",
    stiffness: 280,
    damping: 24,
    mass: 1,
  })
  return {
    rootCtrl,
    autoCtrl,
    panelCtrl,
    prodCtrl,
    reactNode,
    reactValues,
    nextNode,
    nextValues,
    vitePlugin,
    vueRef,
    svelteValues,
    solidAccessor,
    springCss,
  }
}
`
  writeFileSync(path.join(consumerDir, "smoke.ts"), smokeTs)

  const commonTscFlags = [
    "--noEmit",
    "--strict",
    "--exactOptionalPropertyTypes",
    "--skipLibCheck",
    "false",
    "--target",
    "es2023",
    "--lib",
    "es2023,dom,dom.iterable",
  ]

  const tsMatrix = [
    { name: "nodenext", flags: ["--module", "nodenext", "--moduleResolution", "nodenext"] },
    { name: "bundler", flags: ["--module", "esnext", "--moduleResolution", "bundler"] },
  ]

  for (const mode of tsMatrix) {
    try {
      execFileSync(tscBin, [...commonTscFlags, ...mode.flags, "smoke.ts"], {
        cwd: consumerDir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      })
    } catch (err) {
      const output = `${err?.stdout ?? ""}\n${err?.stderr ?? ""}`.trim()
      console.error(`Consumer TypeScript check failed (${mode.name}):\n${output}`)
      process.exit(1)
    }
  }

  // 4. Verify production no-op runtime behavior in Node (both direct dist/* files and --conditions=production)
  const runtimeCheckScript = `import assert from "node:assert/strict"

const decl = { controls: [{ id: "gap", type: "number", value: 16, min: 0, max: 64 }] }

// Direct dist/* no-op modules from the packed tarball
const noop = await import("./node_modules/floatprompt/dist/noop.js")
const prod = await import("./node_modules/floatprompt/dist/production.js")
const reactNoop = await import("./node_modules/floatprompt/dist/react-noop.js")
const vueNoop = await import("./node_modules/floatprompt/dist/vue-noop.js")
const solidNoop = await import("./node_modules/floatprompt/dist/solid-noop.js")
const svelteNoop = await import("./node_modules/floatprompt/dist/svelte-noop.js")

assert.equal(noop.start(), undefined)
assert.equal(noop.asksForFloat("http://localhost/?float"), false)
assert.equal(noop.floatPrompt.enabled(), false)
const noopCtrl = noop.floatPrompt("Test", decl)
assert.equal(noopCtrl.drawn, false)
assert.deepEqual(noopCtrl.values, { gap: 16 })

assert.equal(prod.asksForFloat("http://localhost/?float"), false)
assert.equal(prod.floatPrompt.enabled(), false)
const prodCtrl = prod.floatPrompt("Test", decl)
assert.equal(prodCtrl.drawn, false)
assert.deepEqual(prodCtrl.values, { gap: 16 })

assert.equal(reactNoop.FloatPrompt(), null)
assert.deepEqual(reactNoop.useFloatPrompt("Test", decl), { gap: 16 })
assert.deepEqual(vueNoop.useFloatPrompt("Test", decl).value, { gap: 16 })
assert.deepEqual(solidNoop.createFloatPrompt("Test", decl)(), { gap: 16 })
assert.deepEqual(svelteNoop.createFloatPrompt("Test", decl), { gap: 16 })

// Conditional exports resolution under --conditions=production
const condRoot = await import("floatprompt")
const condAuto = await import("floatprompt/auto")
const condPanel = await import("floatprompt/panel")
const condProd = await import("floatprompt/production")
const condReact = await import("floatprompt/react")
const condNext = await import("floatprompt/next")
const condVue = await import("floatprompt/vue")
const condSvelte = await import("floatprompt/svelte")
const condSolid = await import("floatprompt/solid")

assert.equal(condRoot.floatPrompt("Test", decl).drawn, false)
assert.deepEqual(condAuto.floatPrompt("Test", decl).values, { gap: 16 })
assert.deepEqual(condPanel.floatPrompt("Test", decl).values, { gap: 16 })
assert.deepEqual(condProd.floatPrompt("Test", decl).values, { gap: 16 })
assert.equal(condReact.FloatPrompt(), null)
assert.equal(condNext.FloatPrompt(), null)
assert.deepEqual(condVue.useFloatPrompt("Test", decl).value, { gap: 16 })
assert.deepEqual(condSvelte.createFloatPrompt("Test", decl), { gap: 16 })
assert.deepEqual(condSolid.createFloatPrompt("Test", decl)(), { gap: 16 })
`
  writeFileSync(path.join(consumerDir, "runtime-noop.mjs"), runtimeCheckScript)

  try {
    execFileSync(process.execPath, ["--conditions=production", "runtime-noop.mjs"], {
      cwd: consumerDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    })
  } catch (err) {
    const output = `${err?.stdout ?? ""}\n${err?.stderr ?? ""}`.trim()
    console.error(`Consumer production no-op runtime check failed:\n${output}`)
    process.exit(1)
  }

  console.log(
    `Consumer smoke check passed (${packInfo.filename}): 10 subpaths verified under nodenext + bundler (strict, exactOptionalPropertyTypes, skipLibCheck=false) and 6 production no-op modules verified in Node.`,
  )
} finally {
  rmSync(tmpDir, { recursive: true, force: true })
}
