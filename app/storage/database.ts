import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";

/**
 * history は追記のみ（F-HIST-5）。トリガーで更新と削除を拒否する。
 * body と changes は大きくなりうるので、一覧の読み込みで触れないよう表の末尾に置く。
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  username TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES users (username),
  expires_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions (username);

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  published INTEGER NOT NULL CHECK (published IN (0, 1)),
  output_format TEXT NOT NULL CHECK (output_format IN ('pretty', 'minified')),
  output_envelope INTEGER NOT NULL CHECK (output_envelope IN (0, 1)),
  version INTEGER NOT NULL CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  body TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('entry', 'user')),
  target_id TEXT NOT NULL,
  target_label TEXT NOT NULL,
  operation TEXT NOT NULL,
  version INTEGER,
  restored_version INTEGER,
  changed_fields TEXT NOT NULL,
  changes TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS history_by_target ON history (target_type, target_id, id);
CREATE INDEX IF NOT EXISTS history_by_actor ON history (actor, id);

CREATE TRIGGER IF NOT EXISTS history_no_update BEFORE UPDATE ON history
BEGIN SELECT RAISE(ABORT, 'history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS history_no_delete BEFORE DELETE ON history
BEGIN SELECT RAISE(ABORT, 'history is append-only'); END;
`;

export type Row = Record<string, SQLOutputValue>;

/** dataDir がなければ作り、スキーマを用意する。":memory:" はテスト用。 */
export function openDatabase(dataDir: string): DatabaseSync {
  if (dataDir !== ":memory:") mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(dataDir === ":memory:" ? dataDir : join(dataDir, "cms.sqlite"));
  // WAL と synchronous=FULL により、COMMIT が返った操作は異常終了後も残り、途中の書き込みは残らない
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);
  return db;
}
