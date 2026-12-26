import { isRouteErrorResponse, Link } from "react-router";
import type { FieldError } from "../domain/errors.ts";
import { Message } from "./message.tsx";

function describe(error: unknown): { title: string; errors: FieldError[] } {
  if (!isRouteErrorResponse(error)) {
    return {
      title: "エラーが発生しました",
      errors: [{ message: "予期しないエラーが発生しました。時間をおいて、もう一度お試しください" }],
    };
  }
  const details = (error.data as { errors?: FieldError[] } | null)?.errors;
  if (error.status === 404) {
    return {
      title: "ページが見つかりません",
      errors: details ?? [{ message: "指定されたページは存在しません" }],
    };
  }
  const title = error.status === 403 ? "権限がありません" : "操作を完了できませんでした";
  return { title, errors: details ?? [{ message: `要求を処理できませんでした（${error.status}）` }] };
}

export function ErrorView({ error }: { error: unknown }) {
  const { title, errors } = describe(error);
  return (
    <>
      <title>{`${title} | JSON 管理 CMS`}</title>
      <h1>{title}</h1>
      <Message errors={errors} />
      <p>
        <Link to="/entries">エントリ一覧へ戻る</Link>
      </p>
    </>
  );
}
