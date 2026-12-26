import {
  addUser,
  answerDialog,
  assignOwner,
  createEntry,
  openEntry,
  publishEntry,
  row,
  saveEntry,
} from "./support/actions.ts";
import { expect, test } from "./support/fixtures.ts";

const EDIT_CONTROLS = ["entry-save", "entry-delete", "entry-publish", "entry-unpublish", "entry-owner"];

test("F-OWN-1 F-OWN-2 担当者でない editor は閲覧だけができ、変更の操作は表示されない", async ({ openAs }) => {
  const admin = await openAs("admin");
  await createEntry(admin, "admins");
  await publishEntry(admin);
  await admin.getByTestId("nav-entries").click();
  await expect(row(admin, "admins")).toHaveAttribute("data-owner", "admin");

  const editor = await openAs("editor");
  await openEntry(editor, "admins");
  await expect(editor.getByText("担当者は admin さんです")).toBeVisible();
  await expect(editor.getByTestId("entry-body")).not.toBeEditable();
  for (const id of EDIT_CONTROLS) await expect(editor.getByTestId(id)).toHaveCount(0);
  await editor.getByTestId("entry-history").click();
  await expect(editor.getByTestId("history-row")).toHaveCount(2);
  await expect(editor.getByTestId("history-restore")).toHaveCount(0);
  await editor.getByRole("link", { name: "詳細" }).first().click();
  await expect(editor.getByTestId("history-restore")).toHaveCount(0);

  // 自分が作ったエントリは変更できる。担当者は選べない
  await createEntry(editor, "mine");
  await saveEntry(editor, { name: "変更" });
  await expect(editor.getByTestId("message-success")).toContainText("バージョン 2");
  await expect(editor.getByTestId("entry-owner")).toHaveCount(0);
});

test("F-OWN-3 F-OWN-4 admin は担当者を付け替えられ、version は増えず、履歴に前後の担当者が残る", async ({
  openAs,
}) => {
  const admin = await openAs("admin");
  const taroUser = await addUser(admin, "taro", "editor");
  const editor = await openAs("editor");
  await createEntry(editor, "doc");
  await openEntry(admin, "doc");
  const options = admin.getByTestId("entry-owner").getByRole("option");
  await expect(options).toHaveText(["admin", "editor", "taro"]);
  await assignOwner(admin, "taro");
  await expect(admin.getByTestId("message-success")).not.toContainText("バージョン");
  await expect(admin.getByTestId("entry-owner")).toHaveValue("taro");

  // 開いたままの画面から元の担当者が保存しても、拒否して理由を示し、入力を残す
  await saveEntry(editor, { name: "書きかけ" });
  await expect(editor.getByTestId("message-error")).toContainText("担当者は taro さん");
  await expect(editor.getByTestId("entry-name")).toHaveValue("書きかけ");
  await editor.getByTestId("entry-publish").click();
  await expect(editor.getByTestId("message-error")).toContainText("担当者は taro さん");

  const taro = await openAs(taroUser);
  await openEntry(taro, "doc");
  await saveEntry(taro, { name: "引き継ぎ" });
  await expect(taro.getByTestId("message-success")).toContainText("バージョン 2");

  await taro.getByTestId("entry-history").click();
  const change = taro.getByTestId("history-row").nth(1);
  await expect(change).toContainText(/admin.*担当者変更 v1.*担当者/);
  await change.getByRole("link", { name: "詳細" }).click();
  await expect(taro.getByRole("row", { name: /担当者/ }).getByRole("cell")).toHaveText(["editor", "taro"]);
});

test("F-OWN-3 開いている間に他の admin が変えた担当者を、選び直していない保存で戻さない", async ({
  openAs,
}) => {
  const admin = await openAs("admin");
  const second = await openAs(await addUser(admin, "second", "admin"));
  await createEntry(admin, "doc");
  await openEntry(second, "doc");
  await assignOwner(admin, "editor");
  await saveEntry(second, { name: "内容だけの変更" });
  await expect(second.getByTestId("message-success")).toHaveText(
    "「内容だけの変更」（doc）をバージョン 2 として保存しました",
  );
  await expect(second.getByTestId("entry-owner")).toHaveValue("editor");
});

