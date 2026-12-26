import { cpSync, readFileSync } from "node:fs";
import type { APIRequestContext } from "@playwright/test";
import { assignOwner, openEntry, publicState, row, saveEntry } from "./support/actions.ts";
import { createDataDir, removeDataDir, startApp } from "./support/app.ts";
import { expect, test } from "./support/fixtures.ts";
import { findInvariantViolations } from "./support/invariants.ts";

/** 旧版のアプリを操作して作ったデータと、そのときの公開エンドポイントの応答（scripts/create-legacy-data.ts） */
const LEGACY_DATA = "e2e/legacy-data";
const responses: Record<string, { status: number; body: string }> = JSON.parse(
  readFileSync(`${LEGACY_DATA}/public.json`, "utf8"),
);

async function expectSameResponses(request: APIRequestContext, baseURL: string) {
  for (const [slug, expected] of Object.entries(responses)) {
    const response = await request.get(`${baseURL}/api/public/${slug}`);
    expect([slug, { status: response.status(), body: await response.text() }]).toEqual([slug, expected]);
  }
}

test("N-7 旧版のデータで起動すると、公開の応答を変えずに移行し、何度起動しても同じ結果になる", async ({
  request,
}) => {
  const dataDir = createDataDir();
  cpSync(`${LEGACY_DATA}/cms.sqlite`, `${dataDir}/cms.sqlite`);
  for (let start = 0; start < 2; start++) {
    const app = await startApp(dataDir);
    await expectSameResponses(request, app.url);
    await app.stop(start === 0 ? "SIGKILL" : "SIGTERM");
    expect(app.stderr()).toBe("");
    expect(findInvariantViolations(dataDir)).toEqual([]);
  }
  removeDataDir(dataDir);
});

test.describe("移行したデータの利用", () => {
  test.use({ legacyData: LEGACY_DATA });

  test("N-7 移行したエントリは admin の担当で、編集・担当者の付け替え・削除済みの復元が続けてできる", async ({
    openAs,
    request,
  }) => {
    const editor = await openAs("editor");
    await expect(editor.getByTestId("entry-row")).toHaveCount(6);
    await expect(row(editor, "site-config")).toHaveAttribute("data-owner", "admin");
    await expect(row(editor, "site-config")).toHaveAttribute("data-state", "published");
    await expect(row(editor, "toggled")).toHaveAttribute("data-state", "unpublished");
    await openEntry(editor, "site-config");
    await expect(editor.getByTestId("entry-save")).toHaveCount(0);

    const admin = await openAs("admin");
    await openEntry(admin, "site-config");
    await assignOwner(admin, "editor");
    await editor.reload();
    await saveEntry(editor, { body: "4" });
    await expect(editor.getByTestId("message-success")).toContainText("バージョン 4");
    await publicState(editor).toHaveAttribute("data-state", "stale");
    expect(await (await request.get("/api/public/site-config")).text()).toBe(responses["site-config"]?.body);

    // 移行より前の時点にも復元できる
    await editor.getByTestId("entry-history").click();
    editor.once("dialog", (dialog) => dialog.accept());
    await editor.getByTestId("history-restore").last().click();
    await expect(editor.getByTestId("message-success")).toContainText("バージョン 5");
    await expect(editor.getByTestId("entry-body")).toHaveValue('{"v":1}');

    // 移行より前に削除したエントリは、admin が復元できる
    await admin.goto("/history?target=deleted");
    admin.once("dialog", (dialog) => dialog.accept());
    await admin.getByTestId("history-restore").first().click();
    await expect(admin.getByTestId("entry-body")).toHaveValue('"削除直前"');
    await publicState(admin).toHaveAttribute("data-state", "unpublished");
  });
});
