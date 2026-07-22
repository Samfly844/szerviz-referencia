// SMS-alapú 2FA OTP-k a SUPERADMIN belépéshez.
//
// Biztonsági szempontok:
//   - 6 jegyű numerikus kód (crypto.randomInt — biased nélkül)
//   - 5 perc TTL
//   - Hash-elve tárolva (peppered HMAC-SHA256 — lib/mfaPepper.ts — hogy egy DB-leak
//     esetén a 6-jegyű kódtér ne legyen offline visszafejthető pár másodperc alatt)
//   - timingSafeEqual a hash összehasonlításhoz
//   - Max 5 próba per OTP rekord — utána consumed (elfogyasztva mint hibás)
//   - Per-user rate limit: óránként max 5 OTP request

import { randomInt, timingSafeEqual } from 'crypto'
import prisma from './prisma'
import { pepperedHash } from './mfaPepper'

export const OTP_TTL_MS = 5 * 60 * 1000
export const OTP_MAX_ATTEMPTS = 5
export const OTP_LENGTH = 6

// Pending cookie név — a jelszó OK után, OTP verify előtti köztes állapot
export const ADMIN_OTP_PENDING_COOKIE = 'szerviz_admin_otp_pending'
export const ADMIN_OTP_PENDING_PURPOSE = 'admin_otp_pending'

export function generateOtpCode(): string {
  // randomInt(0, 1_000_000) egyenletes eloszlással ad 0-999999 közöttit
  return String(randomInt(0, 1_000_000)).padStart(OTP_LENGTH, '0')
}

function hashCode(code: string): string {
  return pepperedHash(code)
}

/**
 * Új OTP rekord létrehozása. Visszaadja a nyers kódot (csak ekkor — SMS-be).
 * A korábbi nem-fogyasztott OTP-ket invalidálja ugyanazon user-nek.
 */
export async function createAdminOtp(userId: string, ip: string | null): Promise<{ code: string; id: string }> {
  // Régi még élő OTP-k invalidálása (consumed-ra állítva) — single-OTP-per-admin policy
  await prisma.adminOtp.updateMany({
    where: { userId, consumedAt: null, expiresAt: { gt: new Date() } },
    data: { consumedAt: new Date() },
  })

  const code = generateOtpCode()
  const record = await prisma.adminOtp.create({
    data: {
      userId,
      codeHash: hashCode(code),
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
      ip,
    },
  })

  return { code, id: record.id }
}

interface VerifyResult {
  ok: boolean
  reason?: 'NOT_FOUND' | 'EXPIRED' | 'CONSUMED' | 'TOO_MANY_ATTEMPTS' | 'INVALID_CODE'
}

/**
 * Verifikálja az OTP-t. A hibás próbák száma nőttetve. Sikeres ellenőrzés
 * után a rekord consumedAt-ra kerül — egyszer használatos.
 */
export async function verifyAdminOtp(userId: string, code: string): Promise<VerifyResult> {
  // Legutolsó, még élő OTP rekord — egy user-nek egyszerre csak egy aktív
  const otp = await prisma.adminOtp.findFirst({
    where: { userId, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  })

  if (!otp) return { ok: false, reason: 'NOT_FOUND' }
  if (otp.expiresAt < new Date()) return { ok: false, reason: 'EXPIRED' }
  if (otp.attemptCount >= OTP_MAX_ATTEMPTS) {
    // Védelmi okból elfogyasztjuk hogy újabb próbák ne lehessenek
    await prisma.adminOtp.update({
      where: { id: otp.id },
      data: { consumedAt: new Date() },
    })
    return { ok: false, reason: 'TOO_MANY_ATTEMPTS' }
  }

  const providedHash = hashCode(code.trim())
  const storedHash = otp.codeHash

  // timingSafeEqual: a tárolt és a megadott hash összehasonlítása konstans időben
  const providedBuf = Buffer.from(providedHash, 'hex')
  const storedBuf = Buffer.from(storedHash, 'hex')
  const match = providedBuf.length === storedBuf.length && timingSafeEqual(providedBuf, storedBuf)

  if (!match) {
    await prisma.adminOtp.update({
      where: { id: otp.id },
      data: { attemptCount: { increment: 1 } },
    })
    return { ok: false, reason: 'INVALID_CODE' }
  }

  await prisma.adminOtp.update({
    where: { id: otp.id },
    data: { consumedAt: new Date() },
  })
  return { ok: true }
}

/**
 * Megnézi, hogy egy admin SMS 2FA-ra szorul-e. Két feltétel:
 *   1) SMS_ENABLED=true és provider != 'none'
 *   2) Az admin user-nek van phone mezője
 *
 * Ha bármelyik hiányzik, a 2FA átugorható (audit log: ADMIN_OTP_SKIPPED).
 */
export function isSmsTwoFactorAvailable(userPhone: string | null | undefined): boolean {
  if (!userPhone || !userPhone.trim()) return false
  const enabled = process.env.SMS_ENABLED === 'true'
  const provider = (process.env.SMS_PROVIDER || 'none').toLowerCase()
  return enabled && provider !== 'none'
}

export function buildOtpSmsMessage(code: string): string {
  // Rövid, lényegre törő. Nem említi az appot konkrétan biztonsági okból
  // (SMS plaintextben utazik, ne fedjük fel a szolgáltatást explicit).
  return `Admin belepteto kod: ${code}. 5 percig ervenyes. Ne add ki senkinek!`
}
