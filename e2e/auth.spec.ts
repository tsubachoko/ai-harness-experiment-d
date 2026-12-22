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

test("F-AUTH-1 画面の移動中に未ログインになっても、ログイン後に開こうとした画面へ進む", async ({
  openAs,
}) => {
  const page = await openAs("viewer");
  await page.context().clearCookies();
  await page.getByTestId("nav-history").click();
  await expect(page.getByTestId("login-submit")).toBeVisible();
  await login(page, "viewer", passwordOf("viewer"));
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.getByTestId("history-list")).toBeVisible();
});

test("ログアウト後に読み込み直してから戻っても、エラーにならずログイン画面になる", async ({ openAs }) => {
  const page = await openAs("editor");
  await createEntry(page, "secret");
  for (let i = 0; i < 5; i++) {
    await page.getByTestId("nav-entries").click();
    await page.getByTestId("entry-row").click();
    await expect(page.getByTestId("entry-save")).toBeVisible();
    await page.getByTestId("logout").click();
    await expect(page.getByTestId("login-submit")).toBeVisible();
    await page.reload();
    await page.goBack();
    await expect(page.getByTestId("login-submit")).toBeVisible();
    await expect(page.getByTestId("entry-body")).toHaveCount(0);
    await page.goto("/login");
    await login(page, "editor", passwordOf("editor"));
    await expect(page.getByTestId("entry-list")).toBeVisible();
  }
});

test("ログインの送信中に読み込み直しても、中断された通信をエラーとして記録しない", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByTestId("login-submit")).toBeEnabled();
  const submitted = Promise.withResolvers<void>();
  const reloading = Promise.withResolvers<void>();
  await page.route("**/login.data*", async (route) => {
    submitted.resolve();
    await reloading.promise;
    await route.abort("aborted");
  });
  await login(page, "viewer", passwordOf("viewer"));
  await submitted.promise;
  await page.route("**/login", async (route) => {
    reloading.resolve();
    // 元の画面が残っている間に、通信の失敗が画面へ届くようにする
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });
  await page.reload();
  await expect(page.getByTestId("login-submit")).toBeVisible();
});
