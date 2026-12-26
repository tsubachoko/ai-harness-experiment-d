import { AppError } from "../domain/errors.ts";

/** 本文を解釈できない要求は、サーバーのエラーではなく入力の誤りとして扱う。 */
export async function readForm(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw new Response("フォームの形式が正しくありません", { status: 400 });
  }
}

/**
 * 項目の値。型の検査は domain に任せ、ここでは変換だけを行う。
 * チェックボックスは、OFF を表す hidden の false の後に true を送るので、最後の値を採用する。
 */
export function field(form: FormData, name: string): unknown {
  return form.getAll(name).at(-1);
}

export function booleanField(form: FormData, name: string): unknown {
  const value = field(form, name);
  if (value === "true" || value === "on") return true;
  return value === "false" ? false : value;
}

export function textField(form: FormData, name: string): string {
  const value = field(form, name);
  return typeof value === "string" ? value : "";
}

/** 編集を始めた時点の version。指定がなければ競合を検出できないので拒否する。 */
export function loadedVersion(form: FormData): number {
  const text = textField(form, "version");
  if (!/^\d{1,15}$/.test(text)) {
    throw new AppError("invalid", "編集を始めた時点のバージョンが指定されていません");
  }
  return Number(text);
}

export function pageNumber(params: URLSearchParams): number {
  const text = params.get("page") ?? "1";
  return /^\d{1,9}$/.test(text) ? Number(text) : 1;
}
