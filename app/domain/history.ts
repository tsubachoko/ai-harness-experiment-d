import type { Entry, EntryAttributes } from "./entry.ts";
import type { UserAttributes } from "./user.ts";

/** 内容を保存する操作。version を 1 増やし、更新日時と更新者を変える */
export const SAVE_OPERATIONS = ["create", "update", "restore"] as const;
export const ENTRY_OPERATIONS = [
  ...SAVE_OPERATIONS,
  "delete",
  "publish",
  "unpublish",
  "change-owner",
  /** 旧版のデータからの移行。旧版のエントリに 1 度だけ記録する */
  "migrate",
] as const;
export const USER_OPERATIONS = ["create", "change-role", "change-active", "change-password"] as const;
export type EntryOperation = (typeof ENTRY_OPERATIONS)[number];
export type UserOperation = (typeof USER_OPERATIONS)[number];

/** 利用者の操作によらない変更の操作者 */
export const SYSTEM_ACTOR = "system";

export const TARGET_TYPES = ["entry", "user"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

/** 属性ごとの変更前後の値。before がなければ新しく現れ、after がなければ消えたことを表す。 */
export type Changes<T> = { [K in keyof T]?: { before?: T[K]; after?: T[K] } };

/** エントリの属性のうち、変更前後の値を履歴に残すもの */
export type TrackedAttributes = EntryAttributes & Pick<Entry, "publishedVersion" | "owner">;

/** 旧版の履歴にだけ現れる属性。履歴は書き換えないので、移行後も残る */
export type LegacyAttributes = { published: boolean };

type RecordBase = { at: string; actor: string; targetId: string; targetLabel: string };

export type EntryRecord = RecordBase & {
  targetType: "entry";
  operation: EntryOperation;
  /** 操作後の version。内容を保存しない操作では、その時点の version（公開では公開した version） */
  version: number;
  changes: Changes<TrackedAttributes & LegacyAttributes>;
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

/** 利用者がこの記録の時点に復元できるか（F-HIST-4、F-OWN-2、F-OWN-7） */
export type Restorable = { restorable: boolean };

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
