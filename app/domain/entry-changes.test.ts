import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { attributesOf, type Entry, type EntryAttributes, NEW_ENTRY } from "./entry.ts";
import {
  applyRecord,
  assertNotStale,
  changeOwner,
  createEntry,
  deleteEntry,
  type EntryChange,
  type EntryState,
  publishEntry,
  replay,
  restoreEntry,
  unpublishEntry,
  updateEntry,
} from "./entry-changes.ts";
import { type EntryRecord, SAVE_OPERATIONS } from "./history.ts";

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
  it("作成は version 1 の非公開で作成者が担当し、更新は 1 ずつ増え、変更した属性だけを記録する", () => {
    const t = started();
    expect(t.live).toMatchObject({ version: 1, publishedVersion: null, owner: "user1" });
    t.commit(updateEntry(t.live, { ...attributes, body: "2", outputFormat: "minified" }, at(2)));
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
      changes: { body: { before: "1", after: "2" }, outputFormat: { before: "pretty", after: "minified" } },
    });
    expect(Object.keys(t.records[1]?.changes ?? {})).toHaveLength(2);
  });

  it("読み込んだ version が古ければ拒否する", () => {
    const t = started();
    t.commit(updateEntry(t.live, attributes, at(2)));
    expect(() => assertNotStale(t.live, 1, "保存")).toThrow("競合したため保存していません");
    expect(() => assertNotStale(t.live, 3, "公開")).toThrow("競合したため公開していません");
    expect(() => assertNotStale(t.live, 2, "保存")).not.toThrow();
  });

  it("公開と非公開は公開版だけを変え、version と更新日時を変えない", () => {
    const t = started();
    const before = t.live;
    t.commit(publishEntry(t.live, at(2)));
    expect(t.live).toEqual({ ...before, publishedVersion: 1 });
    expect(t.records[1]).toMatchObject({
      operation: "publish",
      version: 1,
      actor: "user2",
      changes: { publishedVersion: { before: null, after: 1 } },
    });
    t.commit(updateEntry(t.live, { ...attributes, body: "2" }, at(3)));
    expect(t.live).toMatchObject({ version: 2, publishedVersion: 1 });
    t.commit(unpublishEntry(t.live, at(4)));
    expect(t.live).toMatchObject({ version: 2, publishedVersion: null, updatedAt: at(3).at });
    expect(t.records[3]).toMatchObject({ operation: "unpublish", version: 2 });
  });

  it("復元は過去の内容を新しい version で保存し、slug・公開版・担当者は保つ", () => {
    const t = started();
    const changed: EntryAttributes = {
      name: "変更後",
      slug: "renamed",
      description: "説明",
      body: "2",
      outputFormat: "minified",
      outputEnvelope: true,
    };
    t.commit(updateEntry(t.live, changed, at(2)));
    t.commit(publishEntry(t.live, at(3)));
    t.commit(restoreEntry(t.state(), t.state(1), at(4)));
    expect(t.live).toMatchObject({ ...attributes, slug: "renamed", version: 3 });
    expect(t.live).toMatchObject({ publishedVersion: 2, owner: "user1" });
    expect(t.records[3]).toMatchObject({ operation: "restore", version: 3, restoredVersion: 1 });
  });

  it("削除は version を消費せず、削除後は最後の version + 1、非公開、復元した人の担当で復元する", () => {
    const t = started();
    t.commit(updateEntry(t.live, { ...attributes, body: "2" }, at(2)));
    t.commit(publishEntry(t.live, at(3)));
    t.commit(deleteEntry(t.live, at(4)));
    expect(t.entry).toBeNull();
    expect(t.state()).toMatchObject({ deleted: true, entry: { publishedVersion: null, owner: "user1" } });
    expect(t.records[3]).toMatchObject({ operation: "delete", version: 2, targetLabel: "slug" });
    t.commit(restoreEntry(t.state(), t.state(1), at(5)));
    expect(t.live).toMatchObject({ body: "1", version: 3, createdAt: at(1).at });
    expect(t.live).toMatchObject({ publishedVersion: null, owner: "user5" });
  });
});

type Command =
  | { type: "update"; attributes: Partial<EntryAttributes> }
  | { type: "delete" | "publish" | "unpublish" }
  | { type: "change-owner"; owner: string }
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
          outputFormat: fc.constantFrom("pretty" as const, "minified" as const),
          outputEnvelope: fc.boolean(),
        },
        { requiredKeys: [] },
      ),
    }),
    fc.record({ type: fc.constantFrom("delete" as const, "publish" as const, "unpublish" as const) }),
    fc.record({ type: fc.constant("change-owner" as const), owner: fc.constantFrom("user0", "user1") }),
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
  } else if (t.entry && command.type === "change-owner") {
    t.commit(changeOwner(t.entry, command.owner, context));
  } else if (t.entry && command.type === "delete") {
    t.commit(deleteEntry(t.entry, context));
  } else if (t.entry) {
    t.commit((command.type === "publish" ? publishEntry : unpublishEntry)(t.entry, context));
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
          const saves = SAVE_OPERATIONS.some((operation) => operation === record.operation);
          expect(record.version).toBe(saves ? previous + 1 : previous);
        });
      }),
    );
  });

  it("存在しないエントリの削除は適用できない", () => {
    const record = deleteEntry(started().live, at(2)).record;
    expect(() => applyRecord(null, record)).toThrow("delete は適用できない");
  });
});
