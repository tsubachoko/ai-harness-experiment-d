import { expect, it } from "vitest";
import { matchesEtag } from "./conditional.ts";

it.each([
  ['"a"', true],
  ['W/"a"', true],
  ['"b", W/"a"', true],
  ['"b","a"', true],
  ["*", true],
  [" * ", true],
  ['"b, ", "a"', true],
  [null, false],
  ["", false],
  ['"b"', false],
  ["a", false],
  ['"A"', false],
  ['"b, \\"a\\""', false],
  ['"*"', false],
  ['"aa", "ba"', false],
])("If-None-Match: %s → %s（F-API-2）", (header, expected) => {
  expect(matchesEtag(header, '"a"')).toBe(expected);
});
