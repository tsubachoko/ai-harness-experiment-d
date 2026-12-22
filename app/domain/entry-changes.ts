/** エントリの状態遷移。どの遷移も、次の状態と履歴を必ず組で返す。 */
import { attributesOf, type Entry, type EntryAttributes } from "./entry.ts";
import { AppError } from "./errors.ts";
import { diff, type EntryOperation, type EntryRecord } from "./history.ts";

export type ChangeContext = { actor: string; at: string };

/** entry が null なら削除された */
export type EntryChange = { entry: Entry | null; record: EntryRecord };

/** 履歴を適用した結果。削除後も最後の内容を持ち続ける。 */
export type EntryState = { entry: Entry; deleted: boolean };

function change(
  operation: EntryOperation,
  before: Entry | null,
  after: Entry | null,
  { actor, at }: ChangeContext,
  restoredVersion?: number,
): EntryChange {
  const latest = after ?? before;
  if (!latest) throw new Error("変更前後のどちらかの状態が必要");
  return {
    entry: after,
    record: {
      targetType: "entry",
      targetId: latest.id,
      targetLabel: latest.slug,
      operation,
      version: latest.version,
      at,
      actor,
      changes: diff(before && attributesOf(before), after && attributesOf(after)),
      ...(restoredVersion !== undefined && { restoredVersion }),
    },
  };
}

export function createEntry(id: string, attributes: EntryAttributes, context: ChangeContext): EntryChange {
  const { at, actor } = context;
  const entry = { ...attributes, id, version: 1, createdAt: at, updatedAt: at, updatedBy: actor };
  return change("create", null, entry, context);
}

/** 読み込んだ時点の version と現在の version が違えば拒否する（F-ENTRY-3）。 */
export function assertNotStale(entry: Entry, loadedVersion: number): void {
  if (entry.version === loadedVersion) return;
  throw new AppError(
    "conflict",
    `他の変更と競合したため保存していません。編集中に ${entry.updatedBy} さんが更新しました（読み込んだバージョン: ${loadedVersion}、現在のバージョン: ${entry.version}）`,
  );
}

function nextVersion(entry: Entry, attributes: EntryAttributes, { at, actor }: ChangeContext): Entry {
  return { ...entry, ...attributes, version: entry.version + 1, updatedAt: at, updatedBy: actor };
}

export function updateEntry(entry: Entry, attributes: EntryAttributes, context: ChangeContext): EntryChange {
  return change("update", entry, nextVersion(entry, attributes, context), context);
}

export function deleteEntry(entry: Entry, context: ChangeContext): EntryChange {
  return change("delete", entry, null, context);
}

/** 過去の時点の内容を新しいバージョンとして保存する。slug と公開設定は最新の値を保つ。 */
export function restoreEntry(current: EntryState, past: EntryState, context: ChangeContext): EntryChange {
  const { name, description, body, outputFormat, outputEnvelope } = past.entry;
  const attributes = {
    ...attributesOf(current.entry),
    name,
    description,
    body,
    outputFormat,
    outputEnvelope,
  };
  return change(
    "restore",
    current.deleted ? null : current.entry,
    nextVersion(current.entry, attributes, context),
    context,
    past.entry.version,
  );
}

/** 履歴 1 件を状態に適用する（F-HIST-6）。 */
export function applyRecord(state: EntryState | null, record: EntryRecord): EntryState {
  const { version, at, actor, targetId } = record;
  if (record.operation === "delete") {
    if (!state) throw new Error("存在しないエントリの削除は適用できない");
    return { ...state, deleted: true };
  }
  const changed: Partial<EntryAttributes> = {};
  for (const [field, value] of Object.entries(record.changes)) {
    Object.assign(changed, { [field]: value.after });
  }
  const base = state?.entry ?? ({ id: targetId, createdAt: at } as Entry);
  return { entry: { ...base, ...changed, version, updatedAt: at, updatedBy: actor }, deleted: false };
}

/** 古い順の履歴から状態を求める。1 件もなければ null。 */
export function replay(records: Iterable<EntryRecord>): EntryState | null {
  let state: EntryState | null = null;
  for (const record of records) state = applyRecord(state, record);
  return state;
}
