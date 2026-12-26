// エントリ・公開版・担当者と変更履歴の状態遷移（F-ENTRY-*, F-HIST-4〜6, F-PUB-*, F-OWN-*）
module entries {
  type Content = { slug: str, body: int }
  // published は publishedVersion。0 は非公開（null）を表す
  type Entry = { content: Content, version: int, published: int, owner: str }
  type Op = Create | Update | Delete | Restore | Publish | Unpublish | ChangeOwner
  // owner は操作後の担当者。published は履歴に持たず、操作の種類と version から決まる
  type Record = { op: Op, version: int, content: Content, owner: str, actor: str }

  pure val IDS = Set(1, 2)
  pure val SLUGS = Set("a", "b")
  pure val BODIES = Set(0, 1, 2)
  pure val ADMIN = "admin"
  pure val USERS = Set(ADMIN, "e1", "e2")

  var live: int -> Entry
  // 公開エンドポイントが返す本文
  var served: int -> int
  // エントリごとの履歴（古い順）
  var history: int -> List[Record]
  // 直前の履歴と、直前に操作したエントリ（0 はなし）。すべての状態で不変条件を調べるので、
  // 追記のみ・version の増え方・担当の制限は、直前の 1 操作だけを調べれば全体について成り立つ
  var previous: int -> List[Record]
  var changed: int

  pure def without(entries: int -> a, id: int): int -> a =
    entries.keys().exclude(Set(id)).mapBy(k => entries.get(k))

  pure def slugFree(entries: int -> Entry, id: int, slug: str): bool =
    entries.keys().forall(k => k == id or entries.get(k).content.slug != slug)

  pure def allowed(actor: str, owner: str): bool = actor == ADMIN or actor == owner

  pure val NONE = { content: { slug: "", body: 0 }, version: 0, published: 0, owner: "" }

  // 履歴を適用する。deleted のときは存在しない
  pure def replay(records: List[Record]): { entry: Entry, deleted: bool } =
    records.foldl({ entry: NONE, deleted: true }, (state, r) => {
      val published =
        if (r.op == Publish) r.version
        else if (r.op == Unpublish or r.op == Delete) 0
        else state.entry.published
      {
        entry: { content: r.content, version: r.version, published: published, owner: r.owner },
        deleted: r.op == Delete,
      }
    })

