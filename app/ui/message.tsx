import { useEffect, useRef } from "react";
import type { FieldError } from "../domain/errors.ts";

/** 直前の操作の結果。失敗があれば失敗だけを示す。1 画面に 1 つだけ置く。 */
export function Message({ errors, success }: { errors?: FieldError[] | undefined; success?: string | null }) {
  if (errors && errors.length > 0) return <ErrorMessage errors={errors} />;
  if (!success) return null;
  return (
    <p className="message success" role="status" data-testid="message-success">
      {success}
    </p>
  );
}

function ErrorMessage({ errors }: { errors: FieldError[] }) {
  const ref = useRef<HTMLDivElement>(null);
  // 失敗のたびに理由へ移動し、キーボードと支援技術の利用者にも気付けるようにする
  // biome-ignore lint/correctness/useExhaustiveDependencies: errors が新しくなるたびに実行する
  useEffect(() => ref.current?.focus(), [errors]);
  return (
    <div className="message error" role="alert" tabIndex={-1} ref={ref} data-testid="message-error">
      {errors.length === 1 ? (
        errors[0]?.message
      ) : (
        <ul>
          {errors.map((error) => (
            <li key={`${error.field}:${error.message}`}>{error.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
