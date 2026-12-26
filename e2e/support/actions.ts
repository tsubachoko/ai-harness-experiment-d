import type { Page } from "@playwright/test";
import { expect } from "./fixtures.ts";

export type EntryFields = {
  name?: string;
  slug?: string;
  description?: string;
  body?: string;
  format?: "pretty" | "minified";
  envelope?: boolean;
};

export async function fillEntry(page: Page, fields: EntryFields) {
  for (const name of ["name", "slug", "description", "body"] as const) {
    const value = fields[name];
    if (value !== undefined) await page.getByTestId(`entry-${name}`).fill(value);
  }
  if (fields.format) await page.getByTestId("output-format").selectOption(fields.format);
  if (fields.envelope !== undefined) await page.getByTestId("output-envelope").setChecked(fields.envelope);
}

export async function saveEntry(page: Page, fields: EntryFields = {}) {
  await fillEntry(page, fields);
  await page.getByTestId("entry-save").click();
}

/** エントリを作り、編集画面を開いた状態にする */
export async function createEntry(page: Page, slug: string, fields: EntryFields = {}) {
  await page.getByTestId("nav-entries").click();
  await page.getByTestId("entry-new").click();
  await saveEntry(page, { name: `名前 ${slug}`, slug, body: '{"value":1}', ...fields });
  await expect(page.getByTestId("message-success")).toContainText("作成しました");
}

const success = (page: Page) => expect(page.getByTestId("message-success"));

/** 編集画面で、保存されている内容を公開する */
export async function publishEntry(page: Page) {
  await page.getByTestId("entry-publish").click();
  await success(page).toContainText("を公開しました");
}

export async function unpublishEntry(page: Page) {
  await page.getByTestId("entry-unpublish").click();
  await success(page).toContainText("非公開にしました");
}

export const publicState = (page: Page) => expect(page.getByTestId("entry-public-state"));

export const row = (page: Page, slug: string) =>
  page.getByTestId("entry-row").and(page.locator(`[data-slug="${slug}"]`));

export const userRow = (page: Page, username: string) =>
  page.getByTestId("user-row").and(page.locator(`[data-username="${username}"]`));

export async function openEntry(page: Page, slug: string) {
  await page.getByTestId("nav-entries").click();
  await row(page, slug).click();
  await expect(page.getByTestId("entry-slug")).toHaveValue(slug);
}

/** 次に出る確認ダイアログに答え、その文面を返す */
export function answerDialog(page: Page, accept: boolean): Promise<string> {
  return new Promise((resolve) => {
    page.once("dialog", async (dialog) => {
      const message = dialog.message();
      await (accept ? dialog.accept() : dialog.dismiss());
      resolve(message);
    });
  });
}
