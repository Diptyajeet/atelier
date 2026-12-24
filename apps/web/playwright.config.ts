import { defineConfig } from "@playwright/test";

const PORT = 4320;
/** The processor draws the 3D watch itself: always on GitHub, and here with ATELIER_SOFTWARE=1. */
const software = Boolean(process.env.CI || process.env.ATELIER_SOFTWARE);
/** Tests use a production build with a database of their own, so your designs are never touched. */
export default defineConfig({
  testDir: "e2e",
  outputDir: "../../test-results",
  snapshotPathTemplate: "{testDir}/pictures/{arg}-{platform}{ext}",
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
    launchOptions: software
      ? { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }
      : {},
    trace: "retain-on-failure",
    // Longer than any page takes, so a missing button is reported at once.
    actionTimeout: 15_000,
    // Most journeys do not need 3D. Tests that do choose their own tier.
    storageState: {
      cookies: [],
      origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: "atelier-tier", value: "still" }] }],
    },
  },
  projects: [
    { name: "pages", grepInvert: /@3d/ },
    {
      // Tests that draw the watch. One at a time, because each needs the whole computer.
      name: "3d",
      grep: /@3d/,
      workers: 1,
      ...(software && {
        timeout: 240_000,
        expect: { timeout: 60_000 },
        use: { viewport: { width: 960, height: 600 }, actionTimeout: 60_000 },
      }),
    },
  ],
  webServer: [
    {
      command: `node e2e/serve.ts ${PORT}`,
      url: `http://localhost:${PORT}/api/openapi`,
      timeout: 60_000,
      stdout: "ignore",
      reuseExistingServer: false,
    },
    {
      // The rooms for designing together.
      command: `pnpm exec wrangler dev --port ${PORT + 1} --inspector-port 0 --local-protocol http --show-interactive-dev-session=false --persist-to ../../.data/e2e-edge --var SITE_URL:http://localhost:${PORT}`,
      cwd: "../edge",
      env: { WRANGLER_SEND_METRICS: "false" },
      url: `http://localhost:${PORT + 1}/health`,
      timeout: 60_000,
      stdout: "ignore",
      reuseExistingServer: false,
    },
  ],
});
