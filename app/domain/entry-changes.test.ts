import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { attributesOf, type Entry, type EntryAttributes, NEW_ENTRY } from "./entry.ts";
import {
  applyRecord,
  assertNotStale,
  createEntry,
  deleteEntry,
  type EntryChange,
  type EntryState,
  replay,
  restoreEntry,
  updateEntry,
} from "./entry-changes.ts";
import type { EntryRecord } from "./history.ts";

const attributes: EntryAttributes = { ...NEW_ENTRY, name: "名前", slug: "slug", body: "1" };
const at = (n: number) => ({ actor: `user${n}`, at: `2026-01-01T00:00:0${n}.000Z` });

/** 遷移を順に適用し、履歴と現在の状態を持つ */
class Timeline {
  entry: Entry | null = null;
  records: EntryRecord[] = [];
  commit({ entry, record }: EntryChange) {
    this.entry = entry;
    this.records.push(record);
  }
  get live(): Entry {
    if (!this.entry) throw new Error("削除済み");
    return this.entry;
  }
  state(length = this.records.length): EntryState {
    const state = replay(this.records.slice(0, length));
    if (!state) throw new Error("履歴がない");
    return state;
  }
}

function started() {
  const timeline = new Timeline();
  timeline.commit(createEntry("id", attributes, at(1)));
  return timeline;
}

describe("エントリの状態遷移", () => {
  it("作成は version 1、更新は 1 ずつ増え、変更した属性だけを記録する", () => {
    const t = started();
    t.commit(updateEntry(t.live, { ...attributes, body: "2", published: true }, at(2)));
    expect(t.live).toMatchObject({
      version: 2,
      createdAt: at(1).at,
      updatedAt: at(2).at,
      updatedBy: "user2",
    });
    expect(t.records[1]).toMatchObject({
      operation: "update",
      version: 2,
      actor: "user2",
      changes: { body: { before: "1", after: "2" }, published: { before: false, after: true } },
    });
    expect(Object.keys(t.records[1]?.changes ?? {})).toHaveLength(2);
  });

  it("読み込んだ version が古ければ拒否する", () => {
    const t = started();
    t.commit(updateEntry(t.live, attributes, at(2)));
    expect(() => assertNotStale(t.live, 1)).toThrow("競合");
    expect(() => assertNotStale(t.live, 3)).toThrow("競合");
    expect(() => assertNotStale(t.live, 2)).not.toThrow();
  });

  it("復元は過去の内容を新しい version で保存し、slug と公開設定は保つ", () => {
    const t = started();
    const changed: EntryAttributes = {
      name: "変更後",
      slug: "renamed",
      description: "説明",
      body: "2",
      published: true,
      outputFormat: "minified",
      outputEnvelope: true,
    };
    t.commit(updateEntry(t.live, changed, at(2)));
    t.commit(restoreEntry(t.state(), t.state(1), at(3)));
    expect(t.live).toMatchObject({ ...attributes, slug: "renamed", published: true, version: 3 });
    expect(t.records[2]).toMatchObject({ operation: "restore", version: 3, restoredVersion: 1 });
  });

  it("削除は version を消費せず、削除後の復元は最後の version + 1 になる", () => {
    const t = started();
    t.commit(updateEntry(t.live, { ...attributes, body: "2", published: true }, at(2)));
    t.commit(deleteEntry(t.live, at(3)));
    expect(t.entry).toBeNull();
    expect(t.records[2]).toMatchObject({ operation: "delete", version: 2, targetLabel: "slug" });
    t.commit(restoreEntry(t.state(), t.state(1), at(4)));
    expect(t.live).toMatchObject({ body: "1", published: true, version: 3, createdAt: at(1).at });
  });
});

type Command =
  | { type: "update"; attributes: Partial<EntryAttributes> }
  | { type: "delete" }
  | { type: "restore"; index: number };

const commands = fc.array(
  fc.oneof(
    fc.record({
      type: fc.constant("update" as const),
      attributes: fc.record(
        {
          name: fc.string(),
          slug: fc.constantFrom("a", "b", "c"),
          description: fc.string(),
          body: fc.json(),
          published: fc.boolean(),
          outputFormat: fc.constantFrom("pretty" as const, "minified" as const),
          outputEnvelope: fc.boolean(),
        },
        { requiredKeys: [] },
      ),
    }),
    fc.record({ type: fc.constant("delete" as const) }),
    fc.record({ type: fc.constant("restore" as const), index: fc.nat(30) }),
  ),
  { maxLength: 30 },
);

function execute(t: Timeline, command: Command, step: number) {
  const context = { actor: `user${step % 3}`, at: new Date(step * 1000).toISOString() };
  if (command.type === "restore") {
    const point = (command.index % t.records.length) + 1;
    t.commit(restoreEntry(t.state(), t.state(point), context));
  } else if (t.entry && command.type === "update") {
    t.commit(updateEntry(t.entry, { ...attributesOf(t.entry), ...command.attributes }, context));
  } else if (t.entry && command.type === "delete") {
    t.commit(deleteEntry(t.entry, context));
  }
}

describe("履歴の性質（spec/entries.qnt と同じ不変条件）", () => {
  it("どの操作列でも、履歴を古い順に適用した結果が現在の状態と一致し、version が 1 ずつ増える", () => {
    fc.assert(
      fc.property(commands as fc.Arbitrary<Command[]>, (list) => {
        const t = started();
        list.forEach((command, i) => {
          execute(t, command, i + 1);
          // 保存時と同じく JSON を経由しても一致すること
          const state = replay(JSON.parse(JSON.stringify(t.records)));
          expect(state?.deleted).toBe(t.entry === null);
          if (t.entry) expect(state?.entry).toEqual(t.entry);
        });
        t.records.forEach((record, i) => {
          const previous = t.records[i - 1]?.version ?? 0;
          expect(record.version).toBe(record.operation === "delete" ? previous : previous + 1);
        });
      }),
    );
  });

  it("存在しないエントリの削除は適用できない", () => {
    const record = deleteEntry(started().live, at(2)).record;
    expect(() => applyRecord(null, record)).toThrow();
  });
});
