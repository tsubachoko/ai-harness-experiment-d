import { useRouteLoaderData } from "react-router";
import type { Role } from "../domain/authorization.ts";

type CurrentUser = { username: string; role: Role };

/** ログイン中のユーザー。表示の出し分けにだけ使う（権限の確認はサーバーの services が行う）。 */
export function useCurrentUser(): CurrentUser {
  const user = useRouteLoaderData<CurrentUser>("routes/app-layout");
  if (!user) throw new Error("ログイン後の画面でだけ使える");
  return user;
}

export const useCurrentRole = () => useCurrentUser().role;
