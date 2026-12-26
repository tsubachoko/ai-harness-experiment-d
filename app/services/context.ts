import { can, type Operation } from "../domain/authorization.ts";
import { AppError } from "../domain/errors.ts";
import type { User } from "../domain/user.ts";
import type { Store } from "../storage/store.ts";
import { hashToken } from "./token.ts";

export type SessionToken = string | null;

/** 履歴の順序と日時が食い違わないよう、必ず前回より後の時刻を返す。 */
export function monotonicClock(now: () => number = Date.now): () => string {
  let last = 0;
  return () => {
    last = Math.max(now(), last + 1);
    return new Date(last).toISOString();
  };
}

export type ServiceContext = {
  store: Store;
  clock: () => string;
  /** セッションに対応する有効なユーザー。なければ null。 */
  findSessionUser: (token: SessionToken) => User | null;
  /**
   * セッション・有効状態・ロールの確認と、操作の本体を 1 つのトランザクションで行う。
   * 確認の後に無効化や降格が割り込むことはない。
   */
  authorize: <T>(token: SessionToken, operation: Operation, action: (actor: User) => T) => T;
};

/** ロールが操作を許すかを確かめる。 */
export function assertCan(user: User, operation: Operation): void {
  if (can(user.role, operation)) return;
  throw new AppError("forbidden", `この操作を行う権限がありません（現在のロール: ${user.role}）`);
}

export function createContext(store: Store, clock = monotonicClock()): ServiceContext {
  const findSessionUser = (token: SessionToken) => {
    const username = token && store.sessions.findUsername(hashToken(token), new Date().toISOString());
    const user = username ? store.users.find(username) : null;
    return user?.active ? user : null;
  };
  return {
    store,
    clock,
    findSessionUser,
    authorize: (token, operation, action) =>
      store.transaction(() => {
        const actor = findSessionUser(token);
        if (!actor) throw new AppError("unauthenticated", "ログインが必要です");
        assertCan(actor, operation);
        return action(actor);
      }),
  };
}
