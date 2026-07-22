import { describe, test, expect, vi, beforeEach } from 'vitest'
import { createHash } from 'crypto'

// In-memory fake Prisma: User.mfaBackupCodes (string[]) + atomi $queryRaw (array_remove).
const h = vi.hoisted(() => {
  interface UserRow { id: string; mfaBackupCodes: string[]; mfaBackupCodesGeneratedAt: Date | null }
  const users = new Map<string, UserRow>()
  function seedUser(id: string, codes: string[]): UserRow {
    const row: UserRow = { id, mfaBackupCodes: [...codes], mfaBackupCodesGeneratedAt: new Date() }
    users.set(id, row)
    return row
  }
  const prisma = {
    // A verifyBackupCode így hívja: UPDATE ... array_remove(..., ${hash}) WHERE id=${userId} AND ${hash}=ANY(...)
    // values sorrend: [hash, userId, hash]. A fake ugyanazt a szemantikát adja, mint a Postgres array_remove.
    $queryRaw: async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      const hash = values[0] as string
      const userId = values[1] as string
      const row = users.get(userId)
      if (!row || !row.mfaBackupCodes.includes(hash)) return []
      row.mfaBackupCodes = row.mfaBackupCodes.filter(c => c !== hash)
      return [{ remaining: row.mfaBackupCodes.length }]
    },
    user: {
      update: async ({ where: { id }, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const r = users.get(id)!
        Object.assign(r, data)
        return r
      },
    },
  }
  return { users, seedUser, prisma }
})

vi.mock('@/lib/prisma', () => ({ default: h.prisma }))

import { generateBackupCodes, hashBackupCode, verifyBackupCode, clearBackupCodes } from '../../lib/mfaBackupCodes'

beforeEach(() => { h.users.clear() })

describe('mfaBackupCodes — generálás / hash', () => {
  test('8 db kód, XXXX-XXXX formátum, nincs félreérthető karakter (I/O/0/1)', () => {
    const { plain } = generateBackupCodes()
    expect(plain).toHaveLength(8)
    for (const code of plain) {
      expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
      expect(code).not.toMatch(/[IO01]/)
    }
  })

  test('a kódok és a hash-ek egyediek', () => {
    const { plain, hashes } = generateBackupCodes()
    expect(new Set(plain).size).toBe(8)
    expect(new Set(hashes).size).toBe(8)
  })

  test('a hash-ek 64 hex karakter és a plain-ből kiszámíthatók', () => {
    const { plain, hashes } = generateBackupCodes()
    expect(hashes[0]).toMatch(/^[0-9a-f]{64}$/)
    expect(hashBackupCode(plain[0])).toBe(hashes[0])
  })

  test('hashBackupCode normalizál (kis/nagybetű, kötőjel, szóköz)', () => {
    const canonical = hashBackupCode('ABCD-EFGH')
    expect(hashBackupCode('abcd-efgh')).toBe(canonical)
    expect(hashBackupCode('ABCDEFGH')).toBe(canonical)
    expect(hashBackupCode(' abcd efgh ')).toBe(canonical)
  })

  test('peppered (H2) — NEM sima sha256', () => {
    const plain = createHash('sha256').update('ABCDEFGH').digest('hex')
    expect(hashBackupCode('ABCD-EFGH')).not.toBe(plain)
  })
})

describe('verifyBackupCode — egyszer használatos, atomi', () => {
  test('érvényes kód → ok + csökkenő maradék; újrahasználat → elutasítva', async () => {
    const { plain, hashes } = generateBackupCodes()
    h.seedUser('u1', hashes)

    const r1 = await verifyBackupCode('u1', plain[0])
    expect(r1.ok).toBe(true)
    if (r1.ok) expect(r1.remaining).toBe(7)

    // ugyanaz a kód másodszor → már nincs a listában
    const r2 = await verifyBackupCode('u1', plain[0])
    expect(r2.ok).toBe(false)
  })

  test('érvénytelen kód → elutasítva, a készlet változatlan', async () => {
    const { hashes } = generateBackupCodes()
    h.seedUser('u2', hashes)
    const r = await verifyBackupCode('u2', '0000-0000') // 0 sosem generálódik → biztosan érvénytelen
    expect(r.ok).toBe(false)
    expect(h.users.get('u2')!.mfaBackupCodes).toHaveLength(8)
  })

  test('több kód fogyasztása helyesen csökkenti a maradékot', async () => {
    const { plain, hashes } = generateBackupCodes()
    h.seedUser('u3', hashes)
    const a = await verifyBackupCode('u3', plain[0])
    const b = await verifyBackupCode('u3', plain[1])
    if (a.ok) expect(a.remaining).toBe(7)
    if (b.ok) expect(b.remaining).toBe(6)
  })
})

describe('clearBackupCodes', () => {
  test('üríti a készletet és a generált-időbélyeget', async () => {
    const { hashes } = generateBackupCodes()
    h.seedUser('u4', hashes)
    await clearBackupCodes('u4')
    expect(h.users.get('u4')!.mfaBackupCodes).toEqual([])
    expect(h.users.get('u4')!.mfaBackupCodesGeneratedAt).toBeNull()
  })
})
