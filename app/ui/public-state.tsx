import { type Entry, publicStateOf } from "../domain/entry.ts";
import { PUBLIC_STATE_LABELS } from "./labels.ts";

/** 公開状態の表示。3 つの状態を、色だけでなく文言でも区別する。 */
export function PublicStateBadge({ entry }: { entry: Pick<Entry, "version" | "publishedVersion"> }) {
  const state = publicStateOf(entry);
  return (
    <span className={`badge ${state}`} data-testid="entry-public-state" data-state={state}>
      {PUBLIC_STATE_LABELS[state]}
    </span>
  );
}
