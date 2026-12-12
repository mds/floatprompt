// Install the actual tarball in disposable consumer apps. Exercise the app-free development path,
// a stub Mac bridge, visibility across tabs and production output without touching the installed Mac app.
import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const root = fileURLToPath(new URL("..", import.meta.url))
const clientBuild = /build ([0-9a-f]{12})/.exec(readFileSync(join(root, "src/floatprompt.js"), "utf8"))?.[1]
const temp = mkdtempSync(join(tmpdir(), "floatprompt-frameworks-"))
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1", NUXT_TELEMETRY_DISABLED: "1", CI: "1" }
delete env.NODE_ENV
const npm = process.platform === "win32" ? "npm.cmd" : "npm"
const run = (cwd, cmd, args) => execFileSync(cmd, args, { cwd, env, encoding: "utf8", timeout: 240_000, stdio: ["ignore", "pipe", "inherit"] })
const html = '<!doctype html><html><body><main id="root"></main><script type="module" src="/src/main.jsx"></script></body></html>'
const vite = { bin: "vite/bin/vite.js", output: "dist" }
const next = { bin: "next/dist/bin/next", output: ".next", host: "--hostname" }
const cases = [
  ["Vite", vite, {
    "index.html": html,
    "src/main.jsx": 'document.querySelector("main").textContent = "Ready"',
    "vite.config.js": "export default { plugins: [] }",
  }],
  ["Next App", next, {
    "app/layout.jsx": "export default function Layout({children}) { return <html><body>{children}</body></html> }",
    "app/page.jsx": "export default function Page() { return <main>Ready</main> }",
  }],
  ["Next Pages", next, {
    "pages/_app.jsx": "export default function App({Component, pageProps}) { return <><header>Demo</header><Component {...pageProps} /></> }",
    "pages/index.jsx": "export default function Page() { return <main>Ready</main> }",
  }],
  ["React Router", vite, {
    "index.html": html,
    "src/main.jsx": 'import React from "react"; import { createRoot } from "react-dom/client"; import { BrowserRouter, Route, Routes } from "react-router"; import { FloatPrompt } from "floatprompt/react"; createRoot(document.querySelector("main")).render(<BrowserRouter><Routes><Route path="/" element={<div>Ready</div>} /></Routes><FloatPrompt /></BrowserRouter>)',
  }],
  ["Solid", vite, {
    "index.html": html,
    "vite.config.js": 'import solid from "vite-plugin-solid"; export default { plugins: [solid()] }',
    "src/main.jsx": 'import { render } from "solid-js/web"; render(() => <div>Ready</div>, document.querySelector("main"))',
  }],
  ["SvelteKit", { ...vite, output: "build" }, {
    "vite.config.js": 'import { sveltekit } from "@sveltejs/kit/vite"; export default {plugins:[sveltekit()]}',
    "svelte.config.js": 'import adapter from "@sveltejs/adapter-static"; export default {kit:{adapter:adapter()}}',
    "src/app.html": '<!doctype html><html><head>%sveltekit.head%</head><body><div>%sveltekit.body%</div></body></html>',
    "src/routes/+page.js": "export const prerender = true",
    "src/routes/+page.svelte": '<script>import { onMount } from "svelte"; onMount(() => { void import("floatprompt") })</script><main>Ready</main>',
  }],
  ["Nuxt", { bin: "nuxt/bin/nuxt.mjs", output: ".output/public" }, {
    "nuxt.config.ts": 'export default defineNuxtConfig({devtools:{enabled:false}, compatibilityDate:"2025-01-01"})',
    "app/app.vue": "<template><main>Ready</main></template>",
    "app/plugins/floatprompt.client.ts": 'import "floatprompt"; export default defineNuxtPlugin(() => {})',
  }],
]

const activeServers = new Set()

function killServer(server, signal) {
  if (!server || server.exitCode !== null || server.signalCode) return
  try {
    if (server.pid) process.kill(-server.pid, signal)
    else server.kill(signal)
  } catch (err) {
    if (err?.code === "ESRCH") return
    try { server.kill(signal) } catch {}
  }
}

