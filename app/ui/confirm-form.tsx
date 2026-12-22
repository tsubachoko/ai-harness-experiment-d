import type { ReactNode } from "react";
import { Form, useNavigation } from "react-router";
import { useHydrated } from "./use-hydrated.ts";

type Props = {
  /** 省略すると、いまの画面の action に送る */
  action?: string;
  intent: string;
  /** 何が起きるかの説明 */
  message: string;
  testId: string;
  /** 同じボタンが並ぶときに、対象を区別する読み上げ用の名前 */
  accessibleName?: string;
  className?: string;
  children: ReactNode;
};

/** 取り消しにくい操作のボタン。確認を挟めるようになるまで（スクリプトが動くまで）は押せない。 */
export function ConfirmForm({ action, intent, message, testId, accessibleName, className, children }: Props) {
  const hydrated = useHydrated();
  const busy = useNavigation().state !== "idle";
  return (
    <Form
      method="post"
      action={action}
      onSubmit={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    >
      <input type="hidden" name="intent" value={intent} />
      <button
        type="submit"
        className={className}
        disabled={!hydrated || busy}
        aria-label={accessibleName}
        data-testid={testId}
      >
        {children}
      </button>
    </Form>
  );
}
