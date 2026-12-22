import { openDatabase } from "./database.ts";
import { entryStorage } from "./entries.ts";
import { historyStorage } from "./history.ts";
import { sessionStorage } from "./sessions.ts";
import { userStorage } from "./users.ts";

/** 永続化の入口。複数の書き込みは transaction の中でまとめ、すべて成功するかすべて取り消す。 */
export function openStore(dataDir: string) {
  const db = openDatabase(dataDir);
  return {
    entries: entryStorage(db),
    users: userStorage(db),
    sessions: sessionStorage(db),
    history: historyStorage(db),
    /** action は同期関数に限る。途中で他の要求が割り込むことはない。 */
    transaction<T>(action: () => T): T {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = action();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        if (db.isTransaction) db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => db.close(),
  };
}

export type Store = ReturnType<typeof openStore>;
