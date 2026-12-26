import { describe, expect, it } from "vitest";
import type { EntrySummary } from "./entry.ts";
import { filterEntries, parseStateFilter } from "./entry-list.ts";

const entry = (name: string, slug: string, publishedVersion: number | null): EntrySummary => ({
  id: slug,
  name,
  slug,
  version: 2,
  publishedVersion,
  owner: "",
  updatedAt: "",
  updatedBy: "",
});
const entries = [entry("Site Config", "site", 2), entry("メニュー", "menu-100", null), entry("100%", "x", 1)];
const slugs = (query: string, status: Parameters<typeof filterEntries>[1]["status"] = "all") =>
  filterEntries(entries, { query, status, owner: null }).map((e) => e.slug);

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
    expect(slugs("", "published")).toEqual(["site"]);
    expect(slugs("", "stale")).toEqual(["x"]);
    expect(slugs("", "unpublished")).toEqual(["menu-100"]);
    expect(slugs("100", "stale")).toEqual(["x"]);
    expect(slugs("site", "stale")).toEqual([]);
  });
  it("不明な絞り込み条件は「すべて」とみなす", () => {
    expect(parseStateFilter("???")).toBe("all");
    expect(parseStateFilter("stale")).toBe("stale");
  });
});
