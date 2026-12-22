import type { Page } from "@playwright/test";
import { answerDialog, createEntry, saveEntry, userRow } from "./support/actions.ts";
import { expect, passwordOf, test } from "./support/fixtures.ts";

async function login(page: Page, username: string, password: string) {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

test("F-AUTH-1 未ログインなら保護された画面からログイン画面へ誘導し、ログイン後に元の画面へ戻る", async ({
  page,
  request,
}) => {
  for (const path of ["/", "/entries", "/entries/new", "/entries/x", "/history", "/users", "/unknown"]) {
    await page.goto(path);
    await expect(page.getByTestId("login-submit")).toBeVisible();
    await expect(page.getByTestId("message-error")).toHaveCount(0);
  }
  expect((await request.get("/healthz")).status()).toBe(200);
  expect((await request.get("/api/public/none", { maxRedirects: 0 })).status()).toBe(404);

  await page.goto("/history?type=user");
  await login(page, "viewer", passwordOf("viewer"));
  await expect(page).toHaveURL(/\/history\?type=user$/);
});

test("F-AUTH-2 固定ユーザーはログインでき、誤りは理由を示して入力を残す", async ({ page }) => {
  await page.goto("/login");
  await login(page, "admin", "wrong-password");
  await expect(page.getByTestId("message-error")).toContainText("正しくありません");
  await expect(page.getByTestId("login-username")).toHaveValue("admin");
  await login(page, "", "");
  await expect(page.getByTestId("message-error")).toContainText("入力してください");
  await page.goto("/entries");
  await expect(page.getByTestId("login-submit")).toBeVisible();

  for (const role of ["admin", "editor", "viewer"] as const) {
    await login(page, role, passwordOf(role));
    await expect(page.getByTestId("entry-list")).toBeVisible();
    await page.getByTestId("logout").click();
    await expect(page.getByTestId("message-success")).toContainText("ログアウトしました");
  }
});

test("F-AUTH-3 F-AUTH-6 無効化すると次の操作から未ログイン扱いになり、ログインもできない", async ({
  openAs,
}) => {
  const admin = await openAs("admin");
  const editor = await openAs("editor");
  await createEntry(editor, "mine");

  await admin.getByTestId("nav-users").click();
  await userRow(admin, "editor").click();
  await admin.getByTestId("user-active").uncheck();
  const dialog = answerDialog(admin, true);
  await admin.getByTestId("user-save").click();
  expect(await dialog).toContain("無効化");
  await expect(userRow(admin, "editor")).toContainText("無効");

  await saveEntry(editor, { name: "無効化後の変更" });
  await expect(editor.getByTestId("login-submit")).toBeVisible();
  await expect(editor.getByTestId("message-error")).toContainText("無効化された可能性");
  await login(editor, "editor", passwordOf("editor"));
  await expect(editor.getByTestId("message-error")).toContainText("無効化されている");
  await admin.getByTestId("nav-entries").click();
  await expect(admin.getByTestId("entry-row")).toContainText("名前 mine");
});

test("F-AUTH-4 ログアウト後は、戻る操作でも以前の Cookie でも未ログイン扱いになる", async ({
  openAs,
  request,
}) => {
  const page = await openAs("editor");
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  await page.getByTestId("nav-history").click();
  await expect(page.getByTestId("history-list")).toBeVisible();
  await page.getByTestId("logout").click();
  await expect(page.getByTestId("login-submit")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("login-submit")).toBeVisible();

  const replay = await request.get("/entries", { headers: { Cookie: cookie }, maxRedirects: 0 });
  expect(replay.status()).toBe(302);
  expect(replay.headers().location).toContain("/login");
});

test("ログイン後の移動先に外部の URL を指定できない", async ({ page, app }) => {
  await page.goto("/login?next=//evil.example/");
  await login(page, "viewer", passwordOf("viewer"));
  await expect(page).toHaveURL(`${app.url}/entries`);
});
