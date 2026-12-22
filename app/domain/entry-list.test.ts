import { describe, expect, it } from "vitest";
import type { EntrySummary } from "./entry.ts";
import { filterEntries, parsePublishFilter } from "./entry-list.ts";

const entry = (name: string, slug: string, published: boolean): EntrySummary => ({
  id: slug,
  name,
  slug,
  published,
  version: 1,
  updatedAt: "",
  updatedBy: "",
});
const entries = [
  entry("Site Config", "site", true),
  entry("メニュー", "menu-100", false),
  entry("100%", "x", true),
];
const slugs = (query: string, status: Parameters<typeof filterEntries>[1]["status"] = "all") =>
  filterEntries(entries, { query, status }).map((e) => e.slug);

describe("一覧の絞り込み", () => {
  it("name と slug の部分一致で、大文字小文字を区別しない", () => {
    expect(slugs("CONF")).toEqual(["site"]);
    expect(slugs("ニュ")).toEqual(["menu-100"]);
    expect(slugs("100")).toEqual(["menu-100", "x"]);
  });
  it("記号をワイルドカードとして扱わない", () => {
    expect(slugs("%")).toEqual(["x"]);
    expect(slugs("_")).toEqual([]);
  });
  it("公開状態で絞り込み、検索と組み合わせられる", () => {
    expect(slugs("", "published")).toEqual(["site", "x"]);
    expect(slugs("", "unpublished")).toEqual(["menu-100"]);
    expect(slugs("100", "published")).toEqual(["x"]);
  });
  it("不明な絞り込み条件は「すべて」とみなす", () => {
    expect(parsePublishFilter("???")).toBe("all");
    expect(parsePublishFilter("published")).toBe("published");
  });
});
