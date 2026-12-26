import { Agent, request as httpRequest } from "node:http";
import type { Page, Request } from "@playwright/test";
import {
  addUser,
  answerDialog,
  createEntry,
  openEntry,
  publishEntry,
  saveEntry,
  unpublishEntry,
} from "./support/actions.ts";
import { expect, test } from "./support/fixtures.ts";

/** 操作で実際にアプリへ送られた変更要求を採取する（エラー収集サーバーへの送信は除く） */
async function capture(page: Page, operate: () => Promise<unknown>): Promise<Request> {
  const { origin } = new URL(page.url());
  const request = page.waitForRequest((r) => r.method() === "POST" && r.url().startsWith(origin));
  await operate();
  return request;
}

/** 採取した要求を、別のログイン状態で再送する */
function replay(page: Page, request: Request) {
  const contentType = request.headers()["content-type"] ?? "";
  return page.request.fetch(request.url(), {
    method: request.method(),
    headers: { "Content-Type": contentType },
    data: request.postDataBuffer() ?? "",
    maxRedirects: 0,
  });
}

test("F-AUTH-5 F-USER-4 権限のないロールによる直接リクエストを、すべての変更操作で拒否する", async ({
  openAs,
  page: anonymous,
}) => {
  const [admin, editor, viewer] = await Promise.all([openAs("admin"), openAs("editor"), openAs("viewer")]);
  const accept = async (page: Page, testId: string) => {
    const dialog = answerDialog(page, true);
    await page.getByTestId(testId).first().click();
    await dialog;
  };
  await editor.getByTestId("entry-new").click();
  const create = await capture(editor, () => saveEntry(editor, { name: "n", slug: "target", body: "1" }));
  await expect(editor.getByTestId("message-success")).toBeVisible();
  const update = await capture(editor, () => saveEntry(editor, { name: "更新" }));
  await expect(editor.getByTestId("message-success")).toContainText("バージョン 2");
  const publish = await capture(editor, () => publishEntry(editor));
  const unpublish = await capture(editor, () => unpublishEntry(editor));
  const remove = await capture(editor, () => accept(editor, "entry-delete"));
  await editor.getByTestId("nav-history").click();
  const restore = await capture(editor, () => accept(editor, "history-restore"));
  await expect(editor.getByTestId("message-success")).toContainText("バージョン 3");

  await admin.getByTestId("nav-users").click();
  await admin.getByTestId("user-new").click();
  await admin.getByTestId("user-username").fill("newbie");
  await admin.getByTestId("user-password").fill("password1");
  const createUser = await capture(admin, () => admin.getByTestId("user-save").click());
  await expect(admin.getByTestId("message-success")).toBeVisible();
  await admin.goto("/users/newbie");
  await admin.getByTestId("user-role").selectOption("admin");
  const updateUser = await capture(admin, () => admin.getByTestId("user-save").click());
  await expect(admin.getByTestId("message-success")).toBeVisible();

  // F-OWN-2: 担当者でない editor も、エントリを変更できない
  const other = await openAs(await addUser(admin, "other", "editor"));

  const before = await (await viewer.request.get("/history")).text();
  const denied: [string, Page, Request][] = [
    ["作成", viewer, create],
    ["更新", viewer, update],
    ["公開", viewer, publish],
    ["非公開", viewer, unpublish],
    ["削除", viewer, remove],
    ["復元", viewer, restore],
    ["更新（担当外）", other, update],
    ["公開（担当外）", other, publish],
    ["非公開（担当外）", other, unpublish],
    ["削除（担当外）", other, remove],
    ["復元（担当外）", other, restore],
    ["ユーザー作成 (viewer)", viewer, createUser],
    ["ユーザー作成 (editor)", editor, createUser],
    ["ユーザー更新 (viewer)", viewer, updateUser],
    ["ユーザー更新 (editor)", editor, updateUser],
  ];
  for (const [label, page, request] of denied) {
    expect((await replay(page, request)).status(), label).toBe(403);
  }
  for (const [label, , request] of denied) {
    const result = await replay(anonymous, request);
    // 画面遷移のデータ要求なので、移動先は 202 の本文で伝わる
    expect(result.status(), label).toBe(202);
    expect(await result.text(), label).toContain("/login?");
  }
  const count = (html: string) => html.match(/data-testid="history-row"/g)?.length;
  expect(count(await (await viewer.request.get("/history")).text())).toBe(count(before));
  await openEntry(viewer, "target");
  await expect(viewer.getByTestId("entry-name")).toHaveValue("更新");
});

