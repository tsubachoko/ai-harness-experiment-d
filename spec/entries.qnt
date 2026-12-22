// エントリと変更履歴の状態遷移（F-ENTRY-*, F-HIST-4〜6）
module entries {
  type Content = { slug: str, body: int, published: bool }
  type Entry = { content: Content, version: int }
  type Op = Create | Update | Delete | Restore
  type Record = { id: int, op: Op, version: int, content: Content }

  pure val IDS = Set(1, 2, 3)
  pure val SLUGS = Set("a", "b")
  pure val BODIES = Set(0, 1, 2)

  var live: int -> Entry
  var history: List[Record]
  // 直前の履歴。単調増加（消えない・書き換わらない）の確認に使う
  var previous: List[Record]

  pure def without(entries: int -> Entry, id: int): int -> Entry =
    entries.keys().exclude(Set(id)).mapBy(k => entries.get(k))

  pure def slugFree(entries: int -> Entry, id: int, slug: str): bool =
    entries.keys().forall(k => k == id or entries.get(k).content.slug != slug)

  pure def recordsOf(records: List[Record], id: int): List[Record] =
    records.select(r => r.id == id)

  pure def applyRecord(state: int -> Entry, r: Record): int -> Entry =
    if (r.op == Delete) without(state, r.id)
    else state.put(r.id, { content: r.content, version: r.version })

  pure def replay(records: List[Record]): int -> Entry =
    records.foldl(Map(), applyRecord)

  action commit(entries: int -> Entry, r: Record): bool = all {
    live' = entries,
    history' = history.append(r),
    previous' = history,
  }

  action init = all { live' = Map(), history' = [], previous' = [] }

  action create(id: int, slug: str, body: int): bool = all {
    recordsOf(history, id).length() == 0,
    slugFree(live, id, slug),
    val c = { slug: slug, body: body, published: false }
    commit(live.put(id, { content: c, version: 1 }), { id: id, op: Create, version: 1, content: c }),
  }

  // loaded は編集を始めたときに読み込んだ version
  action update(id: int, loaded: int, slug: str, body: int): bool = all {
    live.keys().contains(id),
    live.get(id).version == loaded,
    slugFree(live, id, slug),
    val c = { slug: slug, body: body, published: live.get(id).content.published }
    val v = live.get(id).version + 1
    commit(live.put(id, { content: c, version: v }), { id: id, op: Update, version: v, content: c }),
  }

  action togglePublish(id: int): bool = all {
    live.keys().contains(id),
    val e = live.get(id)
    val c = { ...e.content, published: not(e.content.published) }
    val v = e.version + 1
    commit(live.put(id, { content: c, version: v }), { id: id, op: Update, version: v, content: c }),
  }

  // 削除は version を消費しない（削除した version を記録する）
  action delete(id: int): bool = all {
    live.keys().contains(id),
    val e = live.get(id)
    commit(without(live, id), { id: id, op: Delete, version: e.version, content: e.content }),
  }

  // slug と published は最新の値を保ち、body だけを過去の時点に戻す
  action restore(id: int, index: int): bool = all {
    val mine = recordsOf(history, id)
    all {
      index >= 0,
      index < mine.length(),
      val last = mine[mine.length() - 1]
      val c = { ...last.content, body: mine[index].content.body }
      val v = last.version + 1
      all {
        slugFree(live, id, c.slug),
        commit(live.put(id, { content: c, version: v }), { id: id, op: Restore, version: v, content: c }),
      },
    },
  }

  action step = {
    nondet id = IDS.oneOf()
    nondet slug = SLUGS.oneOf()
    nondet body = BODIES.oneOf()
    nondet loaded = 1.to(6).oneOf()
    nondet index = 0.to(6).oneOf()
    any {
      create(id, slug, body),
      update(id, loaded, slug, body),
      togglePublish(id),
      delete(id),
      restore(id, index),
    }
  }

  // (a) 履歴を古い順に適用した結果 = 現在の状態
  val historyMatchesState = replay(history) == live

  // (b) 生存エントリの slug は一意
  val slugUnique = live.keys().forall(a => live.keys().forall(b =>
    a == b or live.get(a).content.slug != live.get(b).content.slug))

  // (c) 履歴は追記のみ
  val historyAppendOnly = and {
    history.length() >= previous.length(),
    previous.indices().forall(i => history[i] == previous[i]),
  }

  // (d) version は 1 から始まり、削除を除く操作ごとに 1 増える
  val versionIncrements = IDS.forall(id => {
    val mine = recordsOf(history, id)
    mine.indices().forall(i =>
      if (i == 0) mine[i].version == 1
      else if (mine[i].op == Delete) mine[i].version == mine[i - 1].version
      else mine[i].version == mine[i - 1].version + 1)
  })

  val inv = and { historyMatchesState, slugUnique, historyAppendOnly, versionIncrements }

  run staleUpdateRejectedTest =
    init.then(create(1, "a", 0)).then(update(1, 1, "a", 1)).then(update(1, 1, "a", 2)).fail()

  run restoreAfterDeleteTest =
    init.then(create(1, "a", 0)).then(update(1, 1, "a", 1)).then(delete(1)).then(restore(1, 0))
      .expect(live.get(1) == { content: { slug: "a", body: 0, published: false }, version: 3 })

  run restoreRejectedWhenSlugReusedTest =
    init.then(create(1, "a", 0)).then(delete(1)).then(create(2, "a", 1)).then(restore(1, 0)).fail()
}
