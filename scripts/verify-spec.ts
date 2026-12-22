/**
 * L4: Quint モデルの型検査・テスト・ランダムシミュレーション。
 * シミュレーションはモデルごとに SAMPLES 件を保ったままシャードに分け、CPU 数まで並列に実行する。
 */
import { execFile } from "node:child_process";
import { availableParallelism } from "node:os";
import { promisify } from "node:util";

const run = promisify(execFile);
const SAMPLES = 1000;
const MODELS = [
  { name: "entries", shards: 8 },
  { name: "users", shards: 3 },
  { name: "sessions", shards: 1 },
];

async function quint(...args: string[]) {
  try {
    const { stdout } = await run("npx", ["quint", ...args], { maxBuffer: 1 << 26 });
    return stdout;
  } catch (error) {
    const { stdout = "", stderr = "" } = error as { stdout?: string; stderr?: string };
    throw new Error(`quint ${args.join(" ")}\n${stdout}${stderr}`);
  }
}

type Job = { label: string; execute: () => Promise<string> };

const jobs: Job[] = MODELS.flatMap(({ name, shards }) => {
  const file = `spec/${name}.qnt`;
  const samples = Math.ceil(SAMPLES / shards);
  const simulations = Array.from({ length: shards }, (_, shard) => ({
    label: `${name} run ${shard + 1}/${shards} (${samples} samples)`,
    execute: async () => {
      const options = ["--backend=typescript", "--invariant=inv", "--max-steps=30"];
      const output = await quint("run", file, ...options, `--max-samples=${samples}`);
      const ok = output.match(/\[ok\].*/)?.[0];
      if (!ok) throw new Error(output);
      return ok;
    },
  }));
  const test = {
    label: `${name} typecheck + test`,
    execute: async () => {
      await quint("typecheck", file);
      const output = await quint("test", file, "--backend=typescript");
      const passed = output.match(/\d+ passing/)?.[0];
      if (!passed) throw new Error(`実行されたテストがない\n${output}`);
      return passed;
    },
  };
  return [...simulations, test];
});

async function worker() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    try {
      console.log(`${job.label}: ${await job.execute()}`);
    } catch (error) {
      console.error(`${job.label}: 失敗\n${error}`);
      process.exitCode = 1;
    }
  }
}
await Promise.all(Array.from({ length: availableParallelism() }, worker));
