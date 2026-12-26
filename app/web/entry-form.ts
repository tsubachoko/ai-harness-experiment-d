import type { EntryAttributes, EntryInput } from "../domain/entry.ts";
import { booleanField, field } from "./form.ts";

export function readEntryInput(form: FormData): EntryInput {
  return {
    name: field(form, "name"),
    slug: field(form, "slug"),
    description: field(form, "description"),
    body: field(form, "body"),
    published: booleanField(form, "published"),
    outputFormat: field(form, "outputFormat"),
    outputEnvelope: booleanField(form, "outputEnvelope"),
  };
}

/** 失敗した送信の内容を、フォームに戻せる形にする。 */
export function submittedEntry(input: EntryInput): Partial<EntryAttributes> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => typeof value === "string" || typeof value === "boolean"),
  );
}
