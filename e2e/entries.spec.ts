import {
  answerDialog,
  createEntry,
  fillEntry,
  openEntry,
  publicState,
  publishEntry,
  row,
  saveEntry,
  unpublishEntry,
} from "./support/actions.ts";
import { expect, test } from "./support/fixtures.ts";

test("F-ENTRY-1 作成: 初期値は非公開・pretty・エンベロープなしで、version は 1", async ({ openAs }) => {
  const page = await openAs("editor");
  await page.getByTestId("entry-new").click();
  // 公開は、作成した後に行う操作（旧仕様の公開 ON/OFF は廃止）
  await expect(page.getByTestId("entry-publish")).toHaveCount(0);
  await expect(page.getByTestId("output-format")).toHaveValue("pretty");
  await expect(page.getByTestId("output-envelope")).not.toBeChecked();
  await createEntry(page, "first", { description: "説明" });
  await publicState(page).toHaveAttribute("data-state", "unpublished");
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

  await saveEntry(page, { name: "名前", slug: "Bad Slug", body: '{\n  "a": }', envelope: true });
  await expect(error).toContainText("slug は半角の英小文字");
  await expect(error).toContainText("2 行 8 列");
  await expect(page.getByTestId("entry-body")).toHaveValue('{\n  "a": }');
  await expect(page.getByTestId("output-envelope")).toBeChecked();

  await saveEntry(page, { slug: "taken", body: `"${"x".repeat(1024 * 1024)}"` });
  await expect(error).toContainText("他のエントリが使用");
  await expect(error).toContainText("1 MB 以下");

  await saveEntry(page, { slug: "fixed", body: "[1]" });
  await expect(page.getByTestId("message-success")).toContainText("作成しました");
  await expect(error).toHaveCount(0);
});

