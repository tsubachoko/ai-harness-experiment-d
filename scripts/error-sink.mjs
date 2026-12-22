/**
 * Sentry SDK の envelope を受け取り、イベントを JSON Lines に追記するローカルの収集サーバー。
 * 使い方: node scripts/error-sink.mjs <port（0 で自動）> <出力ファイル>
 */
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";

const [port = "9999", outputFile = "errors.jsonl"] = process.argv.slice(2);
const DECODERS = { gzip: gunzipSync, deflate: inflateSync, br: brotliDecompressSync };

/** envelope は「ヘッダー行、(item ヘッダー行、payload)…」。length があれば payload はその長さ、なければ行末まで。 */
function parseEnvelope(buffer) {
  let offset = 0;
  const readLine = () => {
    const newline = buffer.indexOf(10, offset);
    const end = newline === -1 ? buffer.length : newline;
    const line = buffer.subarray(offset, end);
    offset = end + 1;
    return line;
  };
  const header = JSON.parse(readLine().toString());
  const items = [];
  while (offset < buffer.length) {
    const line = readLine().toString();
    if (line.trim() === "") continue;
    const itemHeader = JSON.parse(line);
    let payload;
    if (itemHeader.length === undefined) payload = readLine();
    else {
      payload = buffer.subarray(offset, offset + itemHeader.length);
      offset += itemHeader.length + 1;
    }
    items.push({ type: itemHeader.type, payload: payload.toString() });
  }
  return { header, items };
}

function toRecord(event, project) {
  const exception = event.exception?.values?.at(-1);
  return {
    event_id: event.event_id,
    received_at: new Date().toISOString(),
    timestamp: event.timestamp,
    source: project === "1" ? "browser" : "server",
    level: event.level ?? "error",
    error_type: exception?.type ?? "message",
    message: exception?.value ?? event.message ?? event.logentry?.message ?? "",
    run_id: event.tags?.run_id,
    test_step: event.tags?.test_step,
    trace_id: event.contexts?.trace?.trace_id,
    url: event.request?.url,
    stack: exception?.stacktrace?.frames?.slice(-5),
  };
}

const server = createServer((request, response) => {
  response.setHeader("Access-Control-Allow-Origin", request.headers.origin ?? "*");
  response.setHeader(
    "Access-Control-Allow-Headers",
    request.headers["access-control-request-headers"] ?? "*",
  );
  response.setHeader("Access-Control-Allow-Private-Network", "true");
  if (request.method === "OPTIONS") return response.writeHead(204).end();

  const project = /^\/api\/(\d+)\/envelope\/?/.exec(request.url ?? "")?.[1];
  if (request.method !== "POST" || !project) return response.writeHead(404).end();

  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    try {
      const body = Buffer.concat(chunks);
      const decode = DECODERS[request.headers["content-encoding"]];
      const { header, items } = parseEnvelope(decode ? decode(body) : body);
      for (const { type, payload } of items) {
        if (type === "event") {
          appendFileSync(outputFile, `${JSON.stringify(toRecord(JSON.parse(payload), project))}\n`);
        }
      }
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ id: header.event_id }));
    } catch (error) {
      console.error("envelope を解釈できない:", error);
      response.writeHead(400).end();
    }
  });
});

server.listen(Number(port), () => console.log(`listening ${server.address().port}`));
