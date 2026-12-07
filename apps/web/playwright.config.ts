import { defineConfig, devices } from "@playwright/test";
import { STORAGE_STATE as storageState } from "./e2e/auth-state";

// Chromium drops non-ASCII download file names ("Кухня.xlsx" → "download")
// when the locale is not UTF-8, as in bare containers. Browsers inherit this.
if (!process.env.LANG) process.env.LANG = "C.UTF-8";

const port = Number(process.env.E2E_PORT ?? 3100);
// Set E2E_BASE_URL to test an already running deployment (e.g. a Vercel Preview).
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL, trace: "off" },
  projects: [
    // Signs in the e2e user; the other projects start signed in (see e2e/auth.setup.ts).
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"], storageState }, dependencies: ["setup"] },
    { name: "mobile", use: { ...devices["Pixel 7"], storageState }, dependencies: ["setup"] },
    // Safari engine; CI installs it and sets E2E_WEBKIT=1.
    ...(process.env.E2E_WEBKIT === "1"
      ? [{ name: "webkit", use: { ...devices["Desktop Safari"], storageState }, dependencies: ["setup"] }]
      : []),
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        // Tests the production build: run `npm run build` first.
        command: `npm run start -- -p ${port}`,
        url: `${baseURL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
