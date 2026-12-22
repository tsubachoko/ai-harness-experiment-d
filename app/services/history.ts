import { AppError } from "../domain/errors.ts";
import type { TargetType } from "../domain/history.ts";
import type { ServiceContext, SessionToken } from "./context.ts";

export const HISTORY_PAGE_SIZE = 100;

export type HistoryQuery = {
  targetType?: TargetType | undefined;
  label?: string | undefined;
  actor?: string | undefined;
  page: number;
};

export function historyService({ store, authorize }: ServiceContext) {
  /** 範囲外のページは端のページに丸める。 */
  function search({ page, ...filter }: HistoryQuery & { targetId?: string }) {
    const total = store.history.count(filter);
    const pageCount = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
    const current = Math.min(Math.max(1, page), pageCount);
    const records = store.history.search(filter, HISTORY_PAGE_SIZE, (current - 1) * HISTORY_PAGE_SIZE);
    return { records, total, page: current, pageCount };
  }

  return {
    search: (token: SessionToken, query: HistoryQuery) =>
      authorize(token, "history.view", () => ({ ...search(query), actors: store.history.actors() })),

    /** 1 つのエントリの履歴。削除済みのエントリや、slug が変わったエントリも id で追える。 */
    ofEntry: (token: SessionToken, entryId: string, page: number) =>
      authorize(token, "history.view", () => {
        const slug = store.history.lastLabel("entry", entryId);
        if (slug === null) throw new AppError("not_found", "指定されたエントリは見つかりません");
        const deleted = store.entries.ownerOfSlug(slug) !== entryId;
        return { ...search({ targetType: "entry", targetId: entryId, page }), slug, deleted };
      }),

    get: (token: SessionToken, id: number) =>
      authorize(token, "history.view", () => {
        const record = store.history.find(id);
        if (!record) throw new AppError("not_found", "指定された履歴は見つかりません");
        return record;
      }),
  };
}
