import { useEffect, useRef } from "react";
import { Form, Link, useSubmit } from "react-router";
import { can } from "../domain/authorization.ts";
import { type EntrySummary, publicStateOf } from "../domain/entry.ts";
import { parseStateFilter } from "../domain/entry-list.ts";
import { STATE_FILTER_LABELS } from "../ui/labels.ts";
import { Message } from "../ui/message.tsx";
import { PublicStateBadge } from "../ui/public-state.tsx";
import { Time } from "../ui/time.tsx";
import { useCurrentRole } from "../ui/use-current-user.ts";
import { load, withFlash } from "../web/respond.ts";
import type { Route } from "./+types/entry-list";

export const meta: Route.MetaFunction = () => [{ title: "エントリ一覧 | JSON 管理 CMS" }];

export async function loader({ request, url }: Route.LoaderArgs) {
  const params = url.searchParams;
  const filter = {
    query: params.get("q") ?? "",
    status: parseStateFilter(params.get("status")),
    mine: params.get("mine") === "1",
  };
  const result = await load({ request, url }, (cms, token) => cms.entries.list(token, filter));
  return withFlash(request, { ...result, filter });
}

export default function EntryList({ loaderData }: Route.ComponentProps) {
  const { entries, total, filter, flash } = loaderData;
  const role = useCurrentRole();
  return (
    <>
      <div className="title-row">
        <h1>エントリ一覧</h1>
        {can(role, "entry.create") && (
          <Link to="/entries/new" className="button primary" data-testid="entry-new">
            新規作成
          </Link>
        )}
      </div>
      <Message success={flash} />
      <EntryFilter filter={filter} />
      <p className="note" role="status">
        {total} 件中 {entries.length} 件を表示
      </p>
      <div data-testid="entry-list" className="table-frame">
        {entries.length > 0 ? (
          <EntryTable entries={entries} />
        ) : (
          <p className="empty">
            {total === 0 ? "エントリはまだありません。" : "条件に一致するエントリはありません。"}
          </p>
        )}
      </div>
    </>
  );
}

const SEARCH_DELAY_MS = 200;

type Filter = Route.ComponentProps["loaderData"]["filter"];

/** 入力のたびに少し待ってから絞り込む。スクリプトがなくても「検索」ボタンで動く。 */
function EntryFilter({ filter }: { filter: Filter }) {
  const submit = useSubmit();
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const submitted = useRef<string>(null);
  const { query, status, mine } = filter;

  // 自分の送信以外（ナビゲーションや「戻る」）で条件が変わったら、入力欄を合わせる。
  // 自分の送信のときは、続けて入力している文字を消さないよう触らない
  useEffect(() => {
    const form = formRef.current;
    if (!form || submitted.current === JSON.stringify([query, status, mine])) return;
    submitted.current = null;
    clearTimeout(timer.current);
    (form.elements.namedItem("q") as HTMLInputElement).value = query;
    (form.elements.namedItem("status") as HTMLSelectElement).value = status;
    (form.elements.namedItem("mine") as HTMLInputElement).checked = mine;
  }, [query, status, mine]);

  const remember = (form: HTMLFormElement) => {
    clearTimeout(timer.current);
    const data = new FormData(form);
    submitted.current = JSON.stringify([data.get("q"), data.get("status"), data.has("mine")]);
  };
  return (
    <Form
      ref={formRef}
      className="filter"
      role="search"
      replace
      onSubmit={(event) => remember(event.currentTarget)}
      onChange={(event) => {
        const form = event.currentTarget;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          if (!form.isConnected) return;
          remember(form);
          submit(form, { replace: true });
        }, SEARCH_DELAY_MS);
      }}
    >
      <label>
        名前・slug で検索
        <input type="search" name="q" defaultValue={query} data-testid="entry-search" />
      </label>
      <label>
        公開状態
        <select name="status" defaultValue={status} data-testid="entry-state-filter">
          {Object.entries(STATE_FILTER_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="inline">
        <input type="checkbox" name="mine" value="1" defaultChecked={mine} data-testid="entry-mine" />
        自分の担当のみ
      </label>
      <button type="submit">検索</button>
    </Form>
  );
}

function EntryTable({ entries }: { entries: EntrySummary[] }) {
  return (
    <table className="clickable-rows">
      <thead>
        <tr>
          <th scope="col">名前</th>
          <th scope="col">slug</th>
          <th scope="col">公開状態</th>
          <th scope="col">担当者</th>
          <th scope="col">更新日時</th>
          <th scope="col">更新者</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr
            key={entry.id}
            data-testid="entry-row"
            data-slug={entry.slug}
            data-state={publicStateOf(entry)}
            data-owner={entry.owner}
          >
            <td>
              <Link to={`/entries/${entry.id}`}>{entry.name}</Link>
            </td>
            <td className="code">{entry.slug}</td>
            <td>
              <PublicStateBadge entry={entry} />
            </td>
            <td className="fit">{entry.owner}</td>
            <td>
              <Time value={entry.updatedAt} />
            </td>
            <td>{entry.updatedBy}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
