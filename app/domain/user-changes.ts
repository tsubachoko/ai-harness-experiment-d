/** ユーザーの状態遷移と、それに伴う履歴。 */
import { AppError, type FieldError } from "./errors.ts";
import { diff, type UserOperation, type UserRecord } from "./history.ts";
import type { NewUser, User, UserUpdate } from "./user.ts";

type Context = { actor: string; at: string };

export type UserChange = { user: User; records: UserRecord[] };

function record(
  username: string,
  operation: UserOperation,
  changes: UserRecord["changes"],
  { actor, at }: Context,
): UserRecord {
  return { targetType: "user", targetId: username, targetLabel: username, operation, changes, actor, at };
}

export function createUser({ username, role, active }: NewUser, context: Context): UserChange {
  const user = { username, role, active, createdAt: context.at };
  return { user, records: [record(username, "create", diff(null, { role, active }), context)] };
}

/** 変更後のユーザー集合について、有効な admin が残るかと、自分自身への変更でないかを確かめる。 */
function assertUserRules(before: User, after: User, users: User[], actor: string): void {
  const errors: FieldError[] = [];
  const isActiveAdmin = (user: User) => user.active && user.role === "admin";
  if (!users.some((user) => isActiveAdmin(user.username === after.username ? after : user))) {
    errors.push({ message: "有効な admin が 0 人になるため、この変更はできません" });
  }
  if (actor === before.username) {
    if (before.role !== after.role)
      errors.push({ field: "role", message: "自分自身のロールは変更できません" });
    if (before.active !== after.active)
      errors.push({ field: "active", message: "自分自身は無効化できません" });
  }
  if (errors.length > 0) throw new AppError("rejected", errors);
}

/** ロール・有効状態・パスワードの変更を、操作の種類ごとの履歴に分けて返す。 */
export function changeUser(before: User, update: UserUpdate, users: User[], context: Context): UserChange {
  const user = { ...before, role: update.role ?? before.role, active: update.active ?? before.active };
  assertUserRules(before, user, users, context.actor);
  const records: UserRecord[] = [];
  if (user.role !== before.role) {
    records.push(
      record(user.username, "change-role", { role: { before: before.role, after: user.role } }, context),
    );
  }
  if (user.active !== before.active) {
    const changes = { active: { before: before.active, after: user.active } };
    records.push(record(user.username, "change-active", changes, context));
  }
  if (update.password !== undefined) records.push(record(user.username, "change-password", {}, context));
  return { user, records };
}
