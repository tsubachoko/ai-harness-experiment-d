import { Link, type ShouldRevalidateFunction } from "react-router";
import { can, canOperateEntry } from "../domain/authorization.ts";
import { type Entry, entryTitle } from "../domain/entry.ts";
import { ConfirmForm } from "../ui/confirm-form.tsx";
import { EntryForm } from "../ui/entry-form.tsx";
import { FIELD_LABELS, OUTPUT_FORMAT_LABELS } from "../ui/labels.ts";
import { Message } from "../ui/message.tsx";
import { PublicationSection } from "../ui/publication-section.tsx";
import { Time } from "../ui/time.tsx";
import { useCurrentUser } from "../ui/use-current-user.ts";
import { readEntryUpdate, submittedEntry } from "../web/entry-form.ts";
import { loadedVersion, readForm, textField } from "../web/form.ts";
import { load, redirectWithMessage, submit, withFlash } from "../web/respond.ts";
import type { Route } from "./+types/entry-edit";

export const meta: Route.MetaFunction = ({ loaderData }) => [
  { title: `${loaderData?.entry.name ?? "エントリ"} | JSON 管理 CMS` },
];

export async function loader({ request, url, params }: Route.LoaderArgs) {
  const content = await load({ request, url }, (cms, token) => {
    const role = cms.auth.currentUser(token)?.role;
    return {
      entry: cms.entries.get(token, params.id),
      ownerCandidates: role && can(role, "entry.change-owner") ? cms.entries.ownerCandidates(token) : null,
    };
  });
  return withFlash(request, content);
}

/**
 * 保存に失敗したときは読み込み直さない。
 * 読み込み直すと、競合の後に最新の version で保存できてしまい、他の人の変更を気付かずに上書きする。
 */
export const shouldRevalidate: ShouldRevalidateFunction = ({ actionStatus, defaultShouldRevalidate }) =>
  actionStatus !== undefined && actionStatus >= 400 ? false : defaultShouldRevalidate;

export async function action({ request, url, params }: Route.ActionArgs) {
  const form = await readForm(request);
  const intent = textField(form, "intent");
  if (intent === "delete") {
    return submit({ request, url }, null, (cms, token) => {
      const entry = cms.entries.remove(token, params.id);
      return redirectWithMessage("/entries", `${entryTitle(entry)}を削除しました`);
    });
  }
  if (intent === "publish") {
    return submit({ request, url }, null, (cms, token) => {
      const entry = cms.entries.publish(token, params.id, loadedVersion(form));
      return redirectWithMessage(
        `/entries/${entry.id}`,
        `${entryTitle(entry)}のバージョン ${entry.version} を公開しました`,
      );
    });
  }
  if (intent === "unpublish") {
    return submit({ request, url }, null, (cms, token) => {
      const entry = cms.entries.unpublish(token, params.id);
      return redirectWithMessage(`/entries/${entry.id}`, `${entryTitle(entry)}を非公開にしました`);
    });
  }
  const input = readEntryUpdate(form);
  const values = { ...submittedEntry(input), version: textField(form, "version") };
  return submit({ request, url }, values, (cms, token) => {
    const loaded = loadedVersion(form);
    const entry = cms.entries.update(token, params.id, input, loaded);
    const saved = `バージョン ${entry.version} として保存しました`;
    const message =
      input.owner === undefined
        ? `を${saved}`
        : `の担当者を ${entry.owner} さんに変更しました${entry.version === loaded ? "" : `。${saved}`}`;
    return redirectWithMessage(`/entries/${entry.id}`, entryTitle(entry) + message);
  });
}

export default function EntryEdit({ loaderData, actionData }: Route.ComponentProps) {
  const { entry, ownerCandidates, flash } = loaderData;
  const user = useCurrentUser();
  const readOnly = !canOperateEntry(user, "entry.update", entry);
  const values = { ...entry, ...actionData?.values };
  return (
    <>
      <div className="title-row">
        <h1>{entry.name}</h1>
        <Link to={`/entries/${entry.id}/history`} className="button" data-testid="entry-history">
          変更履歴
        </Link>
      </div>
      <Message errors={actionData?.errors} success={flash} />
      {actionData && (
        <p>
          <a href={`/entries/${entry.id}`}>入力を破棄して最新の内容を読み込む</a>
        </p>
      )}
      {readOnly && can(user.role, "entry.update") && (
        <p className="note">
          担当者は {entry.owner} さんです。変更できるのは担当者と admin だけなので、内容の閲覧だけができます。
        </p>
      )}
      <EntryFacts entry={entry} showSettings={readOnly} />
      <PublicationSection entry={entry} canPublish={canOperateEntry(user, "entry.publish", entry)} />
      <EntryForm
        key={entry.version}
        values={values}
        version={values.version}
        errors={actionData?.errors}
        readOnly={readOnly}
        owner={ownerCandidates && { loaded: entry.owner, candidates: ownerCandidates }}
      />
      {canOperateEntry(user, "entry.delete", entry) && <DeleteSection entry={entry} />}
    </>
  );
}

function EntryFacts({ entry, showSettings }: { entry: Entry; showSettings: boolean }) {
  return (
    <dl className="facts">
      <dt>{FIELD_LABELS.owner}</dt>
      <dd>{entry.owner}</dd>
      {showSettings && (
        <>
          <dt>{FIELD_LABELS.outputFormat}</dt>
          <dd>{OUTPUT_FORMAT_LABELS[entry.outputFormat]}</dd>
          <dt>{FIELD_LABELS.outputEnvelope}</dt>
          <dd>{entry.outputEnvelope ? "ON" : "OFF"}</dd>
        </>
      )}
      <dt>バージョン</dt>
      <dd>{entry.version}</dd>
      <dt>作成日時</dt>
      <dd>
        <Time value={entry.createdAt} />
      </dd>
      <dt>最終更新</dt>
      <dd>
        <Time value={entry.updatedAt} />（{entry.updatedBy}）
      </dd>
    </dl>
  );
}

function DeleteSection({ entry }: { entry: Entry }) {
  return (
    <section className="danger-zone" aria-labelledby="delete-heading">
      <h2 id="delete-heading">削除</h2>
      <p>一覧と公開 URL から消えます。変更履歴は残り、後から復元できます。</p>
      <ConfirmForm
        intent="delete"
        testId="entry-delete"
        className="danger"
        message={`${entryTitle(entry)}を削除します。一覧と公開 URL から消えます。`}
      >
        このエントリを削除
      </ConfirmForm>
    </section>
  );
}
