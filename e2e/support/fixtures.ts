import { cpSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, test as base, expect, type Page } from "@playwright/test";
import type { Role } from "../../app/domain/authorization.ts";
import { createDataDir, type RunningApp, removeDataDir, startApp } from "./app.ts";
import { findInvariantViolations } from "./invariants.ts";
import { type SeedSize, seedData } from "./seed.ts";

export { expect };

/** 4xx の応答は、入力の誤りや権限の拒否で起きる想定内の結果。ブラウザが自動で記録するので除く。 */
const EXPECTED_CONSOLE = /^Failed to load resource: the server responded with a status of 4\d\d/;

function watchErrors(context: BrowserContext, errors: string[]) {
  context.on("console", (message) => {
    if (message.type() === "error" && !EXPECTED_CONSOLE.test(message.text())) {
      errors.push(`console: ${message.text()}`);
    }
  });
  context.on("weberror", (error) => errors.push(`pageerror: ${error.error()}`));
}

export type User = { username: string; password: string };
export const passwordOf = (role: Role) => `${role}1234`;

type Fixtures = {
  app: RunningApp;
  /** 起動前に用意するデータの件数。test.use で指定する */
  seed: SeedSize | null;
  /** 起動前に複製する、旧版のデータの場所。test.use で指定する */
  legacyData: string | null;
  problems: string[];
  /** 指定したユーザーでログイン済みの、独立したブラウザコンテキストの画面を開く */
  openAs: (user: Role | User) => Promise<Page>;
};

export const test = base.extend<Fixtures>({
  seed: [null, { option: true }],
  legacyData: [null, { option: true }],

  // biome-ignore lint/correctness/noEmptyPattern: Playwright が分割代入の形を要求する
  problems: async ({}, use) => {
    const problems: string[] = [];
    await use(problems);
    expect(problems, "ブラウザとサーバーのエラー、データの不変条件の違反").toEqual([]);
  },

  app: async ({ seed, legacyData, problems }, use) => {
    const dataDir = createDataDir();
    if (legacyData) cpSync(join(legacyData, "cms.sqlite"), join(dataDir, "cms.sqlite"));
    if (seed) await seedData(dataDir, seed);
    const app = await startApp(dataDir);
    await use(app);
    await app.stop();
    if (app.stderr()) problems.push(`server: ${app.stderr()}`);
    problems.push(...findInvariantViolations(dataDir));
    removeDataDir(dataDir);
  },

  baseURL: async ({ app }, use) => use(app.url),

  // biome-ignore lint/correctness/noEmptyPattern: Playwright が分割代入の形を要求する
  extraHTTPHeaders: async ({}, use, testInfo) =>
    use({
      "X-Run-Id": process.env.RUN_ID ?? "none",
      "X-Test-Step": encodeURIComponent(testInfo.titlePath.slice(1).join(" > ")),
    }),

  context: async ({ context, problems }, use) => {
    watchErrors(context, problems);
    await use(context);
  },

  openAs: async ({ browser, baseURL, extraHTTPHeaders, problems }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async (who) => {
      const user = typeof who === "string" ? { username: who, password: passwordOf(who) } : who;
      const context = await browser.newContext({ baseURL, extraHTTPHeaders });
      contexts.push(context);
      watchErrors(context, problems);
      await context.request.post("/login", { form: user });
      const page = await context.newPage();
      await page.goto("/entries");
      await expect(page.getByTestId("logout")).toBeVisible();
      return page;
    });
    for (const context of contexts) await context.close();
  },
});
