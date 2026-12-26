import { Link, useSearchParams } from "react-router";
import type { HistorySummary } from "../domain/history.ts";
import { ConfirmForm } from "./confirm-form.tsx";
import { fieldLabel, OPERATION_LABELS, TARGET_TYPE_LABELS } from "./labels.ts";
import { Time } from "./time.tsx";

type Props = {
  records: HistorySummary[];
  canRestore: boolean;
  emptyText: string;
};

export function HistoryTable({ records, canRestore, emptyText }: Props) {
  return (
    <div data-testid="history-list" className="table-frame">
      {records.length === 0 ? (
        <p className="empty">{emptyText}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">日時</th>
              <th scope="col">操作者</th>
              <th scope="col">種別</th>
              <th scope="col">識別子</th>
              <th scope="col">操作</th>
              <th scope="col">変更した項目</th>
              <th scope="col">詳細と復元</th>
            </tr>
          </thead>
          <tbody>
            {records.map((record) => (
              <HistoryRow key={record.id} record={record} canRestore={canRestore} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function HistoryRow({ record, canRestore }: { record: HistorySummary; canRestore: boolean }) {
  return (
    <tr data-testid="history-row">
      <td>
        <Time value={record.at} />
      </td>
      <td className="fit">{record.actor}</td>
      <td className="fit">{TARGET_TYPE_LABELS[record.targetType]}</td>
      <td className="code">{record.targetLabel}</td>
      <td className="fit">
        {OPERATION_LABELS[record.operation]}
        {record.version !== null && <span className="note"> v{record.version}</span>}
      </td>
      <td>{record.changedFields.map(fieldLabel).join("、") || "—"}</td>
      <td>
        <div className="actions fit">
          <Link to={`/history/${record.id}`} aria-label={`詳細（履歴 ${record.id}）`}>
            詳細
          </Link>
          {canRestore && record.targetType === "entry" && <RestoreButton record={record} />}
        </div>
      </td>
    </tr>
  );
}

type Restorable = Pick<HistorySummary, "id" | "operation" | "version" | "targetLabel">;

export function RestoreButton({ record }: { record: Restorable }) {
  const point = record.operation === "delete" ? "削除直前" : "この時点";
  return (
    <ConfirmForm
      action={`/history/${record.id}`}
      intent="restore"
      testId="history-restore"
      accessibleName={`この時点に復元（履歴 ${record.id}）`}
      message={
        `「${record.targetLabel}」を${point}（v${record.version}）の内容に復元します。\n` +
        "名前・説明・本文・出力設定を新しいバージョンとして保存します。公開中の本文は、公開するまで変わりません。\n" +
        "削除済みのエントリは、非公開で、あなたの担当として復元します。"
      }
    >
      復元
    </ConfirmForm>
  );
}

export function Pagination({ page, pageCount, total }: { page: number; pageCount: number; total: number }) {
  const [params] = useSearchParams();
  const linkTo = (target: number) => {
    const next = new URLSearchParams(params);
    next.set("page", String(target));
    return `?${next}`;
  };
  return (
    <nav className="pagination" aria-label="ページ">
      {page > 1 && <Link to={linkTo(page - 1)}>新しい履歴</Link>}
      <span>
        {total} 件中 {page} / {pageCount} ページ
      </span>
      {page < pageCount && <Link to={linkTo(page + 1)}>古い履歴</Link>}
    </nav>
  );
}
