import { Form, NavLink, Outlet, useNavigation } from "react-router";
import { can } from "../domain/authorization.ts";
import { AppError } from "../domain/errors.ts";
import { load } from "../web/respond.ts";
import type { Route } from "./+types/app-layout";

export async function loader({ request, url }: Route.LoaderArgs) {
  return load({ request, url }, (cms, token) => {
    const user = cms.auth.currentUser(token);
    if (!user) throw new AppError("unauthenticated", "ログインが必要です");
    return { username: user.username, role: user.role };
  });
}

export default function AppLayout({ loaderData: { username, role } }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  return (
    <>
      <a className="skip-link" href="#content">
        本文へ移動
      </a>
      <header>
        <span className="brand">JSON 管理 CMS</span>
        <nav aria-label="メイン">
          <NavLink to="/entries" data-testid="nav-entries">
            エントリ
          </NavLink>
          <NavLink to="/history" data-testid="nav-history">
            変更履歴
          </NavLink>
          {can(role, "user.view") && (
            <NavLink to="/users" data-testid="nav-users">
              ユーザー
            </NavLink>
          )}
        </nav>
        <span className="account">
          {username}（{role}）
        </span>
        <Form method="post" action="/logout">
          <button type="submit" data-testid="logout">
            ログアウト
          </button>
        </Form>
      </header>
      <div className={busy ? "progress busy" : "progress"} role="status">
        {busy && <span className="visually-hidden">読み込み中</span>}
      </div>
      <main id="content" aria-busy={busy}>
        <Outlet />
      </main>
    </>
  );
}
