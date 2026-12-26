import { canOperateEntry } from "../domain/authorization.ts";
import { AppError } from "../domain/errors.ts";
import type { Restorable, TargetType } from "../domain/history.ts";
import type { User } from "../domain/user.ts";
import type { ServiceContext, SessionToken } from "./context.ts";

export const HISTORY_PAGE_SIZE = 100;

export type HistoryQuery = {
  targetType?: TargetType | undefined;
  label?: string | undefined;
  actor?: string | undefined;
  page: number;
};

export function historyService({ store, authorize }: ServiceContext) {
  /** 復元の導線を出すために、操作者が復元できるかを添える。復元の可否は、実行時に改めて確認する。 */
  function markRestorable<T extends { targetType: TargetType; targetId: string }>(
    actor: User,
    records: T[],
  ): (T & Restorable)[] {
    const ids = new Set(records.filter((r) => r.targetType === "entry").map((r) => r.targetId));
    const allowed = [...ids].filter((id) => {
      const owner = store.entries.ownerOf(id) ?? store.history.lastOwner(id) ?? "";
      return canOperateEntry(actor, "entry.restore", { owner });
    });
    const restorable = new Set(allowed);
    return records.map((r) => ({ ...r, restorable: r.targetType === "entry" && restorable.has(r.targetId) }));
  }

  /** 範囲外のページは端のページに丸める。 */
  function search(actor: User, { page, ...filter }: HistoryQuery & { targetId?: string }) {
    const total = store.history.count(filter);
    const pageCount = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
    const current = Math.min(Math.max(1, page), pageCount);
    const records = store.history.search(filter, HISTORY_PAGE_SIZE, (current - 1) * HISTORY_PAGE_SIZE);
    return { records: markRestorable(actor, records), total, page: current, pageCount };
  }

  return {
    search: (token: SessionToken, query: HistoryQuery) =>
      authorize(token, "history.view", (actor) => ({
        ...search(actor, query),
        actors: store.history.actors(),
      })),

    /** 1 つのエントリの履歴。削除済みのエントリや、slug が変わったエントリも id で追える。 */
    ofEntry: (token: SessionToken, entryId: string, page: number) =>
      authorize(token, "history.view", (actor) => {
        const slug = store.history.lastLabel("entry", entryId);
        if (slug === null) throw new AppError("not_found", "指定されたエントリは見つかりません");
        const deleted = store.entries.idOfSlug(slug) !== entryId;
        return { ...search(actor, { targetType: "entry", targetId: entryId, page }), slug, deleted };
      }),

    get: (token: SessionToken, id: number) =>
      authorize(token, "history.view", (actor) => {
        const record = store.history.find(id);
        if (!record) throw new AppError("not_found", "指定された履歴は見つかりません");
        const [marked = { ...record, restorable: false }] = markRestorable(actor, [record]);
        return marked;
      }),
  };
}
