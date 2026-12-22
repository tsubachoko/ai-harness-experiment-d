import { createCms } from "../../app/services/cms.ts";
import { openStore } from "../../app/storage/store.ts";

export type SeedSize = { entries: number; history: number };

/** 画面を通さずに大量のデータを用意する。アプリと同じ services を使うので、履歴との整合性も保たれる。 */
export async function seedData(dataDir: string, { entries, history }: SeedSize): Promise<void> {
  const store = openStore(dataDir);
  const cms = await createCms(store);
  const token = await cms.auth.login("editor", "editor1234");
  const body = JSON.stringify({ items: Array.from({ length: 50 }, (_, id) => ({ id, text: "本文" })) });
  const ids = Array.from({ length: entries }, (_, i) => {
    const input = { name: `エントリ ${i}`, slug: `entry-${i}`, body, published: i % 2 === 0 };
    return cms.entries.create(token, input).id;
  });
  for (let i = entries; i < history; i++) {
    const version = Math.floor(i / entries);
    cms.entries.update(token, ids[i % entries] ?? "", { description: `変更 ${i}` }, version);
  }
  store.close();
}
