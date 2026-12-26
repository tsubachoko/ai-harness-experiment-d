import { describe, expect, it } from "vitest";
import {
  can,
  canOperateEntry,
  canOwnEntries,
  type Operation,
  PERMISSIONS,
  type Role,
} from "./authorization.ts";

/** 仕様 1 章の表を、実装とは別に書き写したもの */
const EXPECTED: Record<Operation, [admin: boolean, editor: boolean, viewer: boolean]> = {
  "entry.view": [true, true, true],
  "entry.create": [true, true, false],
  "entry.update": [true, true, false],
  "entry.delete": [true, true, false],
  "entry.restore": [true, true, false],
  "entry.publish": [true, true, false],
  "entry.unpublish": [true, true, false],
  "entry.change-owner": [true, false, false],
  "history.view": [true, true, true],
  "user.view": [true, false, false],
  "user.create": [true, false, false],
  "user.update": [true, false, false],
};

describe("認可（ロール × 操作）", () => {
  const cases = Object.entries(EXPECTED).flatMap(([operation, allowed]) =>
    (["admin", "editor", "viewer"] as Role[]).map(
      (role, i) => [role, operation as Operation, allowed[i]] as const,
    ),
  );
  it.each(cases)("%s の %s は %s", (role, operation, allowed) => {
    expect(can(role, operation)).toBe(allowed);
  });
  it("すべての操作を網羅している", () => {
    expect(Object.keys(PERMISSIONS).sort()).toEqual(Object.keys(EXPECTED).sort());
  });
});

describe("担当の制限（F-OWN-2、F-OWN-3）", () => {
  it.each([
    ["admin", true, true],
    ["editor", true, false],
    ["viewer", false, false],
  ] as const)("%s: 自分の担当なら %s、他人の担当なら %s", (role, own, others) => {
    const user = { username: "me", role };
    expect(canOperateEntry(user, "entry.update", { owner: "me" })).toBe(own);
    expect(canOperateEntry(user, "entry.update", { owner: "you" })).toBe(others);
  });

  it("担当者にできるのは、有効な admin と editor だけ", () => {
    const owners = (["admin", "editor", "viewer"] as const).flatMap((role) =>
      [true, false].filter((active) => canOwnEntries({ role, active })).map((active) => [role, active]),
    );
    expect(owners).toEqual([
      ["admin", true],
      ["editor", true],
    ]);
  });
});
