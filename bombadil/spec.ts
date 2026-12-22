/**
 * 探索テストの性質と操作（L7）。scripts/explore.ts がロールごとに実行する。
 *
 * 既定の性質のうち noHttpErrorCodes は使わない。入力の誤りや権限の拒否は 4xx を返すのが仕様どおりで、
 * 5xx はサーバーの標準エラー出力とエラー収集で検出する。
 */
import { always, eventually, now } from "@antithesishq/bombadil";
import { actions, extract, registerCustomAction, weighted } from "@antithesishq/bombadil/browser";
import {
  clicks,
  inputs,
  navigation,
  scroll,
  waitOnce,
} from "@antithesishq/bombadil/browser/defaults/actions";

export {
  noConsoleErrors,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults/properties";

const has = (id: string) =>
  extract((state) => state.document.querySelector(`[data-testid="${id}"]`) !== null);
const textOf = (id: string) =>
  extract((state) => state.document.querySelector(`[data-testid="${id}"]`)?.textContent ?? "");

const onLogin = has("login-submit");
const errorText = textOf("message-error");
const successText = textOf("message-success");
const hasUserNav = has("nav-users");
const role = extract(
  (state) => /（(\w+)）/.exec(state.document.querySelector(".account")?.textContent ?? "")?.[1] ?? "",
);
const heading = extract((state) => state.document.querySelector("h1")?.textContent ?? "");
const busy = extract((state) => state.document.querySelector('main[aria-busy="true"]') !== null);
/**
 * 直前の状態から後に、ページが実際に受け取ったクリックの対象。
 * ツールが「クリックした」と記録しても、マウス入力がページに届かないことがあるため、こちらを判定に使う。
 */
const received = extract((state) => {
  const page = state.window as Window & { receivedClicks?: string[] };
  if (!page.receivedClicks) {
    const clicked: string[] = [];
    page.receivedClicks = clicked;
    state.document.addEventListener(
      "click",
      (event) => {
        const target = (event.target as Element).closest("[data-testid]");
        clicked.push(target?.getAttribute("data-testid") ?? "");
      },
      true,
    );
  }
  return page.receivedClicks.splice(0);
});
const clicked = (...ids: string[]) => now(() => received.current.some((id) => ids.includes(id)));
const editControls = extract(
  (state) =>
    state.document.querySelectorAll(
      ["entry-new", "entry-save", "entry-delete", "entry-publish", "history-restore", "nav-users"]
        .map((id) => `[data-testid="${id}"]`)
        .join(","),
    ).length,
);

/** 画面が描画されていて、次の操作ができる */
const operable = now(() => heading.current !== "" && !busy.current);

/** ST-4: 画面が空のままや、読み込み中のままにならない */
export const alwaysBecomesOperable = always(eventually(operable).within(10, "seconds"));

/** ST-5: エラーを表示した後も操作できる */
export const errorsAreRecoverable = always(
  now(() => errorText.current !== "").implies(eventually(operable).within(10, "seconds")),
);

/** F-ENTRY-7: viewer の画面には変更する操作がない */
export const viewerHasNoEditControls = always(() => role.current !== "viewer" || editControls.current === 0);

/** F-USER-4: ユーザー管理への導線は admin にだけある */
export const onlyAdminSeesUsers = always(() => !hasUserNav.current || role.current === "admin");

/** F-AUTH-4: ログアウトするとログイン画面になる */
export const logoutLeadsToLogin = always(
  clicked("logout").implies(eventually(() => onLogin.current).within(10, "seconds")),
);

/** N-5: 保存と削除は、必ず結果を画面に示す */
export const changesReportResult = always(
  clicked("entry-save", "entry-delete", "user-save").implies(
    eventually(() => errorText.current !== "" || successText.current !== "").within(10, "seconds"),
  ),
);

/** 成功と失敗を同時に示さない */
export const resultIsUnambiguous = always(() => errorText.current === "" || successText.current === "");

const list = extract((state) => ({
  summary: /(\d+) 件中 (\d+) 件を表示/.exec(state.document.body?.textContent ?? "")?.slice(1, 3) ?? null,
  rows: state.document.querySelectorAll('[data-testid="entry-row"]').length,
  slugs: Array.from(state.document.querySelectorAll('[data-testid="entry-row"]')).map(
    (row) => row.getAttribute("data-slug") ?? "",
  ),
}));

/** F-LIST-1: 表示した件数と行の数が一致する */
export const listCountMatchesRows = always(
  () => list.current.summary === null || Number(list.current.summary[1]) === list.current.rows,
);

/** 4.1: 保存された slug はどれも形式を満たし、一意である */
export const slugsAreValidAndUnique = always(
  () =>
    list.current.slugs.every((slug) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length <= 64) &&
    new Set(list.current.slugs).size === list.current.slugs.length,
);

const versions = extract(
  (state) =>
    ({
      message: /バージョン (\d+) として/.exec(
        state.document.querySelector('[data-testid="message-success"]')?.textContent ?? "",
      )?.[1],
      shown: (state.document.querySelector('input[name="version"]') as HTMLInputElement | null)?.value,
    }) as { message: string; shown: string },
);

/** 4.1: 保存の結果に示した version と、フォームが持つ version が一致する */
export const savedVersionIsLoaded = always(
  () =>
    !versions.current.message ||
    !versions.current.shown ||
    versions.current.message === versions.current.shown,
);

const focused = extract((state) => state.document.activeElement?.getAttribute("data-testid") ?? "");
const path = extract((state) => state.window.location.pathname);

/** ログアウトした後も探索を続けるため、固定ユーザーでログインし直す（通り抜けに必要な決まった値） */
const loginAs = registerCustomAction("login", async (document, _window, username: string) => {
  const input = (id: string) => document.querySelector<HTMLInputElement>(`[data-testid="${id}"]`);
  const [user, password] = [input("login-username"), input("login-password")];
  if (!user || !password) return;
  user.value = username;
  password.value = `${username}1234`;
  document.querySelector<HTMLButtonElement>('[data-testid="login-submit"]')?.click();
});
const lastRole = extract((state) => {
  const shown = /（(\w+)）/.exec(state.document.querySelector(".account")?.textContent ?? "")?.[1];
  if (shown) state.window.sessionStorage.setItem("explore-role", shown);
  return state.window.sessionStorage.getItem("explore-role") ?? "viewer";
});
const login = actions(() => [loginAs(lastRole.current)]).when(onLogin);

/** 無作為な操作だけでは保存がほとんど成功しないので、妥当な値で埋めて保存する。slug は重複も起きる数に絞る */
const fillAndSave = registerCustomAction(
  "fill-and-save",
  async (document, _window, slug: string, body: string) => {
    const values = { "entry-name": `探索 ${slug}`, "entry-slug": slug, "entry-body": body };
    for (const [id, value] of Object.entries(values)) {
      const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-testid="${id}"]`);
      if (input) input.value = value;
    }
    document.querySelector<HTMLButtonElement>('[data-testid="entry-save"]')?.click();
  },
);
const saveEntry = actions(() => [
  fillAndSave("explore-a", '{"a":1}'),
  fillAndSave("explore-b", "[1.0,2]"),
  fillAndSave("explore-c", "null"),
  fillAndSave("explore-c", "{"),
]).when(has("entry-save"));

/** 無作為な文字列だけでは保存まで進まないので、項目に合う形の値も混ぜる */
const PLAUSIBLE: Record<string, string> = {
  "entry-name": "[A-Za-zあ-ん0-9 <>&]{1,20}",
  "entry-slug": "[a-z0-9]{1,8}(-[a-z0-9]{1,4})?",
  "entry-search": "[a-z0-9-]{1,3}",
  "entry-body": '([0-9]{1,5}|\\[[0-9]{1,3}(,[0-9]{1,3}){0,3}\\]|\\{"[a-z]{1,4}":(true|null|"[a-z]{1,4}")\\})',
  "user-username": "[a-z0-9_]{3,12}",
  "user-password": "[a-z0-9]{8,12}",
};
const plausibleInput = actions(() => {
  const pattern = PLAUSIBLE[focused.current];
  return pattern ? [{ TypeText: { text: { Regexp: pattern } } }] : [];
});

/** 自分のパスワードを変えるとログインし直せなくなるので、admin 自身の編集画面では入力しない */
const ownPage = () => path.current === "/users/admin" && focused.current === "user-password";

export const explore = weighted([
  [40, clicks],
  [15, plausibleInput.when(() => !ownPage())],
  [10, inputs.when(() => !ownPage())],
  [8, navigation],
  [4, scroll],
  [2, waitOnce],
  [30, login],
  [15, saveEntry],
]);
