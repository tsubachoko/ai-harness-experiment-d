/** サーバーで起きた想定外のエラーを記録する。SDK の初期化は server/monitoring.ts が行う。 */
export async function reportServerError(error: unknown): Promise<void> {
  console.error(error);
  if (!process.env.ERROR_SINK_URL) return;
  const Sentry = await import("@sentry/node");
  Sentry.captureException(error);
}
