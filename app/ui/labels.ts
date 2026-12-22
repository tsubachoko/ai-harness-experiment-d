import type { Role } from "../domain/authorization.ts";
import type { EntryAttributes, OutputFormat } from "../domain/entry.ts";
import type { PublishFilter } from "../domain/entry-list.ts";
import type { HistorySummary, TargetType } from "../domain/history.ts";
import type { UserAttributes } from "../domain/user.ts";

export const ROLE_LABELS: Record<Role, string> = {
  admin: "admin（すべての操作）",
  editor: "editor（エントリの編集）",
  viewer: "viewer（閲覧のみ）",
};

export const FIELD_LABELS: Record<keyof EntryAttributes | keyof UserAttributes, string> = {
  name: "名前",
  slug: "slug",
  description: "説明",
  body: "本文（JSON）",
  published: "公開",
  outputFormat: "出力形式",
  outputEnvelope: "エンベロープ",
  role: "ロール",
  active: "有効",
};

export const fieldLabel = (field: string) => FIELD_LABELS[field as keyof typeof FIELD_LABELS] ?? field;

export const OUTPUT_FORMAT_LABELS: Record<OutputFormat, string> = {
  pretty: "pretty（2 スペースで整形）",
  minified: "minified（空白なし）",
};

export const PUBLISH_FILTER_LABELS: Record<PublishFilter, string> = {
  all: "すべて",
  published: "公開のみ",
  unpublished: "非公開のみ",
};

export const TARGET_TYPE_LABELS: Record<TargetType, string> = { entry: "エントリ", user: "ユーザー" };

export const OPERATION_LABELS: Record<HistorySummary["operation"], string> = {
  create: "作成",
  update: "更新",
  delete: "削除",
  restore: "復元",
  "change-role": "ロール変更",
  "change-active": "有効/無効の切り替え",
  "change-password": "パスワード変更",
};
