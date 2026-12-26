export const ROLES = ["admin", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

const ALL: readonly Role[] = ROLES;
const EDITORS: readonly Role[] = ["admin", "editor"];
const ADMINS: readonly Role[] = ["admin"];

/** 操作ごとに許可するロール。認可の判断はすべてこの表に基づく。 */
export const PERMISSIONS = {
  "entry.view": ALL,
  "entry.create": EDITORS,
  "entry.update": EDITORS,
  "entry.delete": EDITORS,
  "entry.restore": EDITORS,
  "entry.publish": EDITORS,
  "entry.unpublish": EDITORS,
  "history.view": ALL,
  "user.view": ADMINS,
  "user.create": ADMINS,
  "user.update": ADMINS,
} as const satisfies Record<string, readonly Role[]>;

export type Operation = keyof typeof PERMISSIONS;

export function can(role: Role, operation: Operation): boolean {
  return PERMISSIONS[operation].includes(role);
}
