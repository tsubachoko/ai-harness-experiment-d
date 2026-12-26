/** 旧版のデータからの移行（N-7）。e2e/legacy-data は、旧版のアプリを実際に操作して作ったもの。 */
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { storeViolations } from "../../e2e/support/invariants.ts";
import { publicStateOf } from "../domain/entry.ts";
import { replay } from "../domain/entry-changes.ts";
import { renderOutput } from "../domain/output.ts";
import { openStore, type Store } from "./store.ts";

const LEGACY_DATA = "e2e/legacy-data";
const responses: Record<string, { status: number; body: string }> = JSON.parse(
  readFileSync(`${LEGACY_DATA}/public.json`, "utf8"),
);

let dataDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), "cms-"));
  cpSync(`${LEGACY_DATA}/cms.sqlite`, join(dataDir, "cms.sqlite"));
});
afterEach(() => rmSync(dataDir, { recursive: true }));

/** アプリを通さずにデータベースを直接読む・壊す */
function direct<T>(action: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(join(dataDir, "cms.sqlite"));
  try {
    return action(db);
  } finally {
    db.close();
  }
}
function withStore<T>(action: (store: Store) => T): T {
  const store = openStore(dataDir);
  try {
    return action(store);
  } finally {
    store.close();
  }
}
const dump = () =>
  direct((db) =>
    db
      .prepare("SELECT name, sql FROM sqlite_schema ORDER BY name")
      .all()
      .map(({ name, sql }) => [
        name,
        sql,
        /^CREATE TABLE/.test(String(sql)) && db.prepare(`SELECT * FROM "${name}"`).all(),
      ]),
  );
const historyRows = (limit = -1) =>
  direct((db) => db.prepare("SELECT * FROM history ORDER BY id LIMIT ?").all(limit));

describe("旧版のデータからの移行", () => {
  it("公開エンドポイントの応答本文が、旧版で採取したものと一致する", () => {
    withStore((store) => {
      for (const [slug, expected] of Object.entries(responses)) {
        const content = store.entries.findPublished(slug);
        expect([slug, content && renderOutput(content)]).toEqual([
          slug,
          expected.status === 200 ? expected.body : null,
        ]);
      }
    });
  });

  it("公開状態を引き継ぎ、担当者を admin にし、履歴との整合性を保つ", () => {
    withStore((store) => {
      const entries = store.entries.list();
      expect(Object.fromEntries(entries.map((e) => [e.slug, publicStateOf(e)]))).toEqual({
        "site-config": "published",
        draft: "unpublished",
        toggled: "unpublished",
        renamed: "published",
        restored: "published",
        revived: "published",
      });
      expect(new Set(entries.map((e) => e.owner))).toEqual(new Set(["admin"]));
      expect(storeViolations(store)).toEqual([]);
    });
  });

  it("旧版の履歴を変えずに、削除済みを含むエントリごとに「移行」を 1 件だけ加える", () => {
    const before = historyRows();
    withStore((store) => {
      expect(historyRows(before.length)).toEqual(before);
      const added = store.history.search({}, 100, 0).slice(0, -before.length);
      expect(added.map((r) => [r.operation, r.actor])).toEqual(Array(7).fill(["migrate", "system"]));
      const deleted = added.find((r) => r.targetLabel === "deleted");
      expect(replay(store.history.entryRecords(deleted?.targetId ?? ""))).toMatchObject({
        deleted: true,
        entry: { owner: "admin", publishedVersion: null, body: '"削除直前"' },
      });
    });
  });

  it("2 回目以降の起動では何も変わらない", () => {
    withStore(() => {});
    const migrated = dump();
    withStore(() => {});
    expect(dump()).toEqual(migrated);
  });

  it("途中で失敗したら旧版のデータのまま残り、次の起動でやり直せる", () => {
    const original = dump();
    direct((db) =>
      db.exec(`CREATE TRIGGER broken BEFORE INSERT ON history WHEN NEW.target_label = 'revived'
               BEGIN SELECT RAISE(ABORT, 'disk full'); END`),
    );
    expect(() => openStore(dataDir)).toThrow("disk full");
    direct((db) => db.exec("DROP TRIGGER broken"));
    expect(dump()).toEqual(original);
    withStore((store) => expect(storeViolations(store)).toEqual([]));
  });

  it("このアプリより新しい版のデータは開かない", () => {
    direct((db) => db.exec("PRAGMA user_version = 99"));
    expect(() => openStore(dataDir)).toThrow("新しい");
  });
});
