import { createEntry, row, saveEntry } from "./support/actions.ts";
import { expect, test } from "./support/fixtures.ts";

test("F-LIST-5 0 件のときは、その旨を表示する", async ({ openAs }) => {
  const page = await openAs("viewer");
  await expect(page.getByTestId("entry-list")).toContainText("エントリはまだありません");
});

test("F-LIST-1〜4 一覧の項目・並び順・検索・公開状態での絞り込み", async ({ openAs }) => {
  const editor = await openAs("editor");
  await createEntry(editor, "alpha", { name: "Site Config", publish: true });
  await createEntry(editor, "beta-1", { name: "メニュー" });
  await createEntry(editor, "gamma", { name: "Footer", publish: true });
  await editor.getByTestId("nav-entries").click();
  await row(editor, "alpha").click();
  await saveEntry(editor, { description: "更新" });
  await expect(editor.getByTestId("message-success")).toContainText("バージョン 2");

  const page = await openAs("viewer");
  const rows = page.getByTestId("entry-row");
  const expectSlugs = (slugs: string[]) =>
    expect
      .poll(() => rows.evaluateAll((list) => list.map((r) => (r as HTMLElement).dataset.slug)))
      .toEqual(slugs);
  await expectSlugs(["alpha", "gamma", "beta-1"]);
  await expect(row(page, "alpha")).toContainText(/Site Config.*公開.*\d{4}-\d\d-\d\d \d\d:\d\d:\d\d.*editor/);
  await expect(row(page, "beta-1")).toContainText("非公開");

  const search = page.getByTestId("entry-search");
  await search.fill("CONFIG");
  await expectSlugs(["alpha"]);
  await search.fill("ETA-");
  await expectSlugs(["beta-1"]);
  await search.fill("%");
  await expectSlugs([]);
  await expect(page.getByTestId("entry-list")).toContainText("条件に一致するエントリはありません");

  await search.fill("");
  await page.getByLabel("公開状態").selectOption({ label: "公開のみ" });
  await expectSlugs(["alpha", "gamma"]);
  await search.fill("foot");
  await search.press("Enter");
  await expectSlugs(["gamma"]);
  await page.getByLabel("公開状態").selectOption({ label: "非公開のみ" });
  await expectSlugs([]);
  await page.reload();
  await expect(search).toHaveValue("foot");
  await search.fill("");
  await expectSlugs(["beta-1"]);

  // ナビゲーションで条件を解除すると、入力欄も一覧も元に戻る
  await page.getByTestId("nav-entries").click();
  await expectSlugs(["alpha", "gamma", "beta-1"]);
  await expect(page.getByLabel("公開状態")).toHaveValue("all");
});
