import { expect, it } from "vitest";
import { safeNextPath } from "./paths.ts";

it.each(["/entries", "/history?actor=admin", "/entries/new"])("%s へ移動できる", (path) => {
  expect(safeNextPath(path)).toBe(path);
});

it.each([null, "", "//evil.example", "/\\evil.example", "https://evil.example", "entries", "/a\nb"])(
  "%j は既定の画面にする",
  (path) => {
    expect(safeNextPath(path)).toBe("/entries");
  },
);