test("F-ENTRY-2 F-ENTRY-6 編集: 全属性を変更でき、本文以外は公開エンドポイントへすぐ反映される", async ({
  openAs,
  request,
}) => {
  const page = await openAs("editor");
  await createEntry(page, "before");
  await createEntry(page, "other");
  await openEntry(page, "before");
  await publishEntry(page);
  await saveEntry(page, { slug: "other" });
  await expect(page.getByTestId("message-error")).toContainText("他のエントリが使用");

  await saveEntry(page, {
    name: "変更後",
    slug: "after",
    description: "新しい説明",
    body: '{"value": 2}',
    format: "minified",
    envelope: true,
  });
  await expect(page.getByTestId("message-success")).toContainText("バージョン 2");
  expect((await request.get("/api/public/before")).status()).toBe(404);
  const wrapped = await (await request.get("/api/public/after")).text();
  expect(wrapped).toMatch(/^\{"slug":"after","version":1,"updatedAt":"[^"]+","data":\{"value":1\}\}$/);

  await saveEntry(page, { envelope: false });
  await expect(page.getByTestId("message-success")).toContainText("バージョン 3");
  expect(await (await request.get("/api/public/after")).text()).toBe('{"value":1}');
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
  await createEntry(page, "gone");
  await publishEntry(page);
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

test("F-PUB-1〜3 F-PUB-7 公開した内容だけを配信し、状態と結果を示し、履歴に残す", async ({
  openAs,
  request,
}) => {
  const page = await openAs("editor");
  const output = async () => (await request.get("/api/public/doc")).text();
  await createEntry(page, "doc", { body: '"初版"' });
  expect((await request.get("/api/public/doc")).status()).toBe(404);

  await publishEntry(page);
  await publicState(page).toHaveAttribute("data-state", "published");
  expect(await output()).toBe('"初版"');

  await saveEntry(page, { body: '"第 2 版"' });
  await publicState(page).toHaveAttribute("data-state", "stale");
  await expect(page.getByTestId("entry-body")).toHaveValue('"第 2 版"');
  expect(await output()).toBe('"初版"');

  // 保存していない入力は公開されず、入力は残る
  await fillEntry(page, { body: '"書きかけ"' });
  await publishEntry(page);
  await expect(page.getByTestId("message-success")).toContainText("バージョン 2 を公開しました");
  await publicState(page).toHaveAttribute("data-state", "published");
  await expect(page.getByTestId("entry-body")).toHaveValue('"書きかけ"');
  expect(await output()).toBe('"第 2 版"');

  await unpublishEntry(page);
  await publicState(page).toHaveAttribute("data-state", "unpublished");
  await expect(page.getByTestId("entry-unpublish")).toHaveCount(0);
  expect((await request.get("/api/public/doc")).status()).toBe(404);

  await page.getByTestId("entry-history").click();
  const rows = page.getByTestId("history-row");
  await expect(rows.nth(0)).toContainText("非公開 v2");
  await expect(rows.nth(1)).toContainText("公開 v2");
  await rows.nth(1).getByRole("link", { name: "詳細" }).click();
  await expect(page.getByRole("row", { name: /公開版のバージョン/ }).getByRole("cell")).toHaveText([
    "1",
    "2",
  ]);
});

test("F-PUB-4 競合: 画面を開いた後に更新された内容は、何度試しても公開できず、読み込み直せば公開できる", async ({
  openAs,
  request,
}) => {
  const [first, second] = await Promise.all([openAs("editor"), openAs("admin")]);
  await createEntry(first, "shared");
  await publishEntry(first);
  await openEntry(second, "shared");
  await saveEntry(first, { body: '"見ていない内容"' });
  await expect(first.getByTestId("message-success")).toContainText("バージョン 2");
  for (let attempt = 0; attempt < 2; attempt++) {
    await second.getByTestId("entry-publish").click();
    await expect(second.getByTestId("message-error")).toContainText("競合したため公開していません");
  }
  expect(await (await request.get("/api/public/shared")).json()).toEqual({ value: 1 });
  await second.getByRole("link", { name: "最新の内容を読み込む" }).click();
  await expect(second.getByTestId("entry-body")).toHaveValue('"見ていない内容"');
  await publishEntry(second);
  expect(await (await request.get("/api/public/shared")).json()).toBe("見ていない内容");
});

test("F-ENTRY-7 viewer は内容を閲覧できるが、変更する操作は表示されない", async ({ openAs }) => {
  const editor = await openAs("editor");
  await createEntry(editor, "readable", { format: "minified" });
  await publishEntry(editor);
  const page = await openAs("viewer");
  await expect(page.getByTestId("entry-new")).toHaveCount(0);
  await openEntry(page, "readable");
  await expect(page.getByTestId("entry-body")).toHaveValue('{"value":1}');
  await expect(page.getByTestId("entry-body")).not.toBeEditable();
  await publicState(page).toHaveAttribute("data-state", "published");
  await expect(page.getByText("minified（空白なし）")).toBeVisible();
  for (const id of [
    "entry-save",
    "entry-delete",
    "entry-publish",
    "entry-unpublish",
    "output-format",
    "output-envelope",
  ]) {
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
  await createEntry(page, "output", { body: '{"b":[1,{}],"a":"あ"}' });
  await publishEntry(page);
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
      // エンベロープの version は公開版のもので、設定を保存しても変わらない
      const expected = envelope ? { slug: "output", version: 1, updatedAt, data } : data;
      expect(text).toBe(JSON.stringify(expected, null, format === "pretty" ? 2 : 0));
    }
  }
});

test("F-API-1〜4 条件付き取得: 一致すれば本文なしの 304、内容が変われば 200、公開していなければ 404", async ({
  openAs,
  request,
}) => {
  const page = await openAs("editor");
  const get = async (ifNoneMatch?: string) => {
    const headers = ifNoneMatch === undefined ? undefined : { "If-None-Match": ifNoneMatch };
    const response = await request.get("/api/public/cached", { headers });
    const { etag = "", "cache-control": cacheControl } = response.headers();
    return { status: response.status(), etag, cacheControl, text: await response.text() };
  };
  const old: string[] = [];
  /** 古い ETag では 200 と本文、今の ETag では 304 になる */
  const expectChanged = async (text: string | RegExp) => {
    const current = await get(old.join(", "));
    expect(current).toMatchObject({ status: 200, etag: expect.stringMatching(/^"[\w-]+"$/) });
    if (typeof text === "string") expect(current.text).toBe(text);
    else expect(current.text).toMatch(text);
    expect(old).not.toContain(current.etag);
    // no-store だと、ブラウザーは応答を保存せず、条件付き取得もしない
    expect(current.cacheControl).toBe("no-cache");
    for (const value of [current.etag, `W/${current.etag}`, `"x", ${current.etag}`, "*"]) {
      expect(await get(value)).toMatchObject({ status: 304, etag: current.etag, text: "" });
    }
    old.push(current.etag);
  };
  const saved = async (values: Parameters<typeof saveEntry>[1], version: number) => {
    await saveEntry(page, values);
    await expect(page.getByTestId("message-success")).toContainText(`バージョン ${version}`);
  };

  expect((await get("*")).status).toBe(404);
  await createEntry(page, "cached", { body: "1" });
  expect((await get("*")).status).toBe(404);
  await publishEntry(page);
  await expectChanged("1");
  await saved({ body: "[2]" }, 2);
  expect((await get(old[0])).status).toBe(304);
  await publishEntry(page);
  await expectChanged("[\n  2\n]");
  await saved({ format: "minified" }, 3);
  await expectChanged("[2]");
  await saved({ envelope: true }, 4);
  await expectChanged(/"version":2.*"data":\[2\]/);

  await unpublishEntry(page);
  for (const value of [...old, "*", undefined]) {
    expect(await get(value)).toMatchObject({ status: 404, etag: "", text: '{"error":"Not Found"}' });
  }
});

test("N-5 操作の直後に別のエントリへ移っても、結果がどのエントリのものか分かる", async ({ openAs }) => {
  const page = await openAs("editor");
  await createEntry(page, "changed");
  const changed = page.url();
  await createEntry(page, "opened");
  const opened = page.url();
  const operations: [Record<string, string>, string][] = [
    [{ version: "1", name: "変更後" }, "「変更後」（changed）をバージョン 2 として保存しました"],
    [{ intent: "publish", version: "2" }, "「変更後」（changed）のバージョン 2 を公開しました"],
    [{ intent: "unpublish" }, "「変更後」（changed）を非公開にしました"],
  ];
  for (const [form, message] of operations) {
    // 送信した後、その結果の画面を開く前に別の画面へ移った場合と同じ状態にする
    const response = await page.request.post(changed, { form, maxRedirects: 0 });
    expect(response.status()).toBe(302);
    await page.goto(opened);
    await expect(page.getByTestId("message-success")).toHaveText(message);
  }
  const history = await (await page.request.get(`${changed}/history`)).text();
  const recordUrl = /action="(\/history\/\d+)"/.exec(history)?.[1] ?? "";
  await page.request.post(recordUrl, { form: { intent: "restore" }, maxRedirects: 0 });
  await page.goto(opened);
  await expect(page.getByTestId("message-success")).toHaveText(
    "「変更後」（changed）を復元し、バージョン 3 として保存しました",
  );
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
