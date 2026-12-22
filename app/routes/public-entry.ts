import { getCms } from "../services/cms.ts";
import type { Route } from "./+types/public-entry";

const respond = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "application/json" },
  });

export async function loader({ params }: Route.LoaderArgs) {
  const output = (await getCms()).entries.publicOutput(params.slug);
  return output === null ? respond('{"error":"Not Found"}', 404) : respond(output, 200);
}

export const action = () => respond('{"error":"Method Not Allowed"}', 405);
