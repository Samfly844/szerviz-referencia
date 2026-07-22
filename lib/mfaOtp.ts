// SMS-alapú egyszeri kód (OTP) MFA — generálás, hash, küldés, ellenőrzés.
// A kód SOHA nem kerül plaintextként tárolásra vagy logolásra.
// Hash: HMAC-SHA256(pepper) (H2 hardening a sima sha256 helyett) — ha a DB szivárog,
// a kód a szerver-oldali pepper nélkül nem fejthető vissza.

import { randomInt, timingSafeEqual } from 'crypto'
import { headers } from 'next/headers'
import prisma from './prisma'
import { rateLimit } from './rateLimit'
import { sendSms } from './sms'
import { pepperedHash } from './mfaPepper'
import { audit } from './audit'

const OTP_DIGITS = 6
export const OTP_TTL_MS = 5 * 60_000 // 5 perc
export const OTP_MAX_ATTEMPTS = 5
export const OTP_RESEND_COOLDOWN_MS = 60_000 // 60s a küldések közt

/** 6 számjegyű kód, kriptográfiailag erős, vezető nullákkal. */
export function generateOtp(): string {
  return randomInt(0, 10 ** OTP_DIGITS).toString().padStart(OTP_DIGITS, '0')
}

/** HMAC-SHA256(pepper, kód) hex — determinisztikus, peppered (H2). */
export function hashOtp(code: string): string {
  return pepperedHash(code)
}

/** Konstans-idejű hash-összevetés (CLAUDE.md konvenció). */
export function otpHashEquals(storedHex: string, code: string): boolean {
  const expected = Buffer.from(storedHex, 'hex')
  const actual = Buffer.from(hashOtp(code), 'hex')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

/** Megjelenítéshez: csak az eleje és vége látszik (pl. +3630****67). */
export function maskPhone(phone: string): string {
  if (phone.length <= 7) return phone.slice(0, 2) + '****'
  return phone.slice(0, 5) + '****' + phone.slice(-2)
}

export type SendOtpResult =
  | { ok: true; maskedPhone: string }
  | { ok: false; error: 'cooldown' | 'rate_limited' | 'sms_unavailable'; retryAfterSec?: number }

/**
 * OTP generálása és kiküldése a megadott számra.
 * Sorrend: cooldown (lastSentAt) → rate limit → generál → KÜLD → csak siker után ment állapotot.
 * Ha az SMS nem megy ki (skipped/sikertelen) → NEM mentünk állapotot (a verifikáció-kapuzott
 * bekapcsolás alapja: nincs kód → nincs verify → nincs MFA-aktiválás).
 */
export async function sendOtp(userId: string, phone: string): Promise<SendOtpResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { mfaOtpLastSentAt: true },
  })

  if (user?.mfaOtpLastSentAt) {
    const elapsed = Date.now() - user.mfaOtpLastSentAt.getTime()
    if (elapsed < OTP_RESEND_COOLDOWN_MS) {
      return { ok: false, error: 'cooldown', retryAfterSec: Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000) }
    }
  }

  const rl = rateLimit(`mfa:otp:send:${userId}`, 3, 10 * 60_000)
  if (!rl.ok) {
    // 1.3.1 kiegészítés (ws2-coverage-audit.md, MEDIUM): egy KÖZÖS belső limit 3 hívóból
    // (login, mfa/sms/send, mfa/sms/setup) — itt centralizálva, ne 3 helyen duplikálva.
    // `headers()` a route handler kontextusból elérhető (lib/authorize.ts azonos mintája);
    // best-effort, ha a hívó nem valódi HTTP-kontextusban fut (pl. teszt), a catch elnyeli.
    try {
      const h = await headers()
      void audit({
        userId, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: userId,
        details: { endpoint: 'mfaOtp.sendOtp', scope: 'user' },
        ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
        userAgent: h.get('user-agent'),
      })
    } catch { /* best-effort */ }
    return { ok: false, error: 'rate_limited', retryAfterSec: rl.retryAfterSec }
  }

  const code = generateOtp()
  const sms = await sendSms({
    to: phone,
    message: `A VideoCheck hitelesítő kódod: ${code} (5 percig érvényes)`,
    critical: true,
  })
  // skipped (provider=none) is "nem ment ki" → kezeljük sikertelenként.
  if (!sms.success || sms.skipped) {
    return { ok: false, error: 'sms_unavailable' }
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      mfaOtpHash: hashOtp(code),
      mfaOtpExpiry: new Date(Date.now() + OTP_TTL_MS),
      mfaOtpAttempts: 0,
      mfaOtpLastSentAt: new Date(),
    },
  })
  return { ok: true, maskedPhone: maskPhone(phone) }
}

export type VerifyOtpResult =
  | { ok: true }
  | { ok: false; error: 'invalid' | 'expired' | 'too_many_attempts' }

/**
 * OTP ellenőrzése: lejárat + attempt-cap (5) + konstans-idejű hash-összevetés.
 * Siker → az OTP-állapot ürül (egyszer használatos). Hiba → attempts++.
 * A kód SOHA nem kerül logolásra.
 */
export async function verifyOtp(userId: string, code: string): Promise<VerifyOtpResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { mfaOtpHash: true, mfaOtpExpiry: true, mfaOtpAttempts: true },
  })

  if (!user?.mfaOtpHash || !user.mfaOtpExpiry) return { ok: false, error: 'invalid' }
  if (user.mfaOtpExpiry.getTime() < Date.now()) return { ok: false, error: 'expired' }
  if ((user.mfaOtpAttempts ?? 0) >= OTP_MAX_ATTEMPTS) return { ok: false, error: 'too_many_attempts' }

  if (!otpHashEquals(user.mfaOtpHash, code)) {
    await prisma.user.update({ where: { id: userId }, data: { mfaOtpAttempts: { increment: 1 } } })
    return { ok: false, error: 'invalid' }
  }

  await prisma.user.update({
    where: { id: userId },
    data: { mfaOtpHash: null, mfaOtpExpiry: null, mfaOtpAttempts: 0, mfaOtpLastSentAt: null },
  })
  return { ok: true }
}
