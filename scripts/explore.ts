/**
 * L7: ロールごとに独立したアプリを起動し、Bombadil で並列に探索する。
 * 探索の時間は環境変数 EXPLORE_TIME（既定 1m）で変えられる。
 *
 * 通常の Chrome では、ログインの後にマウス入力がページに届かなくなり、探索が空回りする（improvements/004）。
 * そのため chrome-headless-shell を使う（select があると画像の取得で止まるため、画像は残さない）。
 * また、届いたクリックが少なければ違反がなくても失敗にする。
 */
import { execFile } from "node:child_process";
import { globSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { ROLES, type Role } from "../app/domain/authorization.ts";
import { createDataDir, removeDataDir, startApp } from "../e2e/support/app.ts";
import { findInvariantViolations } from "../e2e/support/invariants.ts";
import { seedData } from "../e2e/support/seed.ts";

const run = promisify(execFile);
const OPTIONS = { maxBuffer: 1 << 28 };
const TIME_LIMIT = process.env.EXPLORE_TIME ?? "1m";
const MIN_RECEIVED_RATIO = 0.5;
const OUTPUT_DIR = "bombadil/runs";

async function sessionCookie(url: string, role: Role): Promise<string> {
  const body = new URLSearchParams({ username: role, password: `${role}1234` });
  const response = await fetch(`${url}/login`, { method: "POST", body, redirect: "manual" });
  const cookie = response.headers.getSetCookie().find((c) => c.startsWith("cms_session="));
  if (!cookie) throw new Error(`${role} でログインできない（${response.status}）`);
  return cookie.split(";")[0] ?? "";
}

/** Playwright が用意する chrome-headless-shell を探す（npx playwright install chromium でも入る） */
function findHeadlessShell(): string | undefined {
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${homedir()}/.cache/ms-playwright`;
  return globSync(`${root}/chromium_headless_shell-*/*/chrome-headless-shell`).sort().at(-1);
}
const HEADLESS_SHELL = findHeadlessShell();

type Summary = {
  states: number;
  clicks: number;
  received: number;
  screens: Set<string>;
  /** 変更する操作と、その回数 */
  changes: Record<string, number>;
};
const CHANGES = [
  "entry-save",
  "entry-publish",
  "entry-unpublish",
  "entry-delete",
  "history-restore",
  "user-save",
];

/** 探索が仕事をしたかを見るため、記録から状態の数、クリックが届いた数、訪れた画面、変更の操作を数える */
async function summarize(file: string): Promise<Summary> {
  const { stdout } = await run("npx", ["bombadil", "trace", file, "--json"], OPTIONS);
  const states = stdout
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => JSON.parse(line).metadata ?? []);
  const clicks = states.filter((state) => state.action?.Click);
  const receivedBy = (state: { snapshots: { name: string; value: string[] }[] }): string[] =>
    state.snapshots.find((s) => s.name === "received")?.value ?? [];
  const received = clicks.filter((state) => receivedBy(state).length > 0);
  const targets = states.flatMap(receivedBy);
  const screens = states.map((state) =>
    new URL(state.state.url).pathname.replace(/[0-9a-f-]{36}|\d+$/, ":id"),
  );
  return {
    states: states.length,
    clicks: clicks.length,
    received: received.length,
    screens: new Set(screens),
    changes: Object.fromEntries(CHANGES.map((id) => [id, targets.filter((t) => t === id).length])),
  };
}

async function explore(role: Role): Promise<boolean> {
  const dataDir = createDataDir();
  await seedData(dataDir, { entries: 4, history: 10 });
  const app = await startApp(dataDir);
  const file = `${OUTPUT_DIR}/${role}.bin`;
  const args = ["bombadil", "browser", "test", "--no-sandbox", "--exit-on-violation"];
  args.push("--time-limit", TIME_LIMIT, "--output-path", file, "--output-path-overwrite");
  args.push("--cookie", await sessionCookie(app.url, role));
  args.push(
    "--header",
    `X-Run-Id=${process.env.RUN_ID ?? "none"}-${role}`,
    "--header",
    "X-Test-Step=explore",
  );
  args.push(
    ...(HEADLESS_SHELL ? ["--chrome-variant", "headless-shell", "--no-screenshots"] : ["--headless"]),
  );
  const env = { ...process.env, CHROME: HEADLESS_SHELL ?? process.env.CHROME_PATH };
  let failure = "";
  try {
    await run("npx", [...args, app.url, "bombadil/spec.ts"], { ...OPTIONS, env });
  } catch (error) {
    const { stdout = "", stderr = "" } = error as { stdout?: string; stderr?: string };
    failure = `${stdout}${stderr}`.slice(-6000) || String(error);
  }
  await app.stop();
  const violations = findInvariantViolations(dataDir);
  if (violations.length > 0) failure += `\n保存されたデータの不変条件の違反:\n${violations.join("\n")}`;
  removeDataDir(dataDir);
  if (app.stderr()) failure += `\nサーバーのエラー:\n${app.stderr()}`;
  const { states, clicks, received, screens, changes } = await summarize(file);
  if (received < clicks * MIN_RECEIVED_RATIO) failure += "\nクリックがページに届かず、探索が成立していない";
  console.log(
    `[${role}] ${failure ? "失敗" : "違反なし"}: ${states} 状態、` +
      `届いたクリック ${received}/${clicks}、画面: ${[...screens].sort().join(" ")}、` +
      `変更: ${Object.entries(changes)
        .map(([id, count]) => `${id} ${count}`)
        .join("、")}`,
  );
  if (failure) console.error(failure);
  return failure === "";
}

mkdirSync(OUTPUT_DIR, { recursive: true });
const results = await Promise.all(ROLES.map(explore));
process.exitCode = results.every(Boolean) ? 0 : 1;
