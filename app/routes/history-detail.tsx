import { Link } from "react-router";
import { can } from "../domain/authorization.ts";
import type { HistoryRecord } from "../domain/history.ts";
import { RestoreButton } from "../ui/history-table.tsx";
import { fieldLabel, OPERATION_LABELS, TARGET_TYPE_LABELS } from "../ui/labels.ts";
import { Message } from "../ui/message.tsx";
import { Time } from "../ui/time.tsx";
import { useCurrentRole } from "../ui/use-current-user.ts";
import { load, redirectWithMessage, submit } from "../web/respond.ts";
import type { Route } from "./+types/history-detail";

export const meta: Route.MetaFunction = () => [{ title: "変更履歴の詳細 | JSON 管理 CMS" }];

const toId = (text: string) => (/^\d{1,15}$/.test(text) ? Number(text) : 0);

export async function loader({ request, url, params }: Route.LoaderArgs) {
  return load({ request, url }, (cms, token) => ({ record: cms.history.get(token, toId(params.recordId)) }));
}

/** この履歴の時点への復元 */
export async function action({ request, url, params }: Route.ActionArgs) {
  return submit({ request, url }, null, (cms, token) => {
    const entry = cms.entries.restore(token, toId(params.recordId));
    return redirectWithMessage(
      `/entries/${entry.id}`,
      `復元し、バージョン ${entry.version} として保存しました`,
    );
  });
}

export default function HistoryDetail({ loaderData: { record }, actionData }: Route.ComponentProps) {
  const role = useCurrentRole();
  return (
    <>
      <h1>変更履歴の詳細</h1>
      <Message errors={actionData?.errors} />
      <RecordFacts record={record} />
      <ChangesTable changes={record.changes} />
      {record.targetType === "entry" && (
        <div className="actions">
          <Link to={`/entries/${record.targetId}/history`}>このエントリの変更履歴</Link>
          {can(role, "entry.restore") && <RestoreButton record={record} />}
        </div>
      )}
    </>
  );
}

function RecordFacts({ record }: { record: HistoryRecord }) {
  return (
    <dl className="facts">
      <dt>日時</dt>
      <dd>
        <Time value={record.at} />
      </dd>
      <dt>操作者</dt>
      <dd>{record.actor}</dd>
      <dt>対象</dt>
      <dd>
        {TARGET_TYPE_LABELS[record.targetType]} <span className="code">{record.targetLabel}</span>
      </dd>
      <dt>操作</dt>
      <dd>
        {OPERATION_LABELS[record.operation]}
        {record.targetType === "entry" && record.restoredVersion && `（v${record.restoredVersion} の内容）`}
      </dd>
      {record.targetType === "entry" && (
        <>
          <dt>バージョン</dt>
          <dd>{record.version}</dd>
        </>
      )}
    </dl>
  );
}

function ChangesTable({ changes }: { changes: HistoryRecord["changes"] }) {
  const rows = Object.entries(changes);
  if (rows.length === 0) return <p className="empty">変更前後の値はありません。</p>;
  return (
    <div className="table-frame">
      <table className="changes">
        <thead>
          <tr>
            <th scope="col">項目</th>
            <th scope="col">変更前</th>
            <th scope="col">変更後</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([field, { before, after }]) => (
            <tr key={field}>
              <th scope="row">{fieldLabel(field)}</th>
              <td>
                <Value value={before} />
              </td>
              <td>
                <Value value={after} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Value({ value }: { value: string | number | boolean | null | undefined }) {
  if (value === undefined || value === null) return <span className="note">（なし）</span>;
  if (value === "") return <span className="note">（空）</span>;
  if (typeof value === "boolean") return value ? "ON" : "OFF";
  return <pre>{value}</pre>;
}
