import { describe, expect, it } from "vitest";
import { type EntryInput, NEW_ENTRY, parseEntryInput, publicStateOf } from "./entry.ts";

const valid = { name: "設定", slug: "config", body: "{}" };
const errorsOf = (input: EntryInput) => parseEntryInput({ ...valid, ...input }).errors.map((e) => e.field);

const MB = 1024 * 1024;
const jsonOfBytes = (bytes: number) => `"${"x".repeat(bytes - 2)}"`;

describe("エントリの入力検証", () => {
  it.each<[string, EntryInput]>([
    ["name 1 文字", { name: "a" }],
    ["name 100 文字", { name: "あ".repeat(100) }],
    ["name 100 文字（絵文字）", { name: "😀".repeat(100) }],
    ["slug 1 文字", { slug: "a" }],
    ["slug 64 文字", { slug: "a".repeat(64) }],
    ["slug ハイフン区切り", { slug: "a-1-b2" }],
    ["description 0 文字", { description: "" }],
    ["description 500 文字", { description: "あ".repeat(500) }],
    ["description 改行とタブ", { description: "a\n\tb" }],
    ["body ちょうど 1 MB", { body: jsonOfBytes(MB) }],
    ["body プリミティブ", { body: "null" }],
    ["body 1000 段のネスト", { body: "[".repeat(1000) + "]".repeat(1000) }],
  ])("受理: %s", (_, input) => {
    expect(errorsOf(input)).toEqual([]);
  });

  it.each<[string, EntryInput]>([
    ["name 空", { name: "" }],
    ["name 空白だけ", { name: " 　" }],
    ["name 101 文字", { name: "a".repeat(101) }],
    ["name 制御文字", { name: "a\u0000b" }],
    ["name 型違い", { name: 1 }],
    ["slug 空", { slug: "" }],
    ["slug 65 文字", { slug: "a".repeat(65) }],
    ["slug 大文字", { slug: "Abc" }],
    ["slug 先頭ハイフン", { slug: "-a" }],
    ["slug 末尾ハイフン", { slug: "a-" }],
    ["slug 連続ハイフン", { slug: "a--b" }],
    ["slug 末尾改行", { slug: "a\n" }],
    ["slug アンダースコア", { slug: "a_b" }],
    ["slug 全角", { slug: "ａ" }],
    ["description 501 文字", { description: "a".repeat(501) }],
    ["description 制御文字", { description: "a\u0007" }],
    ["body 空", { body: "" }],
    ["body 空白だけ", { body: " \n" }],
    ["body 不正な JSON", { body: "{a:1}" }],
    ["body 1 MB + 1 バイト", { body: jsonOfBytes(MB + 1) }],
    ["body マルチバイトで 1 MB 超", { body: `"${"あ".repeat(MB / 3)}"` }],
    ["body 極端に深いネスト", { body: "[".repeat(100_000) + "]".repeat(100_000) }],
    ["outputFormat 不明", { outputFormat: "xml" }],
    ["outputEnvelope 型違い", { outputEnvelope: 1 }],
  ])("拒否: %s", (label, input) => {
    expect(errorsOf(input)).toEqual([label.split(" ")[0]]);
  });

  it("複数の誤りをまとめて返す", () => {
    expect(parseEntryInput({}).errors.map((e) => e.field)).toEqual(["name", "slug", "body"]);
  });

  it("指定のない属性は元の値を保ち、新規なら初期値になる", () => {
    const { attributes } = parseEntryInput(valid);
    expect(attributes).toEqual({ ...NEW_ENTRY, ...valid });
    expect(parseEntryInput({ name: "新" }, attributes).attributes).toEqual({ ...attributes, name: "新" });
  });

  it("CRLF は LF に揃えてから数える", () => {
    const { attributes, errors } = parseEntryInput({ ...valid, description: "a\r\n".repeat(250) });
    expect(errors).toEqual([]);
    expect(attributes.description).toBe("a\n".repeat(250));
  });
});

it.each([
  [null, "unpublished"],
  [3, "published"],
  [2, "stale"],
] as const)("version 3 で publishedVersion が %s なら %s（3.1）", (publishedVersion, state) => {
  expect(publicStateOf({ version: 3, publishedVersion })).toBe(state);
});
