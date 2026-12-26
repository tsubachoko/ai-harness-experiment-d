import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storeViolations } from "../../e2e/support/invariants.ts";
import type { Role } from "../domain/authorization.ts";
import type { Entry, EntryInput } from "../domain/entry.ts";
import { AppError } from "../domain/errors.ts";
import { openStore, type Store } from "../storage/store.ts";
import { type Cms, createCms } from "./cms.ts";

let store: Store;
let cms: Cms;
let tokens: Record<Role, string>;

async function start(dataDir = ":memory:") {
  store = openStore(dataDir);
  cms = await createCms(store);
  const login = (role: Role) => cms.auth.login(role, `${role}1234`);
  const [admin, editor, viewer] = await Promise.all([login("admin"), login("editor"), login("viewer")]);
  tokens = { admin, editor, viewer };
}
beforeEach(() => start());
afterEach(() => store.close());

const ALL = { query: "", status: "all", mine: false } as const;
const input = (slug: string, more: EntryInput = {}): EntryInput => ({
  name: slug,
  slug,
  body: "{}",
  ...more,
});
const create = (slug: string, more?: EntryInput) => cms.entries.create(tokens.editor, input(slug, more));
const update = (entry: Entry, more: EntryInput) =>
  cms.entries.update(tokens.editor, entry.id, more, entry.version);
const publish = (entry: Entry) => cms.entries.publish(tokens.editor, entry.id, entry.version);
const historyOf = (entry: Entry) => cms.history.ofEntry(tokens.viewer, entry.id, 1).records;
/** 新しい順で index 番目の履歴の id */
const recordId = (entry: Entry, index: number) => historyOf(entry)[index]?.id ?? 0;

/** 拒否された理由の種類。成功したら "ok" */
async function outcome(action: () => unknown): Promise<string> {
  try {
    await action();
    return "ok";
  } catch (error) {
    if (error instanceof AppError) return error.kind;
    throw error;
  }
}

describe("認証とセッション", () => {
  it("正しい組だけでログインでき、理由は存在の有無を明かさない", async () => {
    expect(cms.auth.currentUser(tokens.admin)?.username).toBe("admin");
    const wrong = "ユーザー名またはパスワードが正しくありません";
    await expect(cms.auth.login("admin", "wrong")).rejects.toThrow(wrong);
    await expect(cms.auth.login("nobody", "admin1234")).rejects.toThrow(wrong);
    await expect(cms.auth.login("", "")).rejects.toThrow("入力してください");
  });

  it("ログアウトしたセッションは使えない", async () => {
    cms.auth.logout(tokens.editor);
    expect(cms.auth.currentUser(tokens.editor)).toBeNull();
    expect(await outcome(() => create("a"))).toBe("unauthenticated");
  });

  it("無効化するとセッションが失効し、ログインもできず、再有効化しても古いセッションは戻らない", async () => {
    await cms.users.update(tokens.admin, "editor", { active: false });
    expect(await outcome(() => create("a"))).toBe("unauthenticated");
    await expect(cms.auth.login("editor", "editor1234")).rejects.toThrow("無効化");
    await cms.users.update(tokens.admin, "editor", { active: true });
    expect(cms.auth.currentUser(tokens.editor)).toBeNull();
    expect(await outcome(() => cms.auth.login("editor", "editor1234"))).toBe("ok");
  });

  it("ロールの変更は次の操作から効く", async () => {
    await cms.users.update(tokens.admin, "editor", { role: "viewer" });
    expect(await outcome(() => create("a"))).toBe("forbidden");
  });

  it("期限の切れたセッションは使えない", () => {
    vi.useFakeTimers({ now: Date.now() + 8 * 24 * 60 * 60 * 1000 });
    expect(cms.auth.currentUser(tokens.admin)).toBeNull();
    vi.useRealTimers();
  });
});

