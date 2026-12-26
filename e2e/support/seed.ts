import { createCms } from "../../app/services/cms.ts";
import { openStore } from "../../app/storage/store.ts";

export type SeedSize = { entries: number; history: number };

/**
 * 画面を通さずに大量のデータを用意する。アプリと同じ services を使うので、履歴との整合性も保たれる。
 * 4 件ごとに、公開中・非公開・公開中で未公開の変更あり・非公開（担当者は admin、ほかは editor）とする。
 */
export async function seedData(dataDir: string, { entries, history }: SeedSize): Promise<void> {
  const store = openStore(dataDir);
  const cms = await createCms(store);
  const [editor, admin] = await Promise.all([
    cms.auth.login("editor", "editor1234"),
    cms.auth.login("admin", "admin1234"),
  ]);
  const tokenOf = (i: number) => (i % 4 === 3 ? admin : editor);
  const body = JSON.stringify({ items: Array.from({ length: 50 }, (_, id) => ({ id, text: "本文" })) });
  const list = Array.from({ length: entries }, (_, i) =>
    cms.entries.create(tokenOf(i), { name: `エントリ ${i}`, slug: `entry-${i}`, body }),
  );
  let records = entries + list.filter((_, i) => i % 2 === 0).length;
  for (const [i, { id, version }] of list.entries())
    if (i % 4 === 2) cms.entries.publish(editor, id, version);
  for (let i = 0; records < history; i = (i + 1) % entries, records++) {
    const { id, version } = list[i] as (typeof list)[number];
    list[i] = cms.entries.update(tokenOf(i), id, { description: `変更 ${records}` }, version);
  }
  for (const [i, { id, version }] of list.entries())
    if (i % 4 === 0) cms.entries.publish(editor, id, version);
  store.close();
}
