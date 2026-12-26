/** services の呼び出しと HTTP 応答の対応づけ。ルートの loader / action はここを通して services を使う。 */
import { data, redirect } from "react-router";
import { AppError, type AppErrorKind, type FieldError } from "../domain/errors.ts";
import type { Cms } from "../services/cms.ts";
import { getCms } from "../services/cms.ts";
import type { SessionToken } from "../services/context.ts";
import { clearFlashHeader, clearSessionHeader, flashHeader, readFlash, readSessionToken } from "./cookies.ts";

const STATUS: Record<AppErrorKind, number> = {
  invalid: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rejected: 409,
};

/** 失敗した操作の結果。values は、スクリプトが動く前の送信でも入力を残すために返す。 */
export type Failure<V = undefined> = { errors: FieldError[]; values: V };

export function failure<V>(error: AppError, values: V, status = STATUS[error.kind]) {
  return data<Failure<V>>({ errors: error.errors, values }, { status });
}

/** loader / action の引数。url は、request.url から React Router の内部表現（.data など）を除いたもの。 */
export type RouteArgs = { request: Request; url: URL };

/** ログイン画面へ誘導する。セッションが失効していた場合や操作の途中だった場合は理由を示す。 */
async function toLogin({ request, url }: RouteArgs, token: SessionToken): Promise<Response> {
  const params = new URLSearchParams({ next: url.pathname + url.search });
  if (token || request.method !== "GET") params.set("reason", "session");
  return redirect(`/login?${params}`, { headers: { "Set-Cookie": await clearSessionHeader() } });
}

type Work<T> = (cms: Cms, token: SessionToken) => T | Promise<T>;

/** loader 用。想定内のエラーはエラー画面として表示する。 */
export async function load<T>(args: RouteArgs, work: Work<T>): Promise<T> {
  const token = await readSessionToken(args.request);
  try {
    return await work(await getCms(), token);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.kind === "unauthenticated") throw await toLogin(args, token);
    throw data({ errors: error.errors }, { status: STATUS[error.kind] });
  }
}

/** action 用。想定内のエラーは、同じ画面に理由を表示できるよう戻り値にする。 */
export async function submit<T, V>(args: RouteArgs, values: V, work: Work<T>) {
  const token = await readSessionToken(args.request);
  try {
    return await work(await getCms(), token);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.kind === "unauthenticated") throw await toLogin(args, token);
    return failure(error, values);
  }
}

export async function redirectWithMessage(path: string, message: string): Promise<Response> {
  return redirect(path, { headers: { "Set-Cookie": await flashHeader(message) } });
}

/** 画面のデータに、直前の操作の成功メッセージを添える。メッセージは 1 度だけ表示する。 */
export async function withFlash<T extends object>(request: Request, content: T) {
  const flash = await readFlash(request);
  const headers = flash ? { "Set-Cookie": await clearFlashHeader() } : undefined;
  return data({ ...content, flash }, { headers });
}