describe("サーバー側の認可", () => {
  const EDITORS = { admin: "ok", editor: "ok", viewer: "forbidden" };
  const ADMINS = { admin: "ok", editor: "forbidden", viewer: "forbidden" };
  const EVERYONE = { admin: "ok", editor: "ok", viewer: "ok" };
  type Operation = (token: string | null, entry: Entry) => unknown;
  const operations: [string, Operation, Record<Role, string>][] = [
    ["entries.list", (t) => cms.entries.list(t, ALL), EVERYONE],
    ["entries.get", (t, e) => cms.entries.get(t, e.id), EVERYONE],
    ["entries.create", (t) => cms.entries.create(t, input("new")), EDITORS],
    ["entries.update", (t, e) => cms.entries.update(t, e.id, { name: "x" }, e.version), EDITORS],
    ["entries.publish", (t, e) => cms.entries.publish(t, e.id, e.version), EDITORS],
    ["entries.unpublish", (t, e) => cms.entries.unpublish(t, e.id), EDITORS],
    ["entries.remove", (t, e) => cms.entries.remove(t, e.id), EDITORS],
    ["entries.restore", (t, e) => cms.entries.restore(t, recordId(e, 0)), EDITORS],
    ["entries.ownerCandidates", (t) => cms.entries.ownerCandidates(t), ADMINS],
    ["history.search", (t) => cms.history.search(t, { page: 1 }), EVERYONE],
    ["history.ofEntry", (t, e) => cms.history.ofEntry(t, e.id, 1), EVERYONE],
    ["history.get", (t) => cms.history.get(t, 1), EVERYONE],
    ["users.list", (t) => cms.users.list(t), ADMINS],
    ["users.get", (t) => cms.users.get(t, "viewer"), ADMINS],
    [
      "users.create",
      (t) => cms.users.create(t, { username: "new", password: "12345678", role: "viewer" }),
      ADMINS,
    ],
    ["users.update", (t) => cms.users.update(t, "viewer", { password: "12345678" }), ADMINS],
  ];

  it.each(operations)("%s", async (_, operation, expected) => {
    for (const role of ["viewer", "editor", "admin"] as const) {
      const entry = create(`target-${role}`);
      expect([role, await outcome(() => operation(tokens[role], entry))]).toEqual([role, expected[role]]);
      if (expected[role] === "ok") store.entries.remove(store.entries.idOfSlug("new") ?? "");
    }
    const entry = create("anonymous");
    expect(await outcome(() => operation(null, entry))).toBe("unauthenticated");
    expect(await outcome(() => operation("forged", entry))).toBe("unauthenticated");
  });

  it("テストが services の公開関数を網羅している", () => {
    const names = (["entries", "history", "users"] as const).flatMap((service) =>
      Object.keys(cms[service]).map((name) => `${service}.${name}`),
    );
    expect(names.filter((name) => name !== "entries.publicOutput").sort()).toEqual(
      operations.map(([name]) => name).sort(),
    );
  });
});

