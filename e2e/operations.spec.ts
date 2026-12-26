import { openStore } from "../app/storage/store.ts";
import { createEntry, fillEntry, row } from "./support/actions.ts";
import { createDataDir, removeDataDir, startApp } from "./support/app.ts";
import { expect, passwordOf, test } from "./support/fixtures.ts";
import { findInvariantViolations } from "./support/invariants.ts";

test("N-1 書き込み中に kill しても、完了した操作は残り、不完全なデータは残らない", async ({ playwright }) => {
  const dataDir = createDataDir();
  /** 成功の応答を受け取った操作 */
  const completed = new Map<string, number>();
  let stamp = 0;
  for (let round = 0; round < 3; round++) {
    const app = await startApp(dataDir);
    const request = await playwright.request.newContext({ baseURL: app.url });
    await request.post("/login", { form: { username: "editor", password: passwordOf("editor") } });
    const writer = async () => {
      try {
        for (;;) {
          const slug = `kill-${stamp++}`;
          const form = { name: slug, slug, body: JSON.stringify("x".repeat(20_000)) };
          const created = await request.post("/entries/new", { form, maxRedirects: 0 });
          const path = created.headers().location ?? "";
          completed.set(slug, 1);
          await request.post(path, { form: { version: "1", name: "更新" }, maxRedirects: 0 });
          completed.set(slug, 2);
        }
      } catch {
        // kill で接続が切れた
      }
    };
    const writers = Promise.all([writer(), writer(), writer()]);
    await new Promise((resolve) => setTimeout(resolve, 400 + round * 150));
    await app.stop("SIGKILL");
    await writers;
    await request.dispose();
  }

  const app = await startApp(dataDir);
  await app.stop();
  const store = openStore(dataDir);
  const entries = store.entries.list();
  expect(completed.size).toBeGreaterThan(20);
  for (const [slug, version] of completed) {
    const entry = entries.find((e) => e.slug === slug);
    expect(entry?.version, slug).toBeGreaterThanOrEqual(version);
  }
  expect(store.users.list()).toHaveLength(3);
  store.close();
  expect(findInvariantViolations(dataDir)).toEqual([]);
  removeDataDir(dataDir);
});

test("N-2 2.2 10 秒以内に起動し、DATA_DIR がなければ作って固定ユーザーを登録する", async ({ playwright }) => {
  const dataDir = createDataDir();
  removeDataDir(dataDir);
  const started = Date.now();
  const app = await startApp(dataDir);
  const request = await playwright.request.newContext({ baseURL: app.url });
  expect((await request.get("/healthz")).status()).toBe(200);
  const elapsed = Date.now() - started;
  test.info().annotations.push({ type: "起動時間", description: `${elapsed} ms` });
  console.log(`N-2 起動時間: ${elapsed} ms`);
  expect(elapsed).toBeLessThan(10_000);
  await request.dispose();
  await app.stop();
  removeDataDir(dataDir);
});

test.describe("大量のデータ", () => {
  test.use({ seed: { entries: 500, history: 5000 } });

  test("N-3 エントリ 500 件・履歴 5000 件で、一覧・検索・履歴が 2 秒以内に完了する", async ({ openAs }) => {
    const page = await openAs("editor");
    const measure = async (label: string, action: () => Promise<unknown>) => {
      const started = Date.now();
      await action();
      const elapsed = Date.now() - started;
      console.log(`N-3 ${label}: ${elapsed} ms`);
      expect(elapsed, label).toBeLessThan(2000);
    };
    const rows = page.getByTestId("entry-row");
    await measure("一覧（読み込み直し）", async () => {
      await page.goto("/entries");
      await expect(rows).toHaveCount(500);
    });
    await measure("検索", async () => {
      await page.getByTestId("entry-search").fill("ENTRY-49");
      await expect(rows).toHaveCount(11);
    });
    await measure("公開状態での絞り込み", async () => {
      await page.getByTestId("entry-state-filter").selectOption("stale");
      await expect(rows).toHaveCount(3);
    });
    await measure("変更履歴", async () => {
      await page.getByTestId("nav-history").click();
      await expect(page.getByText("5003 件中 1 / 51 ページ")).toBeVisible();
    });
    await measure("変更履歴の絞り込み", async () => {
      await page.getByLabel("対象の識別子").fill("entry-123");
      await page.getByRole("button", { name: "絞り込む" }).click();
      await expect(page.getByTestId("history-row")).toHaveCount(10);
    });
    await createEntry(page, "after-seed");
    await fillEntry(page, { name: "変更後" });
    await measure("保存", async () => {
      await page.getByTestId("entry-save").click();
      await expect(page.getByTestId("message-success")).toContainText("バージョン 2");
    });
    await page.getByTestId("nav-history").click();
    await page.getByRole("link", { name: "古い履歴" }).click();
    await expect(page.getByText("2 / 51 ページ")).toBeVisible();
  });
});

test("ST-4 どの画面もリロードと直接のアクセスで開け、エラー画面から一覧へ戻れる", async ({ openAs }) => {
  const page = await openAs("admin");
  await createEntry(page, "stable");
  await page.reload();
  await expect(page.getByTestId("message-success")).toHaveCount(0);
  await expect(page.getByTestId("entry-slug")).toHaveValue("stable");
  await page.goto("/no/such/page");
  await expect(page.getByTestId("message-error")).toContainText("存在しません");
  await page.getByRole("link", { name: "エントリ一覧へ戻る" }).click();
  await expect(row(page, "stable")).toBeVisible();
});
