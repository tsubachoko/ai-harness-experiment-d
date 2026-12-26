import { type EntrySummary, PUBLIC_STATES, publicStateOf } from "./entry.ts";

export const STATE_FILTERS = ["all", ...PUBLIC_STATES] as const;
export type StateFilter = (typeof STATE_FILTERS)[number];

export type EntryListFilter = { query: string; status: StateFilter };

export function parseStateFilter(value: string | null): StateFilter {
  return STATE_FILTERS.find((f) => f === value) ?? "all";
}

/** 大文字小文字を区別しない部分一致 */
export function includesIgnoringCase(text: string, query: string): boolean {
  return text.toLowerCase().includes(query.toLowerCase());
}

/** 並び順は変えずに、検索文字列と公開状態で絞り込む。 */
export function filterEntries(entries: EntrySummary[], { query, status }: EntryListFilter): EntrySummary[] {
  return entries.filter(
    (entry) =>
      (status === "all" || publicStateOf(entry) === status) &&
      (includesIgnoringCase(entry.name, query) || includesIgnoringCase(entry.slug, query)),
  );
}
