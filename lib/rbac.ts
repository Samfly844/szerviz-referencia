// RBAC action-mátrix (2. réteg) — a szerepkör → engedélyezett műveletek egyetlen forrása.
// Deny-by-default: ismeretlen szerepkör/művelet → tilt. Tiszta modul (kliens is importálja).
//
// Hatókör: CSAK mutáció (write/manage). Az olvasás nem korlátozott.

export type Role = 'SUPERADMIN' | 'OWNER' | 'MECHANIC' | 'RECEPTIONIST' | 'VIEWER'

export type Action =
  | 'felvetel:write'
  | 'appointment:write'
  | 'invoice:write'
  | 'ajanlat:write'
  | 'alkatresz:write'
  | 'auto:write'
  | 'settings:manage'
  | 'employee:manage'
  | 'billing:manage'

const MATRIX: Record<Role, Set<Action> | '*'> = {
  SUPERADMIN: '*',
  OWNER: '*',
  RECEPTIONIST: new Set<Action>([
    'felvetel:write', 'appointment:write', 'invoice:write',
    'ajanlat:write', 'alkatresz:write', 'auto:write',
  ]),
  MECHANIC: new Set<Action>([
    'felvetel:write', 'ajanlat:write', 'alkatresz:write', 'auto:write',
  ]),
  VIEWER: new Set<Action>([]),
}

export function roleCan(role: string, action: Action): boolean {
  const grants = MATRIX[role as Role]
  if (!grants) return false
  return grants === '*' || grants.has(action)
}

// Központi szerepkör-címkék (a UI-ban szétszórt magyar nevek egyetlen forrása).
export const ROLE_LABELS: Record<Role, string> = {
  SUPERADMIN: 'Adminisztrátor',
  OWNER: 'Tulajdonos',
  RECEPTIONIST: 'Munkafelvevő',
  MECHANIC: 'Szerelő',
  VIEWER: 'Megfigyelő',
}

export function roleLabel(role: string): string {
  return ROLE_LABELS[role as Role] ?? role
}
