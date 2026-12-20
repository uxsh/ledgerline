import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: `${baseURL}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      DATABASE_URL:
        process.env.DATABASE_URL ??
        "postgresql://ledgerline:build-only@127.0.0.1:5432/ledgerline",
      SESSION_SECRET:
        process.env.SESSION_SECRET ??
        "local-playwright-session-secret-not-for-production",
      DEMO_ADMIN_PASSWORD:
        process.env.DEMO_ADMIN_PASSWORD ?? "local-playwright-admin-password",
      DEMO_MEMBER_PASSWORD:
        process.env.DEMO_MEMBER_PASSWORD ?? "local-playwright-member-password",
    },
  },
});
