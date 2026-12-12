import { defineConfig } from "@playwright/test"

const SMOKE_MATCH = /(zero-config|gate|page-styles|foot|hostile-hosts)\.spec\.ts/

const projects = [
  {
    name: "chromium",
    use: { browserName: "chromium" as const },
  },
  ...(process.env.FP_ALL_BROWSERS === "1"
    ? [
        {
          name: "webkit",
          testMatch: SMOKE_MATCH,
          use: { browserName: "webkit" as const },
        },
        {
          name: "firefox",
          testMatch: SMOKE_MATCH,
          use: { browserName: "firefox" as const },
        },
      ]
    : []),
]

export default defineConfig({
  testDir: "test/browser",
  testMatch: "*.spec.ts",
  globalSetup: "./test/browser/setup.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: [["list"]],
  timeout: 45_000,
  use: {
    headless: true,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects,
})
