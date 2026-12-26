import { openStore, type Store } from "../storage/store.ts";
import { authService } from "./auth.ts";
import { registerInitialUsers } from "./bootstrap.ts";
import { createContext } from "./context.ts";
import { entryService } from "./entries.ts";
import { historyService } from "./history.ts";
import { userService } from "./users.ts";

export async function createCms(store: Store) {
  const context = createContext(store);
  await registerInitialUsers(context);
  return {
    auth: authService(context),
    entries: entryService(context),
    history: historyService(context),
    users: userService(context),
  };
}

export type Cms = Awaited<ReturnType<typeof createCms>>;

const DEFAULT_DATA_DIR = "./data";

/** 開発サーバーがモジュールを読み直しても、データベースを開き直さない。 */
const holder = globalThis as typeof globalThis & { __cms?: Promise<Cms> };

/** プロセスで 1 つの CMS。初回にデータの初期化まで済ませる。 */
export function getCms(): Promise<Cms> {
  holder.__cms ??= createCms(openStore(process.env.DATA_DIR || DEFAULT_DATA_DIR));
  return holder.__cms;
}
