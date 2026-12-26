import * as Sentry from "@sentry/react";
import type { MonitoringConfig } from "./config.ts";

export function startBrowserMonitoring({ dsn, runId, testStep }: MonitoringConfig): (error: unknown) => void {
  Sentry.init({
    dsn,
    tracesSampleRate: 1.0,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.captureConsoleIntegration({ levels: ["error"] }),
    ],
    tracePropagationTargets: [window.location.origin],
  });
  Sentry.setTag("run_id", runId);
  Sentry.setTag("test_step", decodeURIComponent(testStep));
  return (error) => {
    Sentry.captureException(error);
  };
}
