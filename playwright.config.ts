import { defineConfig, devices } from "@playwright/test";

/** Fixed so it matches NEXT_PUBLIC_SITE_URL in the CI e2e job. */
const PORT = 3100;

/**
 * End-to-end tests against a production build, as the Next.js testing guide
 * recommends. Run `npm run build` first; Playwright then starts `next start`.
 * The tests touch public pages only and never write to a database.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run start -- --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
