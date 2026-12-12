// Builds the unified `floatprompt` package into dist/:
// - dist/panel.js: core UI SDK panel engine (externalizing @ui-sdk/* for bundler deduplication)
// - dist/auto.js: local development panel engine (imports ./panel.js)
// - dist/zero-config.js: zero-config panel boot helper (imports ./auto.js)
// - dist/production.js: inert panel no-op
// - dist/index.js & dist/noop.js: canonical `floatprompt` entry (silent page client + lazy design tools)
// - dist/react.js, dist/next.js, dist/react-noop.js, dist/vite.js, dist/vue.js, dist/vue-noop.js,
//   dist/svelte.svelte.js, dist/svelte-noop.js, dist/solid.js, dist/solid-noop.js
// - dist/cli.js: unified CLI (init, check, choose, read)
// - dist/floatprompt.global.js & .min.js: plain HTML browser bundle (window.FloatPrompt)
// - dist/floatprompt.css, dist/declaration.schema.json, dist/floatdata.schema.json, and .d.ts types

import { execFileSync } from "node:child_process"
import { copyFileSync, mkdirSync, readFileSync, watch, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"
import { build, transformSync } from "esbuild"
import { emitTypes } from "./emit-types.mjs"
import { scopedEsbuild } from "./scoped.mjs"
import { STYLE_LAYERS } from "../src/panel/styles/layers.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))
const at = (p) => fileURLToPath(new URL(p, new URL("..", import.meta.url)))

/** Loads `something.css?raw` as its text, matching Vite/Vitest. */
const raw = {
  name: "raw",
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, async (args) => {
      const resolved = await b.resolve(args.path.replace(/\?raw$/, ""), { kind: "import-statement", resolveDir: args.resolveDir })
      if (resolved.errors.length) return { errors: resolved.errors }
      const rel = path.relative(root, resolved.path).split(path.sep).join("/")
      return { path: rel, namespace: "raw", pluginData: { abs: resolved.path } }
    })
    b.onLoad({ filter: /.*/, namespace: "raw" }, (args) => {
      const abs = args.pluginData?.abs ?? path.resolve(root, args.path)
      const text = readFileSync(abs, "utf8")
      const contents = abs.endsWith(".css") ? transformSync(text, { loader: "css", minifyWhitespace: true }).code : text
      return { contents, loader: "text" }
    })
  },
}

const UI_EXTERNAL = ["@ui-sdk/core", "@ui-sdk/core/*", "@ui-sdk/web", "@ui-sdk/web/*"]
const PEER_EXTERNAL = ["react", "react/*", "vue", "svelte", "solid-js", "vite"]

const shared = {
  absWorkingDir: root,
  bundle: true,
  target: "es2022",
  legalComments: "eof",
  logLevel: "warning",
  define: { "process.env.NODE_ENV": "process.env.NODE_ENV", __FLOATPROMPT_GLOBAL_SCRIPT__: "false" },
  plugins: [raw, scopedEsbuild],
}

/** Keeps sibling dist entry chunks external so consumers share one engine copy and lazy imports stay lazy. */
const siblingExternal = {
  name: "sibling-external",
  setup(b) {
    b.onResolve({ filter: /^\.\.\/src\/floatprompt\.js$/ }, () => ({ path: "../src/floatprompt.js", external: true }))
    b.onResolve({ filter: /^\.\/panel\/runtime\.ts$/ }, () => ({ path: "./runtime.js", external: true }))
    b.onResolve({ filter: /^\.\/panel\/zero-config\.ts$/ }, () => ({ path: "./zero-config.js", external: true }))
    b.onResolve({ filter: /^\.\/(?:index|declare-from)\.ts$/ }, (args) =>
      args.importer.replace(/\\/g, "/").endsWith("panel/auto.ts") ? { path: "./panel.js", external: true } : undefined,
    )
    b.onResolve({ filter: /^\.\/auto\.ts$/ }, (args) => {
      const importer = args.importer.replace(/\\/g, "/")
      return (importer.endsWith("panel/zero-config.ts") || importer.endsWith("panel/runtime.ts"))
        ? { path: "./auto.js", external: true }
        : undefined
    })
  },
}

