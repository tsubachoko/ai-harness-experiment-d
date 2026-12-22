import { answerDialog, createEntry, fillEntry, openEntry, row, saveEntry } from "./support/actions.ts";
import { expect, test } from "./support/fixtures.ts";

test("F-ENTRY-1 作成: 初期値は非公開・pretty・エンベロープなしで、version は 1", async ({ openAs }) => {
  const page = await openAs("editor");
  await page.getByTestId("entry-new").click();
  await expect(page.getByTestId("entry-publish")).not.toBeChecked();
  await expect(page.getByTestId("output-format")).toHaveValue("pretty");
  await expect(page.getByTestId("output-envelope")).not.toBeChecked();
  await createEntry(page, "first", { description: "説明" });
  await expect(page.getByRole("definition").filter({ hasText: /^1$/ })).toBeVisible();
  await openEntry(page, "first");
  await expect(page.getByTestId("entry-description")).toHaveValue("説明");
});

test("F-ENTRY-1 作成: 制約違反は項目ごとに理由を示し、入力を残し、直せば保存できる", async ({ openAs }) => {
  const page = await openAs("editor");
  await createEntry(page, "taken");
  await page.getByTestId("nav-entries").click();
  await page.getByTestId("entry-new").click();
  const error = page.getByTestId("message-error");

  await saveEntry(page);
  await expect(error).toContainText("名前を入力");
  await expect(error).toContainText("slug を入力");
  await expect(error).toContainText("本文（JSON）を入力");
  await expect(error).toBeFocused();
  await expect(page.getByTestId("entry-name")).toHaveAccessibleDescription(/名前を入力/);

  await saveEntry(page, { name: "名前", slug: "Bad Slug", body: '{\n  "a": }', publish: true });
  await expect(error).toContainText("slug は半角の英小文字");
  await expect(error).toContainText("2 行 8 列");
  await expect(page.getByTestId("entry-body")).toHaveValue('{\n  "a": }');
  await expect(page.getByTestId("entry-publish")).toBeChecked();

  await saveEntry(page, { slug: "taken", body: `"${"x".repeat(1024 * 1024)}"` });
  await expect(error).toContainText("他のエントリが使用");
  await expect(error).toContainText("1 MB 以下");

  await saveEntry(page, { slug: "fixed", body: "[1]" });
  await expect(page.getByTestId("message-success")).toContainText("作成しました");
  await expect(error).toHaveCount(0);
});

