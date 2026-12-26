import type { ComponentProps, ReactNode } from "react";
import type { FieldError } from "../domain/errors.ts";

type FieldProps = {
  label: string;
  name: string;
  testId: string;
  errors?: FieldError[] | undefined;
  hint?: ReactNode;
};

const errorFor = (errors: FieldError[] | undefined, name: string) =>
  errors?.find((error) => error.field === name)?.message;

/** ラベル・補足・項目ごとのエラーを、入力欄に結び付けて表示する。 */
function FieldFrame({
  label,
  name,
  errors,
  hint,
  children,
}: FieldProps & { children: (control: ControlProps) => ReactNode }) {
  const error = errorFor(errors, name);
  const describedBy = [error && `${name}-error`, hint && `${name}-hint`].filter(Boolean).join(" ");
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {hint && (
        <span className="hint" id={`${name}-hint`}>
          {hint}
        </span>
      )}
      {children({
        id: name,
        name,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {error && (
        <span className="field-error" id={`${name}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}

type ControlProps = {
  id: string;
  name: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

const frameProps = ({ label, name, testId, errors, hint }: FieldProps) => ({
  label,
  name,
  testId,
  errors,
  hint,
});

export function TextField(props: FieldProps & Omit<ComponentProps<"input">, "name">) {
  const { label, testId, errors, hint, ...input } = props;
  return (
    <FieldFrame {...frameProps(props)}>
      {(control) => <input type="text" autoComplete="off" {...input} {...control} data-testid={testId} />}
    </FieldFrame>
  );
}

export function TextAreaField(props: FieldProps & Omit<ComponentProps<"textarea">, "name">) {
  const { label, testId, errors, hint, ...textarea } = props;
  return (
    <FieldFrame {...frameProps(props)}>
      {(control) => <textarea {...textarea} {...control} data-testid={testId} />}
    </FieldFrame>
  );
}

export function SelectField<T extends string>(
  props: FieldProps & { options: Record<T, string>; defaultValue: T | undefined },
) {
  return (
    <FieldFrame {...frameProps(props)}>
      {(control) => (
        <select defaultValue={props.defaultValue} {...control} data-testid={props.testId}>
          {Object.entries<string>(props.options).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      )}
    </FieldFrame>
  );
}

/** OFF のときも値を送るため、hidden の false を前に置く。 */
export function CheckboxField(props: FieldProps & { defaultChecked: boolean | undefined }) {
  const { label, name, testId, errors, hint, defaultChecked } = props;
  const error = errorFor(errors, name);
  return (
    <div className="field checkbox">
      <input type="hidden" name={name} value="false" />
      <label>
        <input
          type="checkbox"
          name={name}
          value="true"
          defaultChecked={defaultChecked}
          aria-describedby={hint || error ? `${name}-hint` : undefined}
          data-testid={testId}
        />
        {label}
      </label>
      {(hint || error) && (
        <span className={error ? "field-error" : "hint"} id={`${name}-hint`}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}
