import { ROLES, type Role } from "./authorization.ts";
import { countCharacters, USER_CONSTRAINTS as LIMITS } from "./constraints.ts";
import { AppError, type FieldError } from "./errors.ts";

/** 履歴に残す属性。パスワードは含めない。 */
export type UserAttributes = { role: Role; active: boolean };
export type User = UserAttributes & { username: string; createdAt: string };

export type UserInput = Partial<Record<"username" | "password" | "role" | "active", unknown>>;

function checkUsername(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return "ユーザー名を入力してください";
  if (!LIMITS.usernamePattern.test(value)) {
    return "ユーザー名は半角の英小文字・数字・アンダースコアの 3〜32 文字で入力してください";
  }
  return null;
}

function checkPassword(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return "パスワードを入力してください";
  const length = countCharacters(value);
  if (length < LIMITS.passwordMin || length > LIMITS.passwordMax) {
    return `パスワードは ${LIMITS.passwordMin}〜${LIMITS.passwordMax} 文字で入力してください`;
  }
  return null;
}

const checkRole = (value: unknown) =>
  ROLES.some((role) => role === value) ? null : "ロールは admin / editor / viewer から選んでください";
const checkActive = (value: unknown) =>
  typeof value === "boolean" ? null : "有効状態の値の形式が正しくありません";

function collect(checks: Record<string, string | null>): FieldError[] {
  return Object.entries(checks).flatMap(([field, message]) => (message ? [{ field, message }] : []));
}

export type NewUser = UserAttributes & { username: string; password: string };

export function parseNewUser(input: UserInput): NewUser {
  const active = input.active ?? true;
  const errors = collect({
    username: checkUsername(input.username),
    password: checkPassword(input.password),
    role: checkRole(input.role),
    active: checkActive(active),
  });
  if (errors.length > 0) throw new AppError("invalid", errors);
  return { ...input, active } as NewUser;
}

/** 指定のない属性は変えない。空のパスワードは「変更しない」を表す。 */
export type UserUpdate = Partial<UserAttributes> & { password?: string };

export function parseUserUpdate(input: UserInput): UserUpdate {
  const update = {
    ...(input.role !== undefined && { role: input.role }),
    ...(input.active !== undefined && { active: input.active }),
    ...(input.password !== undefined && input.password !== "" && { password: input.password }),
  };
  const errors = collect({
    role: "role" in update ? checkRole(update.role) : null,
    active: "active" in update ? checkActive(update.active) : null,
    password: "password" in update ? checkPassword(update.password) : null,
  });
  if (errors.length > 0) throw new AppError("invalid", errors);
  return update as UserUpdate;
}
