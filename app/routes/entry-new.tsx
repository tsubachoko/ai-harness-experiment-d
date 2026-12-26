import { entryTitle, NEW_ENTRY } from "../domain/entry.ts";
import { EntryForm } from "../ui/entry-form.tsx";
import { Message } from "../ui/message.tsx";
import { readEntryInput, submittedEntry } from "../web/entry-form.ts";
import { readForm } from "../web/form.ts";
import { load, redirectWithMessage, submit } from "../web/respond.ts";
import type { Route } from "./+types/entry-new";

export const meta: Route.MetaFunction = () => [{ title: "エントリの新規作成 | JSON 管理 CMS" }];

export async function loader({ request, url }: Route.LoaderArgs) {
  return load({ request, url }, (cms, token) => cms.auth.assertCan(token, "entry.create"));
}

export async function action({ request, url }: Route.ActionArgs) {
  const input = readEntryInput(await readForm(request));
  return submit({ request, url }, submittedEntry(input), (cms, token) => {
    const entry = cms.entries.create(token, input);
    return redirectWithMessage(`/entries/${entry.id}`, `${entryTitle(entry)}を作成しました`);
  });
}

export default function EntryNew({ actionData }: Route.ComponentProps) {
  return (
    <>
      <h1>エントリの新規作成</h1>
      <Message errors={actionData?.errors} />
      <EntryForm values={{ ...NEW_ENTRY, ...actionData?.values }} errors={actionData?.errors} />
    </>
  );
}
