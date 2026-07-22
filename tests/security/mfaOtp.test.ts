import { describe, test, expect, vi, beforeEach } from 'vitest'
import { createHash } from 'crypto'

// In-memory fake Prisma a User OTP-mezőire + kontrollálható sendSms.
const h = vi.hoisted(() => {
  interface UserRow {
    id: string
    mfaOtpHash: string | null
    mfaOtpExpiry: Date | null
    mfaOtpAttempts: number
    mfaOtpLastSentAt: Date | null
  }
  const users = new Map<string, UserRow>()
  function seed(id: string, over: Partial<UserRow> = {}): UserRow {
    const row: UserRow = {
      id, mfaOtpHash: null, mfaOtpExpiry: null, mfaOtpAttempts: 0, mfaOtpLastSentAt: null, ...over,
    }
    users.set(id, row)
    return row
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
  }
  const sms = { result: { success: true, provider: 'twilio', skipped: false } as { success: boolean; provider: string; skipped?: boolean } }
  return { users, seed, prisma, sms }
})

vi.mock('@/lib/prisma', () => ({ default: h.prisma }))
vi.mock('@/lib/sms', () => ({ sendSms: async () => h.sms.result }))

import { generateOtp, hashOtp, maskPhone, sendOtp, verifyOtp } from '../../lib/mfaOtp'

beforeEach(() => {
  h.users.clear()
  h.sms.result = { success: true, provider: 'twilio', skipped: false }
})

describe('mfaOtp — tiszta függvények', () => {
  describe('generateOtp', () => {
    test('mindig pontosan 6 számjegy', () => {
      for (let i = 0; i < 2000; i++) {
        expect(generateOtp()).toMatch(/^\d{6}$/)
      }
    })

    test('vezető nullákat is megtart (zero-pad)', () => {
      const codes = Array.from({ length: 2000 }, () => generateOtp())
      expect(codes.some(c => c.startsWith('0'))).toBe(true)
    })
  })

  describe('hashOtp', () => {
    test('determinisztikus és 64 hex karakter (sha256)', () => {
      const hash = hashOtp('123456')
      expect(hash).toMatch(/^[0-9a-f]{64}$/)
      expect(hashOtp('123456')).toBe(hash)
    })

    test('eltérő kód → eltérő hash', () => {
      expect(hashOtp('123456')).not.toBe(hashOtp('654321'))
    })

    test('peppered (H2) — NEM sima sha256(kód)', () => {
      const plain = createHash('sha256').update('123456').digest('hex')
      expect(hashOtp('123456')).not.toBe(plain)
    })
  })

  describe('maskPhone', () => {
    test('csak az eleje és vége látszik, a közepe maszkolt', () => {
      const masked = maskPhone('+36301234567')
      expect(masked).toBe('+3630****67')
      expect(masked).not.toContain('12345')
    })
  })
})

describe('sendOtp', () => {
  test('sikeres küldés → ok + maszkolt szám, OTP-állapot mentve', async () => {
    h.seed('u-send-ok')
    const res = await sendOtp('u-send-ok', '+36301234567')
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.maskedPhone).toBe('+3630****67')
    const row = h.users.get('u-send-ok')!
    expect(row.mfaOtpHash).toMatch(/^[0-9a-f]{64}$/)
    expect(row.mfaOtpExpiry!.getTime()).toBeGreaterThan(Date.now())
    expect(row.mfaOtpAttempts).toBe(0)
    expect(row.mfaOtpLastSentAt).not.toBeNull()
  })

  test('cooldown (60s-en belül) → error cooldown, nincs új kód', async () => {
    h.seed('u-cooldown', { mfaOtpLastSentAt: new Date() })
    const res = await sendOtp('u-cooldown', '+36301234567')
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error).toBe('cooldown')
      expect(res.retryAfterSec).toBeGreaterThan(0)
    }
    expect(h.users.get('u-cooldown')!.mfaOtpHash).toBeNull()
  })

  test('SMS nem elérhető (skipped) → sms_unavailable, NINCS állapotmentés', async () => {
    h.seed('u-skip')
    h.sms.result = { success: true, provider: 'none', skipped: true }
    const res = await sendOtp('u-skip', '+36301234567')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('sms_unavailable')
    const row = h.users.get('u-skip')!
    expect(row.mfaOtpHash).toBeNull()
    expect(row.mfaOtpLastSentAt).toBeNull()
  })

  test('rate limit 3/10perc → 4. küldés rate_limited', async () => {
    h.seed('u-rl')
    h.sms.result = { success: true, provider: 'none', skipped: true } // skipped → lastSentAt sosem áll be → cooldown nem blokkol
    const r1 = await sendOtp('u-rl', '+36301234567')
    const r2 = await sendOtp('u-rl', '+36301234567')
    const r3 = await sendOtp('u-rl', '+36301234567')
    const r4 = await sendOtp('u-rl', '+36301234567')
    expect(r1.ok).toBe(false)
    if (!r1.ok) expect(r1.error).toBe('sms_unavailable')
    expect(r4.ok).toBe(false)
    if (!r4.ok) {
      expect(r4.error).toBe('rate_limited')
      expect(r4.retryAfterSec).toBeGreaterThan(0)
    }
    void r2; void r3
  })
})

describe('verifyOtp', () => {
  test('helyes kód → ok, OTP-állapot ürül', async () => {
    h.seed('u-ok', { mfaOtpHash: hashOtp('111111'), mfaOtpExpiry: new Date(Date.now() + 60_000), mfaOtpAttempts: 0 })
    const res = await verifyOtp('u-ok', '111111')
    expect(res.ok).toBe(true)
    const row = h.users.get('u-ok')!
    expect(row.mfaOtpHash).toBeNull()
    expect(row.mfaOtpExpiry).toBeNull()
    expect(row.mfaOtpAttempts).toBe(0)
  })

  test('rossz kód → invalid + attempts++', async () => {
    h.seed('u-wrong', { mfaOtpHash: hashOtp('111111'), mfaOtpExpiry: new Date(Date.now() + 60_000), mfaOtpAttempts: 0 })
    const res = await verifyOtp('u-wrong', '000000')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('invalid')
    expect(h.users.get('u-wrong')!.mfaOtpAttempts).toBe(1)
  })

  test('lejárt kód → expired (helyes kóddal is)', async () => {
    h.seed('u-exp', { mfaOtpHash: hashOtp('111111'), mfaOtpExpiry: new Date(Date.now() - 1000), mfaOtpAttempts: 0 })
    const res = await verifyOtp('u-exp', '111111')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('expired')
  })

  test('attempt cap (5) → too_many_attempts (helyes kóddal is)', async () => {
    h.seed('u-cap', { mfaOtpHash: hashOtp('111111'), mfaOtpExpiry: new Date(Date.now() + 60_000), mfaOtpAttempts: 5 })
    const res = await verifyOtp('u-cap', '111111')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('too_many_attempts')
  })

  test('nincs pending kód → invalid', async () => {
    h.seed('u-none')
    const res = await verifyOtp('u-none', '111111')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('invalid')
  })
})