  action record(id: int, e: Entry, op: Op, actor: str): bool = all {
    history' = history.set(id, history.get(id).append(
      { op: op, version: e.version, content: e.content, owner: e.owner, actor: actor })),
    previous' = history,
    changed' = id,
  }

  action commit(id: int, e: Entry, op: Op, actor: str): bool = all {
    live' = live.put(id, e),
    served' = if (op == Publish) served.put(id, e.content.body)
              else if (e.published == 0) without(served, id)
              else served,
    record(id, e, op, actor),
  }

  action init = all {
    live' = Map(),
    served' = Map(),
    history' = IDS.mapBy(_ => []),
    previous' = IDS.mapBy(_ => []),
    changed' = 0,
  }

  action create(actor: str, id: int, slug: str, body: int): bool = all {
    history.get(id).length() == 0,
    slugFree(live, id, slug),
    commit(id, { content: { slug: slug, body: body }, version: 1, published: 0, owner: actor }, Create, actor),
  }

  // loaded は編集を始めたときに読み込んだ version
  action update(actor: str, id: int, loaded: int, slug: str, body: int): bool = all {
    live.keys().contains(id),
    val e = live.get(id)
    all {
      allowed(actor, e.owner),
      e.version == loaded,
      slugFree(live, id, slug),
      commit(id, { ...e, content: { slug: slug, body: body }, version: e.version + 1 }, Update, actor),
    },
  }

  // 公開・非公開・担当者変更は version を増やさない
  action publish(actor: str, id: int, loaded: int): bool = all {
    live.keys().contains(id),
    val e = live.get(id)
    all {
      allowed(actor, e.owner),
      e.version == loaded,
      commit(id, { ...e, published: e.version }, Publish, actor),
    },
  }

  action unpublish(actor: str, id: int): bool = all {
    live.keys().contains(id),
    val e = live.get(id)
    all {
      allowed(actor, e.owner),
      commit(id, { ...e, published: 0 }, Unpublish, actor),
    },
  }

  action changeOwner(actor: str, id: int, owner: str): bool = all {
    live.keys().contains(id),
    actor == ADMIN,
    commit(id, { ...live.get(id), owner: owner }, ChangeOwner, actor),
  }

  // 削除は version を消費しない（削除した version を記録する）
  action delete(actor: str, id: int): bool = all {
    live.keys().contains(id),
    val e = live.get(id)
    all {
      allowed(actor, e.owner),
      live' = without(live, id),
      served' = without(served, id),
      record(id, e, Delete, actor),
    },
  }

  // body だけを過去の時点に戻す。公開版は変えず、削除済みなら非公開で復元した人の担当にする
  action restore(actor: str, id: int, index: int): bool = all {
    val mine = history.get(id)
    all {
      index >= 0,
      index < mine.length(),
      val last = mine[mine.length() - 1]
      val e = if (live.keys().contains(id)) live.get(id)
              else { content: last.content, version: last.version, published: 0, owner: actor }
      all {
        allowed(actor, last.owner),
        slugFree(live, id, last.content.slug),
        val c = { ...last.content, body: mine[index].content.body }
        commit(id, { ...e, content: c, version: last.version + 1 }, Restore, actor),
      },
    },
  }

  // 古い version からの保存と公開は拒否されて状態を変えないので、下の run だけで確かめる
  action edit(actor: str, id: int, slug: str, body: int): bool = all {
    live.keys().contains(id),
    update(actor, id, live.get(id).version, slug, body),
  }

  // 動作が成り立たないと、Quint は囲んでいる nondet をすべての組み合わせで引き直す。
  // そのため nondet は、使う動作の中だけに、成り立つ範囲を狭めて置く
  action step = {
    nondet actor = USERS.oneOf()
    nondet id = IDS.oneOf()
    any {
      {
        nondet slug = SLUGS.oneOf()
        nondet body = BODIES.oneOf()
        any { create(actor, id, slug, body), edit(actor, id, slug, body) }
      },
      all { live.keys().contains(id), publish(actor, id, live.get(id).version) },
      unpublish(actor, id),
      { nondet owner = USERS.oneOf() changeOwner(actor, id, owner) },
      delete(actor, id),
      { nondet index = 0.to(history.get(id).length() - 1).oneOf() restore(actor, id, index) },
    }
  }

  // (a) 履歴を古い順に適用した結果 = 現在の状態（publishedVersion と owner を含む）
  val historyMatchesState = IDS.forall(id => {
    val state = replay(history.get(id))
    if (state.deleted) not(live.keys().contains(id))
    else live.keys().contains(id) and live.get(id) == state.entry
  })

  // (b) 生存エントリの slug は一意
  val slugUnique = live.keys().forall(a => live.keys().forall(b =>
    a == b or live.get(a).content.slug != live.get(b).content.slug))

  // (c) 履歴は追記のみ（操作したエントリに 1 件増えるだけ）
  val historyAppendOnly = IDS.forall(id =>
    val before = previous.get(id)
    val after = history.get(id)
    if (id == changed) after.length() == before.length() + 1 and after.slice(0, before.length()) == before
    else after == before)

  // (d) version は 1 から始まり、内容を保存する操作ごとに 1 増え、それ以外では変わらない
  val versionIncrements = changed == 0 or {
    val mine = history.get(changed)
    val r = mine[mine.length() - 1]
    if (mine.length() == 1) r.version == 1
    else {
      val before = mine[mine.length() - 2].version
      if (r.op == Update or r.op == Restore) r.version == before + 1 else r.version == before
    }
  }

  // (e) 配信するのは公開中のエントリだけで、本文は publishedVersion の時点のもの
  val servedMatchesPublishedVersion = and {
    served.keys() == live.keys().filter(id => live.get(id).published != 0),
    served.keys().forall(id => {
      val e = live.get(id)
      e.published <= e.version and
        history.get(id).select(r => r.version == e.published)[0].content.body == served.get(id)
    }),
  }

  // (f) admin 以外の操作は、作成を除き、操作前（削除済みなら削除時点）の担当者によるものだけ
  val onlyOwnerChanges = changed == 0 or {
    val before = previous.get(changed)
    val after = history.get(changed)
    val actor = after[after.length() - 1].actor
    actor == ADMIN or before.length() == 0 or
      (before[before.length() - 1].owner == actor and after[after.length() - 1].op != ChangeOwner)
  }

  val inv = and {
    historyMatchesState, slugUnique, historyAppendOnly, versionIncrements,
    servedMatchesPublishedVersion, onlyOwnerChanges,
  }

  run staleUpdateRejectedTest =
    init.then(create("e1", 1, "a", 0)).then(update("e1", 1, 1, "a", 1)).then(update("e1", 1, 1, "a", 2)).fail()

  run stalePublishRejectedTest =
    init.then(create("e1", 1, "a", 0)).then(update("admin", 1, 1, "a", 1)).then(publish("e1", 1, 1)).fail()

  run editAfterPublishKeepsServedBodyTest =
    init.then(create("e1", 1, "a", 0)).then(publish("e1", 1, 1)).then(update("e1", 1, 1, "a", 1))
      .expect(served.get(1) == 0 and live.get(1).published == 1 and live.get(1).version == 2)
      .then(restore("e1", 1, 0)).expect(live.get(1).published == 1 and live.get(1).version == 3)
      .then(publish("e1", 1, 3)).expect(live.get(1).published == 3)

  run otherEditorRejectedTest =
    init.then(create("e1", 1, "a", 0)).then(publish("e2", 1, 1)).fail()

  run restoreAfterDeleteTest =
    init.then(create("e1", 1, "a", 0)).then(update("e1", 1, 1, "a", 1)).then(publish("e1", 1, 2))
      .then(delete("e1", 1)).expect(served.keys() == Set()).then(restore("admin", 1, 0))
      .expect(live.get(1) == { content: { slug: "a", body: 0 }, version: 3, published: 0, owner: "admin" })

  run restoreByFormerOwnerRejectedTest =
    init.then(create("e1", 1, "a", 0)).then(changeOwner("admin", 1, "e2")).then(delete("e2", 1))
      .then(restore("e1", 1, 0)).fail()

  run restoreRejectedWhenSlugReusedTest =
    init.then(create("e1", 1, "a", 0)).then(delete("e1", 1)).then(create("e1", 2, "a", 1))
      .then(restore("e1", 1, 0)).fail()
}
