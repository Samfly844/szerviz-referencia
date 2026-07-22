import { describe, test, expect, beforeAll } from 'vitest'

beforeAll(() => {
  process.env.JWT_SECRET = 'test-secret-please-change-32chars-minimum-xxxxx'
  delete process.env.TOTP_ENC_KEY // a JWT_SECRET-ből derivált kulcsot teszteljük
})

import { encryptSecret, decryptSecret, needsRotation } from '../../lib/secretBox'

describe('secretBox — AES-256-GCM titok-titkosítás', () => {
  test('encrypt → decrypt roundtrip', () => {
    const plain = 'GEZDGNBVGY3TQOJQ'
    const enc = encryptSecret(plain)
    expect(enc).not.toContain(plain)            // a ciphertext nem tartalmazza a plaint
    expect(decryptSecret(enc)).toBe(plain)
  })

  test('két titkosítás eltérő ciphertextet ad (random IV)', () => {
    expect(encryptSecret('same')).not.toBe(encryptSecret('same'))
  })

  test('manipulált ciphertext (auth-tag mismatch) → null', () => {
    const enc = encryptSecret('titok')
    const [iv, tag, ct] = enc.split('.')
    const tamperedCt = (ct[0] === 'A' ? 'B' : 'A') + ct.slice(1)
    expect(decryptSecret(`${iv}.${tag}.${tamperedCt}`)).toBeNull()
  })

  test('null/üres → null', () => {
    expect(decryptSecret(null)).toBeNull()
    expect(decryptSecret('rossz-formatum')).toBeNull()
  })
})

describe('secretBox — kulcs-rotáció (TOTP_ENC_KEY bevezetése)', () => {
  test('legacy (JWT-derivált) ciphertext olvasható marad az új kulcs beállítása után, és rotálandónak jelződik', () => {
    // 1) Titkosítás a legacy kulccsal (nincs TOTP_ENC_KEY)
    delete process.env.TOTP_ENC_KEY
    const legacyEnc = encryptSecret('GEZDGNBVGY3TQOJQ')
    expect(needsRotation(legacyEnc)).toBe(false) // primary == legacy, nincs teendő

    // 2) Új elsődleges kulcs bevezetése
    process.env.TOTP_ENC_KEY = Buffer.alloc(32, 7).toString('base64')
    try {
      // A régi ciphertext a fallback kulccsal továbbra is visszafejthető
      expect(decryptSecret(legacyEnc)).toBe('GEZDGNBVGY3TQOJQ')
      // ...de rotálandó
      expect(needsRotation(legacyEnc)).toBe(true)
      // Az új titkosítás már az elsődleges kulccsal készül → nem rotálandó
      const freshEnc = encryptSecret('GEZDGNBVGY3TQOJQ')
      expect(needsRotation(freshEnc)).toBe(false)
      expect(decryptSecret(freshEnc)).toBe('GEZDGNBVGY3TQOJQ')
      // Legacy plaintext (pl. régi szamlazzApiKey) szintén rotálandó
      expect(needsRotation('szlahu-plaintext-api-kulcs')).toBe(true)
    } finally {
      delete process.env.TOTP_ENC_KEY
    }
  })
})
