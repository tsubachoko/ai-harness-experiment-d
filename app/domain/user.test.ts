import { describe, expect, it } from "vitest";
import { AppError } from "./errors.ts";
import { type NewUser, parseNewUser, parseUserUpdate, type User, type UserInput } from "./user.ts";
import { changeUser, createUser } from "./user-changes.ts";

const valid = { username: "taro", password: "password", role: "editor" };

function errorsOf(action: () => unknown): (string | undefined)[] {
  try {
    action();
    return [];
  } catch (error) {
    if (error instanceof AppError) return error.errors.map((e) => e.field);
    throw error;
  }
}

describe("ユーザーの入力検証", () => {
  it.each<[string, UserInput]>([
    ["username 3 文字", { username: "a_1" }],
    ["username 32 文字", { username: "a".repeat(32) }],
    ["password 8 文字", { password: "12345678" }],
    ["password 72 文字", { password: "あ".repeat(72) }],
    ["active 省略", {}],
  ])("受理: %s", (_, input) => {
    expect(errorsOf(() => parseNewUser({ ...valid, ...input }))).toEqual([]);
  });

  it.each<[string, UserInput]>([
    ["username 空", { username: "" }],
    ["username 2 文字", { username: "ab" }],
    ["username 33 文字", { username: "a".repeat(33) }],
    ["username 大文字", { username: "Taro" }],
    ["username ハイフン", { username: "ta-ro" }],
    ["username 末尾改行", { username: "taro\n" }],
    ["password 空", { password: "" }],
    ["password 7 文字", { password: "1234567" }],
    ["password 73 文字", { password: "a".repeat(73) }],
    ["role 不明", { role: "root" }],
    ["role 未指定", { role: undefined }],
    ["active 型違い", { active: "yes" }],
  ])("拒否: %s", (label, input) => {
    expect(errorsOf(() => parseNewUser({ ...valid, ...input }))).toEqual([label.split(" ")[0]]);
  });

  it("初期状態は有効", () => {
    expect(parseNewUser(valid).active).toBe(true);
  });

  it("更新では、指定のない属性と空のパスワードを変更なしとみなす", () => {
    expect(parseUserUpdate({ password: "" })).toEqual({});
    expect(errorsOf(() => parseUserUpdate({ password: "short", role: "x", active: 1 }))).toEqual([
      "role",
      "active",
      "password",
    ]);
  });
});

const user = (username: string, role: User["role"], active = true): User => ({
  username,
  role,
  active,
  createdAt: "",
});
const context = { actor: "admin", at: "2026-01-01T00:00:00.000Z" };

describe("ユーザーのルール", () => {
  const admin = user("admin", "admin");
  const other = user("other", "admin");

  it("最後の有効な admin の降格と無効化を拒否する", () => {
    const users = [admin, user("retired", "admin", false), user("editor", "editor")];
    const byOther = { ...context, actor: "someone" };
    expect(() => changeUser(admin, { role: "viewer" }, users, byOther)).toThrow("有効な admin が 0 人");
    expect(() => changeUser(admin, { active: false }, users, byOther)).toThrow("有効な admin が 0 人");
  });

  it("他に有効な admin がいれば降格と無効化ができる", () => {
    expect(changeUser(other, { role: "viewer" }, [admin, other], context).user.role).toBe("viewer");
    expect(changeUser(other, { active: false }, [admin, other], context).user.active).toBe(false);
  });

  it("自分自身のロール変更と無効化を拒否し、パスワード変更は許可する", () => {
    const users = [admin, other];
    expect(errorsOf(() => changeUser(admin, { role: "editor" }, users, context))).toEqual(["role"]);
    expect(errorsOf(() => changeUser(admin, { active: false }, users, context))).toEqual(["active"]);
    const { records } = changeUser(admin, { password: "new-password" }, users, context);
    expect(records.map((r) => r.operation)).toEqual(["change-password"]);
  });

  it("変更の種類ごとに履歴を残し、パスワードの値は含めない", () => {
    const update = { role: "viewer", active: false, password: "secret-value" } as const;
    const { records } = changeUser(other, update, [admin, other], context);
    expect(records.map((r) => [r.operation, r.changes])).toEqual([
      ["change-role", { role: { before: "admin", after: "viewer" } }],
      ["change-active", { active: { before: true, after: false } }],
      ["change-password", {}],
    ]);
    const created = createUser({ ...valid, password: "secret-value", active: true } as NewUser, context);
    expect(JSON.stringify([records, created])).not.toContain("secret-value");
  });

  it("変更がなければ履歴を残さない", () => {
    expect(changeUser(other, { role: "admin", active: true }, [admin, other], context).records).toEqual([]);
  });
});