describe("エントリ", () => {
  it("他のエントリと重複する slug を拒否し、自分の slug はそのまま使える", () => {
    const a = create("a");
    create("b");
    expect(() => create("a")).toThrow("slug「a」は他のエントリが使用しています");
    expect(() => update(a, { slug: "b" })).toThrow("slug「b」は");
    expect(update(a, { slug: "a", name: "新しい名前" }).version).toBe(2);
  });

  it("古い version からの保存を拒否し、内容も履歴も変えない", () => {
    const entry = create("a");
    update(entry, { name: "先" });
    expect(() => update(entry, { name: "後" })).toThrow("競合");
    expect(cms.entries.get(tokens.viewer, entry.id)).toMatchObject({ name: "先", version: 2 });
    expect(historyOf(entry)).toHaveLength(2);
  });

  it("公開版の本文を配信し、本文の変更は公開するまで、出力設定の変更はすぐに反映される", () => {
    const first = create("a", { body: '{"x":1}', outputFormat: "minified" });
    expect(cms.entries.publicOutput("a")).toBeNull();
    publish(first);
    expect(cms.entries.publicOutput("a")?.body).toBe('{"x":1}');
    const second = update(first, { body: '{"x":2}', outputEnvelope: true });
    expect(second).toMatchObject({ version: 2, publishedVersion: 1 });
    expect(cms.entries.publicOutput("a")?.body).toBe(
      `{"slug":"a","version":1,"updatedAt":"${first.updatedAt}","data":{"x":1}}`,
    );
    publish(second);
    expect(cms.entries.publicOutput("a")?.body).toBe(
      `{"slug":"a","version":2,"updatedAt":"${second.updatedAt}","data":{"x":2}}`,
    );
    cms.entries.unpublish(tokens.editor, first.id);
    expect(cms.entries.publicOutput("a")).toBeNull();
    expect(cms.entries.publicOutput("none")).toBeNull();
  });

  it("ETag は、応答本文が変わるときと公開版を更新したときに必ず変わり、それ以外では変わらない（F-API-1・4）", () => {
    const etag = () => cms.entries.publicOutput("a")?.etag;
    let entry = create("a", { body: "1", outputFormat: "minified" });
    const edit = (more: EntryInput) => {
      entry = update(entry, more);
    };
    publish(entry);
    const seen = [etag()];
    expect(seen[0]).toMatch(/^"[\w-]+"$/);
    edit({ body: "2" });
    edit({ body: "1", description: "説明" });
    expect(etag()).toBe(seen[0]);

    const changes = [
      () => publish(entry), // 本文は同じで、公開版だけが新しい
      () => edit({ outputEnvelope: true }),
      () => edit({ outputFormat: "pretty" }),
      () => edit({ outputEnvelope: false }),
      () => {
        edit({ body: "2" });
        publish(entry);
      },
    ];
    for (const change of changes) {
      change();
      seen.push(etag());
    }
    // 削除して同じ slug・本文・version で作り直しても、別のエントリの公開版
    cms.entries.remove(tokens.editor, entry.id);
    for (let i = 0; i < 2; i++) {
      entry = create("a", { body: "1", outputFormat: "minified" });
      publish(entry);
      seen.push(etag());
      cms.entries.remove(tokens.editor, entry.id);
      expect(etag()).toBeUndefined();
    }
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("slug の変更はすぐに公開 URL へ反映される", () => {
    const entry = create("a", { body: "1" });
    publish(entry);
    update(entry, { slug: "b", body: "2" });
    expect(cms.entries.publicOutput("a")).toBeNull();
    expect(cms.entries.publicOutput("b")?.body).toBe("1");
  });

  it("見ていない version の公開を拒否し、公開版も履歴も変えない（F-PUB-4）", () => {
    const entry = create("a", { body: "1" });
    publish(entry);
    update(entry, { body: "2" });
    expect(() => publish(entry)).toThrow("競合したため公開していません");
    expect(cms.entries.publicOutput("a")?.body).toBe("1");
    expect(historyOf(entry).map((r) => r.operation)).toEqual(["update", "publish", "create"]);
  });

  it("公開中のエントリを復元しても、公開状態と配信する本文は変わらない（F-PUB-6）", () => {
    const entry = create("a", { body: "1" });
    publish(update(entry, { body: "2" }));
    const restored = cms.entries.restore(tokens.editor, recordId(entry, 2));
    expect(restored).toMatchObject({ body: "1", version: 3, publishedVersion: 2 });
    expect(cms.entries.publicOutput("a")?.body).toBe("2");
  });

  it("一覧は更新日時の新しい順", () => {
    const a = create("a");
    create("b");
    update(a, { name: "更新" });
    expect(cms.entries.list(tokens.viewer, ALL).entries.map((e) => e.slug)).toEqual(["a", "b"]);
  });

  it("削除すると一覧と公開から消え、履歴に残り、slug を再利用できる", () => {
    const entry = create("a");
    publish(entry);
    cms.entries.remove(tokens.editor, entry.id);
    expect(cms.entries.list(tokens.viewer, ALL).entries).toEqual([]);
    expect(cms.entries.publicOutput("a")).toBeNull();
    expect(historyOf(entry).map((r) => r.operation)).toEqual(["delete", "publish", "create"]);
    expect(() => cms.entries.get(tokens.viewer, entry.id)).toThrow("削除されています");
    expect(create("a").id).not.toBe(entry.id);
  });

  it("削除済みのエントリを復元でき、slug が再利用されていれば拒否する", () => {
    const entry = create("a", { body: "1" });
    publish(update(entry, { body: "2" }));
    cms.entries.remove(tokens.editor, entry.id);
    const [removal, , , creation] = historyOf(entry).map((r) => r.id);
    const other = create("a");
    expect(() => cms.entries.restore(tokens.editor, creation ?? 0)).toThrow("復元できません");
    cms.entries.remove(tokens.editor, other.id);
    const restored = { body: "1", version: 3, publishedVersion: null };
    expect(cms.entries.restore(tokens.editor, creation ?? 0)).toMatchObject(restored);
    expect(cms.entries.publicOutput("a")).toBeNull();
    cms.entries.remove(tokens.editor, entry.id);
    // 削除の履歴を選ぶと、削除直前の内容に戻る
    expect(cms.entries.restore(tokens.editor, removal ?? 0)).toMatchObject({ body: "2", version: 4 });
  });

  it("ユーザーの履歴や存在しない履歴からは復元できない", async () => {
    expect(await outcome(() => cms.entries.restore(tokens.editor, 1))).toBe("not_found");
    expect(await outcome(() => cms.entries.restore(tokens.editor, 99999))).toBe("not_found");
    expect(await outcome(() => cms.entries.restore(tokens.editor, Number.NaN))).toBe("not_found");
  });

  it("履歴の記録に失敗したら、エントリの変更も取り消す", () => {
    const entry = create("a");
    const append = vi.spyOn(store.history, "append").mockImplementation(() => {
      throw new Error("disk full");
    });
    expect(() => update(entry, { name: "x" })).toThrow("disk full");
    expect(() => publish(entry)).toThrow("disk full");
    expect(() => cms.entries.remove(tokens.editor, entry.id)).toThrow("disk full");
    expect(() => create("b")).toThrow("disk full");
    append.mockRestore();
    expect(cms.entries.list(tokens.viewer, ALL).entries).toMatchObject([
      { slug: "a", name: "a", version: 1, publishedVersion: null },
    ]);
    expect(update(entry, { name: "x" }).version).toBe(2);
  });

  it("どの操作列の後も、保存されたデータが不変条件を満たす（F-HIST-6、F-PUB-3）", () => {
    const step = fc.record({
      kind: fc.constantFrom("create", "update", "remove", "restore", "publish", "unpublish", "own"),
      pick: fc.nat(100),
      slug: fc.constantFrom("a", "b", "c"),
      body: fc.json(),
    });
    fc.assert(
      fc.property(fc.array(step, { maxLength: 25, size: "max" }), (steps) => {
        for (const { kind, pick, slug, body } of steps) {
          const live = store.entries.list();
          const target = live[pick % (live.length || 1)];
          try {
            if (kind === "create") create(slug, { body });
            else if (kind === "restore") {
              const records = store.history.search({ targetType: "entry" }, 50, 0);
              cms.entries.restore(tokens.editor, records[pick % (records.length || 1)]?.id ?? 0);
            } else if (target && kind === "remove") cms.entries.remove(tokens.editor, target.id);
            else if (target && kind === "publish")
              cms.entries.publish(tokens.editor, target.id, target.version);
            else if (target && kind === "own") {
              const owner = ["admin", "editor"][pick % 2];
              cms.entries.update(tokens.admin, target.id, { owner }, target.version);
            } else if (target && kind === "unpublish") cms.entries.unpublish(tokens.editor, target.id);
            else if (target) {
              cms.entries.update(tokens.editor, target.id, { slug, body }, target.version);
            }
          } catch (error) {
            if (!(error instanceof AppError)) throw error;
          }
        }
        expect(storeViolations(store)).toEqual([]);
        const slugs = store.entries.list().map((e) => e.slug);
        expect(new Set(slugs).size).toBe(slugs.length);
      }),
      { numRuns: 40 },
    );
  });
});

describe("担当者（F-OWN-*）", () => {
  const add = async (username: string, role: Role) => {
    await cms.users.create(tokens.admin, { username, password: "password", role });
    return cms.auth.login(username, "password");
  };
  const setOwner = (entry: Entry, owner: unknown, token = tokens.admin) =>
    cms.entries.update(token, entry.id, { owner }, entry.version);
  const changes: [string, (token: string, entry: Entry) => unknown][] = [
    ["更新", (t, e) => cms.entries.update(t, e.id, { name: "x" }, e.version)],
    ["公開", (t, e) => cms.entries.publish(t, e.id, e.version)],
    ["非公開", (t, e) => cms.entries.unpublish(t, e.id)],
    ["復元", (t, e) => cms.entries.restore(t, recordId(e, 0))],
    ["削除", (t, e) => cms.entries.remove(t, e.id)],
  ];

  it.each(changes)(
    "%s: 担当者の editor と admin だけができ、拒否したら何も変えない",
    async (_, operation) => {
      const other = await add("other", "editor");
      const entry = create("a");
      expect(entry.owner).toBe("editor");
      expect(await outcome(() => operation(other, entry))).toBe("forbidden");
      expect(() => operation(other, entry)).toThrow("担当者は editor さん");
      expect(cms.entries.get(other, entry.id)).toEqual(entry);
      expect(historyOf(entry)).toHaveLength(1);
      expect(await outcome(() => operation(tokens.editor, entry))).toBe("ok");
      expect(await outcome(() => operation(tokens.admin, create("b")))).toBe("ok");
    },
  );

  it.each(changes)(
    "%s: 担当を外れた editor、降格した担当者、無効の担当者はできず、admin はできる",
    async (_, operation) => {
      const other = await add("other", "editor");
      const entry = create("a");
      setOwner(entry, "other");
      expect(await outcome(() => operation(tokens.editor, entry))).toBe("forbidden");
      await cms.users.update(tokens.admin, "other", { role: "viewer" });
      expect(await outcome(() => operation(other, entry))).toBe("forbidden");
      await cms.users.update(tokens.admin, "other", { active: false });
      expect(await outcome(() => operation(other, entry))).toBe("unauthenticated");
      expect(cms.entries.get(tokens.viewer, entry.id).owner).toBe("other");
      expect(await outcome(() => operation(tokens.admin, entry))).toBe("ok");
    },
  );

  it("担当者だけの変更は version も更新日時も変えず、前後の担当者を履歴に残す", async () => {
    await add("other", "editor");
    const entry = create("a");
    expect(setOwner(entry, "other")).toEqual({ ...entry, owner: "other" });
    expect(historyOf(entry).map((r) => r.operation)).toEqual(["change-owner", "create"]);
    expect(cms.history.get(tokens.viewer, recordId(entry, 0))).toMatchObject({
      actor: "admin",
      version: 1,
      changes: { owner: { before: "editor", after: "other" } },
    });
  });

  it("担当者と内容を一緒に変えると、両方を 1 度に保存する", async () => {
    await add("other", "editor");
    const entry = create("a");
    const saved = cms.entries.update(tokens.admin, entry.id, { owner: "other", name: "新" }, 1);
    expect(saved).toMatchObject({ owner: "other", name: "新", version: 2 });
    expect(historyOf(entry).map((r) => r.operation)).toEqual(["update", "change-owner", "create"]);
    // 内容の誤りがあれば、担当者も変えない
    expect(() => cms.entries.update(tokens.admin, entry.id, { owner: "editor", name: "" }, 2)).toThrow();
    expect(cms.entries.get(tokens.admin, entry.id)).toEqual(saved);
  });

  it("担当者にできるのは有効な editor と admin だけで、変えられるのは admin だけ", async () => {
    await add("other", "editor");
    await add("inactive", "editor");
    await cms.users.update(tokens.admin, "inactive", { active: false });
    const entry = create("a");
    expect(cms.entries.ownerCandidates(tokens.admin)).toEqual(["admin", "editor", "other"]);
    for (const owner of ["viewer", "inactive", "nobody", "", 1]) {
      expect(() => setOwner(entry, owner)).toThrow("担当者にできません");
    }
    expect(await outcome(() => setOwner(entry, "other", tokens.editor))).toBe("forbidden");
    expect(cms.entries.get(tokens.admin, entry.id)).toEqual(entry);
  });

  it("担当者が無効になっていても、admin は担当者をそのままに内容を保存でき、付け替えもできる", async () => {
    await add("other", "editor");
    const entry = create("a");
    setOwner(entry, "other");
    await cms.users.update(tokens.admin, "other", { active: false });
    const saved = cms.entries.update(tokens.admin, entry.id, { owner: "other", name: "新" }, 1);
    expect(saved).toMatchObject({ owner: "other", version: 2 });
    expect(setOwner(saved, "editor").owner).toBe("editor");
  });

  it("削除済みのエントリは、削除時点の担当者と admin だけが、自分の担当として復元できる", async () => {
    const other = await add("other", "editor");
    const entry = create("a");
    setOwner(entry, "other");
    cms.entries.remove(tokens.admin, entry.id);
    const restore = (token: string) => cms.entries.restore(token, recordId(entry, 2));
    expect(await outcome(() => restore(tokens.editor))).toBe("forbidden");
    expect(restore(other)).toMatchObject({ owner: "other", version: 2 });
    cms.entries.remove(other, entry.id);
    expect(cms.entries.restore(tokens.admin, recordId(entry, 0)).owner).toBe("admin");
  });

  it("履歴の一覧と詳細は、復元できる記録を利用者ごとに示す", async () => {
    const other = await add("other", "editor");
    const [mine, others, gone] = [create("mine"), create("others"), create("gone")];
    setOwner(others, "other");
    setOwner(gone, "other");
    cms.entries.remove(tokens.admin, gone.id);
    const restorable = (token: string) => {
      const { records } = cms.history.search(token, { page: 1 });
      for (const { id, restorable } of records)
        expect(cms.history.get(token, id).restorable).toBe(restorable);
      return new Set(records.filter((r) => r.restorable).map((r) => r.targetLabel));
    };
    expect(restorable(tokens.editor)).toEqual(new Set(["mine"]));
    expect(restorable(other)).toEqual(new Set(["others", "gone"]));
    expect(restorable(tokens.admin)).toEqual(new Set(["mine", "others", "gone"]));
    expect(restorable(tokens.viewer)).toEqual(new Set());
    expect(cms.history.ofEntry(tokens.editor, mine.id, 1).records[0]?.restorable).toBe(true);
  });

  it("一覧を自分の担当だけに絞り込み、検索や公開状態と組み合わせられる", () => {
    publish(create("a-1"));
    create("a-2");
    cms.entries.create(tokens.admin, input("a-3"));
    const slugs = (token: string, filter: object) =>
      cms.entries.list(token, { ...ALL, mine: true, ...filter }).entries.map((e) => e.slug);
    expect(slugs(tokens.editor, {})).toEqual(["a-2", "a-1"]);
    expect(slugs(tokens.editor, { status: "published" })).toEqual(["a-1"]);
    expect(slugs(tokens.editor, { query: "2" })).toEqual(["a-2"]);
    expect(slugs(tokens.admin, {})).toEqual(["a-3"]);
    expect(slugs(tokens.viewer, {})).toEqual([]);
  });
});

describe("履歴", () => {
  it("種別・識別子・操作者で絞り込める", async () => {
    create("alpha");
    cms.entries.create(tokens.admin, input("beta"));
    const labels = (query: object) =>
      cms.history.search(tokens.viewer, { page: 1, ...query }).records.map((r) => r.targetLabel);
    expect(labels({ targetType: "entry" })).toEqual(["beta", "alpha"]);
    expect(labels({ label: "LPH" })).toEqual(["alpha"]);
    expect(labels({ actor: "admin" })).toEqual(["beta"]);
    expect(labels({ targetType: "user" })).toEqual(["viewer", "editor", "admin"]);
    expect(labels({ targetType: "user", actor: "admin" })).toEqual([]);
    expect(labels({ page: 999 })).toHaveLength(5);
  });
});

describe("ユーザー", () => {
  const taro = { username: "taro", password: "password", role: "admin" };

  it("同じユーザー名を並行して登録しても 1 つだけ成功する", async () => {
    const attempt = () => outcome(() => cms.users.create(tokens.admin, taro));
    const results = await Promise.all([attempt(), attempt(), attempt()]);
    expect(results.sort()).toEqual(["invalid", "invalid", "ok"]);
  });

  it("2 人の admin が同時に互いを無効化・降格しても、有効な admin が残る", async () => {
    await cms.users.create(tokens.admin, taro);
    const second = await cms.auth.login("taro", "password");
    for (const change of [{ active: false }, { role: "viewer" }, { active: false, password: "password2" }]) {
      const results = await Promise.all([
        outcome(() => cms.users.update(tokens.admin, "taro", change)),
        outcome(() => cms.users.update(second, "admin", change)),
      ]);
      expect(results.filter((r) => r === "ok").length).toBeLessThanOrEqual(1);
      expect(store.users.list().some((u) => u.active && u.role === "admin")).toBe(true);
    }
  });

  it("パスワードを変更すると新しいものだけが通り、値は履歴のどこにも残らない", async () => {
    await cms.users.update(tokens.admin, "editor", { password: "new-secret-value" });
    expect(await outcome(() => cms.auth.login("editor", "editor1234"))).toBe("rejected");
    expect(await outcome(() => cms.auth.login("editor", "new-secret-value"))).toBe("ok");
    const { records } = cms.history.search(tokens.admin, { page: 1 });
    const details = records.map((r) => cms.history.get(tokens.admin, r.id));
    expect(details[0]).toMatchObject({ operation: "change-password", targetLabel: "editor", changes: {} });
    expect(JSON.stringify(details)).not.toMatch(/new-secret-value|1234/);
  });
});

describe("永続化", () => {
  it("開き直してもデータが残り、固定ユーザーを重ねて登録しない", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cms-"));
    try {
      store.close();
      await start(join(dir, "nested"));
      const entry = create("a");
      await cms.users.update(tokens.admin, "viewer", { password: "changed-password" });
      store.close();
      store = openStore(join(dir, "nested"));
      cms = await createCms(store);
      expect(cms.entries.get(tokens.editor, entry.id)).toEqual(entry);
      expect(store.users.list()).toHaveLength(3);
      expect(await outcome(() => cms.auth.login("viewer", "changed-password"))).toBe("ok");
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
