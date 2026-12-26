import { hash, randomUUID } from "node:crypto";
import { canOperateEntry, canOwnEntries, type Operation } from "../domain/authorization.ts";
import {
  attributesOf,
  type Entry,
  type EntryInput,
  type EntryUpdateInput,
  parseEntryInput,
  sameAttributes,
} from "../domain/entry.ts";
import {
  assertNotStale,
  changeOwner,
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
import { assertCan, type ServiceContext, type SessionToken } from "./context.ts";

/** mine なら、操作者が担当するエントリだけにする（F-OWN-6） */
export type EntryQuery = Omit<EntryListFilter, "owner"> & { mine: boolean };

export type PublicOutput = { body: string; etag: string };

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

  function assertOwner(actor: User, operation: Operation, entry: Entry): void {
    if (canOperateEntry(actor, operation, entry)) return;
    throw new AppError(
      "forbidden",
      `このエントリの担当者は ${entry.owner} さんです。操作できるのは担当者と admin だけです`,
    );
  }

  /** 既存のエントリを変更する操作。ロールに加えて、担当の制限を確かめる（F-OWN-2）。 */
  const change = <T>(
    token: SessionToken,
    operation: Operation,
    id: string,
    action: (entry: Entry, actor: User) => T,
  ): T =>
    authorize(token, operation, (actor) => {
      const entry = find(id);
      assertOwner(actor, operation, entry);
      return action(entry, actor);
    });

  function ownerErrors(owner: unknown): FieldError[] {
    const user = typeof owner === "string" ? store.users.find(owner) : null;
    if (user && canOwnEntries(user)) return [];
    const message = "指定されたユーザーは担当者にできません。有効な editor か admin を選んでください";
    return [{ field: "owner", message }];
  }

  const contextOf = (actor: User) => ({ actor: actor.username, at: clock() });

  return {
    list: (token: SessionToken, { mine, ...filter }: EntryQuery) =>
      authorize(token, "entry.view", (actor) => {
        const all = store.entries.list();
        const owner = mine ? actor.username : null;
        return { entries: filterEntries(all, { ...filter, owner }), total: all.length };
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

    /** 担当者に指定できるユーザーの名前 */
    ownerCandidates: (token: SessionToken): string[] =>
      authorize(token, "entry.change-owner", () =>
        store.users
          .list()
          .filter(canOwnEntries)
          .map((user) => user.username),
      ),

    /**
     * loadedVersion は編集を始めたときに読み込んだ version。
     * 担当者だけを変えたときは、内容の更新とはみなさず、version を増やさない（F-OWN-4）。
     */
    update: (token: SessionToken, id: string, input: EntryUpdateInput, loadedVersion: number): Entry =>
      change(token, "entry.update", id, (entry, actor) => {
        assertNotStale(entry, loadedVersion, "保存");
        const { owner = entry.owner, ...content } = input;
        const reassigned = owner !== entry.owner;
        if (reassigned) assertCan(actor, "entry.change-owner");
        const { attributes, errors } = parseEntryInput(content, attributesOf(entry));
        assertValid([
          ...errors,
          ...slugErrors(attributes.slug, id),
          ...(reassigned ? ownerErrors(owner) : []),
        ]);
        const assigned = { ...entry, owner: String(owner) };
        if (reassigned) commit(changeOwner(entry, assigned.owner, contextOf(actor)));
        if (!reassigned || !sameAttributes(entry, attributes)) {
          commit(updateEntry(assigned, attributes, contextOf(actor)));
        }
        return find(id);
      }),

    /** 現在の内容を公開版にする。loadedVersion は画面に表示していた version（F-PUB-1、F-PUB-4） */
    publish: (token: SessionToken, id: string, loadedVersion: number): Entry =>
      change(token, "entry.publish", id, (entry, actor) => {
        assertNotStale(entry, loadedVersion, "公開");
        commit(publishEntry(entry, contextOf(actor)));
        return find(id);
      }),

    unpublish: (token: SessionToken, id: string): Entry =>
      change(token, "entry.unpublish", id, (entry, actor) => {
        commit(unpublishEntry(entry, contextOf(actor)));
        return find(id);
      }),

    remove: (token: SessionToken, id: string): Entry =>
      change(token, "entry.delete", id, (entry, actor) => {
        commit(deleteEntry(entry, contextOf(actor)));
        return entry;
      }),

    /** 指定した履歴の時点の内容に復元する（F-HIST-4）。削除済みのエントリも対象なので、change は使えない。 */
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
        // 削除済みなら、削除時点の担当者で判断する（F-OWN-7）
        assertOwner(actor, "entry.restore", current.entry);
        if (slugErrors(current.entry.slug, id).length > 0) {
          throw new AppError(
            "rejected",
            `slug「${current.entry.slug}」は他のエントリが使用しているため、復元できません`,
          );
        }
        commit(restoreEntry(current, past, contextOf(actor)));
        return find(id);
      }),

    /** 公開エンドポイントの応答本文と ETag。非公開と不存在は区別せず null を返す。 */
    publicOutput(slug: string): PublicOutput | null {
      const content = store.entries.findPublished(slug);
      if (!content) return null;
      const body = renderOutput(content);
      // 応答本文がたまたま同じでも、公開版や出力形式が変われば古い ETag を無効にする（F-API-1、F-API-4）
      const source = [content.id, content.version, content.outputFormat, body].join(" ");
      const etag = `"${hash("sha256", source, "base64url")}"`;
      return { body, etag };
    },
  };
}
