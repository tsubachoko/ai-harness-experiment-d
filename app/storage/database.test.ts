import { expect, it } from "vitest";
import { openDatabase } from "./database.ts";
import { historyStorage } from "./history.ts";
import { prepareSchema } from "./schema.ts";

it("history は追記できるが、更新も削除もできない（F-HIST-5）", () => {
  const db = openDatabase(":memory:");
  prepareSchema(db);
  const history = historyStorage(db);
  history.append({
    at: "2026-01-01T00:00:00.000Z",
    actor: "admin",
    targetType: "user",
    targetId: "taro",
    targetLabel: "taro",
    operation: "create",
    changes: { role: { after: "viewer" } },
  });
  expect(() => db.exec("DELETE FROM history")).toThrow("append-only");
  expect(() => db.exec("UPDATE history SET actor = 'x'")).toThrow("append-only");
  expect(history.count({})).toBe(1);
  db.close();
});
