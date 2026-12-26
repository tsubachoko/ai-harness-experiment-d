import type { DatabaseSync } from "node:sqlite";
import type { EntryRecord } from "../domain/history.ts";
import { SYSTEM_ACTOR } from "../domain/history.ts";
import { historyStorage } from "./history.ts";

/** スキーマの版。1 は公開版と担当者を分ける前で、版の記録がない（0 と読める） */
const SCHEMA_VERSION = 2;

/**
 * 公開版（published_versions）は、公開エンドポイントが返す本文を編集中の内容と別に持つ。行がなければ非公開。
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
  owner TEXT NOT NULL REFERENCES users (username),
  output_format TEXT NOT NULL CHECK (output_format IN ('pretty', 'minified')),
  output_envelope INTEGER NOT NULL CHECK (output_envelope IN (0, 1)),
  version INTEGER NOT NULL CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  body TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS published_versions (
  entry_id TEXT PRIMARY KEY REFERENCES entries (id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version >= 1),
  saved_at TEXT NOT NULL,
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

/** 移行した既存のエントリの担当者（仕様変更 1 の N-7） */
const LEGACY_OWNER = "admin";

/**
 * スキーマを用意し、旧版のデータなら新しい形に移す。トランザクションの中で呼ぶ。
 * 途中で止まれば版の記録ごと取り消されるので、次の起動で最初からやり直せる。
 */
export function prepareSchema(db: DatabaseSync): void {
  const version = Number(db.prepare("PRAGMA user_version").get()?.user_version);
  if (version > SCHEMA_VERSION) {
    throw new Error(`データの版（${version}）が、このアプリの対応する版（${SCHEMA_VERSION}）より新しい`);
  }
  if (version === SCHEMA_VERSION) return;
  const legacy = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'entries'").get();
  if (legacy) db.exec("ALTER TABLE entries RENAME TO legacy_entries");
  db.exec(SCHEMA);
  if (legacy) migrateFromVersion1(db);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

/**
 * 旧 published が ON なら、現在の内容を公開版にする。担当者は admin にする。
 * 履歴は書き換えず、エントリごとに「移行」を 1 件追記する。削除済みのエントリにも、復元できる人を決めるために残す。
 */
function migrateFromVersion1(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO entries (id, slug, name, description, owner, output_format, output_envelope, version,
        created_at, updated_at, updated_by, body)
      SELECT id, slug, name, description, '${LEGACY_OWNER}', output_format, output_envelope, version,
        created_at, updated_at, updated_by, body FROM legacy_entries;
    INSERT INTO published_versions (entry_id, version, saved_at, body)
      SELECT id, version, updated_at, body FROM legacy_entries WHERE published = 1;
    DROP TABLE legacy_entries;
  `);
  const targets = db
    .prepare(
      `SELECT h.target_id, h.target_label, h.version, p.version AS published_version
       FROM history h LEFT JOIN published_versions p ON p.entry_id = h.target_id
       WHERE h.id IN (SELECT max(id) FROM history WHERE target_type = 'entry' GROUP BY target_id)
       ORDER BY h.id`,
    )
    .all();
  const history = historyStorage(db);
  const at = new Date().toISOString();
  for (const target of targets) {
    const record: EntryRecord = {
      targetType: "entry",
      targetId: String(target.target_id),
      targetLabel: String(target.target_label),
      operation: "migrate",
      version: Number(target.version),
      at,
      actor: SYSTEM_ACTOR,
      changes: {
        publishedVersion: {
          after: target.published_version === null ? null : Number(target.published_version),
        },
        owner: { after: LEGACY_OWNER },
      },
    };
    history.append(record);
  }
}
