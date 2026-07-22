// Partner admin jogosultság — SUPERADMIN adhatja nagyobb cégeknek a
// /admin/partner-admins felületen. A grant a User.partnerAdminGrantedAt mezőt
// állítja (null = nincs jogosultság, timestamp = aktív).
//
// EZ A FÁJL AZ EGYETLEN OLVASÁSI PONT (single source of truth). Ha bárhol
// érvényesíteni kell a partner admin jogosultságot (szervezeti riportok,
// több telephely, telephelyek közti munkatárs-nézet), MINDIG ezt a helpert
// használd — soha ne olvasd közvetlenül a partnerAdminGrantedAt mezőt.

import { NextResponse } from 'next/server'
import prisma from './prisma'
import { getSession } from './session'

export interface PartnerAdminFlag {
  partnerAdminGrantedAt: Date | null
}

/**
 * Igaz, ha a felhasználónak aktív partner admin jogosultsága van.
 * @param user legalább a partnerAdminGrantedAt mezőt tartalmazó objektum
 */
export function isPartnerAdmin(user: PartnerAdminFlag | null | undefined): boolean {
  return !!user?.partnerAdminGrantedAt
}

export interface OrgLocation {
  id: string
  email: string
  name: string | null
  company: string | null
  createdAt: Date
  deactivatedAt: Date | null
}

/**
 * A partner admin (szervezet-fej) alá tartozó telephely-fiókok.
 * Egy telephely = OWNER User, amelynek parentOrgId = orgHeadId.
 * Rendezés: cégnév / név szerint.
 */
export async function getOrgLocations(orgHeadId: string): Promise<OrgLocation[]> {
  return prisma.user.findMany({
    where: { parentOrgId: orgHeadId },
    orderBy: [{ company: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      email: true,
      name: true,
      company: true,
      createdAt: true,
      deactivatedAt: true,
    },
  })
}

/**
 * Csak a telephely-fiókok ID-jai (aggregált lekérdezésekhez: felvételek,
 * számlák, időpontok szűrése userId IN (...) alapján).
 * A szervezet-fej saját fiókja IS beleszámít (a head maga is működő szerviz lehet).
 */
export async function getOrgScopeUserIds(orgHeadId: string): Promise<string[]> {
  const locations = await prisma.user.findMany({
    where: { parentOrgId: orgHeadId },
    select: { id: true },
  })
  return [orgHeadId, ...locations.map(l => l.id)]
}

export type PartnerAdminApiUser = {
  id: string
  email: string
  role: string
  partnerAdminGrantedAt: Date | null
  deactivatedAt: Date | null
}

export type PartnerAdminGuard =
  | { error: NextResponse }
  | { user: PartnerAdminApiUser }

/**
 * API-guard partner admin végpontokhoz. Visszatérés:
 *  - { error: NextResponse }  → 401 (nincs session) vagy 403 (nem aktív partner admin OWNER)
 *  - { user }                 → a hívó partner admin alapadatai
 * A hívó oldalon: `if ('error' in guard) return guard.error`.
 */
export async function requirePartnerAdminApi(): Promise<PartnerAdminGuard> {
  const session = await getSession()
  if (!session) {
    return { error: NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 }) }
  }
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, role: true, partnerAdminGrantedAt: true, deactivatedAt: true },
  })
  if (!user || user.deactivatedAt || user.role !== 'OWNER' || !isPartnerAdmin(user)) {
    return { error: NextResponse.json({ error: 'Nincs jogosultság' }, { status: 403 }) }
  }
  return { user }
}
