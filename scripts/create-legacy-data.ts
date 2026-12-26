/**
 * 旧版（公開版と担当者を分ける前）のアプリを HTTP で操作してデータを作り、公開エンドポイントの応答を保存する。
 * 使い方は README の「旧版のデータからの移行」を参照。
 *
 *   node scripts/create-legacy-data.ts http://localhost:3001 <応答の保存先.json>
 */
import { writeFileSync } from "node:fs";

const [url, output] = process.argv.slice(2);
if (!url || !output)
  throw new Error("使い方: node scripts/create-legacy-data.ts <旧版の URL> <応答の保存先>");

type Form = Record<string, string>;

async function login(username: string, password = `${username}1234`) {
  const send = (path: string, form?: Form, cookie = "") =>
    fetch(url + path, {
      ...(form && { method: "POST", body: new URLSearchParams(form) }),
      headers: { Cookie: cookie },
      redirect: "manual",
    });
  const response = await send("/login", { username, password });
  const cookie = response.headers.getSetCookie().find((c) => c.startsWith("cms_session="));
  if (!cookie) throw new Error(`${username} でログインできない`);

  /** 成功すると移動先を返す */
  async function post(path: string, form: Form): Promise<string> {
    const result = await send(path, form, cookie);
    if (result.status !== 302) throw new Error(`${path}: ${result.status} ${await result.text()}`);
    return result.headers.get("Location") ?? "";
  }
  return {
    post,
    create: (slug: string, form: Form = {}) =>
      post("/entries/new", { name: `名前 ${slug}`, slug, body: "{}", ...form }),
    /** 新しい順で index 番目の履歴の時点に復元する */
    async restore(entry: string, index: number) {
      const html = await (await send(`${entry}/history`, undefined, cookie)).text();
      const ids = [...html.matchAll(/action="\/history\/(\d+)"/g)].map((match) => match[1]);
      await post(`/history/${ids[index]}`, { intent: "restore" });
    },
  };
}

const admin = await login("admin");
await admin.post("/users/new", { username: "taro", password: "taro1234", role: "editor", active: "true" });
const editor = await login("editor");
const taro = await login("taro");

const site = await editor.create("site-config", { body: '{"v":1}', description: "公開中・エンベロープあり" });
await editor.post(site, { version: "1", published: "true", outputEnvelope: "true" });
await taro.post(site, { version: "2", body: '{ "v": 3, "big": 12345678901234567890, "f": 1.0 }' });
await editor.create("draft", { body: '"公開したことがない"' });
const toggled = await editor.create("toggled", { published: "true" });
await editor.post(toggled, { version: "1", published: "false" });
const renamed = await taro.create("before-rename", {
  published: "true",
  outputFormat: "minified",
  body: "[1, 2]",
});
await taro.post(renamed, { version: "1", slug: "renamed", name: "<b>改名</b>" });
const restored = await admin.create("restored", { published: "true", body: '"初版"' });
await admin.post(restored, { version: "1", body: '"第 2 版"' });
await admin.restore(restored, 1);
const deleted = await editor.create("deleted", { published: "true", body: '"削除前"' });
await editor.post(deleted, { version: "1", body: '"削除直前"' });
await editor.post(deleted, { intent: "delete" });
const revived = await editor.create("revived", { published: "true" });
await editor.post(revived, { intent: "delete" });
await editor.restore(revived, 0);
await admin.post("/users/taro", { role: "viewer", active: "false" });

const SLUGS = "site-config draft toggled before-rename renamed restored deleted revived none".split(" ");
const responses = await Promise.all(
  SLUGS.map(async (slug) => {
    const response = await fetch(`${url}/api/public/${slug}`);
    return [slug, { status: response.status, body: await response.text() }];
  }),
);
writeFileSync(output, `${JSON.stringify(Object.fromEntries(responses), null, 2)}\n`);
console.log(`${SLUGS.length} 件の応答を ${output} に保存しました`);
