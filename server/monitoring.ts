/** ERROR_SINK_URL があるときだけ読み込む、サーバー側のエラー収集。外部には送らない。 */
import * as Sentry from "@sentry/node";
import type { RequestHandler } from "express";
import { toDsn } from "../app/monitoring/config.ts";

export function startServerMonitoring(sinkUrl: string): RequestHandler {
  Sentry.init({ dsn: toDsn(sinkUrl, 2), tracesSampleRate: 1.0 });
  // 要求ごとのスコープの分離と、ブラウザ側からの trace_id の引き継ぎは SDK が行う
  return (request, _response, next) => {
    const scope = Sentry.getIsolationScope();
    scope.setTag("run_id", request.get("X-Run-Id") ?? "none");
    scope.setTag("test_step", decodeURIComponent(request.get("X-Test-Step") ?? "none"));
    next();
  };
}
