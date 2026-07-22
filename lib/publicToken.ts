// Központi HMAC token helper a publikus felvétel/válasz/track-file flow-khoz.
// Korábban 5 fájlban duplikálva — minden módosítás (algo csere, secret rotáció)
// így 5 helyen kellett, kockázattal hogy az egyik kimarad.

import { createHmac, timingSafeEqual } from 'crypto'

function getSecret(): string {
  const s = process.env.JWT_SECRET
  if (!s) throw new Error('JWT_SECRET nincs beállítva')
  return s
}

// Generál egy HMAC-SHA256 tokent a (userId, felvetelId) párra.
// A publikus URL-ekben (email-link, /kep, /felvetel/[id]/valasz) szerepel.
export function generateFelvetelToken(userId: string, felvetelId: string): string {
  return createHmac('sha256', getSecret())
    .update(`${userId}:${felvetelId}`)
    .digest('hex')
}

// Timing-safe összehasonlítás. Mindig ezt használd, sose === a HMAC tokeneknél.
export function verifyFelvetelToken(
  provided: string | null | undefined,
  userId: string,
  felvetelId: string,
): boolean {
  if (!provided) return false
  const expected = generateFelvetelToken(userId, felvetelId)
  if (provided.length !== expected.length) return false
  try {
    return timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  } catch {
    return false
  }
}
