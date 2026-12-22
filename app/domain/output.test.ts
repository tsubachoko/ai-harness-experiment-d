import { describe, expect, it } from "vitest";
import { renderOutput } from "./output.ts";

const base = { slug: "a-b", version: 3, updatedAt: "2026-01-02T03:04:05.678Z", body: '{ "x": [1, 2] }' };
const envelope = { slug: base.slug, version: 3, updatedAt: base.updatedAt, data: { x: [1, 2] } };

describe("公開エンドポイントの出力（4.2）", () => {
  it.each([
    ["pretty", false, JSON.stringify({ x: [1, 2] }, null, 2)],
    ["minified", false, '{"x":[1,2]}'],
    ["pretty", true, JSON.stringify(envelope, null, 2)],
    ["minified", true, JSON.stringify(envelope)],
  ] as const)("%s / envelope=%s", (outputFormat, outputEnvelope, expected) => {
    expect(renderOutput({ ...base, outputFormat, outputEnvelope })).toBe(expected);
  });

  it.each(["null", "0", '"文字列"', "false"])("プリミティブ %s", (body) => {
    expect(renderOutput({ ...base, body, outputFormat: "pretty", outputEnvelope: false })).toBe(body);
    const wrapped = renderOutput({ ...base, body, outputFormat: "minified", outputEnvelope: true });
    expect(JSON.parse(wrapped).data).toEqual(JSON.parse(body));
  });
});