async function runBuild(rebuildTokens = false) {
  if (rebuildTokens) {
    execFileSync(process.execPath, [at("tokens/build.mjs")], { stdio: "inherit" })
  }
  execFileSync(process.execPath, [at("scripts/build-validator.mjs")], { stdio: "inherit" })
  mkdirSync(at("dist"), { recursive: true })

  const lazyEntries = new Set(["dist/runtime.js", "dist/index.js", "dist/react.js", "dist/next.js", "dist/vue.js", "dist/solid.js"])
  const assertLazyEntry = (result, outfile) => {
    if (!lazyEntries.has(outfile)) return
    const output = result.metafile?.outputs?.[outfile]
    const staticPanelImport = (output?.imports ?? []).find(
      (imp) => imp.kind === "import-statement" && (imp.path === "./panel.js" || imp.path === "./auto.js"),
    )
    if (staticPanelImport) {
      throw new Error(`Lazy design-tools check failed: ${outfile} has static import of ${staticPanelImport.path}`)
    }
  }

  // 1. Lightweight shared runtime + core panel engine chunks
  const runtimeResult = await build({
    ...shared,
    entryPoints: ["src/panel/runtime.ts"],
    outfile: "dist/runtime.js",
    metafile: true,
    plugins: [...shared.plugins, siblingExternal],
    format: "esm",
    platform: "browser",
  })
  assertLazyEntry(runtimeResult, "dist/runtime.js")

  await build({
    ...shared,
    entryPoints: ["src/panel/index.ts"],
    outfile: "dist/panel.js",
    format: "esm",
    platform: "browser",
    banner: { js: "/*! FloatPrompt (MIT) | Uses @ui-sdk/core & @ui-sdk/web (Apache-2.0); bundles Lucide icons (ISC). See LICENSE and THIRD_PARTY_NOTICES. */" },
    external: UI_EXTERNAL,
  })

  await build({
    ...shared,
    entryPoints: ["src/panel/auto.ts"],
    outfile: "dist/auto.js",
    format: "esm",
    platform: "browser",
    plugins: [...shared.plugins, siblingExternal],
    external: UI_EXTERNAL,
  })

  await build({
    ...shared,
    entryPoints: ["src/panel/zero-config.ts"],
    outfile: "dist/zero-config.js",
    format: "esm",
    platform: "browser",
    plugins: [...shared.plugins, siblingExternal],
    external: UI_EXTERNAL,
  })

  await build({
    ...shared,
    entryPoints: ["src/panel/production.ts"],
    outfile: "dist/production.js",
    format: "esm",
    platform: "neutral",
  })

  // 2. Canonical entry + framework adapters + production no-ops
  for (const [entry, outfile, platform, extra] of [
    ["src/index.ts", "dist/index.js", "browser", {}],
    ["src/noop.ts", "dist/noop.js", "neutral", {}],
    ["src/react.ts", "dist/react.js", "browser", {}],
    ["src/next.ts", "dist/next.js", "browser", {}],
    ["src/react-noop.ts", "dist/react-noop.js", "neutral", {}],
    ["src/vite.ts", "dist/vite.js", "node", { target: "node20" }],
    ["src/vue.ts", "dist/vue.js", "browser", {}],
    ["src/vue-noop.ts", "dist/vue-noop.js", "neutral", {}],
    ["src/svelte-noop.ts", "dist/svelte-noop.js", "neutral", {}],
    ["src/solid.ts", "dist/solid.js", "browser", {}],
    ["src/solid-noop.ts", "dist/solid-noop.js", "neutral", {}],
  ]) {
    const result = await build({
      ...shared,
      entryPoints: [entry],
      outfile,
      format: "esm",
      platform,
      metafile: true,
      plugins: [...shared.plugins, siblingExternal],
      external: [...UI_EXTERNAL, ...PEER_EXTERNAL],
      ...extra,
    })
    assertLazyEntry(result, outfile)
  }

  // The unbundled Svelte 5 rune module uses the same lazy loader as the other adapters.
  const svelteSource = transformSync(readFileSync(at("src/svelte.svelte.ts"), "utf8"), { loader: "ts", target: "es2022" })
    .code
    .replace(/\.\/panel\/runtime\.ts/g, "./runtime.js")
    .replace(/\.\/panel\/code-values\.ts/g, "./runtime.js")
  if (/^\s*import\b[^;\n]*["']\.\/(?:auto|panel)\.js["']/m.test(svelteSource)) {
    throw new Error("Lazy design-tools check failed: dist/svelte.svelte.js has static import of ./auto.js or ./panel.js")
  }
  writeFileSync(at("dist/svelte.svelte.js"), svelteSource)
  writeFileSync(
    at("dist/svelte.svelte.d.ts"),
    'import type { Declaration, FloatPromptAutoOptions, PlainValue } from "./panel/auto.js";\n' +
      'export type { Declaration, FloatPromptAutoOptions, PlainValue };\n' +
      'export declare function createFloatPrompt(name: string, declaration: Declaration | Record<string, unknown>, options?: FloatPromptAutoOptions): Record<string, PlainValue>;\n',
  )

  // 3. CLI
  await build({
    ...shared,
    entryPoints: ["src/cli/index.ts"],
    outfile: "dist/cli.js",
    format: "esm",
    platform: "node",
    target: "node20",
  })

  // 4. Plain HTML browser global build (window.FloatPrompt)
  const browser = {
    ...shared,
    define: { ...shared.define, __FLOATPROMPT_GLOBAL_SCRIPT__: "true" },
    entryPoints: ["src/panel/global.ts"],
    format: "iife",
    globalName: "FloatPrompt",
    platform: "browser",
    banner: { js: "/*! FloatPrompt (MIT) | Bundles @ui-sdk/core & @ui-sdk/web (Apache-2.0) and Lucide icons (ISC). See LICENSE and THIRD_PARTY_NOTICES. */" },
  }
  await build({ ...browser, outfile: "dist/floatprompt.global.js" })
  await build({ ...browser, outfile: "dist/floatprompt.global.min.js", minify: true })

  // 5. CSS, schemas, and .d.ts types
  const tokens = readFileSync(at("tokens/dist/tokens.css"), "utf8")
  const layers = STYLE_LAYERS.map((file) => readFileSync(at(`src/panel/styles/${file}`), "utf8"))
  const combinedCss = [tokens, ...layers].join("\n")
  writeFileSync(at("dist/floatprompt.css"), transformSync(combinedCss, { loader: "css", minifyWhitespace: true }).code)
  copyFileSync(at("src/panel/declaration.schema.json"), at("dist/declaration.schema.json"))
  copyFileSync(at("src/panel/floatdata.schema.json"), at("dist/floatdata.schema.json"))
  emitTypes(root)

  const kb = (n) => `${(n / 1024).toFixed(1)} KB`
  console.log("Built floatprompt dist/ bundles and .d.ts types:")
  for (const file of ["dist/index.js", "dist/noop.js", "dist/auto.js", "dist/panel.js", "dist/floatprompt.global.js", "dist/floatprompt.global.min.js", "dist/floatprompt.css", "dist/cli.js"]) {
    const bytes = readFileSync(at(file))
    console.log(`  ${file}: ${kb(bytes.length)} (${kb(gzipSync(bytes).length)} gzipped)`)
  }
}

await runBuild(false)

if (process.argv.includes("--watch")) {
  let building = false
  let pending = false
  let pendingTokens = false
  let timer = null

  const trigger = (tokensChanged) => {
    if (tokensChanged) pendingTokens = true
    if (timer) clearTimeout(timer)
    timer = setTimeout(async () => {
      if (building) {
        pending = true
        return
      }
      building = true
      const rebuildTokens = pendingTokens
      pendingTokens = false
      try {
        await runBuild(rebuildTokens)
      } catch (err) {
        console.error("Watch build failed:", err instanceof Error ? err.message : err)
      } finally {
        building = false
        if (pending) {
          pending = false
          trigger(false)
        }
      }
    }, 150)
  }

  const watchers = [
    watch(at("src"), { recursive: true }, (_event, filename) => {
      if (!filename || filename.replace(/\\/g, "/").startsWith("panel/generated/")) return
      trigger(false)
    }),
    watch(at("tokens"), { recursive: true }, (_event, filename) => {
      if (!filename || filename.replace(/\\/g, "/").startsWith("dist/")) return
      trigger(true)
    }),
  ]
  console.log("Watching src/ and tokens/ for changes...")
  const close = () => {
    for (const w of watchers) w.close()
    process.exit(0)
  }
  process.on("SIGINT", close)
  process.on("SIGTERM", close)
}
