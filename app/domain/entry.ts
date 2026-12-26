import { countCharacters, ENTRY_CONSTRAINTS as LIMITS } from "./constraints.ts";
import type { FieldError } from "./errors.ts";
import { findJsonSyntaxError, prettyJsonLength } from "./json-text.ts";

export const OUTPUT_FORMATS = ["pretty", "minified"] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];

/** 利用者が編集できる属性。body は構文が正しい JSON の原文。 */
export type EntryAttributes = {
  name: string;
  slug: string;
  description: string;
  body: string;
  outputFormat: OutputFormat;
  outputEnvelope: boolean;
};

export type Entry = EntryAttributes & {
  id: string;
  version: number;
  /** 公開版の version。null は非公開 */
  publishedVersion: number | null;
  /** 担当者のユーザー名 */
  owner: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
};

/** 一覧に必要な項目だけ（body を読み込まない） */
export type EntrySummary = Pick<
  Entry,
  "id" | "name" | "slug" | "version" | "publishedVersion" | "owner" | "updatedAt" | "updatedBy"
>;

/** 公開中、非公開、公開中・未公開の変更あり */
export const PUBLIC_STATES = ["published", "unpublished", "stale"] as const;
export type PublicState = (typeof PUBLIC_STATES)[number];

export function publicStateOf(entry: Pick<Entry, "version" | "publishedVersion">): PublicState {
  if (entry.publishedVersion === null) return "unpublished";
  return entry.publishedVersion === entry.version ? "published" : "stale";
}

/** 操作の確認や結果に示す呼び方。名前は重複しうるので slug を添える */
export const entryTitle = ({ name, slug }: Pick<Entry, "name" | "slug">) => `「${name}」（${slug}）`;

/** 新規作成時の初期値 */
export const NEW_ENTRY: EntryAttributes = {
  name: "",
  slug: "",
  description: "",
  body: "",
  outputFormat: "pretty",
  outputEnvelope: false,
};

/** 外部から届いた未検証の入力。指定のない属性は元の値を保つ。 */
export type EntryInput = Partial<Record<keyof EntryAttributes, unknown>>;
/** 更新では担当者も指定できる（admin のみ）。 */
export type EntryUpdateInput = EntryInput & { owner?: unknown };

// biome-ignore lint/suspicious/noControlCharactersInRegex: 制御文字の検出が目的
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: 制御文字の検出が目的
const CONTROL_EXCEPT_BREAKS = /[\u0000-\u0008\u000b-\u001f\u007f]/;

function checkName(name: string): string | null {
  if (name.trim() === "") return "名前を入力してください";
  if (countCharacters(name) > LIMITS.nameMax) return `名前は ${LIMITS.nameMax} 文字以内で入力してください`;
  if (CONTROL_CHARACTERS.test(name)) return "名前に改行などの制御文字は使えません";
  return null;
}

function checkSlug(slug: string): string | null {
  if (slug === "") return "slug を入力してください";
  if (slug.length > LIMITS.slugMax) return `slug は ${LIMITS.slugMax} 文字以内で入力してください`;
  if (!LIMITS.slugPattern.test(slug)) {
    return "slug は半角の英小文字と数字を、ハイフン 1 つで区切った形式で入力してください（例: my-entry-1）";
  }
  return null;
}

function checkDescription(description: string): string | null {
  if (countCharacters(description) > LIMITS.descriptionMax) {
    return `説明は ${LIMITS.descriptionMax} 文字以内で入力してください`;
  }
  if (CONTROL_EXCEPT_BREAKS.test(description)) return "説明に制御文字は使えません（改行とタブを除く）";
  return null;
}

function checkBody(body: string): string | null {
  if (body.trim() === "") return "本文（JSON）を入力してください";
  if (new TextEncoder().encode(body).length > LIMITS.bodyMaxBytes) return "本文は 1 MB 以下にしてください";
  const syntaxError = findJsonSyntaxError(body);
  if (syntaxError) return `本文の ${syntaxError}`;
  if (prettyJsonLength(body) > LIMITS.prettyBodyMaxLength) {
    return "本文のネストが深すぎるため、整形後の大きさが上限を超えます";
  }
  return null;
}

/** フォーム送信で CRLF になる改行を LF に揃える。JSON の文字列内に生の改行はないので内容は変わらない。 */
const normalizeLineBreaks = (text: string) => text.replace(/\r\n?/g, "\n");

const TYPE_ERROR = "値の形式が正しくありません";

/** 入力を検証し、属性と、項目ごとのエラーを返す。エラーがあるとき attributes は保存に使わない。 */
export function parseEntryInput(
  input: EntryInput,
  base: EntryAttributes = NEW_ENTRY,
): { attributes: EntryAttributes; errors: FieldError[] } {
  const attributes = { ...base };
  const errors: FieldError[] = [];
  const reject = (field: keyof EntryAttributes, message: string | null) => {
    if (message) errors.push({ field, message });
  };

  const checks = { name: checkName, slug: checkSlug, description: checkDescription, body: checkBody };
  for (const field of ["name", "slug", "description", "body"] as const) {
    const value = input[field] ?? base[field];
    if (typeof value !== "string") {
      reject(field, TYPE_ERROR);
      continue;
    }
    attributes[field] = field === "description" || field === "body" ? normalizeLineBreaks(value) : value;
    reject(field, checks[field](attributes[field]));
  }
  const envelope = input.outputEnvelope ?? base.outputEnvelope;
  if (typeof envelope === "boolean") attributes.outputEnvelope = envelope;
  else reject("outputEnvelope", TYPE_ERROR);
  const format = OUTPUT_FORMATS.find((f) => f === (input.outputFormat ?? base.outputFormat));
  if (format) attributes.outputFormat = format;
  else reject("outputFormat", "出力形式は pretty か minified を選んでください");

  return { attributes, errors };
}

export const sameAttributes = (a: EntryAttributes, b: EntryAttributes): boolean =>
  (Object.keys(NEW_ENTRY) as (keyof EntryAttributes)[]).every((field) => a[field] === b[field]);

export function attributesOf(entry: EntryAttributes): EntryAttributes {
  const { name, slug, description, body, outputFormat, outputEnvelope } = entry;
  return { name, slug, description, body, outputFormat, outputEnvelope };
}
