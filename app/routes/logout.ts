import { redirect } from "react-router";
import { getCms } from "../services/cms.ts";
import { clearSessionHeader, flashHeader, readSessionToken } from "../web/cookies.ts";
import type { Route } from "./+types/logout";

export const loader = () => redirect("/entries");

export async function action({ request }: Route.ActionArgs) {
  (await getCms()).auth.logout(await readSessionToken(request));
  const headers = new Headers();
  headers.append("Set-Cookie", await clearSessionHeader());
  headers.append("Set-Cookie", await flashHeader("ログアウトしました"));
  return redirect("/login", { headers });
}
