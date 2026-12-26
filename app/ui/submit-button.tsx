import type { ReactNode } from "react";
import { useNavigation } from "react-router";

/** 送信中は二重に送れないようにし、処理中であることを示す。 */
export function SubmitButton({ testId, children }: { testId: string; children: ReactNode }) {
  const submitting = useNavigation().state !== "idle";
  return (
    <button type="submit" className="primary" disabled={submitting} data-testid={testId}>
      {submitting ? "処理中…" : children}
    </button>
  );
}
