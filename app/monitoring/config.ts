/** エラー収集の設定。環境変数 ERROR_SINK_URL があるとき（検証中）だけ有効になる。 */
export type MonitoringConfig = { dsn: string; runId: string; testStep: string };

/** 収集サーバーの URL から Sentry SDK の DSN を作る。プロジェクト番号は 1 がブラウザ、2 がサーバー。 */
export function toDsn(sinkUrl: string, project: 1 | 2): string {
  const url = new URL(sinkUrl);
  url.username = "k";
  url.pathname = `/${project}`;
  return url.toString();
}

export function readMonitoringConfig(request: Request): MonitoringConfig | null {
  const sinkUrl = process.env.ERROR_SINK_URL;
  if (!sinkUrl) return null;
  return {
    dsn: toDsn(sinkUrl, 1),
    runId: request.headers.get("X-Run-Id") ?? "none",
    testStep: request.headers.get("X-Test-Step") ?? "none",
  };
}
