/**
 * エラー収集サーバーを動かしながらコマンドを実行する。
 * コマンドが失敗するか、エラーイベントが 1 件でもあれば非 0 で終了する。
 */
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const runId = `run-${Date.now().toString(36)}`;
const outputFile = `.tmp/errors/${runId}.jsonl`;
mkdirSync(".tmp/errors", { recursive: true });

const exitCode = async (child: ChildProcess) => (await once(child, "exit"))[0] as number | null;

const sink = spawn("node", ["scripts/error-sink.mjs", "0", outputFile], {
  stdio: ["ignore", "pipe", "inherit"],
});
const [line] = await once(sink.stdout, "data");
const port = /listening (\d+)/.exec(String(line))?.[1];

const [command = "", ...args] = process.argv.slice(2);
const env = { ...process.env, ERROR_SINK_URL: `http://localhost:${port}`, RUN_ID: runId };
const commandCode = await exitCode(spawn(command, args, { stdio: "inherit", env }));

await sleep(500); // 送信中のイベントを待つ
sink.kill();
const reportCode = await exitCode(
  spawn("node", ["scripts/error-report.mjs", outputFile], { stdio: "inherit" }),
);
process.exitCode = commandCode || reportCode || 0;
