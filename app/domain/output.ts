import type { Entry } from "./entry.ts";
import { minifiedJson, prettyJson } from "./json-text.ts";

type PublishedContent = Pick<
  Entry,
  "slug" | "version" | "updatedAt" | "body" | "outputFormat" | "outputEnvelope"
>;

/** 公開エンドポイントの応答本文を組み立てる（仕様 4.2）。 */
export function renderOutput(entry: PublishedContent): string {
  const text = entry.outputEnvelope
    ? `{"slug":${JSON.stringify(entry.slug)},"version":${entry.version},"updatedAt":${JSON.stringify(entry.updatedAt)},"data":${entry.body}}`
    : entry.body;
  return entry.outputFormat === "pretty" ? prettyJson(text) : minifiedJson(text);
}