test("F-ENTRY-2 F-ENTRY-6 編集: 全属性を変更でき、公開エンドポイントへすぐ反映される", async ({
  openAs,
  request,
}) => {
  const page = await openAs("editor");
  await createEntry(page, "before");
  await createEntry(page, "other");
  await openEntry(page, "before");
  await saveEntry(page, { slug: "other" });
  await expect(page.getByTestId("message-error")).toContainText("他のエントリが使用");

  await saveEntry(page, {
    name: "変更後",
    slug: "after",
    description: "新しい説明",
    body: '{"value": 2}',
    publish: true,
    format: "minified",
    envelope: true,
  });
  await expect(page.getByTestId("message-success")).toContainText("バージョン 2");
  expect((await request.get("/api/public/before")).status()).toBe(404);
  const wrapped = await (await request.get("/api/public/after")).text();
  expect(wrapped).toMatch(/^\{"slug":"after","version":2,"updatedAt":"[^"]+","data":\{"value":2\}\}$/);

  await saveEntry(page, { envelope: false });
  await expect(page.getByTestId("message-success")).toContainText("バージョン 3");
  expect(await (await request.get("/api/public/after")).text()).toBe('{"value":2}');
  await saveEntry(page, { publish: false });
  await expect(page.getByTestId("message-success")).toContainText("バージョン 4");
  expect((await request.get("/api/public/after")).status()).toBe(404);
});

test("F-ENTRY-3 競合: 後からの保存は何度試しても拒否し、入力を残し、読み込み直せば保存できる", async ({
  openAs,
}) => {
  const [first, second] = await Promise.all([openAs("editor"), openAs("admin")]);
  await createEntry(first, "shared");
  await openEntry(second, "shared");
  await saveEntry(first, { name: "先の変更" });
  await expect(first.getByTestId("message-success")).toContainText("バージョン 2");

  await fillEntry(second, { name: "後の変更" });
  for (let attempt = 0; attempt < 2; attempt++) {
    await second.getByTestId("entry-save").click();
    await expect(second.getByTestId("message-error")).toContainText("競合");
    await expect(second.getByTestId("entry-name")).toHaveValue("後の変更");
  }
  await second.getByRole("link", { name: "最新の内容を読み込む" }).click();
  await expect(second.getByTestId("entry-name")).toHaveValue("先の変更");
  await saveEntry(second, { name: "後の変更" });
  await expect(second.getByTestId("message-success")).toContainText("バージョン 3");
});

test("F-ENTRY-3 同時に保存しても 1 つだけ成功する", async ({ openAs }) => {
  const page = await openAs("editor");
  await createEntry(page, "race");
  const url = page.url();
  const post = (i: number) =>
    page.request.post(url, { form: { version: "1", name: `並行 ${i}` }, maxRedirects: 0 });
  const statuses = (await Promise.all(Array.from({ length: 10 }, (_, i) => post(i)))).map((r) => r.status());
  expect(statuses.sort()).toEqual([302, ...Array(9).fill(409)]);
});

test("F-ENTRY-4 F-ENTRY-5 削除: 確認を挟み、公開と一覧から消え、履歴に残り、slug を再利用できる", async ({
  openAs,
  request,
}) => {
  const page = await openAs("editor");
  await createEntry(page, "gone", { publish: true });
  let dialog = answerDialog(page, false);
  await page.getByTestId("entry-delete").click();
  expect(await dialog).toContain("削除します");
  expect((await request.get("/api/public/gone")).status()).toBe(200);

  const url = page.url();
  dialog = answerDialog(page, true);
  await page.getByTestId("entry-delete").click();
  await dialog;
  await expect(page.getByTestId("message-success")).toContainText("削除しました");
  await expect(row(page, "gone")).toHaveCount(0);
  expect((await request.get("/api/public/gone")).status()).toBe(404);

  await page.goto(url);
  await expect(page.getByTestId("message-error")).toContainText("削除されています");
  await page.getByTestId("nav-history").click();
  await expect(page.getByTestId("history-row").first()).toContainText("削除");
  await expect(page.getByTestId("history-row").first()).toContainText("gone");
  await createEntry(page, "gone");
});

test("F-ENTRY-7 viewer は内容を閲覧できるが、変更する操作は表示されない", async ({ openAs }) => {
  const editor = await openAs("editor");
  await createEntry(editor, "readable", { format: "minified" });
  const page = await openAs("viewer");
  await expect(page.getByTestId("entry-new")).toHaveCount(0);
  await openEntry(page, "readable");
  await expect(page.getByTestId("entry-body")).toHaveValue('{"value":1}');
  await expect(page.getByTestId("entry-body")).not.toBeEditable();
  await expect(page.getByText("minified（空白なし）")).toBeVisible();
  for (const id of ["entry-save", "entry-delete", "entry-publish", "output-format", "output-envelope"]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await page.goto("/entries/new");
  await expect(page.getByTestId("message-error")).toContainText("権限がありません");
  await expect(page.getByTestId("nav-entries")).toBeVisible();
});

test("4.2 公開エンドポイント: 出力形式 × エンベロープの 4 通りと、Content-Type", async ({
  openAs,
  request,
}) => {
  const page = await openAs("editor");
  await createEntry(page, "output", { body: '{"b":[1,{}],"a":"あ"}', publish: true });
  const data = { b: [1, {}], a: "あ" };
  let version = 1;
  for (const format of ["pretty", "minified"] as const) {
    for (const envelope of [false, true]) {
      await saveEntry(page, { format, envelope });
      version++;
      await expect(page.getByTestId("message-success")).toContainText(`バージョン ${version}`);
      const response = await request.get("/api/public/output");
      expect(response.headers()["content-type"]).toContain("application/json");
      const text = await response.text();
      const { updatedAt } = envelope ? JSON.parse(text) : { updatedAt: "" };
      const expected = envelope ? { slug: "output", version, updatedAt, data } : data;
      expect(text).toBe(JSON.stringify(expected, null, format === "pretty" ? 2 : 0));
    }
  }
});

test("SE-2 HTML やスクリプトを含む値は文字として表示される", async ({ openAs }) => {
  const page = await openAs("editor");
  const attack = "<img src=x onerror=alert(1)>";
  page.on("dialog", () => expect(null, "スクリプトが実行された").toBe("実行されない"));
  const body = JSON.stringify({ html: "</textarea></script><script>alert(1)</script>" });
  await createEntry(page, "xss", { name: attack, description: attack, body });
  await page.reload();
  await expect(page.getByTestId("entry-body")).toHaveValue(body);
  await page.getByTestId("nav-entries").click();
  await expect(row(page, "xss")).toContainText(attack);
  await page.getByTestId("nav-history").click();
  await page.getByRole("link", { name: /詳細/ }).first().click();
  await expect(page.locator(".changes")).toContainText("</textarea>");
});
