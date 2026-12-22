/** 項目に結び付くエラーは field を持つ。結び付かないものは field なし。 */
export type FieldError = { field?: string; message: string };

export type AppErrorKind =
  "invalid" | "conflict" | "rejected" | "not_found" | "forbidden" | "unauthenticated" | "too_large";

/** 利用者に理由を示して拒否する、想定内のエラー。 */
export class AppError extends Error {
  readonly kind: AppErrorKind;
  readonly errors: FieldError[];

  constructor(kind: AppErrorKind, errors: string | FieldError[]) {
    const list = typeof errors === "string" ? [{ message: errors }] : errors;
    super(list.map((e) => e.message).join(" / "));
    this.name = "AppError";
    this.kind = kind;
    this.errors = list;
  }
}
