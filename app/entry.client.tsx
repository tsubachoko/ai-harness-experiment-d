import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { isRouteErrorResponse } from "react-router";
import { HydratedRouter } from "react-router/dom";

async function startMonitoring() {
  const config = document.querySelector<HTMLMetaElement>('meta[name="monitoring"]')?.content;
  if (!config) return undefined;
  const { startBrowserMonitoring } = await import("./monitoring/browser.ts");
  return startBrowserMonitoring(JSON.parse(config));
}

const report = await startMonitoring();

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter
        onError={(error) => {
          // 404 や 403 は画面で理由を示す想定内の結果なので、エラーとして扱わない
          if (isRouteErrorResponse(error) && error.status < 500) return;
          console.error(error);
          report?.(error);
        }}
      />
    </StrictMode>,
  );
});
