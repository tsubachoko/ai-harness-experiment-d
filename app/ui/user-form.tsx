import type { FormEvent } from "react";
import { Form } from "react-router";
import type { Role } from "../domain/authorization.ts";
import { USER_CONSTRAINTS } from "../domain/constraints.ts";
import type { FieldError } from "../domain/errors.ts";
import { CheckboxField, SelectField, TextField } from "./fields.tsx";
import { FIELD_LABELS, ROLE_LABELS } from "./labels.ts";
import { SubmitButton } from "./submit-button.tsx";

const PASSWORD_RULE = `${USER_CONSTRAINTS.passwordMin}〜${USER_CONSTRAINTS.passwordMax} 文字`;

type Props = {
  values: { username?: string; role: Role; active: boolean };
  /** 保存されている有効状態。新規作成ではなし */
  wasActive?: boolean;
  isSelf?: boolean;
  errors?: FieldError[] | undefined;
};

export function UserForm({ values, wasActive, isSelf = false, errors }: Props) {
  const existing = wasActive !== undefined;
  function confirmDeactivation(event: FormEvent<HTMLFormElement>) {
    const nextActive = new FormData(event.currentTarget).getAll("active").at(-1) === "true";
    if (!wasActive || nextActive) return;
    const message = `「${values.username}」を無効化します。このユーザーはすぐにログアウトされ、再び有効にするまでログインできません。`;
    if (!window.confirm(message)) event.preventDefault();
  }
  return (
    <Form method="post" className="stack narrow" noValidate onSubmit={confirmDeactivation}>
      <TextField
        label="ユーザー名"
        name="username"
        testId="user-username"
        hint={existing ? "作成後は変更できません" : "必須。半角の英小文字・数字・アンダースコアで 3〜32 文字"}
        defaultValue={values.username}
        readOnly={existing}
        aria-required={!existing}
        errors={errors}
      />
      <TextField
        label="パスワード"
        name="password"
        type="password"
        autoComplete="new-password"
        testId="user-password"
        hint={existing ? `変更するときだけ入力（${PASSWORD_RULE}）` : `必須。${PASSWORD_RULE}`}
        aria-required={!existing}
        errors={errors}
      />
      <SelectField
        label={FIELD_LABELS.role}
        name="role"
        testId="user-role"
        options={ROLE_LABELS}
        defaultValue={values.role}
        hint={isSelf ? "自分自身のロールは変更できません" : undefined}
        errors={errors}
      />
      <CheckboxField
        label="有効（ログインできる）"
        name="active"
        testId="user-active"
        hint={isSelf ? "自分自身は無効化できません" : undefined}
        defaultChecked={values.active}
        errors={errors}
      />
      <div>
        <SubmitButton testId="user-save">保存</SubmitButton>
      </div>
    </Form>
  );
}
