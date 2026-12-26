import type { Page } from "@playwright/test";
import { answerDialog, userRow } from "./support/actions.ts";
import { expect, test } from "./support/fixtures.ts";

type UserFields = { username?: string; password?: string; role?: string; active?: boolean };

async function saveUser(page: Page, { username, password, role, active }: UserFields) {
  if (username !== undefined) await page.getByTestId("user-username").fill(username);
  if (password !== undefined) await page.getByTestId("user-password").fill(password);
  if (role) await page.getByTestId("user-role").selectOption(role);
  if (active !== undefined) await page.getByTestId("user-active").setChecked(active);
  await page.getByTestId("user-save").click();
}

async function openUser(page: Page, username: string) {
  await page.getByTestId("nav-users").click();
  await userRow(page, username).click();
  await expect(page.getByTestId("user-username")).toHaveValue(username);
}

test("F-USER-1 F-USER-5 作成・ロール変更・パスワード変更・無効化ができ、履歴に残る", async ({ openAs }) => {
  const page = await openAs("admin");
  const error = page.getByTestId("message-error");
  await page.getByTestId("nav-users").click();
  await page.getByTestId("user-new").click();
  await expect(page.getByTestId("user-active")).toBeChecked();
  await saveUser(page, { username: "Taro!", password: "short" });
  await expect(error).toContainText("ユーザー名は半角");
  await expect(error).toContainText("パスワードは 8〜72 文字");
  await saveUser(page, { username: "editor", password: "password1" });
  await expect(error).toContainText("既に使われています");
  await saveUser(page, { username: "taro", password: "password1", role: "editor" });
  await expect(page.getByTestId("message-success")).toContainText("作成しました");
  await expect(userRow(page, "taro")).toContainText(/taro.*editor.*有効.*\d{4}-\d\d-\d\d/);

  await openUser(page, "taro");
  await expect(page.getByTestId("user-username")).not.toBeEditable();
  await expect(page.getByTestId("user-password")).toHaveValue("");
  await saveUser(page, { role: "viewer", password: "password2" });
  await expect(userRow(page, "taro")).toContainText("viewer");
  const taro = await openAs({ username: "taro", password: "password2" });
  await expect(taro.getByTestId("entry-new")).toHaveCount(0);

  await openUser(page, "taro");
  const dialog = answerDialog(page, true);
  await saveUser(page, { active: false });
  await dialog;
  await expect(userRow(page, "taro")).toContainText("無効");
  await openUser(page, "taro");
  await saveUser(page, { active: true });
  await expect(userRow(page, "taro")).toContainText("有効");

  await page.getByTestId("nav-history").click();
  const operations = page.getByTestId("history-row").filter({ hasText: "taro" });
  await expect(operations).toHaveCount(5);
  await expect(operations.nth(1)).toContainText("有効/無効の切り替え");
  await expect(operations.nth(2)).toContainText("パスワード変更");
  await expect(operations.nth(3)).toContainText("ロール変更");
  await operations.nth(2).getByRole("link", { name: "詳細" }).click();
  await expect(page.getByRole("heading", { name: "変更履歴の詳細" })).toBeVisible();
  expect(await page.content()).not.toMatch(/password[12]/);
});

test("F-USER-2 F-USER-3 自分自身のロール変更と無効化、最後の admin を失う変更を拒否する", async ({
  openAs,
}) => {
  const page = await openAs("admin");
  await openUser(page, "admin");
  await saveUser(page, { role: "viewer" });
  await expect(page.getByTestId("message-error")).toContainText("有効な admin が 0 人");
  await expect(page.getByTestId("message-error")).toContainText("自分自身のロールは変更できません");
  const dialog = answerDialog(page, true);
  await saveUser(page, { role: "admin", active: false });
  await dialog;
  await expect(page.getByTestId("message-error")).toContainText("自分自身は無効化できません");
  await page.getByTestId("nav-users").click();
  await expect(userRow(page, "admin")).toContainText(/admin.*有効/);
});

test("F-USER-2 2 人の admin が同時に互いを無効化しても、有効な admin が残る", async ({ openAs }) => {
  const first = await openAs("admin");
  await first.getByTestId("nav-users").click();
  await first.getByTestId("user-new").click();
  await saveUser(first, { username: "second", password: "password1", role: "admin" });
  await expect(userRow(first, "second")).toBeVisible();
  const second = await openAs({ username: "second", password: "password1" });
  await Promise.all([
    first.request.post("/users/second", { form: { active: "false" } }),
    second.request.post("/users/admin", { form: { active: "false" } }),
  ]);
  const canManage = await Promise.all(
    [first, second].map(async (page) => {
      await page.goto("/users");
      return page.url().endsWith("/users");
    }),
  );
  expect(canManage.filter(Boolean)).toHaveLength(1);
});
