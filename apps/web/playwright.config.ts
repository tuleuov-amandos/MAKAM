import { defineConfig, devices } from "@playwright/test";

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
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    // Safari engine; CI installs it and sets E2E_WEBKIT=1.
    ...(process.env.E2E_WEBKIT === "1" ? [{ name: "webkit", use: { ...devices["Desktop Safari"] } }] : []),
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
