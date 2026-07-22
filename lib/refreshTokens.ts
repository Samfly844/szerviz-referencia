// Web refresh-token rotáció (1. réteg).
//
//  - A nyers tokent CSAK kiadáskor adjuk vissza; a DB-ben SHA-256 hash van.
//  - Minden használat ROTÁL: a régit "rotated"-re állítjuk, újat adunk ugyanabban a family-ben.
//  - Egy már rotált token újrajátszása a GRACE ablakon TÚL = token-lopás → a teljes family revoke.
//  - A grace ablak (30s) a párhuzamos refresh-eket (több böngészőfül) tűri hamis-kijelentkeztetés nélkül.

import { createHash, randomBytes, randomUUID } from 'crypto'
import prisma from './prisma'

export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 nap
const ROTATION_GRACE_MS = 30_000

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export interface IssuedRefresh {
  raw: string
  jti: string
  familyId: string
  expiresAt: Date
}

export async function issueRefreshToken(
  userId: string,
  deviceId: string | null = null,
  platform = 'web',
  familyId: string = randomUUID(),
): Promise<IssuedRefresh> {
  const raw = randomBytes(32).toString('hex')
  const jti = randomUUID()
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS)
  await prisma.refreshToken.create({
    data: { jti, userId, tokenHash: sha(raw), familyId, deviceId, platform, expiresAt },
  })
  return { raw, jti, familyId, expiresAt }
}

export type RotateResult =
  | { ok: true; userId: string; raw: string; expiresAt: Date }
  | { ok: false; reused?: boolean; userId?: string; familyId?: string; deviceId?: string | null }

export async function rotateRefreshToken(raw: string): Promise<RotateResult> {
  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash: sha(raw) } })
  if (!existing || existing.revokedAt || existing.expiresAt < new Date()) return { ok: false }

  if (existing.rotatedAt) {
    const ageMs = Date.now() - existing.rotatedAt.getTime()
    if (ageMs > ROTATION_GRACE_MS) {
      // Valódi újrajátszás (lopás) → az egész family visszavonása.
      await prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      // A hívó (app/api/auth/refresh/route.ts) auditál JWT_VIOLATION-ként — ehhez
      // szükséges a userId/familyId/deviceId, mert itt (lib/refreshTokens.ts) nincs
      // headers()/ip hozzáférés, a hívónál már van (lásd ws2-coverage-audit.md JWT-1).
      return { ok: false, reused: true, userId: existing.userId, familyId: existing.familyId, deviceId: existing.deviceId }
    }
    // Jóindulatú párhuzamos refresh (több fül) → új token ugyanabban a family-ben, revoke nélkül.
    const next = await issueRefreshToken(existing.userId, existing.deviceId, existing.platform, existing.familyId)
    return { ok: true, userId: existing.userId, raw: next.raw, expiresAt: next.expiresAt }
  }

  const next = await issueRefreshToken(existing.userId, existing.deviceId, existing.platform, existing.familyId)
  await prisma.refreshToken.update({ where: { id: existing.id }, data: { rotatedAt: new Date() } })
  return { ok: true, userId: existing.userId, raw: next.raw, expiresAt: next.expiresAt }
}

export async function revokeRefreshToken(raw: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: sha(raw), revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

export async function revokeUserRefreshTokens(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  })
}
