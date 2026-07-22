// MFA tartalék (recovery) kódok — egyszer használatos, HMAC-elve tárolva (H2).
// A plaintext kódokat CSAK a generáláskor adjuk vissza; utána már csak a hash él.

import { randomInt } from 'crypto'
import prisma from './prisma'
import { pepperedHash } from './mfaPepper'

const BACKUP_CODE_COUNT = 8
const GROUP_LEN = 4
// Félreérthető karakterek (I, O, 0, 1) nélkül — kézzel begépelhető.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function randomGroup(): string {
  let out = ''
  for (let i = 0; i < GROUP_LEN; i++) out += ALPHABET[randomInt(0, ALPHABET.length)]
  return out
}

/** Kanonikus alak: csupa nagybetű, csak alfanumerikus (kötőjel/szóköz/kisbetű mindegy). */
function canonical(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** HMAC-SHA256(pepper, kanonikus kód) hex (H2). */
export function hashBackupCode(code: string): string {
  return pepperedHash(canonical(code))
}

/**
 * Új készlet: 8 db `XXXX-XXXX` kód. A plaintext kódok CSAK most kerülnek vissza
 * (megjelenítés/letöltés a felhasználónak); a `hashes` megy a DB-be.
 */
export function generateBackupCodes(): { plain: string[]; hashes: string[] } {
  const plain = new Set<string>()
  while (plain.size < BACKUP_CODE_COUNT) {
    plain.add(`${randomGroup()}-${randomGroup()}`)
  }
  const list = [...plain]
  return { plain: list, hashes: list.map(hashBackupCode) }
}

/**
 * Tartalék kód ellenőrzése + ATOMI konzumálása (H1 — TOCTOU/double-spend ellen).
 * Az `array_remove` szerver-oldalon, egy lépésben veszi ki az elemet; a `= ANY` garantálja,
 * hogy csak akkor töröl (és csak akkor ad vissza sort), ha a kód még megvolt.
 * Párhuzamos beküldésnél a 2. kérés 0 sort kap → nem használható kétszer.
 */
export async function verifyBackupCode(
  userId: string,
  code: string,
): Promise<{ ok: true; remaining: number } | { ok: false }> {
  const hash = hashBackupCode(code)
  const rows = await prisma.$queryRaw<{ remaining: number }[]>`
    UPDATE "User"
    SET "mfaBackupCodes" = array_remove("mfaBackupCodes", ${hash})
    WHERE "id" = ${userId} AND ${hash} = ANY("mfaBackupCodes")
    RETURNING COALESCE(array_length("mfaBackupCodes", 1), 0)::int AS remaining
  `
  if (rows.length === 0) return { ok: false }
  return { ok: true, remaining: Number(rows[0].remaining) }
}

/** Készlet ürítése (pl. az utolsó MFA-módszer kikapcsolásakor vagy admin reset). */
export async function clearBackupCodes(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { mfaBackupCodes: [], mfaBackupCodesGeneratedAt: null },
  })
}
