// floatprompt/vite: Vite plugin that injects the silent page client in dev and lazy-loads the live design tools on
// local dev pages (on by default; hide or show with ?float=hide, ?float, or Cmd+Shift+F / Ctrl+Shift+F).
// Never applied during `vite build`, unless `production: true` is set.

import fs from "node:fs"
import { fileURLToPath } from "node:url"

const CLIENT = fileURLToPath(new URL("../src/floatprompt.js", import.meta.url))
const GLOBAL_PANEL = fileURLToPath(new URL("./floatprompt.global.js", import.meta.url))
const GLOBAL_PANEL_MIN = fileURLToPath(new URL("./floatprompt.global.min.js", import.meta.url))
const CLIENT_PATH = "/@floatprompt/floatprompt.js"
const PANEL_PATH = "/@floatprompt/panel.js"
const PROD_PANEL_FILE = "floatprompt-panel.js"

function normalizeBasePath(base: string): string {
  if (!base || base === "/" || base === "./" || base === ".") return "/"
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(base)) {
    try {
      const pathname = new URL(base).pathname
      return pathname.endsWith("/") ? pathname : `${pathname}/`
    } catch {
      return "/"
    }
  }
  const prefix = base.startsWith("/") ? base : `/${base}`
  return prefix.endsWith("/") ? prefix : `${prefix}/`
}

function middlewarePath(base: string, subpath: string): string {
  const clean = subpath.replace(/^\/+/, "")
  return `${normalizeBasePath(base)}${clean}`
}

function joinBase(base: string, subpath: string, forDev = false): string {
  if (forDev) return middlewarePath(base, subpath)
  const clean = subpath.replace(/^\/+/, "")
  if (!base || base === "/") return `/${clean}`
  if (base === "./" || base === ".") return `./${clean}`
  return `${base.endsWith("/") ? base : `${base}/`}${clean}`
}

// Ordered dynamic scripts download together, but the bridge must run first so the panel can claim its comment token.
function zeroConfigBoot(panelSrc: string, anyHost = false, clientSrc?: string): string {
  const bridge = clientSrc
    ? ` var client = document.createElement("script"); client.async = false; client.src = ${JSON.stringify(clientSrc)}; client.setAttribute("data-package", ""); document.body.appendChild(client);`
    : ""
  return (
    `(function () {` +
    ` if (typeof window === "undefined") return;` +
    ` var topFrame = false; try { topFrame = window.top === window; } catch (e) {}` +
    ` if (!topFrame) return;` +
    ` var host = window.location.hostname;` +
    ` var isLocal = host === "localhost" || host === "0.0.0.0" || host === "[::1]" || /^127\\.\\d+\\.\\d+\\.\\d+$/.test(host) || host.endsWith(".localhost");` +
    ` var anyHost = ${anyHost ? "true" : "false"};` +
    ` if (!anyHost && (!/^https?:$/.test(window.location.protocol) || !isLocal)) return;` +
    ` var KEY = "floatprompt:hidden";` +
    ` var SYNC = Symbol.for("floatprompt.syncedSearch");` +
    ` var MEM = Symbol.for("floatprompt.hiddenMem");` +
    ` var HK = Symbol.for("floatprompt.visibilityHotkey");` +
    ` var fp = new URLSearchParams(window.location.search).get("float");` +
    ` if (fp === "frame") return;` +
    ` var writeHidden = function (v) { window[MEM] = v; try { if (v) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch (e) {} };` +
    ` var syncSearch = function () { var q = window.location.search; var cur = new URLSearchParams(q).get("float"); if (window[SYNC] !== q) { window[SYNC] = q; if (cur === "hide") writeHidden(true); else if (cur !== null && cur !== "frame") writeHidden(false); } return cur; };` +
    ` var isHidden = function () { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return Boolean(window[MEM]); } };` +
    ` syncSearch();` +
    ` if (!isHidden() && !window.__floatpromptIndicator) { var p = { set: function () {} }; p[Symbol.for("floatprompt.pendingIndicator")] = true; window.__floatpromptIndicator = p; }` +
    bridge +
    ` if (!window[HK]) { window[HK] = true; window.addEventListener("keydown", function (k) { if (k.isComposing || k.repeat || k.altKey || !k.shiftKey || k.metaKey === k.ctrlKey || (k.key !== "f" && k.key !== "F")) return; k.preventDefault(); writeHidden(!isHidden()); window.dispatchEvent(new Event("floatprompt:reevaluate")); }, true); }` +
    ` var loading = false;` +
    ` var timer = 0;` +
    ` var hasPanel = function () { return Boolean(document.querySelector('[data-floatprompt=""], [data-floatprompt="launcher"]')); };` +
    ` var mount = function () { timer = 0; if (window.FloatPrompt && !isHidden() && new URLSearchParams(window.location.search).get("float") !== "frame" && !hasPanel()) { window.__floatpromptAutoPanel = window.FloatPrompt.floatPrompt("__floatprompt_page__", { panel: "FloatPrompt", header: true, pick: true, foot: { count: 0 }, controls: {} }, { anyHost: anyHost }); } };` +
    ` var scheduleMount = function () { if (timer) return; timer = setTimeout(mount, 0); };` +
    ` var sync = function () {` +
    ` var cur = syncSearch();` +
    ` if (cur === "frame" || isHidden()) { if (timer) { clearTimeout(timer); timer = 0; } if (window.__floatpromptAutoPanel) { window.__floatpromptAutoPanel.destroy(); delete window.__floatpromptAutoPanel; } return; }` +
    ` if (window.FloatPrompt) { scheduleMount(); return; }` +
    ` if (loading || hasPanel()) return; loading = true;` +
    ` var s = document.createElement("script"); s.async = false; s.src = ${JSON.stringify(panelSrc)};` +
    ` if (anyHost) s.setAttribute("data-floatprompt-any-host", "");` +
    ` window.__floatpromptVitePanel = new Promise(function (resolve) {` +
    ` s.onload = function () { loading = false; resolve(window.FloatPrompt); scheduleMount(); };` +
    ` s.onerror = function () { loading = false; resolve(); };` +
    ` });` +
    ` document.body.appendChild(s);` +
    ` };` +
    ` window.addEventListener("popstate", sync);` +
    ` window.addEventListener("hashchange", sync);` +
    ` window.addEventListener("floatprompt:reevaluate", sync);` +
    ` sync();` +
    `})();`
  )
}

