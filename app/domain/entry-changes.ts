/** エントリの状態遷移。どの遷移も、次の状態と履歴を必ず組で返す。 */
import { attributesOf, type Entry, type EntryAttributes } from "./entry.ts";
import { AppError } from "./errors.ts";
import {
  diff,
  type EntryOperation,
  type EntryRecord,
  SAVE_OPERATIONS,
  type TrackedAttributes,
} from "./history.ts";

export type ChangeContext = { actor: string; at: string };

/** entry が null なら削除された */
export type EntryChange = { entry: Entry | null; record: EntryRecord };

/** 履歴を適用した結果。削除後も、最後の内容と削除時点の担当者を持ち続ける。 */
export type EntryState = { entry: Entry; deleted: boolean };

const trackedOf = (entry: Entry): TrackedAttributes => ({
  ...attributesOf(entry),
  publishedVersion: entry.publishedVersion,
  owner: entry.owner,
});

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
      changes: diff(before && trackedOf(before), after && trackedOf(after)),
      ...(restoredVersion !== undefined && { restoredVersion }),
    },
  };
}

/** 担当者は作成者、公開状態は非公開で始まる（F-OWN-1）。 */
export function createEntry(id: string, attributes: EntryAttributes, context: ChangeContext): EntryChange {
  const { at, actor } = context;
  const entry = {
    ...attributes,
    id,
    version: 1,
    publishedVersion: null,
    owner: actor,
    createdAt: at,
    updatedAt: at,
    updatedBy: actor,
  };
  return change("create", null, entry, context);
}

/** 読み込んだ時点の version と現在の version が違えば拒否する（F-ENTRY-3、F-PUB-4）。 */
export function assertNotStale(entry: Entry, loadedVersion: number, action: "保存" | "公開"): void {
  if (entry.version === loadedVersion) return;
  throw new AppError(
    "conflict",
    `他の変更と競合したため${action}していません。画面を開いた後に ${entry.updatedBy} さんが更新しました（読み込んだバージョン: ${loadedVersion}、現在のバージョン: ${entry.version}）`,
  );
}

function nextVersion(entry: Entry, attributes: EntryAttributes, { at, actor }: ChangeContext): Entry {
  return { ...entry, ...attributes, version: entry.version + 1, updatedAt: at, updatedBy: actor };
}

export function updateEntry(entry: Entry, attributes: EntryAttributes, context: ChangeContext): EntryChange {
  return change("update", entry, nextVersion(entry, attributes, context), context);
}

/** 現在の内容を公開版にする。内容は変わらないので、version と更新日時は変えない。 */
export function publishEntry(entry: Entry, context: ChangeContext): EntryChange {
  return change("publish", entry, { ...entry, publishedVersion: entry.version }, context);
}

export function unpublishEntry(entry: Entry, context: ChangeContext): EntryChange {
  return change("unpublish", entry, { ...entry, publishedVersion: null }, context);
}

/** 担当者だけを変える。内容は変わらないので、version と更新日時は変えない（F-OWN-4）。 */
export function changeOwner(entry: Entry, owner: string, context: ChangeContext): EntryChange {
  return change("change-owner", entry, { ...entry, owner }, context);
}

export function deleteEntry(entry: Entry, context: ChangeContext): EntryChange {
  return change("delete", entry, null, context);
}

/**
 * 過去の時点の内容を新しいバージョンとして保存する。slug・公開版・担当者は変えない。
 * 削除済みなら、非公開で、復元した人の担当として復元する（F-PUB-6、F-OWN-7）。
 */
export function restoreEntry(current: EntryState, past: EntryState, context: ChangeContext): EntryChange {
  const { name, description, body, outputFormat, outputEnvelope } = past.entry;
  const base = current.deleted
    ? { ...current.entry, publishedVersion: null, owner: context.actor }
    : current.entry;
  const attributes = {
    ...attributesOf(base),
    name,
    description,
    body,
    outputFormat,
    outputEnvelope,
  };
  return change(
    "restore",
    current.deleted ? null : current.entry,
    nextVersion(base, attributes, context),
    context,
    past.entry.version,
  );
}

/** 履歴 1 件を状態に適用する（F-HIST-6）。 */
export function applyRecord(state: EntryState | null, record: EntryRecord): EntryState {
  const { operation, version, at, actor, targetId } = record;
  const saves = SAVE_OPERATIONS.some((op) => op === operation);
  if (!state && !saves) throw new Error(`存在しないエントリに ${operation} は適用できない`);
  const base = state?.entry ?? ({ id: targetId, createdAt: at } as Entry);
  if (operation === "delete") return { entry: { ...base, publishedVersion: null }, deleted: true };

  // 旧版の属性 published は、移行の履歴が publishedVersion に置き換える
  const { published: _, ...changes } = record.changes;
  const changed: Partial<TrackedAttributes> = {};
  for (const [field, value] of Object.entries(changes)) Object.assign(changed, { [field]: value.after });
  return {
    entry: { ...base, ...changed, ...(saves && { version, updatedAt: at, updatedBy: actor }) },
    deleted: saves ? false : (state?.deleted ?? false),
  };
}

/** 古い順の履歴から状態を求める。1 件もなければ null。 */
export function replay(records: Iterable<EntryRecord>): EntryState | null {
  let state: EntryState | null = null;
  for (const record of records) state = applyRecord(state, record);
  return state;
}
