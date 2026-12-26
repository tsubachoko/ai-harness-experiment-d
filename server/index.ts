/** 本番用のサーバー。`npm run build` の成果物を配信する。 */
process.env.NODE_ENV ??= "production";

import { existsSync } from "node:fs";
import type { Server } from "node:http";
import { join } from "node:path";
import type { RequestHandler } from "express";
import type { ServerBuild } from "react-router";
import { MAX_REQUEST_BYTES, PORT } from "./config.ts";

const BUILD_DIR = join(import.meta.dirname, "../build");
const SERVER_BUILD = join(BUILD_DIR, "server/index.js");

// 想定外の例外が漏れても、記録してサービスを続ける。書き込みはトランザクション単位なので途中の状態は残らない
process.on("uncaughtException", (error) => console.error("uncaughtException", error));
process.on("unhandledRejection", (reason) => console.error("unhandledRejection", reason));

const securityHeaders: RequestHandler = (request, response, next) => {
  response.set({
    // 公開エンドポイントは、保存してよいが毎回 ETag で確かめさせる。管理画面は保存させない
    "Cache-Control": request.path.startsWith("/api/public/") ? "no-cache" : "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
  });
  next();
};

/**
 * action が本文を読まずに応答したとき、残りを読み捨てる。
 * 読み残しがあると、同じ接続を使う次の要求がいつまでも処理されない。
 */
const discardUnreadBody: RequestHandler = (request, response, next) => {
  response.on("finish", () => {
    // 本文を Web Stream へ写す変換器は、読み手がいないと受信を止め続けるので、先に外す
    request.removeAllListeners("data");
    request.resume();
  });
  next();
};

const limitRequestSize: RequestHandler = (request, response, next) => {
  if (request.get("Transfer-Encoding")) {
    response.status(411).type("text").send("Content-Length を指定してください");
  } else if (Number(request.get("Content-Length") ?? 0) > MAX_REQUEST_BYTES) {
    response.status(413).type("text").send("送信された内容が大きすぎます");
  } else next();
};

async function start(): Promise<Server> {
  if (!existsSync(SERVER_BUILD)) throw new Error("ビルドがありません。先に npm run build を実行してください");
  const sinkUrl = process.env.ERROR_SINK_URL;
  const monitoring = sinkUrl && (await import("./monitoring.ts")).startServerMonitoring(sinkUrl);

  const { default: express } = await import("express");
  const { createRequestHandler } = await import("@react-router/express");
  // 読み込みの中でデータの初期化まで済む（app/entry.server.tsx）
  const build: ServerBuild = await import(SERVER_BUILD);

  const app = express();
  app.disable("x-powered-by");
  if (monitoring) app.use(monitoring);
  app.use("/assets", express.static(join(BUILD_DIR, "client/assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(join(BUILD_DIR, "client"), { maxAge: "1h", index: false }));
  app.use(securityHeaders, discardUnreadBody, limitRequestSize, createRequestHandler({ build }));

  return new Promise((resolve, reject) => {
    const server = app.listen(PORT, (error) => (error ? reject(error) : resolve(server)));
  });
}

try {
  const server = await start();
  const address = server.address();
  // PORT=0 のときは、空いているポートが割り当てられる
  const port = typeof address === "object" ? address?.port : PORT;
  console.log(`http://localhost:${port} で待ち受けています`);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      server.close(() => process.exit(0));
      server.closeAllConnections();
    });
  }
} catch (error) {
  console.error("起動に失敗しました:", error);
  process.exit(1);
}
