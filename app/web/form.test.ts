import { expect, it } from "vitest";
import { booleanField, field, loadedVersion, pageNumber } from "./form.ts";

function form(...pairs: [string, string][]): FormData {
  const data = new FormData();
  for (const [name, value] of pairs) data.append(name, value);
  return data;
}

it("チェックボックスは hidden の false と組で送られ、後の値が勝つ", () => {
  expect(booleanField(form(["x", "false"], ["x", "true"]), "x")).toBe(true);
  expect(booleanField(form(["x", "false"]), "x")).toBe(false);
  expect(booleanField(form(["x", "on"]), "x")).toBe(true);
  expect(booleanField(form(), "x")).toBeUndefined();
  expect(booleanField(form(["x", "yes"]), "x")).toBe("yes");
  expect(field(form(["x", "a"], ["x", "b"]), "x")).toBe("b");
});

it("version は必須の整数", () => {
  expect(loadedVersion(form(["version", "3"]))).toBe(3);
  for (const text of ["", "-1", "1.5", "abc", "1e3"]) {
    expect(() => loadedVersion(form(["version", text]))).toThrow("バージョン");
  }
  expect(() => loadedVersion(form())).toThrow("バージョン");
});

it("不正なページ番号は 1 ページ目とみなす", () => {
  expect(pageNumber(new URLSearchParams("page=3"))).toBe(3);
  for (const query of ["", "page=x", "page=-1", "page=99999999999"]) {
    expect(pageNumber(new URLSearchParams(query))).toBe(1);
  }
});
