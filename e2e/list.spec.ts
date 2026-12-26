import { createEntry, publishEntry, row, saveEntry } from "./support/actions.ts";
import { expect, test } from "./support/fixtures.ts";

test("F-LIST-5 0 件のときは、その旨を表示する", async ({ openAs }) => {
  const page = await openAs("viewer");
  await expect(page.getByTestId("entry-list")).toContainText("エントリはまだありません");
});

test("F-LIST-1〜4 一覧の項目・並び順・検索・公開状態での絞り込み", async ({ openAs }) => {
  const editor = await openAs("editor");
  await createEntry(editor, "alpha", { name: "Site Config" });
  await publishEntry(editor);
  await createEntry(editor, "beta-1", { name: "メニュー" });
  await createEntry(editor, "gamma", { name: "Footer" });
  await publishEntry(editor);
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
  await expect(row(page, "alpha")).toContainText(
    /Site Config.*公開中・未公開の変更あり.*editor.*\d{4}-\d\d-\d\d \d\d:\d\d:\d\d.*editor/,
  );
  await expect(row(page, "beta-1")).toContainText("非公開");
  for (const [slug, state] of Object.entries({
    alpha: "stale",
    "beta-1": "unpublished",
    gamma: "published",
  })) {
    await expect(row(page, slug)).toHaveAttribute("data-state", state);
    await expect(row(page, slug)).toHaveAttribute("data-owner", "editor");
  }

  const search = page.getByTestId("entry-search");
  await search.fill("CONFIG");
  await expectSlugs(["alpha"]);
  await search.fill("ETA-");
  await expectSlugs(["beta-1"]);
  await search.fill("%");
  await expectSlugs([]);
  await expect(page.getByTestId("entry-list")).toContainText("条件に一致するエントリはありません");

  await search.fill("");
  const state = page.getByTestId("entry-state-filter");
  await state.selectOption({ label: "未公開の変更あり" });
  await expectSlugs(["alpha"]);
  await state.selectOption({ label: "公開中" });
  await expectSlugs(["gamma"]);
  await search.fill("foot");
  await search.press("Enter");
  await expectSlugs(["gamma"]);
  await state.selectOption({ label: "非公開" });
  await expectSlugs([]);
  await page.reload();
  await expect(search).toHaveValue("foot");
  await search.fill("");
  await expectSlugs(["beta-1"]);

  // ナビゲーションで条件を解除すると、入力欄も一覧も元に戻る
  await page.getByTestId("nav-entries").click();
  await expectSlugs(["alpha", "gamma", "beta-1"]);
  await expect(state).toHaveValue("all");
});
