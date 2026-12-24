import { defineConfig } from "@playwright/test";

const PORT = 4320;
/** Tests use a production build with a database of their own, so your designs are never touched. */
export default defineConfig({
  testDir: "e2e",
  outputDir: "../../test-results",
  globalSetup: "./e2e/setup.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "../../playwright-report" }]] : "line",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.ATELIER_BROWSER ?? (process.platform === "win32" ? "chrome" : "chromium"),
    trace: "retain-on-failure",
    // Most journeys do not need 3D. Tests that do choose their own tier.
    storageState: {
      cookies: [],
      origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: "atelier-tier", value: "still" }] }],
    },
  },
  webServer: {
    command: `node e2e/serve.ts ${PORT}`,
    url: `http://localhost:${PORT}/api/openapi`,
    timeout: 60_000,
    stdout: "ignore",
    reuseExistingServer: false,
  },
});
