import { randomUUID } from "node:crypto";
import { attributesOf, type Entry, type EntryInput, parseEntryInput } from "../domain/entry.ts";
import {
  assertNotStale,
  createEntry,
  deleteEntry,
  type EntryChange,
  publishEntry,
  replay,
  restoreEntry,
  unpublishEntry,
  updateEntry,
} from "../domain/entry-changes.ts";
import { type EntryListFilter, filterEntries } from "../domain/entry-list.ts";
import { AppError, type FieldError } from "../domain/errors.ts";
import { renderOutput } from "../domain/output.ts";
import type { User } from "../domain/user.ts";
import type { ServiceContext, SessionToken } from "./context.ts";

export function entryService({ store, clock, authorize }: ServiceContext) {
  /** 状態と履歴を必ず一緒に書く（DI-3）。トランザクションの中で呼ぶ。 */
  function commit({ entry, record }: EntryChange): void {
    if (entry) store.entries.save(entry);
    else store.entries.remove(record.targetId);
    store.history.append(record);
  }

  function find(id: string): Entry {
    const entry = store.entries.find(id);
    if (entry) return entry;
    const deleted = store.history.lastLabel("entry", id) !== null;
    throw new AppError(
      "not_found",
      deleted
        ? "このエントリは削除されています。変更履歴から復元できます"
        : "指定されたエントリは見つかりません",
    );
  }

  function slugErrors(slug: string, ownId: string | null): FieldError[] {
    const usedBy = store.entries.idOfSlug(slug);
    if (usedBy === null || usedBy === ownId) return [];
    return [{ field: "slug", message: `slug「${slug}」は他のエントリが使用しています` }];
  }

  function assertValid(errors: FieldError[]): void {
    if (errors.length > 0) throw new AppError("invalid", errors);
  }

  const contextOf = (actor: User) => ({ actor: actor.username, at: clock() });

  return {
    list: (token: SessionToken, filter: EntryListFilter) =>
      authorize(token, "entry.view", () => {
        const all = store.entries.list();
        return { entries: filterEntries(all, filter), total: all.length };
      }),

    get: (token: SessionToken, id: string): Entry => authorize(token, "entry.view", () => find(id)),

    create: (token: SessionToken, input: EntryInput): Entry =>
      authorize(token, "entry.create", (actor) => {
        const { attributes, errors } = parseEntryInput(input);
        assertValid([...errors, ...slugErrors(attributes.slug, null)]);
        const id = randomUUID();
        commit(createEntry(id, attributes, contextOf(actor)));
        return find(id);
      }),

    /** loadedVersion は編集を始めたときに読み込んだ version */
    update: (token: SessionToken, id: string, input: EntryInput, loadedVersion: number): Entry =>
      authorize(token, "entry.update", (actor) => {
        const entry = find(id);
        assertNotStale(entry, loadedVersion, "保存");
        const { attributes, errors } = parseEntryInput(input, attributesOf(entry));
        assertValid([...errors, ...slugErrors(attributes.slug, id)]);
        commit(updateEntry(entry, attributes, contextOf(actor)));
        return find(id);
      }),

    /** 現在の内容を公開版にする。loadedVersion は画面に表示していた version（F-PUB-1、F-PUB-4） */
    publish: (token: SessionToken, id: string, loadedVersion: number): Entry =>
      authorize(token, "entry.publish", (actor) => {
        const entry = find(id);
        assertNotStale(entry, loadedVersion, "公開");
        commit(publishEntry(entry, contextOf(actor)));
        return find(id);
      }),

    unpublish: (token: SessionToken, id: string): Entry =>
      authorize(token, "entry.unpublish", (actor) => {
        commit(unpublishEntry(find(id), contextOf(actor)));
        return find(id);
      }),

    remove: (token: SessionToken, id: string): Entry =>
      authorize(token, "entry.delete", (actor) => {
        const entry = find(id);
        commit(deleteEntry(entry, contextOf(actor)));
        return entry;
      }),

    /** 指定した履歴の時点の内容に復元する（F-HIST-4）。 */
    restore: (token: SessionToken, recordId: number): Entry =>
      authorize(token, "entry.restore", (actor) => {
        const record = store.history.find(recordId);
        if (record?.targetType !== "entry") {
          throw new AppError("not_found", "復元の元になる履歴が見つかりません");
        }
        const id = record.targetId;
        const current = replay(store.history.entryRecords(id));
        const past = replay(store.history.entryRecords(id, recordId));
        if (!current || !past) throw new Error(`エントリ ${id} の履歴を適用できない`);
        if (slugErrors(current.entry.slug, id).length > 0) {
          throw new AppError(
            "rejected",
            `slug「${current.entry.slug}」は他のエントリが使用しているため、復元できません`,
          );
        }
        commit(restoreEntry(current, past, contextOf(actor)));
        return find(id);
      }),

    /** 公開エンドポイントの応答本文。非公開と不存在は区別せず null を返す。 */
    publicOutput(slug: string): string | null {
      const content = store.entries.findPublished(slug);
      return content && renderOutput(content);
    },
  };
}
