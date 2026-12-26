import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { findJsonSyntaxError, minifiedJson, prettyJson, prettyJsonLength } from "./json-text.ts";

const json = fc.jsonValue();

describe("整形", () => {
  it("JSON.stringify と同じ体裁になる", () => {
    fc.assert(
      fc.property(json, fc.constantFrom(0, 1, 2, "\t"), (value, indent) => {
        const text = JSON.stringify(value, null, indent);
        expect(prettyJson(text)).toBe(JSON.stringify(value, null, 2));
        expect(minifiedJson(text)).toBe(JSON.stringify(value));
      }),
    );
  });

  it("長さの計算が実際の整形結果と一致する", () => {
    fc.assert(
      fc.property(json, (value) => {
        const text = JSON.stringify(value);
        expect(prettyJsonLength(text)).toBe(prettyJson(text).length);
      }),
    );
  });

  it("数値の精度・重複キー・キーの順序・エスケープを変えない", () => {
    const text = '{"b":12345678901234567890,"2":1.0,"1":1e400,"b":-0,"s":"\\u3042 \\" {,"}';
    expect(minifiedJson(prettyJson(text))).toBe(text);
  });

  it("空のオブジェクトと配列は改行しない", () => {
    expect(prettyJson(' { "a" : [ ] , "b" : { } } ')).toBe('{\n  "a": [],\n  "b": {}\n}');
  });

  it("深いネストでもスタックを使い切らない", () => {
    const deep = "[".repeat(200_000) + "]".repeat(200_000);
    expect(minifiedJson(deep)).toBe(deep);
    expect(prettyJsonLength(deep)).toBeGreaterThan(1e9);
  });
});

describe("構文検査", () => {
  it.each(["{}", "[]", "null", "0", '"x"', "true", " [1, 2] "])("%s は正しい", (text) => {
    expect(findJsonSyntaxError(text)).toBeNull();
  });
  it.each(["", "{", "{a:1}", "[1,]", "'x'", "undefined", "NaN", "01", "1 2", "// c\n1"])(
    "%s は誤り",
    (text) => {
      expect(findJsonSyntaxError(text)).toContain("構文が正しくありません");
    },
  );
  it.each([
    ['{\n  "a": 1\n  "b": 2\n}', "3 行 3 列"],
    ['{\n  "a": }', "2 行 8 列"],
    ["[1,]", "1 行 4 列"],
    ["{,}", "1 行 2 列"],
    ["[1}", "1 行 3 列"],
    ["[tru]", "1 行 2 列"],
    ["1 2", "1 行 3 列"],
    ['{"a"', "1 行 5 列"],
    ["[1,\n", "2 行 1 列"],
    ['["a\\x"]', "1 行 5 列"],
    ["// c\n1", "1 行 1 列"],
  ])("%j の誤りの位置は %s", (text, position) => {
    expect(findJsonSyntaxError(text)).toContain(position);
  });
});
