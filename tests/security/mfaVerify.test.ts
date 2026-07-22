import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

// Kombinált fake Prisma: OTP-mezők (verifyOtp) + tartalék kódok ($queryRaw, verifyBackupCode).
const h = vi.hoisted(() => {
  interface Row {
    id: string
    mfaOtpHash: string | null
    mfaOtpExpiry: Date | null
    mfaOtpAttempts: number
    mfaOtpLastSentAt: Date | null
    mfaBackupCodes: string[]
  }
  const users = new Map<string, Row>()
  function seed(id: string, over: Partial<Row> = {}): Row {
    const r: Row = { id, mfaOtpHash: null, mfaOtpExpiry: null, mfaOtpAttempts: 0, mfaOtpLastSentAt: null, mfaBackupCodes: [], ...over }
    users.set(id, r)
    return r
  }
  const prisma = {
    user: {
      findUnique: async ({ where: { id } }: { where: { id: string } }) => users.get(id) ?? null,
      update: async ({ where: { id }, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const r = users.get(id)!
        const rec = r as unknown as Record<string, unknown>
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === 'object' && 'increment' in (v as object)) {
            rec[k] = (Number(rec[k]) || 0) + (v as { increment: number }).increment
          } else {
            rec[k] = v
          }
        }
        return r
      },
    },
    $queryRaw: async (_s: TemplateStringsArray, ...vals: unknown[]) => {
      const hash = vals[0] as string
      const userId = vals[1] as string
      const r = users.get(userId)
      if (!r || !r.mfaBackupCodes.includes(hash)) return []
      r.mfaBackupCodes = r.mfaBackupCodes.filter(c => c !== hash)
      return [{ remaining: r.mfaBackupCodes.length }]
    },
  }
  return { users, seed, prisma }
})

vi.mock('@/lib/prisma', () => ({ default: h.prisma }))

import { verifyMfaCode } from '../../lib/mfaVerify'
import { hashOtp } from '../../lib/mfaOtp'
import { generateBackupCodes } from '../../lib/mfaBackupCodes'
import { encryptSecret } from '../../lib/secretBox'

// RFC 6238 ismert vektor (mint a totp.test.ts-ben): T=59s → counter=1 → 287082.
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

beforeEach(() => { h.users.clear() })
afterEach(() => { vi.restoreAllMocks() })

describe('verifyMfaCode — login dispatcher', () => {
  test('totp: érvényes kód → true', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(59_000)
    const user = { id: 't1', totpSecret: encryptSecret(RFC_SECRET), totpEnabledAt: new Date(0), mfaSmsEnabledAt: null }
    expect(await verifyMfaCode(user, '287082', 'totp')).toBe(true)
  })

  test('totp: ha nincs bekapcsolva (totpEnabledAt null) → false (gating)', async () => {
    const user = { id: 't2', totpSecret: encryptSecret(RFC_SECRET), totpEnabledAt: null, mfaSmsEnabledAt: null }
    expect(await verifyMfaCode(user, '287082', 'totp')).toBe(false)
  })

  test('sms: érvényes OTP → true', async () => {
    h.seed('s1', { mfaOtpHash: hashOtp('123456'), mfaOtpExpiry: new Date(Date.now() + 60_000) })
    const user = { id: 's1', totpSecret: null, totpEnabledAt: null, mfaSmsEnabledAt: new Date() }
    expect(await verifyMfaCode(user, '123456', 'sms')).toBe(true)
  })

  test('sms: ha nincs bekapcsolva (mfaSmsEnabledAt null) → false (gating)', async () => {
    const user = { id: 's2', totpSecret: null, totpEnabledAt: null, mfaSmsEnabledAt: null }
    expect(await verifyMfaCode(user, '123456', 'sms')).toBe(false)
  })

  test('backup: érvényes kód → true, másodjára (egyszer használatos) → false', async () => {
    const { plain, hashes } = generateBackupCodes()
    h.seed('b1', { mfaBackupCodes: hashes })
    const user = { id: 'b1', totpSecret: null, totpEnabledAt: null, mfaSmsEnabledAt: new Date() }
    expect(await verifyMfaCode(user, plain[0], 'backup')).toBe(true)
    expect(await verifyMfaCode(user, plain[0], 'backup')).toBe(false)
  })
})
