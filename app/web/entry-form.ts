import type { EntryAttributes, EntryInput, EntryUpdateInput } from "../domain/entry.ts";
import { booleanField, field } from "./form.ts";

export function readEntryInput(form: FormData): EntryInput {
  return {
    name: field(form, "name"),
    slug: field(form, "slug"),
    description: field(form, "description"),
    body: field(form, "body"),
    outputFormat: field(form, "outputFormat"),
    outputEnvelope: booleanField(form, "outputEnvelope"),
  };
}

/**
 * 画面で担当者を選び直したときだけ、担当者を含める。
 * 担当者の変更は version を増やさないので、選び直していない値を送ると、他の admin の変更を気付かずに戻してしまう。
 */
export function readEntryUpdate(form: FormData): EntryUpdateInput {
  const owner = field(form, "owner");
  const unchanged = owner === undefined || owner === field(form, "loadedOwner");
  return unchanged ? readEntryInput(form) : { ...readEntryInput(form), owner };
}

/** 失敗した送信の内容を、フォームに戻せる形にする。 */
export function submittedEntry(input: EntryUpdateInput): Partial<EntryAttributes & { owner: string }> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => typeof value === "string" || typeof value === "boolean"),
  );
}
