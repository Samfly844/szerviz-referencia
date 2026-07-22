// Mobil API token kezelés — biztonságos tárolás és visszavonás.
//
// Biztonsági elvek (audit H1/H2):
//  - A DB-ben CSAK SHA-256 hash tárolódik, soha a nyers token → DB-leak esetén
//    a tokenek nem használhatók fel.
//  - Minden token lejár (90 nap, rolling: minden login új tokent ad).
//  - Per-eszköz token (deviceId) → egy eszköz külön visszavonható.
//  - Jelszócsere/reset/logout/admin-deaktiválás → a tokenek törölhetők.

import { createHash, randomBytes } from 'crypto'
import prisma from './prisma'

const TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000 // 90 nap

export function hashApiToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex')
}

/**
 * Új mobil API token kiállítása. A nyers tokent CSAK itt adjuk vissza (a kliens tárolja),
 * a DB-be a hash kerül. Ugyanarra az eszközre (deviceId) a korábbi tokent felülírjuk (rotáció).
 */
export async function issueApiToken(
  userId: string,
  deviceId: string | null,
  platform = 'mobilapp',
): Promise<string> {
  const raw = randomBytes(32).toString('hex')

  // Rotáció: az adott eszköz (vagy a deviceId nélküli legacy) korábbi tokenjeit töröljük,
  // hogy ne halmozódjanak fel és egy eszközhöz egy aktív token tartozzon.
  if (deviceId) {
    await prisma.apiToken.deleteMany({ where: { userId, deviceId } })
  } else {
    await prisma.apiToken.deleteMany({ where: { userId, deviceId: null, platform } })
  }

  await prisma.apiToken.create({
    data: {
      userId,
      tokenHash: hashApiToken(raw),
      deviceId: deviceId ?? null,
      platform,
      label: platform,
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
    },
  })

  return raw
}

/** Egy felhasználó összes mobil tokenjének visszavonása (jelszócsere/reset/admin-tiltás). */
export async function revokeUserApiTokens(userId: string): Promise<void> {
  await prisma.apiToken.deleteMany({ where: { userId } })
}

/** Egyetlen token visszavonása a nyers token alapján (mobil logout). */
export async function revokeApiToken(raw: string): Promise<void> {
  await prisma.apiToken.deleteMany({ where: { tokenHash: hashApiToken(raw) } })
}
