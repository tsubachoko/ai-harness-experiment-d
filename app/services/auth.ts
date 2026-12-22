import type { Operation } from "../domain/authorization.ts";
import { AppError } from "../domain/errors.ts";
import type { ServiceContext, SessionToken } from "./context.ts";
import { verifyPassword } from "./password.ts";
import { hashToken, newToken } from "./token.ts";

export const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;

export function authService({ store, findSessionUser, authorize }: ServiceContext) {
  return {
    /** 成功するとセッショントークンを返す。 */
    async login(username: string, password: string): Promise<string> {
      if (!username || !password) {
        throw new AppError("invalid", "ユーザー名とパスワードを入力してください");
      }
      const matched = await verifyPassword(password, store.users.passwordHash(username));
      return store.transaction(() => {
        const user = store.users.find(username);
        if (!matched || !user) throw new AppError("rejected", "ユーザー名またはパスワードが正しくありません");
        if (!user.active) {
          throw new AppError("rejected", "このユーザーは無効化されているため、ログインできません");
        }
        const token = newToken();
        const now = Date.now();
        store.sessions.removeExpired(new Date(now).toISOString());
        const expiresAt = new Date(now + SESSION_LIFETIME_SECONDS * 1000).toISOString();
        store.sessions.insert(hashToken(token), username, expiresAt);
        return token;
      });
    },
    logout(token: SessionToken): void {
      if (token) store.sessions.remove(hashToken(token));
    },
    currentUser: findSessionUser,
    /** 操作の画面を開けるかだけを確かめる。操作そのものは、実行時に改めて確認する。 */
    assertCan(token: SessionToken, operation: Operation): null {
      return authorize(token, operation, () => null);
    },
  };
}
