// The original's playwright.config.ts with the port as the base URL: the same projects (Desktop Chrome, Mobile
// Chrome on a Pixel 5), one worker, the same action timeout; no retries (run.sh passes --retries=0).
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./specs",
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:47360",
    // GATE=user:password: the password gate of a guarded port (deploy/spend-guard).
    ...(process.env.GATE ? { httpCredentials: { username: process.env.GATE.split(":")[0]!, password: process.env.GATE.split(":").slice(1).join(":") } } : {}),
    trace: "retain-on-failure",
    actionTimeout: 5000,
    // This machine only: no page asks an outside host for a picture.
    launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"] },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "Mobile Chrome", use: { ...devices["Pixel 5"] } },
  ],
});
