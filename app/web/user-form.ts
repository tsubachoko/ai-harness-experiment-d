import { ROLES, type Role } from "../domain/authorization.ts";
import type { UserInput } from "../domain/user.ts";
import { booleanField, field } from "./form.ts";

export function readUserInput(form: FormData): UserInput {
  return {
    username: field(form, "username"),
    password: field(form, "password"),
    role: field(form, "role"),
    active: booleanField(form, "active"),
  };
}

/** 失敗した送信の内容を、フォームに戻せる形にする。パスワードは返さない。 */
export function submittedUser({ username, role, active }: UserInput) {
  const knownRole: Role | undefined = ROLES.find((r) => r === role);
  return {
    ...(typeof username === "string" && { username }),
    ...(knownRole && { role: knownRole }),
    ...(typeof active === "boolean" && { active }),
  };
}
