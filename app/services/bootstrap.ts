import { SYSTEM_ACTOR } from "../domain/history.ts";
import { parseNewUser } from "../domain/user.ts";
import { createUser } from "../domain/user-changes.ts";
import type { ServiceContext } from "./context.ts";
import { hashPassword } from "./password.ts";

/** 仕様 2.4 の固定ユーザー */
export const INITIAL_USERS = [
  { username: "admin", password: "admin1234", role: "admin" },
  { username: "editor", password: "editor1234", role: "editor" },
  { username: "viewer", password: "viewer1234", role: "viewer" },
] as const;

/** ユーザーが 1 人もいなければ固定ユーザーを登録する。 */
export async function registerInitialUsers({ store, clock }: ServiceContext): Promise<void> {
  if (store.users.list().length > 0) return;
  const users = await Promise.all(
    INITIAL_USERS.map(async (input) => ({
      newUser: parseNewUser(input),
      hash: await hashPassword(input.password),
    })),
  );
  store.transaction(() => {
    for (const { newUser, hash } of users) {
      const { user, records } = createUser(newUser, { actor: SYSTEM_ACTOR, at: clock() });
      store.users.insert(user, hash);
      for (const record of records) store.history.append(record);
    }
  });
}
