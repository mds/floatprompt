#!/usr/bin/env node
// Copies the page client from the Mac app's repo (floatprompt-mac/web/dist/client.js, built by web/build-client.mjs)
// into src/floatprompt.js, so the package and the app serve the same file. Run after the client changes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const from = process.env.FLOATPROMPT_MAC ? path.join(process.env.FLOATPROMPT_MAC, "web/dist/client.js") : path.join(here, "../floatprompt-mac/web/dist/client.js");
const text = fs.readFileSync(from, "utf8");
const build = /build ([0-9a-f]{12})/.exec(text)?.[1] ?? "unknown";
fs.writeFileSync(path.join(here, "src/floatprompt.js"), text);
console.log(`src/floatprompt.js ← ${path.relative(here, from)} (build ${build})`);
