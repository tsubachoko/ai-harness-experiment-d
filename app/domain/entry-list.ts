import type { EntrySummary } from "./entry.ts";

export const PUBLISH_FILTERS = ["all", "published", "unpublished"] as const;
export type PublishFilter = (typeof PUBLISH_FILTERS)[number];

export type EntryListFilter = { query: string; status: PublishFilter };

export function parsePublishFilter(value: string | null): PublishFilter {
  return PUBLISH_FILTERS.find((f) => f === value) ?? "all";
}

/** 大文字小文字を区別しない部分一致 */
export function includesIgnoringCase(text: string, query: string): boolean {
  return text.toLowerCase().includes(query.toLowerCase());
}

/** 並び順は変えずに、検索文字列と公開状態で絞り込む。 */
export function filterEntries(entries: EntrySummary[], { query, status }: EntryListFilter): EntrySummary[] {
  return entries.filter(
    (entry) =>
      (status === "all" || entry.published === (status === "published")) &&
      (includesIgnoringCase(entry.name, query) || includesIgnoringCase(entry.slug, query)),
  );
}
