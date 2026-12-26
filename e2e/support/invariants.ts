import { isDeepStrictEqual } from "node:util";
import type { Entry } from "../../app/domain/entry.ts";
import { replay } from "../../app/domain/entry-changes.ts";
import { type EntryRecord, SAVE_OPERATIONS } from "../../app/domain/history.ts";
import { openStore, type Store } from "../../app/storage/store.ts";

const saves = (record: EntryRecord) => SAVE_OPERATIONS.some((operation) => operation === record.operation);

/** 公開版として配信すべき内容を、履歴だけから求める。 */
function expectedPublication(entry: Entry, records: EntryRecord[]) {
  if (entry.publishedVersion === null) return null;
  const index = records.findIndex((record) => saves(record) && record.version === entry.publishedVersion);
  const saved = replay(records.slice(0, index + 1))?.entry;
  return { version: entry.publishedVersion, updatedAt: saved?.updatedAt, body: saved?.body };
}

function entryViolations(store: Store, id: string): string[] {
  const violations: string[] = [];
  const records = [...store.history.entryRecords(id)];
  const state = replay(records);
  const current = store.entries.find(id);
  if (!isDeepStrictEqual(state && !state.deleted ? state.entry : null, current)) {
    violations.push(`DI-2 エントリ ${id}: 履歴を適用した結果が現在の状態と一致しない`);
  }
  let last = 0;
  for (const record of records) {
    if (record.version !== (saves(record) ? last + 1 : last)) {
      violations.push(`DI-5 エントリ ${id}: version が ${last} の次に ${record.version} になっている`);
    }
    last = record.version;
  }
  if (current) {
    const served = store.entries.findPublished(current.slug);
    const actual = served && { version: served.version, updatedAt: served.updatedAt, body: served.body };
    if (!isDeepStrictEqual(actual, expectedPublication(current, records))) {
      violations.push(`F-PUB-3 エントリ ${id}: 配信する内容が publishedVersion の時点の内容と一致しない`);
    }
  }
  return violations;
}

/** 保存されたデータが、spec/ のモデルと同じ不変条件を満たすかを調べ、違反を返す。 */
export function storeViolations(store: Store): string[] {
  const recorded = store.history.search({ targetType: "entry" }, Number.MAX_SAFE_INTEGER, 0);
  const ids = new Set([...store.entries.list().map(({ id }) => id), ...recorded.map((r) => r.targetId)]);
  const violations = [...ids].flatMap((id) => entryViolations(store, id));
  if (!store.users.list().some((user) => user.active && user.role === "admin")) {
    violations.push("DI-4 有効な admin がいない");
  }
  return violations;
}

/** アプリを止めた後のデータを調べる。 */
export function findInvariantViolations(dataDir: string): string[] {
  const store = openStore(dataDir);
  const violations = storeViolations(store);
  store.close();
  return violations;
}
