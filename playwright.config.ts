import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: "http://localhost:4199", trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    // The closest stand-in for Safari and the iPhone and iPad browsers built on it.
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
  webServer: {
    command: "npm run build && npx vite preview --port 4199 --strictPort",
    url: "http://localhost:4199",
    reuseExistingServer: !process.env.CI,
  },
});
