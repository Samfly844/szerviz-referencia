// TOTP (RFC 6238) — külső függőség nélkül, Node crypto-val (HMAC-SHA1, 6 számjegy, 30s lépés).

import { createHmac, randomBytes, timingSafeEqual } from 'crypto'

const DIGITS = 6
const PERIOD = 30
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567' // RFC 4648 base32

export function base32Encode(buf: Buffer): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of buf) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch)
    if (idx === -1) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

/** Új random base32 secret (20 bájt → 32 karakter). */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20))
}

function hotp(secret: string, counter: number): string {
  const key = base32Decode(secret)
  const buf = Buffer.alloc(8)
  // 64-bites big-endian counter
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0)
  buf.writeUInt32BE(counter >>> 0, 4)
  const hmac = createHmac('sha1', key).update(buf).digest()
  const offset = hmac[hmac.length - 1] & 0xf
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)
  return (code % 10 ** DIGITS).toString().padStart(DIGITS, '0')
}

/**
 * TOTP kód ellenőrzése ±`window` lépés tűréssel (óra-eltérés). Konstans-idejű összevetés.
 */
export function verifyTotpCode(secret: string, code: string, window = 1): boolean {
  const cleaned = (code || '').replace(/\s/g, '')
  if (!/^\d{6}$/.test(cleaned)) return false
  const counter = Math.floor(Date.now() / 1000 / PERIOD)
  for (let i = -window; i <= window; i++) {
    const expected = hotp(secret, counter + i)
    const a = Buffer.from(expected)
    const b = Buffer.from(cleaned)
    if (a.length === b.length && timingSafeEqual(a, b)) return true
  }
  return false
}

/** otpauth:// URI a QR-kódhoz (authenticator app importja). */
export function buildOtpauthUrl(secret: string, account: string, issuer = 'VideoCheck'): string {
  const enc = encodeURIComponent
  return `otpauth://totp/${enc(issuer)}:${enc(account)}?secret=${secret}&issuer=${enc(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${PERIOD}`
}
