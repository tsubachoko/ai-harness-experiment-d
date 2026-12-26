import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, expect, it } from "vitest";

const run = promisify(execFile);
const dir = mkdtempSync(join(tmpdir(), "sink-"));
const file = join(dir, "errors.jsonl");
const sink = spawn("node", ["scripts/error-sink.mjs", "0", file]);
let url = "";

beforeAll(async () => {
  const [line] = await once(sink.stdout, "data");
  url = `http://localhost:${String(line).trim().split(" ")[1]}`;
});
afterAll(() => {
  sink.kill();
  rmSync(dir, { recursive: true });
});

const report = () =>
  run("node", ["scripts/error-report.mjs", file]).then(
    ({ stdout }) => ({ code: 0, stdout }),
    ({ code, stdout }) => ({ code, stdout }),
  );

function envelope(message: string): Buffer {
  const event = JSON.stringify({
    event_id: "1",
    timestamp: 1,
    exception: { values: [{ type: "TypeError", value: message }] },
    tags: { run_id: "r1", test_step: "ステップ" },
  });
  const lines = [
    { event_id: "1" },
    { type: "session" },
    {},
    { type: "event", length: Buffer.byteLength(event) },
  ];
  return Buffer.from(`${lines.map((line) => JSON.stringify(line)).join("\n")}\n${event}\n`);
}

it("圧縮形式によらずイベントを記録し、集計は 1 件でもあれば失敗する", async () => {
  expect((await report()).code).toBe(0);
  const bodies: [string, Buffer][] = [
    ["identity", envelope("なし")],
    ["gzip", gzipSync(envelope("gzip"))],
    ["deflate", deflateSync(envelope("deflate"))],
    ["br", brotliCompressSync(envelope("br"))],
  ];
  for (const [encoding, body] of bodies) {
    const headers = { "Content-Encoding": encoding };
    const init = { method: "POST", headers, body: new Uint8Array(body) };
    const response = await fetch(`${url}/api/1/envelope/?sentry_key=k`, init);
    expect(await response.json()).toEqual({ id: "1" });
  }
  const { code, stdout } = await report();
  expect(code).toBe(1);
  expect(stdout).toContain("4 件（4 種類）");
  expect(stdout).toContain("[browser/error] TypeError: gzip");
  expect(stdout).toContain("step=ステップ");
});
