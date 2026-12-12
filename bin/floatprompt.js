#!/usr/bin/env node
import path from "node:path"
import { fileURLToPath } from "node:url"
import { runUnifiedCli } from "../dist/cli.js"

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const res = runUnifiedCli(process.argv.slice(2), process.cwd(), packageRoot)
if (res.out) process.stdout.write(res.out)
if (res.err) process.stderr.write(res.err)
process.exit(res.code)
