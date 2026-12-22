import { StrictMode, startTransition, useEffect } from "react";
import { hydrateRoot } from "react-dom/client";
import { isRouteErrorResponse } from "react-router";
import { HydratedRouter } from "react-router/dom";

const RELOADED_KEY = "reloaded-for-mismatch";
let reloading = false;
/** 画面を離れ始めたか。離れるときに中断された通信の失敗は、利用者に影響しないので記録しない */
let leaving = false;
window.addEventListener("beforeunload", () => {
  leaving = true;
});
window.addEventListener("pageshow", () => {
  leaving = false;
});

function reload() {
  reloading = true;
  window.location.reload();
}

/**
 * 読み込みの直後に「戻る」と、画面はサーバーが描画したまま URL だけが変わることがある。
 * そのまま動かし始めると必要なデータがなくエラー画面になるので、いまの URL を読み込み直す。
 * 同じ URL を繰り返し読み込み直すことはしない。
 */
function reloadIfUrlChanged() {
  const { pathname, href } = window.location;
  const mismatch = document.documentElement.dataset.path !== pathname;
  if (mismatch && sessionStorage.getItem(RELOADED_KEY) !== href) {
    sessionStorage.setItem(RELOADED_KEY, href);
    reload();
  } else sessionStorage.removeItem(RELOADED_KEY);
}

async function startMonitoring() {
  const config = document.querySelector<HTMLMetaElement>('meta[name="monitoring"]')?.content;
  if (!config) return undefined;
  const { startBrowserMonitoring } = await import("./monitoring/browser.ts");
  return startBrowserMonitoring(JSON.parse(config));
}

/** 動き始めた後の「戻る」は React Router が処理するので、監視をやめる。 */
function StopWatching() {
  useEffect(() => window.removeEventListener("popstate", reload), []);
  return null;
}

window.addEventListener("popstate", reload);
const report = await startMonitoring();
reloadIfUrlChanged();

function handleError(error: unknown) {
  // 404 や 403 は画面で理由を示す想定内の結果なので、エラーとして扱わない
  if (leaving || (isRouteErrorResponse(error) && error.status < 500)) return;
  console.error(error);
  report?.(error);
}

if (!reloading) {
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <HydratedRouter onError={handleError} />
        <StopWatching />
      </StrictMode>,
    );
  });
}