test("F-OWN-5 無効や viewer になった担当者はそのまま残り、admin だけが変更して付け替えられる", async ({
  openAs,
}) => {
  const admin = await openAs("admin");
  const taroUser = await addUser(admin, "taro", "editor");
  const taro = await openAs(taroUser);
  await createEntry(taro, "doc");
  const url = taro.url();
  await admin.request.post("/users/taro", { form: { role: "viewer", active: "true" } });
  await taro.goto(url);
  for (const id of EDIT_CONTROLS) await expect(taro.getByTestId(id)).toHaveCount(0);
  await admin.request.post("/users/taro", { form: { role: "viewer", active: "false" } });

  await openEntry(admin, "doc");
  await expect(admin.getByTestId("entry-owner")).toHaveValue("taro");
  await expect(admin.getByTestId("entry-owner").getByRole("option", { selected: true })).toContainText(
    "無効",
  );
  await saveEntry(admin, { name: "admin の変更" });
  await expect(admin.getByTestId("message-success")).toHaveText(
    "「admin の変更」（doc）をバージョン 2 として保存しました",
  );
  await expect(admin.getByTestId("entry-owner")).toHaveValue("taro");
  await assignOwner(admin, "editor");
  await expect(admin.getByTestId("entry-owner").getByRole("option")).toHaveText(["admin", "editor"]);
});

test("F-OWN-6 自分の担当だけに絞り込み、検索と公開状態を組み合わせられる", async ({ openAs }) => {
  const admin = await openAs("admin");
  await createEntry(admin, "a-admin");
  const page = await openAs("editor");
  await createEntry(page, "a-draft");
  await createEntry(page, "b-draft");
  await createEntry(page, "a-public");
  await publishEntry(page);
  await page.getByTestId("nav-entries").click();
  const expectSlugs = (slugs: string[]) =>
    expect
      .poll(() =>
        page.getByTestId("entry-row").evaluateAll((list) => list.map((r) => (r as HTMLElement).dataset.slug)),
      )
      .toEqual(slugs);
  await expectSlugs(["a-public", "b-draft", "a-draft", "a-admin"]);
  await page.getByTestId("entry-mine").check();
  await expectSlugs(["a-public", "b-draft", "a-draft"]);
  await page.getByTestId("entry-search").fill("a-");
  await expectSlugs(["a-public", "a-draft"]);
  await page.getByTestId("entry-state-filter").selectOption("unpublished");
  await expectSlugs(["a-draft"]);
  await page.reload();
  await expect(page.getByTestId("entry-mine")).toBeChecked();
  await expectSlugs(["a-draft"]);
  await page.getByTestId("entry-mine").uncheck();
  await expectSlugs(["a-draft", "a-admin"]);
  // ナビゲーションで条件を解除すると、入力欄も一覧も元に戻る
  await page.getByTestId("entry-mine").check();
  await expectSlugs(["a-draft"]);
  await page.getByTestId("nav-entries").click();
  await expect(page.getByTestId("entry-mine")).not.toBeChecked();
  await expectSlugs(["a-public", "b-draft", "a-draft", "a-admin"]);
});

test("F-OWN-7 削除済みのエントリは、削除時点の担当者か admin だけが、自分の担当として復元できる", async ({
  openAs,
}) => {
  const editor = await openAs("editor");
  await createEntry(editor, "lost");
  const historyUrl = `${editor.url()}/history`;
  const dialog = answerDialog(editor, true);
  await editor.getByTestId("entry-delete").click();
  await dialog;
  await expect(editor.getByTestId("message-success")).toContainText("削除しました");

  const admin = await openAs("admin");
  const other = await openAs(await addUser(admin, "other", "editor"));
  await other.goto(historyUrl);
  await expect(other.getByTestId("history-row")).toHaveCount(2);
  await expect(other.getByTestId("history-restore")).toHaveCount(0);
  await editor.goto(historyUrl);
  await expect(editor.getByTestId("history-restore")).toHaveCount(2);

  await admin.goto(historyUrl);
  const confirm = answerDialog(admin, true);
  await admin.getByTestId("history-restore").first().click();
  expect(await confirm).toContain("あなたの担当として復元");
  await expect(admin.getByTestId("message-success")).toContainText("バージョン 2");
  await expect(admin.getByTestId("entry-owner")).toHaveValue("admin");
});
