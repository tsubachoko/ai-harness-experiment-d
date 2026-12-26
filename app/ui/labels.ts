import type { Role } from "../domain/authorization.ts";
import type { OutputFormat, PublicState } from "../domain/entry.ts";
import type { StateFilter } from "../domain/entry-list.ts";
import type { HistorySummary, LegacyAttributes, TargetType, TrackedAttributes } from "../domain/history.ts";
import type { UserAttributes } from "../domain/user.ts";

export const ROLE_LABELS: Record<Role, string> = {
  admin: "admin（すべての操作）",
  editor: "editor（エントリの編集）",
  viewer: "viewer（閲覧のみ）",
};

export const FIELD_LABELS: Record<
  keyof TrackedAttributes | keyof LegacyAttributes | keyof UserAttributes,
  string
> = {
  name: "名前",
  slug: "slug",
  description: "説明",
  body: "本文（JSON）",
  publishedVersion: "公開版のバージョン",
  owner: "担当者",
  published: "公開（旧版の設定）",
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

export const PUBLIC_STATE_LABELS: Record<PublicState, string> = {
  published: "公開中",
  unpublished: "非公開",
  stale: "公開中・未公開の変更あり",
};

export const STATE_FILTER_LABELS: Record<StateFilter, string> = {
  all: "すべて",
  published: "公開中",
  unpublished: "非公開",
  stale: "未公開の変更あり",
};

export const TARGET_TYPE_LABELS: Record<TargetType, string> = { entry: "エントリ", user: "ユーザー" };

export const OPERATION_LABELS: Record<HistorySummary["operation"], string> = {
  create: "作成",
  update: "更新",
  delete: "削除",
  restore: "復元",
  publish: "公開",
  unpublish: "非公開",
  "change-owner": "担当者変更",
  migrate: "移行",
  "change-role": "ロール変更",
  "change-active": "有効/無効の切り替え",
  "change-password": "パスワード変更",
};
