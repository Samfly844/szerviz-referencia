import { describe, test, expect, vi, beforeEach } from 'vitest'

// In-memory fake Prisma a refreshToken modellre (megosztva a teszttel a manipulációhoz).
const h = vi.hoisted(() => {
  interface Row {
    id: string; jti: string; userId: string; tokenHash: string; familyId: string
    deviceId: string | null; platform: string; expiresAt: Date
    rotatedAt: Date | null; revokedAt: Date | null; createdAt: Date
  }
  const rows: Row[] = []
  const prisma = {
    refreshToken: {
      create: async ({ data }: { data: Partial<Row> }) => {
        const row = { id: data.jti as string, rotatedAt: null, revokedAt: null, createdAt: new Date(), ...data } as Row
        rows.push(row); return row
      },
      findUnique: async ({ where: { tokenHash } }: { where: { tokenHash: string } }) =>
        rows.find(r => r.tokenHash === tokenHash) ?? null,
      update: async ({ where: { id }, data }: { where: { id: string }; data: Partial<Row> }) => {
        const r = rows.find(x => x.id === id)!; Object.assign(r, data); return r
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Row> }) => {
        let count = 0
        for (const r of rows) {
          const okFamily = where.familyId ? r.familyId === where.familyId : true
          const okUser = where.userId ? r.userId === where.userId : true
          const okRevoked = where.revokedAt === null ? r.revokedAt === null : true
          if (okFamily && okUser && okRevoked) { Object.assign(r, data); count++ }
        }
        return { count }
      },
    },
  }
  return { rows, prisma }
})

vi.mock('@/lib/prisma', () => ({ default: h.prisma }))

import { issueRefreshToken, rotateRefreshToken } from '../../lib/refreshTokens'

beforeEach(() => { h.rows.length = 0 })

describe('Refresh-token rotáció + reuse-detektálás', () => {
  test('JWT-06: rotáció happy path → új, eltérő token', async () => {
    const r1 = await issueRefreshToken('user1')
    const rot = await rotateRefreshToken(r1.raw)
    expect(rot.ok).toBe(true)
    if (rot.ok) expect(rot.raw).not.toBe(r1.raw)
  })

  test('JWT-07: rotált token újrajátszása (grace-en túl) → reuse + family revoke', async () => {
    const r1 = await issueRefreshToken('user1')
    await rotateRefreshToken(r1.raw)                      // rows[0] rotált, rows[1] létrejön
    h.rows[0].rotatedAt = new Date(Date.now() - 60_000)  // 60s ezelőtt (30s grace felett)

    const replay = await rotateRefreshToken(r1.raw)
    expect(replay.ok).toBe(false)
    if (!replay.ok) {
      expect(replay.reused).toBe(true)
      // JWT-1 fix: a hívónak (app/api/auth/refresh/route.ts) ezekből kell auditálnia
      // JWT_VIOLATION-t — ha ezek hiányoznának, a reuse-audit néma maradna megint.
      expect(replay.userId).toBe('user1')
      expect(replay.familyId).toBe(r1.familyId)
      expect(replay.deviceId).toBeNull()
    }
    // a teljes family visszavonva (az utód token is)
    expect(h.rows[1].revokedAt).not.toBeNull()
  })

  test('grace-en belüli párhuzamos refresh (több tab) → új token, NINCS revoke', async () => {
    const r1 = await issueRefreshToken('user1')
    await rotateRefreshToken(r1.raw)                     // rotatedAt = most
    const second = await rotateRefreshToken(r1.raw)      // 30s grace-en belül
    expect(second.ok).toBe(true)
    expect(h.rows[1].revokedAt).toBeNull()               // a family NEM revoke-olt
  })

  test('visszavont token → elutasítva', async () => {
    const r1 = await issueRefreshToken('user1')
    h.rows[0].revokedAt = new Date()
    expect((await rotateRefreshToken(r1.raw)).ok).toBe(false)
  })

  test('lejárt token → elutasítva', async () => {
    const r1 = await issueRefreshToken('user1')
    h.rows[0].expiresAt = new Date(Date.now() - 1000)
    expect((await rotateRefreshToken(r1.raw)).ok).toBe(false)
  })
})
