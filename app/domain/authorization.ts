export const ROLES = ["admin", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

const ALL: readonly Role[] = ROLES;
const EDITORS: readonly Role[] = ["admin", "editor"];
const ADMINS: readonly Role[] = ["admin"];

/** 操作ごとに許可するロール。認可の判断はすべてこの表に基づく。既存のエントリの変更には、担当の制限も加わる。 */
export const PERMISSIONS = {
  "entry.view": ALL,
  "entry.create": EDITORS,
  "entry.update": EDITORS,
  "entry.delete": EDITORS,
  "entry.restore": EDITORS,
  "entry.publish": EDITORS,
  "entry.unpublish": EDITORS,
  "entry.change-owner": ADMINS,
  "history.view": ALL,
  "user.view": ADMINS,
  "user.create": ADMINS,
  "user.update": ADMINS,
} as const satisfies Record<string, readonly Role[]>;

export type Operation = keyof typeof PERMISSIONS;

export function can(role: Role, operation: Operation): boolean {
  return PERMISSIONS[operation].includes(role);
}

/** 既存のエントリを変更できるか。admin 以外は、自分が担当するエントリに限る（F-OWN-2、F-OWN-3）。 */
export function canOperateEntry(
  user: { username: string; role: Role },
  operation: Operation,
  entry: { owner: string },
): boolean {
  return can(user.role, operation) && (user.role === "admin" || entry.owner === user.username);
}

/** 担当者に指定できるか。変更する権限のない人には任せられない（F-OWN-3）。 */
export function canOwnEntries(user: { role: Role; active: boolean }): boolean {
  return user.active && can(user.role, "entry.update");
}
