import { describe, test, expect, afterEach, vi } from 'vitest'
import { verifyTotpCode, generateTotpSecret, base32Encode } from '../../lib/totp'

// RFC 6238 / RFC 4648 ismert vektor: a "12345678901234567890" ASCII secret base32-ben.
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

afterEach(() => { vi.restoreAllMocks() })

describe('TOTP (RFC 6238)', () => {
  test('base32Encode a RFC test-secretre helyes', () => {
    expect(base32Encode(Buffer.from('12345678901234567890'))).toBe(RFC_SECRET)
  })

  test('generateTotpSecret 32 karakteres base32', () => {
    const s = generateTotpSecret()
    expect(s).toMatch(/^[A-Z2-7]{32}$/)
  })

  test('érvényes kód elfogadva (T=59s → counter=1 → 287082)', () => {
    vi.spyOn(Date, 'now').mockReturnValue(59_000)
    expect(verifyTotpCode(RFC_SECRET, '287082')).toBe(true)
  })

  test('rossz kód elutasítva', () => {
    vi.spyOn(Date, 'now').mockReturnValue(59_000)
    expect(verifyTotpCode(RFC_SECRET, '000000')).toBe(false)
  })

  test('nem 6-jegyű formátum elutasítva', () => {
    expect(verifyTotpCode(RFC_SECRET, '12345')).toBe(false)
    expect(verifyTotpCode(RFC_SECRET, 'abcdef')).toBe(false)
  })
})