test("F-USER-4 admin 以外はユーザー管理の画面を開けず、ナビゲーションにも出ない", async ({ openAs }) => {
  for (const role of ["editor", "viewer"] as const) {
    const page = await openAs(role);
    await expect(page.getByTestId("nav-users")).toHaveCount(0);
    for (const path of ["/users", "/users/new", "/users/admin"]) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(403);
      await expect(page.getByTestId("message-error")).toContainText("権限がありません");
    }
  }
});

test("ST-3 壊れた入力や存在しない対象に 5xx を返さない", async ({ openAs }) => {
  const page = await openAs("admin");
  await createEntry(page, "real");
  const entryPath = new URL(page.url()).pathname;
  const paths = ["/entries/none", "/entries/%00", "/entries/none/history", "/history/0", "/history/abc"];
  paths.push("/history/99999999999999999999", "/history?page=-1&type=x&actor=%00&target=%25", "/users/none");
  paths.push("/entries?q=%00&status=x", "/api/public/%00", "/api/public/A%20B", "/no/such/page");
  for (const path of paths) {
    expect((await page.request.get(path)).status(), `GET ${path}`).toBeLessThan(500);
  }
  const forms: Record<string, string>[] = [
    {},
    { version: "x" },
    { version: "1", name: "\u0000" },
    { version: "1", slug: "a".repeat(100_000) },
    { version: "1", body: "[".repeat(200_000) },
    { version: "1", body: "[".repeat(200_000) + "]".repeat(200_000) },
    { version: "1", outputFormat: "xml", outputEnvelope: "" },
    { intent: "unknown" },
    { intent: "publish" },
    { intent: "publish", version: "99" },
  ];
  for (const path of [
    "/entries/new",
    entryPath,
    "/entries/none",
    "/users/new",
    "/users/none",
    "/history/0",
  ]) {
    for (const form of forms) {
      const status = (await page.request.post(path, { form, maxRedirects: 0 })).status();
      expect(status, `POST ${path} ${JSON.stringify(form).slice(0, 80)}`).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(500);
    }
    for (const headers of [
      { "Content-Type": "application/json" },
      { "Content-Type": "multipart/form-data" },
    ]) {
      const status = (await page.request.post(path, { headers, data: "{" })).status();
      expect(status, `POST ${path} ${headers["Content-Type"]}`).toBeLessThan(500);
    }
  }
  const huge = await page.request.post(entryPath, { form: { body: "x".repeat(33 * 1024 * 1024) } });
  expect(huge.status()).toBe(413);
  await page.reload();
  await expect(page.getByTestId("entry-name")).toHaveValue("名前 real");
});

test("本文を読まずに拒否した要求の後も、同じ接続で次の要求を処理できる", async ({ app }) => {
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  const send = (method: string, path: string, body = "") =>
    new Promise<number | undefined>((resolve, reject) => {
      const options = { method, agent, headers: { "Content-Length": body.length }, timeout: 3000 };
      const request = httpRequest(app.url + path, options, (response) => {
        response.resume().on("end", () => resolve(response.statusCode));
      });
      request.on("timeout", () => request.destroy(new Error("応答がない"))).on("error", reject);
      request.end(body);
    });
  expect(await send("POST", "/history/0", "x".repeat(2_000_000))).toBe(302);
  expect(await send("GET", "/healthz")).toBe(200);
  agent.destroy();
});
