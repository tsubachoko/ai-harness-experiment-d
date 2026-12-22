import { Form, Link } from "react-router";
import { can } from "../domain/authorization.ts";
import { TARGET_TYPES } from "../domain/history.ts";
import { HistoryTable, Pagination } from "../ui/history-table.tsx";
import { TARGET_TYPE_LABELS } from "../ui/labels.ts";
import { useCurrentRole } from "../ui/use-current-user.ts";
import { pageNumber } from "../web/form.ts";
import { load } from "../web/respond.ts";
import type { Route } from "./+types/history-list";

export const meta: Route.MetaFunction = () => [{ title: "変更履歴 | JSON 管理 CMS" }];

export async function loader({ request }: Route.LoaderArgs) {
  const params = new URL(request.url).searchParams;
  const filter = {
    targetType: TARGET_TYPES.find((type) => type === params.get("type")),
    label: params.get("target") ?? "",
    actor: params.get("actor") ?? "",
  };
  const result = await load(request, (cms, token) =>
    cms.history.search(token, { ...filter, page: pageNumber(params) }),
  );
  return { ...result, filter };
}

export default function HistoryList({ loaderData }: Route.ComponentProps) {
  const { records, actors, filter } = loaderData;
  const role = useCurrentRole();
  return (
    <>
      <h1>変更履歴</h1>
      <Form className="filter" role="search" key={JSON.stringify(filter)}>
        <label>
          対象の種別
          <select name="type" defaultValue={filter.targetType ?? ""}>
            <option value="">すべて</option>
            {TARGET_TYPES.map((type) => (
              <option key={type} value={type}>
                {TARGET_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </label>
        <label>
          対象の識別子（slug・ユーザー名）
          <input type="search" name="target" defaultValue={filter.label} />
        </label>
        <label>
          操作者
          <select name="actor" defaultValue={filter.actor}>
            <option value="">すべて</option>
            {actors.map((actor) => (
              <option key={actor}>{actor}</option>
            ))}
          </select>
        </label>
        <button type="submit">絞り込む</button>
        <Link to="/history">条件を解除</Link>
      </Form>
      <HistoryTable
        records={records}
        canRestore={can(role, "entry.restore")}
        emptyText="条件に一致する変更履歴はありません。"
      />
      <Pagination {...loaderData} />
    </>
  );
}
