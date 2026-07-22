// Közös pepper az MFA hash-eléshez (OTP + tartalék kódok) — H2 hardening.
// A secretBox.getKey() mintáját követi: dedikált env, vagy a JWT_SECRET-ből származtatva,
// így NINCS új kötelező env (a JWT_SECRET amúgy is kötelező — nincs fallback).
// A pepper szerver-oldali titok: ha a DB szivárog, a rövid kódok nem fejthetők vissza.

import { createHash, createHmac } from 'crypto'

function getPepper(): Buffer {
  const raw = process.env.MFA_OTP_PEPPER
  if (raw && raw.length >= 16) return Buffer.from(raw, 'utf8')
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('MFA_OTP_PEPPER vagy JWT_SECRET szükséges az MFA hasheléshez')
  return createHash('sha256').update('mfa-otp-pepper:' + secret).digest()
}

/** HMAC-SHA256(pepper, value) hex. */
export function pepperedHash(value: string): string {
  return createHmac('sha256', getPepper()).update(value).digest('hex')
}
