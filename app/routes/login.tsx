import { Form, redirect } from "react-router";
import { AppError } from "../domain/errors.ts";
import { getCms } from "../services/cms.ts";
import { TextField } from "../ui/fields.tsx";
import { Message } from "../ui/message.tsx";
import { SubmitButton } from "../ui/submit-button.tsx";
import { readSessionToken, sessionHeader } from "../web/cookies.ts";
import { readForm, textField } from "../web/form.ts";
import { safeNextPath } from "../web/paths.ts";
import { failure, withFlash } from "../web/respond.ts";
import type { Route } from "./+types/login";

export const meta: Route.MetaFunction = () => [{ title: "ログイン | JSON 管理 CMS" }];

const nextPath = (request: Request) => safeNextPath(new URL(request.url).searchParams.get("next"));

export async function loader({ request }: Route.LoaderArgs) {
  const user = (await getCms()).auth.currentUser(await readSessionToken(request));
  if (user) throw redirect(nextPath(request));
  const expired = new URL(request.url).searchParams.get("reason") === "session";
  const message = "ログインが必要です。ログアウトしたか、ユーザーが無効化された可能性があります";
  return withFlash(request, { errors: expired ? [{ message }] : [] });
}

export async function action({ request }: Route.ActionArgs) {
  const form = await readForm(request);
  const username = textField(form, "username");
  try {
    const token = await (await getCms()).auth.login(username, textField(form, "password"));
    return redirect(nextPath(request), { headers: { "Set-Cookie": await sessionHeader(token) } });
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return failure(error, { username }, 401);
  }
}

export default function Login({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <main className="login">
      <h1>JSON 管理 CMS</h1>
      <Message errors={actionData?.errors ?? loaderData.errors} success={loaderData.flash} />
      <Form method="post" className="stack" noValidate>
        <TextField
          label="ユーザー名"
          name="username"
          testId="login-username"
          autoComplete="username"
          defaultValue={actionData?.values.username}
        />
        <TextField
          label="パスワード"
          name="password"
          type="password"
          testId="login-password"
          autoComplete="current-password"
        />
        <div>
          <SubmitButton testId="login-submit">ログイン</SubmitButton>
        </div>
      </Form>
    </main>
  );
}
