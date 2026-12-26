// ユーザー管理のルール（F-USER-1〜3）
module users {
  type Role = Admin | Editor | Viewer
  type User = { role: Role, active: bool }

  pure val NAMES = Set("a", "b", "c", "d")
  pure val ROLES = Set(Admin, Editor, Viewer)

  var users: str -> User
  // 直前の操作の操作者と対象。対象 "" は作成または初期状態
  var lastActor: str
  var lastTarget: str

  pure def isActiveAdmin(all_users: str -> User, name: str): bool =
    all_users.keys().contains(name) and all_users.get(name).active and all_users.get(name).role == Admin

  pure def hasActiveAdmin(all_users: str -> User): bool =
    all_users.keys().exists(n => isActiveAdmin(all_users, n))

  action init = all {
    users' = Map("a" -> { role: Admin, active: true }, "b" -> { role: Admin, active: true }),
    lastActor' = "",
    lastTarget' = "",
  }

  action create(actor: str, name: str, role: Role): bool = all {
    isActiveAdmin(users, actor),
    not(users.keys().contains(name)),
    users' = users.put(name, { role: role, active: true }),
    lastActor' = actor,
    lastTarget' = "",
  }

  action change(actor: str, target: str, value: User): bool = all {
    isActiveAdmin(users, actor),
    users.keys().contains(target),
    actor != target,
    hasActiveAdmin(users.put(target, value)),
    users' = users.put(target, value),
    lastActor' = actor,
    lastTarget' = target,
  }

  action changeRole(actor: str, target: str, role: Role): bool = all {
    users.keys().contains(target),
    change(actor, target, { ...users.get(target), role: role }),
  }

  action setActive(actor: str, target: str, active: bool): bool = all {
    users.keys().contains(target),
    change(actor, target, { ...users.get(target), active: active }),
  }

  action step = {
    nondet actor = NAMES.oneOf()
    nondet target = NAMES.oneOf()
    any {
      { nondet role = ROLES.oneOf() any { create(actor, target, role), changeRole(actor, target, role) } },
      { nondet active = Set(true, false).oneOf() setActive(actor, target, active) },
    }
  }

  // (a) 有効な admin が常に 1 人以上
  val activeAdminExists = hasActiveAdmin(users)
  // (b) 自分自身への変更は起きない
  val noSelfChange = lastTarget == "" or lastActor != lastTarget
  val inv = activeAdminExists and noSelfChange

  // 2 人の admin が互いを無効化しようとすると、後の操作は操作者が無効なので拒否される
  run mutualDeactivationTest =
    init.then(setActive("a", "b", false)).then(setActive("b", "a", false)).fail()

  run selfDemotionTest = init.then(changeRole("a", "a", Viewer)).fail()
}
