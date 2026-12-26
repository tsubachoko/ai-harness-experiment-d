import AxeBuilder from "@axe-core/playwright";
import { createEntry, publishEntry, saveEntry } from "./support/actions.ts";
import { expect, passwordOf, test } from "./support/fixtures.ts";

test("N-6 主要な画面に serious 以上のアクセシビリティ違反がない", async ({ openAs, page: login }) => {
  const audit = async (page: typeof login, label: string) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    const severe = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(
      severe.map((v) => `${v.id}: ${v.nodes[0]?.html}`),
      label,
    ).toEqual([]);
  };
  await login.goto("/login");
  await audit(login, "ログイン");
  const page = await openAs("admin");
  await audit(page, "空の一覧");
  await createEntry(page, "sample");
  const entryUrl = page.url();
  await publishEntry(page);
  await audit(page, "編集（公開中）");
  await saveEntry(page, { body: "2" });
  await expect(page.getByTestId("message-success")).toContainText("バージョン 2");
  await audit(page, "編集（未公開の変更あり）");
  await page.getByTestId("entry-body").fill("{");
  await page.getByTestId("entry-save").click();
  await expect(page.getByTestId("message-error")).toBeVisible();
  await audit(page, "エラー表示");
  for (const path of ["/entries", "/entries/new", `${entryUrl}/history`, "/history", "/history/1"]) {
    await page.goto(path);
    await audit(page, path);
  }
  for (const path of ["/users", "/users/new", "/users/editor", "/none"]) {
    await page.goto(path);
    await audit(page, path);
  }
  const other = await openAs("editor");
  await other.goto(entryUrl);
  await audit(other, "担当外の editor の閲覧");
  const viewer = await openAs("viewer");
  await viewer.goto(entryUrl);
  await audit(viewer, "閲覧");
});

test("N-6 ログインから作成・検索・編集・削除までキーボードだけで行える", async ({ page }) => {
  const press = (key: string) => page.keyboard.press(key);
  /** Tab で目的の要素まで進む。届かなければ失敗する */
  const tabTo = async (testId: string) => {
    for (let i = 0; i < 40; i++) {
      await press("Tab");
      const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-testid"));
      if (focused === testId) return;
    }
    throw new Error(`Tab で ${testId} に届かない`);
  };
  await page.goto("/login");
  await tabTo("login-username");
  await page.keyboard.type("editor");
  await tabTo("login-password");
  await page.keyboard.type(passwordOf("editor"));
  await press("Enter");
  await expect(page.getByTestId("entry-list")).toBeVisible();

  await tabTo("entry-new");
  await press("Enter");
  await expect(page.getByTestId("entry-save")).toBeVisible();
  for (const [name, text] of Object.entries({ name: "キーボード", slug: "keys", body: "[1]" })) {
    await tabTo(`entry-${name}`);
    await page.keyboard.type(text);
  }
  await tabTo("entry-save");
  await press("Enter");
  await expect(page.getByTestId("message-success")).toContainText("作成しました");
  await tabTo("entry-publish");
  await press("Enter");
  await expect(page.getByTestId("message-success")).toContainText("公開しました");

  await tabTo("nav-entries");
  await press("Enter");
  await expect(page.getByTestId("entry-row")).toHaveCount(1);
  await tabTo("entry-search");
  await page.keyboard.type("key");
  await expect(page).toHaveURL(/q=key/);
  await page.getByTestId("entry-row").getByRole("link").focus();
  await press("Enter");
  await expect(page.getByTestId("entry-public-state")).toHaveAttribute("data-state", "published");
  page.once("dialog", (dialog) => dialog.accept());
  await tabTo("entry-delete");
  await press("Enter");
  await expect(page.getByTestId("message-success")).toContainText("削除しました");
});

test("二重に送信しても 1 つしか作られない", async ({ openAs }) => {
  const page = await openAs("editor");
  await page.getByTestId("entry-new").click();
  await page.getByTestId("entry-name").fill("二重");
  await page.getByTestId("entry-slug").fill("double");
  await page.getByTestId("entry-body").fill("1");
  await page.getByTestId("entry-save").dblclick();
  await expect(page.getByTestId("message-success")).toBeVisible();
  await page.getByTestId("nav-entries").click();
  await expect(page.getByTestId("entry-row")).toHaveCount(1);
});
