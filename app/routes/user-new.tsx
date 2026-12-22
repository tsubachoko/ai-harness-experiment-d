import { Message } from "../ui/message.tsx";
import { UserForm } from "../ui/user-form.tsx";
import { readForm } from "../web/form.ts";
import { load, redirectWithMessage, submit } from "../web/respond.ts";
import { readUserInput, submittedUser } from "../web/user-form.ts";
import type { Route } from "./+types/user-new";

export const meta: Route.MetaFunction = () => [{ title: "ユーザーの新規作成 | JSON 管理 CMS" }];

export async function loader({ request, url }: Route.LoaderArgs) {
  return load({ request, url }, (cms, token) => cms.auth.assertCan(token, "user.create"));
}

export async function action({ request, url }: Route.ActionArgs) {
  const input = readUserInput(await readForm(request));
  return submit({ request, url }, submittedUser(input), async (cms, token) => {
    const user = await cms.users.create(token, input);
    return redirectWithMessage("/users", `ユーザー「${user.username}」を作成しました`);
  });
}

export default function UserNew({ actionData }: Route.ComponentProps) {
  return (
    <>
      <h1>ユーザーの新規作成</h1>
      <Message errors={actionData?.errors} />
      <UserForm
        values={{ role: "viewer", active: true, ...actionData?.values }}
        errors={actionData?.errors}
      />
    </>
  );
}
