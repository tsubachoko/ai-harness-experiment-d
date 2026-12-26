import type { DatabaseSync } from "node:sqlite";

/** トークンそのものは保存せず、ハッシュだけを保存する。 */
export function sessionStorage(db: DatabaseSync) {
  const insert = db.prepare("INSERT INTO sessions (token_hash, username, expires_at) VALUES (?, ?, ?)");
  const find = db.prepare("SELECT username FROM sessions WHERE token_hash = ? AND expires_at > ?");
  const remove = db.prepare("DELETE FROM sessions WHERE token_hash = ?");
  const removeByUser = db.prepare("DELETE FROM sessions WHERE username = ?");
  const removeExpired = db.prepare("DELETE FROM sessions WHERE expires_at <= ?");

  return {
    insert(tokenHash: string, username: string, expiresAt: string): void {
      insert.run(tokenHash, username, expiresAt);
    },
    findUsername(tokenHash: string, now: string): string | null {
      const row = find.get(tokenHash, now);
      return row ? String(row.username) : null;
    },
    remove(tokenHash: string): void {
      remove.run(tokenHash);
    },
    removeByUser(username: string): void {
      removeByUser.run(username);
    },
    removeExpired(now: string): void {
      removeExpired.run(now);
    },
  };
}
