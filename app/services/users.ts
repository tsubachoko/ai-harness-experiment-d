import { AppError } from "../domain/errors.ts";
import { parseNewUser, parseUserUpdate, type User, type UserInput } from "../domain/user.ts";
import { changeUser, createUser } from "../domain/user-changes.ts";
import type { ServiceContext, SessionToken } from "./context.ts";
import { hashPassword } from "./password.ts";

export function userService({ store, clock, authorize }: ServiceContext) {
  function find(username: string): User {
    const user = store.users.find(username);
    if (!user) throw new AppError("not_found", "指定されたユーザーは見つかりません");
    return user;
  }

  return {
    list: (token: SessionToken) => authorize(token, "user.view", () => store.users.list()),

    get: (token: SessionToken, username: string) => authorize(token, "user.view", () => find(username)),

    async create(token: SessionToken, input: UserInput): Promise<User> {
      // 権限のない要求にハッシュ計算をさせない。確定時にもう一度確認する
      const newUser = authorize(token, "user.create", () => parseNewUser(input));
      const hash = await hashPassword(newUser.password);
      return authorize(token, "user.create", (actor) => {
        if (store.users.find(newUser.username)) {
          const message = `ユーザー名「${newUser.username}」は既に使われています`;
          throw new AppError("invalid", [{ field: "username", message }]);
        }
        const { user, records } = createUser(newUser, { actor: actor.username, at: clock() });
        store.users.insert(user, hash);
        for (const record of records) store.history.append(record);
        return user;
      });
    },

    async update(token: SessionToken, username: string, input: UserInput): Promise<User> {
      const update = authorize(token, "user.update", () => parseUserUpdate(input));
      const hash = update.password === undefined ? null : await hashPassword(update.password);
      return authorize(token, "user.update", (actor) => {
        const context = { actor: actor.username, at: clock() };
        const { user, records } = changeUser(find(username), update, store.users.list(), context);
        store.users.update(user);
        if (hash) store.users.setPasswordHash(username, hash);
        if (!user.active) store.sessions.removeByUser(username);
        for (const record of records) store.history.append(record);
        return user;
      });
    },
  };
}