async function smoke(browser, cwd, bin, host = "--host") {
  const socket = createServer().listen(0, "127.0.0.1")
  await once(socket, "listening")
  const { port } = socket.address()
  socket.close()
  await once(socket, "close")
  const url = "http://127.0.0.1:" + port + "/"
  const server = spawn(process.execPath, [bin, "dev", host, "127.0.0.1", "--port", String(port)], {
    cwd, env, detached: true, stdio: ["ignore", "ignore", "inherit"],
  })
  activeServers.add(server)
  let serverError = null
  server.on("error", (err) => { serverError = err })
  const context = await browser.newContext()
  try {
    const deadline = Date.now() + 60000
    for (;;) {
      if (serverError) throw serverError
      assert.equal(server.exitCode, null, "dev server exited before accepting requests")
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch(() => null)
      await response?.body?.cancel()
      if (response?.ok) break
      assert.ok(Date.now() < deadline, "Server failed to start, last status " + response?.status)
      await delay(250)
    }
    const errors = []
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "userAgentData", { value: { platform: "macOS" }, configurable: true })
      Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true })
    })
    let connections = 0
    let handshakes = 0
    let expectedDocuments = 0
    await context.routeWebSocket(/127\.0\.0\.1:47653/, (ws) => {
      connections++
      let greeted = false
      ws.onMessage((raw) => {
        const msg = JSON.parse(String(raw))
        if (msg.type === "hello") {
          if (!greeted) {
            greeted = true
            handshakes++
          }
          if (msg.v !== 1 || !clientBuild || msg.payload.build !== clientBuild) errors.push("Unexpected bridge handshake")
          ws.send(JSON.stringify({ v: 1, type: "state", payload: { phase: "ready" } }))
        }
      })
    })
    context.on("page", tab => {
      tab.on("pageerror", e => errors.push(e.message))
      tab.on("console", m => { if (/hydration|did not match|server rendered HTML/i.test(m.text())) errors.push(m.text()) })
    })
    const page = await context.newPage()
    const launcher = '[data-floatprompt="launcher"]'
    async function visit(tab, query, visible, navigate = () => tab.goto(url + query)) {
      const previousConnections = connections
      const previousHandshakes = handshakes
      const response = await navigate()
      // SvelteKit can follow a link in the existing document, with no new HTTP navigation or bridge.
      if (response === null) assert.equal(query, "?from=link")
      else {
        assert.equal(response.status(), 200)
        expectedDocuments++
      }
      await tab.getByText("Ready", { exact: true }).first().waitFor({ timeout: 15000 })
      await tab.waitForFunction(() => window.__floatpromptClient && window.FloatPromptPageBridge, null, { timeout: 15000 })
      if (visible) await tab.locator(launcher).waitFor({ timeout: 15000 })
      else await tab.waitForLoadState("networkidle", { timeout: 15000 })
      assert.equal(await tab.locator(launcher).count(), visible ? 1 : 0)
      assert.equal(tab.url(), url + query)
      for (let i = 0; response && handshakes === previousHandshakes && i < 40; i++) await delay(50)
      assert.equal(connections - previousConnections, response ? 1 : 0, "Expected one WebSocket connection per document, including hidden pages")
      assert.equal(handshakes - previousHandshakes, response ? 1 : 0, "Expected one Mac bridge handshake per document, including hidden pages")
    }
    await visit(page, "", true)
    await visit(page, "?float=hide", false)
    const length = () => page.evaluate(() => history.length)
    const before = await length()
    await visit(page, "?float=hide", false, () => page.reload())
    assert.equal(await length(), before)
    await visit(page, "?from=link", false, async () => {
      const navigation = page.waitForNavigation()
      await page.evaluate(() => {
        const link = document.createElement("a")
        link.href = "?from=link"
        document.body.append(link)
        link.click()
      })
      return navigation
    })
    assert.equal(await length(), before + 1)
    const hiddenTab = await context.newPage()
    try {
      await visit(hiddenTab, "", false)
    } finally {
      await hiddenTab.close()
    }
    await visit(page, "?float", true)
    assert.equal(await length(), before + 2)
    await visit(page, "?float", true, () => page.reload())
    assert.equal(await length(), before + 2)
    const visibleTab = await context.newPage()
    try {
      await visit(visibleTab, "", true)
    } finally {
      await visibleTab.close()
    }
    assert.equal(connections, expectedDocuments, "Total WebSocket connections must match expected document loads")
    assert.equal(handshakes, expectedDocuments, "Total bridge handshakes must match expected document loads")
    assert.deepEqual(errors, [])
  } finally {
    killServer(server, "SIGTERM")
    await context.close()
    if (server.exitCode === null && !server.signalCode) {
      await Promise.race([once(server, "exit").catch(() => {}), delay(5000, null, { ref: false })])
      if (server.exitCode === null && !server.signalCode) killServer(server, "SIGKILL")
    }
    activeServers.delete(server)
  }
}

