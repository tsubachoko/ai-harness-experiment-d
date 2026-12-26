import type { EntryAttributes } from "./entry.ts";
import { minifiedJson, prettyJson } from "./json-text.ts";

/** 公開版の内容と、現在の slug・出力設定 */
export type PublishedContent = Pick<EntryAttributes, "slug" | "body" | "outputFormat" | "outputEnvelope"> & {
  /** 公開版の version と、その内容が保存された日時 */
  version: number;
  updatedAt: string;
};

/** 公開エンドポイントの応答本文を組み立てる（仕様 4.2）。 */
export function renderOutput(entry: PublishedContent): string {
  const text = entry.outputEnvelope
    ? `{"slug":${JSON.stringify(entry.slug)},"version":${entry.version},"updatedAt":${JSON.stringify(entry.updatedAt)},"data":${entry.body}}`
    : entry.body;
  return entry.outputFormat === "pretty" ? prettyJson(text) : minifiedJson(text);
}
