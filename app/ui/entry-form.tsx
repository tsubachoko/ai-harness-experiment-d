import { Form } from "react-router";
import { ENTRY_CONSTRAINTS } from "../domain/constraints.ts";
import type { EntryAttributes } from "../domain/entry.ts";
import type { FieldError } from "../domain/errors.ts";
import { CheckboxField, SelectField, TextAreaField, TextField } from "./fields.tsx";
import { FIELD_LABELS, OUTPUT_FORMAT_LABELS } from "./labels.ts";
import { SubmitButton } from "./submit-button.tsx";

type Props = {
  values: Partial<EntryAttributes>;
  /** 編集を始めた時点の version。新規作成ではなし */
  version?: string | number;
  errors?: FieldError[] | undefined;
  readOnly?: boolean;
};

export function EntryForm({ values, version, errors, readOnly = false }: Props) {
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
      {!readOnly && (
        <div>
          <SubmitButton testId="entry-save">保存</SubmitButton>
        </div>
      )}
    </Form>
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
