import { Message } from "../ui/message.tsx";
import { useCurrentUser } from "../ui/use-current-user.ts";
import { UserForm } from "../ui/user-form.tsx";
import { readForm } from "../web/form.ts";
import { load, redirectWithMessage, submit } from "../web/respond.ts";
import { readUserInput, submittedUser } from "../web/user-form.ts";
import type { Route } from "./+types/user-edit";

export const meta: Route.MetaFunction = ({ params }) => [
  { title: `ユーザー ${params.username} | JSON 管理 CMS` },
];

export async function loader({ request, url, params }: Route.LoaderArgs) {
  return { user: await load({ request, url }, (cms, token) => cms.users.get(token, params.username)) };
}

export async function action({ request, url, params }: Route.ActionArgs) {
  const input = readUserInput(await readForm(request));
  return submit({ request, url }, submittedUser(input), async (cms, token) => {
    const user = await cms.users.update(token, params.username, input);
    return redirectWithMessage("/users", `ユーザー「${user.username}」を保存しました`);
  });
}

export default function UserEdit({ loaderData: { user }, actionData }: Route.ComponentProps) {
  const isSelf = useCurrentUser().username === user.username;
  return (
    <>
      <h1>ユーザー「{user.username}」の編集</h1>
      <Message errors={actionData?.errors} />
      <UserForm
        values={{ ...user, ...actionData?.values, username: user.username }}
        wasActive={user.active}
        isSelf={isSelf}
        errors={actionData?.errors}
      />
    </>
  );
}