let browser
let cleaningUp = false
function cleanupSync() {
  for (const server of activeServers) {
    killServer(server, "SIGTERM")
    killServer(server, "SIGKILL")
  }
  activeServers.clear()
  rmSync(temp, { recursive: true, force: true })
}
function onSignal(signal) {
  if (cleaningUp) return
  cleaningUp = true
  for (const server of activeServers) killServer(server, "SIGTERM")
  Promise.resolve(browser?.close()).catch(() => {}).finally(() => {
    cleanupSync()
    process.exit(signal === "SIGINT" ? 130 : 143)
  })
}
process.on("SIGINT", () => onSignal("SIGINT"))
process.on("SIGTERM", () => onSignal("SIGTERM"))
try {
  const [pack] = JSON.parse(run(root, npm, ["pack", "--json", "--ignore-scripts", "--pack-destination", temp]))
  const deps = {
    floatprompt: "file:./" + pack.filename,
    next: "16.4.6", react: "19.3.1", "react-dom": "19.3.1", "react-router": "7.18.7", vite: "8.4.1",
    "solid-js": "1.9.20", "vite-plugin-solid": "2.11.17", nuxt: "4.7.1", vue: "3.5.47",
    "@sveltejs/kit": "2.70.4", "@sveltejs/adapter-static": "3.0.11", "@sveltejs/vite-plugin-svelte": "7.3.3", svelte: "5.60.2",
  }
  writeFileSync(join(temp, "package.json"), JSON.stringify({ private: true, type: "module", dependencies: deps }))
  try {
    run(temp, npm, ["install", "--ignore-scripts", "--no-fund", "--no-audit", "--prefer-offline"])
  } catch {
    run(temp, npm, ["install", "--ignore-scripts", "--no-fund", "--no-audit"])
  }
  const cli = join(temp, "node_modules/floatprompt/bin/floatprompt.js")
  browser = await chromium.launch()
  for (const [name, config, files] of cases) {
    console.log("Checking " + name)
    const cwd = join(temp, name.replace(" ", "-").toLowerCase())
    mkdirSync(cwd)
    const dependencies = { floatprompt: deps.floatprompt }
    const appFiles = { ...files }
    if (config === next) {
      dependencies.next = deps.next
      appFiles["next.config.mjs"] = 'import {resolve} from "node:path"; export default {turbopack:{root:resolve("..")},devIndicators:false}'
    }
    writeFileSync(join(cwd, "package.json"), JSON.stringify({ private: true, type: "module", dependencies }))
    for (const [file, body] of Object.entries(appFiles)) {
      mkdirSync(dirname(join(cwd, file)), { recursive: true })
      writeFileSync(join(cwd, file), body + "\n")
    }
    run(cwd, process.execPath, [cli, "init", "-y"])
    assert.ok(existsSync(join(cwd, "AGENTS.md")), `${name}: AGENTS.md missing after init`)
    assert.ok(existsSync(join(cwd, ".agents/skills/floatprompt-panel/SKILL.md")), `${name}: floatprompt-panel skill missing after init`)
    const bin = join(temp, "node_modules", config.bin)
    await smoke(browser, cwd, bin, config.host)
    run(cwd, process.execPath, [bin, "build"])
    console.log(run(cwd, process.execPath, [cli, "check", config.output]).trim())
    run(cwd, process.execPath, [cli, "remove", "-y", "--no-uninstall"])
    for (const [file, body] of Object.entries(appFiles)) assert.equal(readFileSync(join(cwd, file), "utf8"), body + "\n", file)
    const agentsPath = join(cwd, "AGENTS.md")
    if (existsSync(agentsPath)) {
      const remaining = readFileSync(agentsPath, "utf8")
      assert.ok(!remaining.includes("floatprompt:begin") && !remaining.includes("floatprompt:end") && !remaining.includes("## FloatPrompt"),
        `${name}: AGENTS.md still contains FloatPrompt block after remove`)
      assert.ok(remaining.trim().length > 0, `${name}: empty AGENTS.md left behind after remove`)
    }
    assert.equal(existsSync(join(cwd, ".agents")), false, `${name}: .agents still exists after remove`)
  }
  console.log("Packed framework tests passed (" + cases.length + " applications).")
} finally {
  for (const server of activeServers) killServer(server, "SIGTERM")
  await browser?.close()
  cleanupSync()
}
