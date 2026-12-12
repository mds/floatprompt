import { defineConfig } from "vitest/config"
import { scopedVite } from "./scripts/scoped.mjs"

export default defineConfig({
  plugins: [scopedVite],
  test: {
    include: ["test/**/*.test.ts"],
    exclude: ["test/browser/**", "node_modules/**"],
  },
})
