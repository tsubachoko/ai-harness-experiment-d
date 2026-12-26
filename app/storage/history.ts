import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type {
  EntryOperation,
  EntryRecord,
  HistoryRecord,
  HistorySummary,
  Stored,
  TargetType,
  UserOperation,
} from "../domain/history.ts";
import type { Row } from "./database.ts";

const SUMMARY_COLUMNS =
  "id, at, actor, target_type, target_id, target_label, operation, version, restored_version, changed_fields";

const toBase = (row: Row) => ({
  id: Number(row.id),
  at: String(row.at),
  actor: String(row.actor),
  targetId: String(row.target_id),
  targetLabel: String(row.target_label),
});

const toSummary = (row: Row): HistorySummary => ({
  ...toBase(row),
  targetType: row.target_type as TargetType,
  operation: row.operation as EntryOperation | UserOperation,
  version: row.version === null ? null : Number(row.version),
  restoredVersion: row.restored_version === null ? null : Number(row.restored_version),
  changedFields: String(row.changed_fields).split(",").filter(Boolean),
});

function toRecord(row: Row): Stored<HistoryRecord> {
  const changes = JSON.parse(String(row.changes));
  if (row.target_type === "user") {
    return { ...toBase(row), targetType: "user", operation: row.operation as UserOperation, changes };
  }
  return {
    ...toBase(row),
    targetType: "entry",
    operation: row.operation as EntryOperation,
    version: Number(row.version),
    changes,
    ...(row.restored_version !== null && { restoredVersion: Number(row.restored_version) }),
  };
}

export type HistoryFilter = {
  targetType?: TargetType | undefined;
  /** 対象の識別子の部分一致（大文字小文字を区別しない） */
  label?: string | undefined;
  actor?: string | undefined;
  targetId?: string | undefined;
};

function toCondition(filter: HistoryFilter): { where: string; values: SQLInputValue[] } {
  const terms: [string, SQLInputValue | undefined][] = [
    ["target_type = ?", filter.targetType],
    ["target_id = ?", filter.targetId],
    ["actor = ?", filter.actor],
    ["instr(lower(target_label), lower(?)) > 0", filter.label],
  ];
  const used = terms.filter(([, value]) => value !== undefined && value !== "");
  return {
    where: used.length > 0 ? `WHERE ${used.map(([sql]) => sql).join(" AND ")}` : "",
    values: used.map(([, value]) => value ?? null),
  };
}

export function historyStorage(db: DatabaseSync) {
  const insert = db.prepare(
    `INSERT INTO history (at, actor, target_type, target_id, target_label, operation, version,
       restored_version, changed_fields, changes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const byId = db.prepare("SELECT * FROM history WHERE id = ?");
  const entryRecords = db.prepare(
    "SELECT * FROM history WHERE target_type = 'entry' AND target_id = ? AND id <= ? ORDER BY id",
  );
  const lastLabel = db.prepare(
    "SELECT target_label FROM history WHERE target_type = ? AND target_id = ? ORDER BY id DESC LIMIT 1",
  );
  const lastOwner = db.prepare(
    `SELECT coalesce(json_extract(changes, '$.owner.after'), json_extract(changes, '$.owner.before')) AS owner
     FROM history WHERE target_type = 'entry' AND target_id = ? AND ',' || changed_fields || ',' LIKE '%,owner,%'
     ORDER BY id DESC LIMIT 1`,
  );
  const actors = db.prepare("SELECT DISTINCT actor FROM history ORDER BY actor");

  return {
    append(record: HistoryRecord): void {
      const entry = record.targetType === "entry" ? record : null;
      insert.run(
        record.at,
        record.actor,
        record.targetType,
        record.targetId,
        record.targetLabel,
        record.operation,
        entry?.version ?? null,
        entry?.restoredVersion ?? null,
        Object.keys(record.changes).join(","),
        JSON.stringify(record.changes),
      );
    },
    find(id: number): Stored<HistoryRecord> | null {
      const row = byId.get(id);
      return row ? toRecord(row) : null;
    },
    /** エントリの履歴を古い順に 1 件ずつ読む。untilId を渡すと、その履歴まで。 */
    *entryRecords(entryId: string, untilId = Number.MAX_SAFE_INTEGER): Generator<EntryRecord> {
      for (const row of entryRecords.iterate(entryId, untilId)) yield toRecord(row) as EntryRecord;
    },
    /** 最後に記録された識別子。履歴がなければ null。 */
    lastLabel(targetType: TargetType, targetId: string): string | null {
      const row = lastLabel.get(targetType, targetId);
      return row ? String(row.target_label) : null;
    },
    /** 最後に記録された担当者。削除済みのエントリでは、削除時点の担当者になる。 */
    lastOwner(entryId: string): string | null {
      const row = lastOwner.get(entryId);
      return row ? String(row.owner) : null;
    },
    actors: (): string[] => actors.all().map((row) => String(row.actor)),
    count(filter: HistoryFilter): number {
      const { where, values } = toCondition(filter);
      return Number(db.prepare(`SELECT count(*) AS n FROM history ${where}`).get(...values)?.n);
    },
    /** 新しい順 */
    search(filter: HistoryFilter, limit: number, offset: number): HistorySummary[] {
      const { where, values } = toCondition(filter);
      const sql = `SELECT ${SUMMARY_COLUMNS} FROM history ${where} ORDER BY id DESC LIMIT ? OFFSET ?`;
      return db
        .prepare(sql)
        .all(...values, limit, offset)
        .map(toSummary);
    },
  };
}
