import type { EntryAttributes } from "./entry.ts";
import type { UserAttributes } from "./user.ts";

export const ENTRY_OPERATIONS = ["create", "update", "delete", "restore"] as const;
export const USER_OPERATIONS = ["create", "change-role", "change-active", "change-password"] as const;
export type EntryOperation = (typeof ENTRY_OPERATIONS)[number];
export type UserOperation = (typeof USER_OPERATIONS)[number];

export const TARGET_TYPES = ["entry", "user"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

/** 属性ごとの変更前後の値。before がなければ新しく現れ、after がなければ消えたことを表す。 */
export type Changes<T> = { [K in keyof T]?: { before?: T[K]; after?: T[K] } };

type RecordBase = { at: string; actor: string; targetId: string; targetLabel: string };

export type EntryRecord = RecordBase & {
  targetType: "entry";
  operation: EntryOperation;
  /** 操作後の version。削除では、削除した時点の version */
  version: number;
  changes: Changes<EntryAttributes>;
  /** 復元のとき、元にした時点の version */
  restoredVersion?: number;
};

export type UserRecord = RecordBase & {
  targetType: "user";
  operation: UserOperation;
  changes: Changes<UserAttributes>;
};

export type HistoryRecord = EntryRecord | UserRecord;

/** 保存済みの履歴。id は記録した順に増える。 */
export type Stored<T> = T & { id: number };

/** 一覧用。変更前後の値の代わりに、変わった属性の名前だけを持つ。 */
export type HistorySummary = RecordBase & {
  id: number;
  targetType: TargetType;
  operation: EntryOperation | UserOperation;
  version: number | null;
  restoredVersion: number | null;
  changedFields: string[];
};

/** 2 つの状態の差を求める。存在しない状態は null。 */
export function diff<T extends object>(before: T | null, after: T | null): Changes<T> {
  const changes: Changes<T> = {};
  const keys = Object.keys(before ?? after ?? {}) as (keyof T)[];
  for (const key of keys) {
    if (before && after && before[key] === after[key]) continue;
    changes[key] = {
      ...(before && { before: before[key] }),
      ...(after && { after: after[key] }),
    };
  }
  return changes;
}
