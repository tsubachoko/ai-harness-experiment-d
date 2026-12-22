import type { DatabaseSync } from "node:sqlite";
import type { Role } from "../domain/authorization.ts";
import type { User } from "../domain/user.ts";
import type { Row } from "./database.ts";

const COLUMNS = "username, role, active, created_at";

const toUser = (row: Row): User => ({
  username: String(row.username),
  role: row.role as Role,
  active: row.active === 1,
  createdAt: String(row.created_at),
});

/** パスワードのハッシュは User に含めず、専用の関数だけで扱う。 */
export function userStorage(db: DatabaseSync) {
  const list = db.prepare(`SELECT ${COLUMNS} FROM users ORDER BY created_at, username`);
  const byName = db.prepare(`SELECT ${COLUMNS} FROM users WHERE username = ?`);
  const passwordHash = db.prepare("SELECT password_hash FROM users WHERE username = ?");
  const insert = db.prepare(
    "INSERT INTO users (username, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?)",
  );
  const update = db.prepare("UPDATE users SET role = ?, active = ? WHERE username = ?");
  const setPasswordHash = db.prepare("UPDATE users SET password_hash = ? WHERE username = ?");

  return {
    list: (): User[] => list.all().map(toUser),
    find(username: string): User | null {
      const row = byName.get(username);
      return row ? toUser(row) : null;
    },
    passwordHash(username: string): string | null {
      const row = passwordHash.get(username);
      return row ? String(row.password_hash) : null;
    },
    insert(user: User, hash: string): void {
      insert.run(user.username, hash, user.role, Number(user.active), user.createdAt);
    },
    update(user: User): void {
      update.run(user.role, Number(user.active), user.username);
    },
    setPasswordHash(username: string, hash: string): void {
      setPasswordHash.run(hash, username);
    },
  };
}
