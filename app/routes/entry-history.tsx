import { Link } from "react-router";
import { can } from "../domain/authorization.ts";
import { HistoryTable, Pagination } from "../ui/history-table.tsx";
import { useCurrentRole } from "../ui/use-current-user.ts";
import { pageNumber } from "../web/form.ts";
import { load } from "../web/respond.ts";
import type { Route } from "./+types/entry-history";

export const meta: Route.MetaFunction = ({ loaderData }) => [
  { title: `${loaderData?.slug ?? "エントリ"} の変更履歴 | JSON 管理 CMS` },
];

export async function loader({ request, params }: Route.LoaderArgs) {
  const page = pageNumber(new URL(request.url).searchParams);
  return load(request, (cms, token) => cms.history.ofEntry(token, params.id, page));
}

export default function EntryHistory({ loaderData, params }: Route.ComponentProps) {
  const { records, slug, deleted } = loaderData;
  const role = useCurrentRole();
  return (
    <>
      <h1>「{slug}」の変更履歴</h1>
      <p>
        {deleted ? (
          "このエントリは削除されています。"
        ) : (
          <Link to={`/entries/${params.id}`}>エントリへ戻る</Link>
        )}
      </p>
      <HistoryTable
        records={records}
        canRestore={can(role, "entry.restore")}
        emptyText="変更履歴はありません。"
      />
      <Pagination {...loaderData} />
    </>
  );
}
