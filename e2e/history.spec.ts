import type { Page } from "@playwright/test";
import {
  answerDialog,
  createEntry,
  openEntry,
  publicState,
  publishEntry,
  saveEntry,
} from "./support/actions.ts";
import { expect, test } from "./support/fixtures.ts";

const rows = (page: Page) => page.getByTestId("history-row");

async function restore(page: Page, index: number) {
  const dialog = answerDialog(page, true);
  await rows(page).nth(index).getByTestId("history-restore").click();
  return dialog;
}

test("F-HIST-1 F-HIST-2 履歴の項目・新しい順・詳細・絞り込み", async ({ openAs }) => {
  const editor = await openAs("editor");
  await createEntry(editor, "alpha", { body: '{"v":1}' });
  await saveEntry(editor, { body: '{"v":2}' });
  await expect(editor.getByTestId("message-success")).toContainText("バージョン 2");
  const admin = await openAs("admin");
  await createEntry(admin, "beta");

  const page = await openAs("viewer");
  await page.getByTestId("nav-history").click();
  // 固定ユーザー 3 件、作成 2 件、更新 1 件
  await expect(rows(page)).toHaveCount(6);
  await expect(rows(page).nth(0)).toContainText(/\d{4}-\d\d-\d\d.*admin.*エントリ.*beta.*作成/);
  await expect(rows(page).nth(1)).toContainText(/editor.*エントリ.*alpha.*更新.*本文/);
  await expect(rows(page).last()).toContainText(/system.*ユーザー.*admin.*作成/);
  await expect(page.getByTestId("history-restore")).toHaveCount(0);

  await rows(page).nth(1).getByRole("link", { name: "詳細" }).click();
  const change = page.getByRole("row", { name: /本文/ });
  await expect(change.getByRole("cell").nth(0)).toHaveText('{"v":1}');
  await expect(change.getByRole("cell").nth(1)).toHaveText('{"v":2}');

  await page.getByTestId("nav-history").click();
  const filter = async (label: string, value: string) => {
    const control = page.getByLabel(label);
    if (label.startsWith("対象の識別子")) await control.fill(value);
    else await control.selectOption({ label: value });
    await page.getByRole("button", { name: "絞り込む" }).click();
  };
  await filter("対象の種別", "エントリ");
  await expect(rows(page)).toHaveCount(3);
  await filter("対象の識別子（slug・ユーザー名）", "alpha");
  await expect(rows(page)).toHaveCount(2);
  await filter("操作者", "admin");
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByTestId("history-list")).toContainText("条件に一致する変更履歴はありません");
  await page.getByRole("link", { name: "条件を解除" }).click();
  await expect(rows(page)).toHaveCount(6);
});

test("F-HIST-3 F-HIST-4 エントリの履歴だけを表示し、過去の内容を新しいバージョンとして復元できる", async ({
  openAs,
  request,
}) => {
  const page = await openAs("editor");
  await createEntry(page, "other");
  await createEntry(page, "doc", {
    name: "初版",
    description: "説明 1",
    body: '{"v":1}',
    format: "minified",
  });
  await saveEntry(page, {
    name: "第 2 版",
    slug: "doc-renamed",
    description: "",
    body: '{"v":2}',
    format: "pretty",
    envelope: true,
  });
  await expect(page.getByTestId("message-success")).toContainText("バージョン 2");
  await publishEntry(page);
  await page.getByTestId("entry-history").click();
  await expect(rows(page)).toHaveCount(3);

  const canceled = answerDialog(page, false);
  await rows(page).nth(2).getByTestId("history-restore").click();
  expect(await canceled).toContain("復元します");
  await expect(rows(page)).toHaveCount(3);

  await restore(page, 2);
  await expect(page.getByTestId("message-success")).toContainText("バージョン 3");
  await expect(page.getByTestId("entry-name")).toHaveValue("初版");
  await expect(page.getByTestId("entry-description")).toHaveValue("説明 1");
  await expect(page.getByTestId("entry-slug")).toHaveValue("doc-renamed");
  await expect(page.getByTestId("output-format")).toHaveValue("minified");
  await expect(page.getByTestId("output-envelope")).not.toBeChecked();
  // F-PUB-6: 復元は編集中の内容だけを変える。配信する本文は、公開した第 2 版のまま
  await publicState(page).toHaveAttribute("data-state", "stale");
  expect(await (await request.get("/api/public/doc-renamed")).text()).toBe('{"v":2}');
  await page.getByTestId("entry-history").click();
  await expect(rows(page).first()).toContainText(/復元 v3/);
});

test("F-HIST-4 削除済みエントリの復元: slug が再利用されていれば拒否し、空けば復元できる", async ({
  openAs,
  request,
}) => {
  const page = await openAs("editor");
  const remove = async () => {
    const dialog = answerDialog(page, true);
    await page.getByTestId("entry-delete").click();
    await dialog;
    await expect(page.getByTestId("message-success")).toContainText("削除しました");
  };
  await createEntry(page, "lost", { body: '"元の内容"' });
  await publishEntry(page);
  const historyUrl = `${page.url()}/history`;
  await remove();
  await createEntry(page, "lost", { body: '"別のエントリ"' });
  await page.goto(historyUrl);
  await expect(page.getByText("このエントリは削除されています")).toBeVisible();
  await restore(page, 0);
  await expect(page.getByTestId("message-error")).toContainText(
    "他のエントリが使用しているため、復元できません",
  );

  await openEntry(page, "lost");
  await remove();
  await page.getByTestId("nav-history").click();
  // 新しい順に、別のエントリの削除・作成、元のエントリの削除・公開・作成
  await restore(page, 2);
  await expect(page.getByTestId("message-success")).toContainText("バージョン 2");
  await expect(page.getByTestId("entry-body")).toHaveValue('"元の内容"');
  // F-PUB-6: 公開中に削除しても、非公開で復元する
  await publicState(page).toHaveAttribute("data-state", "unpublished");
  expect((await request.get("/api/public/lost")).status()).toBe(404);
});
