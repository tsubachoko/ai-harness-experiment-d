import type { ReactNode } from "react";
import { Form, useNavigation } from "react-router";
import { type Entry, publicStateOf } from "../domain/entry.ts";
import { PublicStateBadge } from "./public-state.tsx";

/** 公開状態の説明と、「公開」「非公開」の操作（F-PUB-1、F-PUB-2）。 */
export function PublicationSection({ entry, canPublish }: { entry: Entry; canPublish: boolean }) {
  const publicPath = `/api/public/${entry.slug}`;
  const state = publicStateOf(entry);
  return (
    <section className="publication" aria-labelledby="publication-heading">
      <h2 id="publication-heading">公開</h2>
      <p>
        <PublicStateBadge entry={entry} />{" "}
        {state === "published" && `バージョン ${entry.publishedVersion} を公開しています。`}
        {state === "stale" &&
          `公開しているのはバージョン ${entry.publishedVersion} の本文です。それより後の本文の変更は、まだ公開していません。`}
        {state === "unpublished" ? (
          <span className="note">{publicPath}（公開すると取得できます）</span>
        ) : (
          <a href={publicPath} target="_blank" rel="noreferrer">
            {publicPath}
          </a>
        )}
      </p>
      {canPublish && (
        <div className="actions">
          <PublicationForm intent="publish" version={entry.version} testId="entry-publish">
            バージョン {entry.version} を公開
          </PublicationForm>
          {state !== "unpublished" && (
            <PublicationForm intent="unpublish" testId="entry-unpublish">
              非公開にする
            </PublicationForm>
          )}
          <span className="note">保存した内容を公開します。保存していない入力は含みません。</span>
        </div>
      )}
    </section>
  );
}

type FormProps = {
  intent: string;
  /** 画面に表示している version。サーバー側と違えば拒否される（F-PUB-4） */
  version?: number;
  testId: string;
  children: ReactNode;
};

function PublicationForm({ intent, version, testId, children }: FormProps) {
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post">
      <input type="hidden" name="intent" value={intent} />
      {version !== undefined && <input type="hidden" name="version" value={version} />}
      <button type="submit" disabled={busy} data-testid={testId}>
        {children}
      </button>
    </Form>
  );
}
