// 認証とセッションの失効（F-AUTH-2〜4, F-AUTH-6）
module sessions {
  type Session = { id: int, user: str }

  pure val USERS = Set("a", "b")
  pure val SESSION_IDS = 1.to(5)

  var active: str -> bool
  var sessions: Set[Session]
  var used: Set[int]
  var loggedOut: Set[int]
  // 直前に成功した操作のセッション（なければ空）
  var acted: Set[Session]

  action init = all {
    active' = USERS.mapBy(_ => true),
    sessions' = Set(),
    used' = Set(),
    loggedOut' = Set(),
    acted' = Set(),
  }

  action login(user: str, id: int): bool = all {
    active.get(user),
    not(used.contains(id)),
    sessions' = sessions.union(Set({ id: id, user: user })),
    used' = used.union(Set(id)),
    active' = active,
    loggedOut' = loggedOut,
    acted' = Set(),
  }

  action logout(id: int): bool = all {
    sessions.exists(s => s.id == id),
    sessions' = sessions.filter(s => s.id != id),
    loggedOut' = loggedOut.union(Set(id)),
    used' = used,
    active' = active,
    acted' = Set(),
  }

  // 無効化と同時に、そのユーザーのセッションをすべて消す
  action setActive(user: str, value: bool): bool = all {
    active' = active.set(user, value),
    sessions' = if (value) sessions else sessions.filter(s => s.user != user),
    used' = used,
    loggedOut' = loggedOut,
    acted' = Set(),
  }

  action act(id: int): bool = all {
    sessions.exists(s => s.id == id and active.get(s.user)),
    acted' = sessions.filter(s => s.id == id),
    sessions' = sessions,
    used' = used,
    active' = active,
    loggedOut' = loggedOut,
  }

  action step = {
    nondet user = USERS.oneOf()
    nondet id = SESSION_IDS.oneOf()
    nondet value = Set(true, false).oneOf()
    any { login(user, id), logout(id), setActive(user, value), act(id) }
  }

  // (a) 無効ユーザーのセッションで操作が成功しない
  val inactiveNeverActs = acted.forall(s => active.get(s.user))
  // (b) ログアウト後の操作が成功しない
  val loggedOutNeverActs = acted.forall(s => not(loggedOut.contains(s.id)))
  // 無効ユーザーのセッションは残らない（再有効化しても復活しない）
  val noSessionOfInactive = sessions.forall(s => active.get(s.user))
  val inv = inactiveNeverActs and loggedOutNeverActs and noSessionOfInactive

  run deactivatedSessionTest =
    init.then(login("a", 1)).then(act(1)).then(setActive("a", false)).then(act(1)).fail()

  run reactivationDoesNotReviveTest =
    init.then(login("a", 1)).then(setActive("a", false)).then(setActive("a", true)).then(act(1)).fail()

  run logoutTest = init.then(login("a", 1)).then(logout(1)).then(act(1)).fail()
}
