import { defineConfig } from "@playwright/test";

const executablePath = process.env.CHROME_PATH;

/** アプリはテストごとに起動する（e2e/support/fixtures.ts）。データを共有しないので、並列でも干渉しない。 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: true,
  workers: "100%",
  reporter: [["list"]],
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    trace: "off",
    actionTimeout: 5_000,
    launchOptions: { ...(executablePath && { executablePath }), args: ["--no-sandbox"] },
  },
});
