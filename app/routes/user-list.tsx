import { Link } from "react-router";
import { Message } from "../ui/message.tsx";
import { Time } from "../ui/time.tsx";
import { load, withFlash } from "../web/respond.ts";
import type { Route } from "./+types/user-list";

export const meta: Route.MetaFunction = () => [{ title: "ユーザー管理 | JSON 管理 CMS" }];

export async function loader({ request, url }: Route.LoaderArgs) {
  const users = await load({ request, url }, (cms, token) => cms.users.list(token));
  return withFlash(request, { users });
}

export default function UserList({ loaderData: { users, flash } }: Route.ComponentProps) {
  return (
    <>
      <div className="title-row">
        <h1>ユーザー管理</h1>
        <Link to="/users/new" className="button primary" data-testid="user-new">
          新規作成
        </Link>
      </div>
      <Message success={flash} />
      <div data-testid="user-list" className="table-frame">
        <table className="clickable-rows">
          <thead>
            <tr>
              <th scope="col">ユーザー名</th>
              <th scope="col">ロール</th>
              <th scope="col">状態</th>
              <th scope="col">作成日時</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.username} data-testid="user-row" data-username={user.username}>
                <td>
                  <Link to={`/users/${user.username}`}>{user.username}</Link>
                </td>
                <td>{user.role}</td>
                <td>
                  <span className={user.active ? "badge on" : "badge"}>{user.active ? "有効" : "無効"}</span>
                </td>
                <td>
                  <Time value={user.createdAt} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
