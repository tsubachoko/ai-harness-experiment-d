import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** `npm start` と同じコマンドを直接実行する（npm を挟むと、プロセスを確実に kill できない） */
const [command = "", ...args] = JSON.parse(readFileSync("package.json", "utf8")).scripts.start.split(" ");

export type RunningApp = {
  url: string;
  dataDir: string;
  /** これまでの標準エラー出力 */
  stderr: () => string;
  stop: (signal?: NodeJS.Signals) => Promise<void>;
};

export const createDataDir = () => mkdtempSync(join(tmpdir(), "cms-e2e-"));
export const removeDataDir = (dir: string) => rmSync(dir, { recursive: true, force: true });

export async function startApp(dataDir: string): Promise<RunningApp> {
  const child = spawn(command, args, { env: { ...process.env, PORT: "0", DATA_DIR: dataDir } });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const url = await new Promise<string>((resolve, reject) => {
    child.stdout.on("data", (chunk) => {
      const port = /http:\/\/localhost:(\d+)/.exec(String(chunk))?.[1];
      if (port) resolve(`http://localhost:${port}`);
    });
    child.on("exit", (code) => reject(new Error(`起動に失敗した（${code}）\n${stderr}`)));
  });
  return {
    url,
    dataDir,
    stderr: () => stderr,
    async stop(signal = "SIGTERM") {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, "exit");
      child.kill(signal);
      await exited;
    },
  };
}
