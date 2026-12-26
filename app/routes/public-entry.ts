import { getCms } from "../services/cms.ts";
import { matchesEtag } from "../web/conditional.ts";
import type { Route } from "./+types/public-entry";

const respond = (body: string, status: number, headers?: Record<string, string>) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

export async function loader({ params, request }: Route.LoaderArgs) {
  const output = (await getCms()).entries.publicOutput(params.slug);
  if (output === null) return respond('{"error":"Not Found"}', 404);
  const { body, etag } = output;
  return matchesEtag(request.headers.get("If-None-Match"), etag)
    ? new Response(null, { status: 304, headers: { ETag: etag } })
    : respond(body, 200, { ETag: etag });
}

export const action = () => respond('{"error":"Method Not Allowed"}', 405);
