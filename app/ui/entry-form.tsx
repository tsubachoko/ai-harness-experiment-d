import { Form } from "react-router";
import { ENTRY_CONSTRAINTS } from "../domain/constraints.ts";
import type { EntryAttributes } from "../domain/entry.ts";
import type { FieldError } from "../domain/errors.ts";
import { CheckboxField, SelectField, TextAreaField, TextField } from "./fields.tsx";
import { FIELD_LABELS, OUTPUT_FORMAT_LABELS } from "./labels.ts";
import { SubmitButton } from "./submit-button.tsx";

/** 担当者の選択。loaded は画面を開いた時点の担当者 */
export type OwnerChoice = { loaded: string; candidates: string[] };

type Props = {
  values: Partial<EntryAttributes & { owner: string }>;
  /** 編集を始めた時点の version。新規作成ではなし */
  version?: string | number;
  errors?: FieldError[] | undefined;
  readOnly?: boolean;
  /** 担当者を変えられるときだけ渡す */
  owner?: OwnerChoice | null;
};

export function EntryForm({ values, version, errors, readOnly = false, owner = null }: Props) {
  return (
    <Form method="post" className="stack" noValidate>
      {version !== undefined && <input type="hidden" name="version" value={version} />}
      <TextField
        label={FIELD_LABELS.name}
        name="name"
        testId="entry-name"
        hint={`必須。${ENTRY_CONSTRAINTS.nameMax} 文字以内`}
        defaultValue={values.name}
        readOnly={readOnly}
        aria-required
        errors={errors}
      />
      <TextField
        label={FIELD_LABELS.slug}
        name="slug"
        testId="entry-slug"
        hint={`必須。公開 URL に使う識別子。半角の英小文字・数字・ハイフンで ${ENTRY_CONSTRAINTS.slugMax} 文字以内（例: my-entry-1）`}
        defaultValue={values.slug}
        readOnly={readOnly}
        aria-required
        errors={errors}
      />
      <TextAreaField
        label={FIELD_LABELS.description}
        name="description"
        testId="entry-description"
        hint={`任意。${ENTRY_CONSTRAINTS.descriptionMax} 文字以内`}
        rows={2}
        defaultValue={values.description}
        readOnly={readOnly}
        errors={errors}
      />
      <TextAreaField
        label={FIELD_LABELS.body}
        name="body"
        testId="entry-body"
        hint="必須。1 MB 以下の正しい JSON。保存しても、公開するまで公開 URL の本文は変わりません"
        rows={16}
        className="code"
        spellCheck={false}
        defaultValue={values.body}
        readOnly={readOnly}
        aria-required
        errors={errors}
      />
      {!readOnly && <OutputSettings values={values} errors={errors} />}
      {owner && <OwnerField key={owner.loaded} owner={owner} value={values.owner} errors={errors} />}
      {!readOnly && (
        <div>
          <SubmitButton testId="entry-save">保存</SubmitButton>
        </div>
      )}
    </Form>
  );
}

function OwnerField({
  owner,
  value,
  errors,
}: { owner: OwnerChoice; value?: string | undefined } & Pick<Props, "errors">) {
  const options = Object.fromEntries(owner.candidates.map((name) => [name, name]));
  // 無効や viewer になった担当者は、選び直すまでそのまま残せる（F-OWN-5）
  options[owner.loaded] ??= `${owner.loaded}（無効、または変更する権限がないユーザー）`;
  return (
    <>
      <input type="hidden" name="loadedOwner" value={owner.loaded} />
      <SelectField
        label={FIELD_LABELS.owner}
        name="owner"
        testId="entry-owner"
        hint="このエントリを変更できるのは、担当者と admin だけです。担当者だけの変更では、バージョンは増えません"
        options={options}
        defaultValue={value}
        errors={errors}
      />
    </>
  );
}

function OutputSettings({ values, errors }: Pick<Props, "values" | "errors">) {
  return (
    <fieldset>
      <legend>出力の設定（公開中なら、保存するとすぐに公開 URL へ反映されます）</legend>
      <SelectField
        label={FIELD_LABELS.outputFormat}
        name="outputFormat"
        testId="output-format"
        options={OUTPUT_FORMAT_LABELS}
        defaultValue={values.outputFormat}
        errors={errors}
      />
      <CheckboxField
        label="エンベロープで包む"
        name="outputEnvelope"
        testId="output-envelope"
        hint="slug・version・updatedAt を添えて、本文を data に入れて返します"
        defaultChecked={values.outputEnvelope}
        errors={errors}
      />
    </fieldset>
  );
}
