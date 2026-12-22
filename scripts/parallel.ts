/** 引数の npm スクリプトを同時に実行し、出力をまとめて表示する。1 つでも失敗すれば非 0 で終了する。 */
import { spawn } from "node:child_process";

const results = await Promise.all(
  process.argv.slice(2).map(
    (script) =>
      new Promise<boolean>((resolve) => {
        const started = Date.now();
        const child = spawn("npm", ["run", "--silent", script]);
        const output: Buffer[] = [];
        child.stdout.on("data", (chunk) => output.push(chunk));
        child.stderr.on("data", (chunk) => output.push(chunk));
        child.on("close", (code) => {
          const seconds = ((Date.now() - started) / 1000).toFixed(1);
          console.log(`\n=== ${script}: ${code === 0 ? "成功" : "失敗"}（${seconds} 秒）`);
          process.stdout.write(Buffer.concat(output));
          resolve(code === 0);
        });
      }),
  ),
);
process.exitCode = results.every(Boolean) ? 0 : 1;