export interface ViteFloatPromptOptions {
  /** Keep FloatPrompt in `vite build` output on purpose (default false). */
  production?: boolean
}

export interface ViteHtmlTagDescriptor {
  tag: string
  attrs?: Record<string, string | boolean | undefined>
  children?: string
  injectTo?: "head" | "body" | "head-prepend" | "body-prepend"
}

export interface ViteFloatPromptPlugin {
  name: string
  apply: (_config: unknown, env: { command: string }) => boolean
  configResolved: (config: { base?: string }) => void
  configureServer: (server: {
    middlewares: {
      use: (
        path: string,
        handler: (_req: unknown, res: { setHeader: (k: string, v: string) => void; end: (b: string) => void }) => void,
      ) => void
    }
  }) => void
  generateBundle: (this: { emitFile: (file: { type: "asset"; fileName: string; source: string }) => string }) => void
  transformIndexHtml: (_html: string, ctx?: { server?: unknown }) => ViteHtmlTagDescriptor[]
}

/** Vite plugin that injects the FloatPrompt page client and lazy zero-config panel during `vite` dev. */
export function floatprompt({ production = false }: ViteFloatPromptOptions = {}): ViteFloatPromptPlugin {
  let base = "/"
  return {
    name: "floatprompt",
    apply: (_config, { command }) => command === "serve" || production,
    configResolved(config) {
      base = config.base ?? "/"
    },
    configureServer(server) {
      server.middlewares.use(middlewarePath(base, CLIENT_PATH), (_req, res) => {
        res.setHeader("Content-Type", "text/javascript")
        res.setHeader("Cache-Control", "no-store")
        res.end(fs.readFileSync(CLIENT, "utf8"))
      })
      server.middlewares.use(middlewarePath(base, PANEL_PATH), (_req, res) => {
        res.setHeader("Content-Type", "text/javascript")
        res.setHeader("Cache-Control", "no-store")
        res.end(fs.readFileSync(GLOBAL_PANEL, "utf8"))
      })
    },
    generateBundle() {
      if (!production) return
      const panelFile = fs.existsSync(GLOBAL_PANEL_MIN) ? GLOBAL_PANEL_MIN : GLOBAL_PANEL
      this.emitFile({
        type: "asset",
        fileName: PROD_PANEL_FILE,
        source: fs.readFileSync(panelFile, "utf8"),
      })
    },
    transformIndexHtml(_html, ctx) {
      if (ctx?.server) {
        const boot = zeroConfigBoot(joinBase(base, PANEL_PATH, true), false, joinBase(base, CLIENT_PATH, true))
        return [{ tag: "script", children: boot, injectTo: "body" }]
      }
      if (!production) return []
      return [
        { tag: "script", attrs: { "data-production": "" }, children: fs.readFileSync(CLIENT, "utf8"), injectTo: "body" as const },
        { tag: "script", children: zeroConfigBoot(joinBase(base, `/${PROD_PANEL_FILE}`), production), injectTo: "body" as const },
      ]
    },
  }
}

export default floatprompt
