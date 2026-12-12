// The ?scoped import: a plain script that runs itself on load (FloatPrompt's ghost-live.js) becomes a module whose
// default export is a function, so FloatPrompt decides when it runs and what it sees. The script's own text is kept
// byte for byte inside the function; only the page globals it names are handed in as arguments. Used by the build
// (esbuild) and by Vitest (Vite), which load `file.js?scoped` the same way.

/** The globals a scoped script reads, in order. ghost.ts passes its own for each. */
export const SCOPED_GLOBALS = ["document", "matchMedia", "addEventListener", "requestAnimationFrame"]

/** A script's text as a module with one default function around it. */
export const wrapScoped = (source) => `export default function (${SCOPED_GLOBALS.join(", ")}) {\n${source}\n}\n`

/** For esbuild: resolves `something.js?scoped` and loads it wrapped. */
export const scopedEsbuild = {
  name: "scoped",
  setup(b) {
    b.onResolve({ filter: /\?scoped$/ }, async (args) => {
      const { relative, sep } = await import("node:path")
      const { fileURLToPath } = await import("node:url")
      const root = fileURLToPath(new URL("..", import.meta.url))
      const resolved = await b.resolve(args.path.replace(/\?scoped$/, ""), { kind: "import-statement", resolveDir: args.resolveDir })
      if (resolved.errors.length) return { errors: resolved.errors }
      const rel = relative(root, resolved.path).split(sep).join("/")
      return { path: rel, namespace: "scoped", pluginData: { abs: resolved.path } }
    })
    b.onLoad({ filter: /.*/, namespace: "scoped" }, async (args) => {
      const { readFileSync } = await import("node:fs")
      const abs = args.pluginData?.abs ?? args.path
      return { contents: wrapScoped(readFileSync(abs, "utf8")), loader: "js" }
    })
  },
}

/** For Vite and Vitest: the same wrap, on the file's text. */
export const scopedVite = {
  name: "scoped",
  enforce: "pre",
  transform(code, id) {
    return id.endsWith("?scoped") ? { code: wrapScoped(code), map: null } : undefined
  },
}
