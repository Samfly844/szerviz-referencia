// Login-idejű MFA-kód ellenőrzés dispatcher: TOTP / SMS-OTP / tartalék kód.
// A login route ezen keresztül egységesen ellenőrzi a 2. lépésben beküldött kódot.

import prisma from './prisma'
import { decryptSecret, encryptSecret, needsRotation } from './secretBox'
import { verifyTotpCode } from './totp'
import { verifyOtp } from './mfaOtp'
import { verifyBackupCode } from './mfaBackupCodes'

export type MfaMethod = 'totp' | 'sms' | 'backup'

export interface MfaVerifyUser {
  id: string
  totpSecret: string | null
  totpEnabledAt: Date | null
  mfaSmsEnabledAt: Date | null
}

/**
 * A választott módszerrel ellenőrzi a kódot. Csak akkor fogad el egy módszert, ha az aktív
 * (a backup kód minden aktív MFA-nál működik fallbackként). Konstans-idejű / egyszer-használatos
 * garanciák a hívott lib-ekben (verifyTotpCode timing-safe, verifyOtp attempt-cap, verifyBackupCode atomi).
 */
export async function verifyMfaCode(user: MfaVerifyUser, code: string, method: MfaMethod): Promise<boolean> {
  if (method === 'totp') {
    if (!user.totpEnabledAt) return false
    const secret = decryptSecret(user.totpSecret)
    const ok = !!secret && verifyTotpCode(secret, code)
    // Lazy kulcs-rotáció: sikeres ellenőrzés után a legacy (JWT_SECRET-derivált) kulcsú
    // secretet átírjuk az elsődleges TOTP_ENC_KEY-jel titkosított formára.
    if (ok && secret && needsRotation(user.totpSecret)) {
      await prisma.user.update({ where: { id: user.id }, data: { totpSecret: encryptSecret(secret) } })
        .catch(() => { /* a rotáció best-effort — a login sikerét nem blokkolja */ })
    }
    return ok
  }
  if (method === 'sms') {
    if (!user.mfaSmsEnabledAt) return false
    const res = await verifyOtp(user.id, code)
    return res.ok
  }
  if (method === 'backup') {
    const res = await verifyBackupCode(user.id, code)
    return res.ok
  }
  return false
}
