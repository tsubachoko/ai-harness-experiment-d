/** L4: Quint モデルの型検査・テスト・ランダムシミュレーション。モデルごとに並列に実行する。 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const SAMPLES = 1000;
const MODELS = ["entries", "users", "sessions"];

async function quint(...args: string[]) {
  try {
    const { stdout } = await run("npx", ["quint", ...args], { maxBuffer: 1 << 26 });
    return stdout;
  } catch (error) {
    const { stdout = "", stderr = "" } = error as { stdout?: string; stderr?: string };
    throw new Error(`quint ${args.join(" ")}\n${stdout}${stderr}`);
  }
}

/** 出力から成功を示す部分を取り出す。なければ、何も実行されなかったとみなして失敗にする。 */
function expectOutput(output: string, pattern: RegExp): string {
  const found = output.match(pattern)?.[0];
  if (!found) throw new Error(`成功の記録がない\n${output}`);
  return found;
}

async function verify(model: string): Promise<void> {
  const file = `spec/${model}.qnt`;
  try {
    await quint("typecheck", file);
    const tests = expectOutput(await quint("test", file, "--backend=typescript"), /\d+ passing/);
    const options = ["--backend=typescript", "--invariant=inv", "--max-steps=30"];
    const simulation = await quint("run", file, ...options, `--max-samples=${SAMPLES}`);
    console.log(`${model}: ${tests}、${SAMPLES} サンプル ${expectOutput(simulation, /\[ok\].*/)}`);
  } catch (error) {
    console.error(`${model}: 失敗\n${error}`);
    process.exitCode = 1;
  }
}
await Promise.all(MODELS.map(verify));
