import { isDeepStrictEqual } from "node:util";
import { replay } from "../../app/domain/entry-changes.ts";
import { openStore } from "../../app/storage/store.ts";

/** アプリを止めた後のデータが、spec/ のモデルと同じ不変条件を満たすかを調べ、違反を返す。 */
export function findInvariantViolations(dataDir: string): string[] {
  const store = openStore(dataDir);
  const violations: string[] = [];
  const current = store.entries.list().map(({ id }) => id);
  const recorded = store.history
    .search({ targetType: "entry" }, Number.MAX_SAFE_INTEGER, 0)
    .map(({ targetId }) => targetId);
  for (const id of new Set([...current, ...recorded])) {
    const state = replay(store.history.entryRecords(id));
    const expected = state && !state.deleted ? state.entry : null;
    if (!isDeepStrictEqual(expected, store.entries.find(id))) {
      violations.push(`DI-2 エントリ ${id}: 履歴を適用した結果が現在の状態と一致しない`);
    }
    let last = 0;
    for (const { version, operation } of store.history.entryRecords(id)) {
      if (version !== (operation === "delete" ? last : last + 1)) {
        violations.push(`DI-5 エントリ ${id}: version が ${last} の次に ${version} になっている`);
      }
      last = version;
    }
  }
  const users = store.users.list();
  if (!users.some((user) => user.active && user.role === "admin")) {
    violations.push("DI-4 有効な admin がいない");
  }
  store.close();
  return violations;
}
