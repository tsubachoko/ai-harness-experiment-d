/**
 * errors.jsonl を集計して表示する。イベントが 1 件でもあれば終了コード 1。
 * 使い方: node scripts/error-report.mjs <ファイル> [run_id]
 */
import { existsSync, readFileSync } from "node:fs";

const [file = "errors.jsonl", runId] = process.argv.slice(2);
const events = existsSync(file)
  ? readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((event) => !runId || event.run_id === runId)
  : [];

const groups = Map.groupBy(events, (e) =>
  JSON.stringify([e.run_id, e.source, e.level, e.error_type, e.message]),
);
console.log(`実行時エラー: ${events.length} 件（${groups.size} 種類）`);
for (const group of groups.values()) {
  const [first] = group;
  console.log(
    `- [${first.source}/${first.level}] ${first.error_type}: ${first.message}（${group.length} 件）`,
  );
  for (const event of group.slice(0, 5)) {
    const when = new Date(event.timestamp * 1000).toISOString();
    console.log(
      `    ${when} run=${event.run_id} step=${event.test_step} trace=${event.trace_id} ${event.url ?? ""}`,
    );
  }
}
process.exitCode = events.length > 0 ? 1 : 0;
