// SUPERADMIN auth helper — kettős védelem:
//   1) User.role === 'SUPERADMIN' a DB-ben
//   2) User.email szerepel az ADMIN_EMAILS env változóban (vesszővel elválasztott lista)
//
// Defense in depth: ha valaki DB-írási joghoz jut (pl. SQL injection),
// az env nélkül nem tud SUPERADMIN-ként belépni. Ha az env szivárog,
// role nélkül szintén nem.

const SUPERADMIN_ROLE = 'SUPERADMIN'

export function getAdminEmailWhitelist(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? ''
  return new Set(
    raw
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean),
  )
}

export function isAdminEmail(email: string): boolean {
  const list = getAdminEmailWhitelist()
  if (list.size === 0) return false
  return list.has(email.toLowerCase())
}

export interface AdminCandidate {
  id: string
  email: string
  role: string
  deactivatedAt: Date | null
}

export function isEligibleAdmin(user: AdminCandidate | null): boolean {
  if (!user) return false
  if (user.deactivatedAt) return false
  if (user.role !== SUPERADMIN_ROLE) return false
  if (!isAdminEmail(user.email)) return false
  return true
}

export { SUPERADMIN_ROLE }
