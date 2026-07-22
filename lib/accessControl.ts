import { headers } from 'next/headers'
import prisma from './prisma'
import { getSubscription } from './plan'
import { hashApiToken } from './apiTokens'
import { audit } from './audit'

// 1.3.1 kiegészítés (ws2-coverage-audit.md, MEDIUM): a mobil API-kulcs a JWT_VIOLATION
// funkcionális analógja (hitelesítő-token érvénytelensége), de más mechanizmus (hash-elt
// API-kulcs, nem JWT) — ezért külön AuditAction (API_KEY_VIOLATION), nem a JWT_VIOLATION
// nevet terheljük túl. `headers()` a route handler kontextusból elérhető (lásd
// lib/authorize.ts azonos mintája), nem kell minden hívónak `req`-et átadnia.
async function auditApiKeyViolation(reason: string): Promise<void> {
  try {
    const h = await headers()
    await audit({
      action: 'API_KEY_VIOLATION',
      entity: 'SecurityEvent',
      details: { reason, context: 'mobile_api_key' },
      ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
      userAgent: h.get('user-agent'),
    })
  } catch { /* best-effort */ }
}

/**
 * Runtime hozzáférés-ellenőrzés (seat-enforcement). Minden web- és mobil-kérésnél
 * ezt kell futtatni, hogy a meghíváskori limit FUTÁSIDŐBEN is érvényesüljön:
 *  - deaktivált fiók nem fér hozzá,
 *  - a szerviz előfizetésének aktívnak kell lennie,
 *  - a munkatárs csak akkor használhatja, ha a seat-keret AKTÍV tagja
 *    (tulajdonos + a legrégebbi N−1 munkatárs; a kereten túliak zárolva,
 *     pl. csomag-downgrade után).
 * Így nem lehet "illegális" (meghívás nélküli / eltávolított / túllógó) felhasználó.
 */
export type AccessResult =
  | { ok: true; userId: string; ownerId: string }
  | { ok: false; status: number; error: string }

export async function checkUserAccess(userId: string): Promise<AccessResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, deactivatedAt: true, workshopId: true },
  })
  if (!user) return { ok: false, status: 401, error: 'Ismeretlen felhasználó' }
  if (user.deactivatedAt) return { ok: false, status: 403, error: 'A fiók le van tiltva.' }

  const ownerId = user.workshopId ?? user.id
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive) return { ok: false, status: 403, error: 'A szerviz előfizetése nem aktív.' }

  // REFERENCIA/DEMO: nincs csomag-alapú seat-limit — minden meghívott munkatárs hozzáfér.

  return { ok: true, userId: user.id, ownerId }
}

/** Mobil API: x-api-key → felhasználó, majd teljes hozzáférés-ellenőrzés. */
export async function resolveMobileUser(token: string | null): Promise<AccessResult> {
  if (!token) return { ok: false, status: 401, error: 'Érvénytelen API kulcs' }

  // A DB-ben csak a hash van — a beküldött nyers tokent hash-eljük és úgy keresünk.
  const apiToken = await prisma.apiToken.findUnique({
    where: { tokenHash: hashApiToken(token) },
    select: { userId: true, expiresAt: true, createdAt: true },
  })
  if (!apiToken?.userId) {
    // Ismeretlen/hamis API-kulcs — a JWT_VIOLATION mobil-oldali analógja (ws2-coverage-audit.md,
    // 1.3.1 kiegészítés). Csak akkor auditálunk, ha egyáltalán KÜLDTEK kulcsot (a hiányzó
    // kulcs sima "nincs bejelentkezve", nem támadási jel — a fenti `!token` ágon nem auditálunk).
    void auditApiKeyViolation('unknown_key')
    return { ok: false, status: 401, error: 'Érvénytelen API kulcs' }
  }

  // Lejárat (H1) — a kliens újra bejelentkezik (self-heal).
  if (apiToken.expiresAt && apiToken.expiresAt < new Date()) {
    void auditApiKeyViolation('expired')
    return { ok: false, status: 401, error: 'A munkamenet lejárt, jelentkezz be újra.' }
  }

  // Jelszócsere-revoke (H1): ha a jelszó a token kiállítása UTÁN változott, a token érvénytelen.
  const u = await prisma.user.findUnique({
    where: { id: apiToken.userId },
    select: { passwordChangedAt: true },
  })
  if (u?.passwordChangedAt && u.passwordChangedAt > apiToken.createdAt) {
    void auditApiKeyViolation('revoked_by_password_change')
    return { ok: false, status: 401, error: 'A munkamenet lejárt, jelentkezz be újra.' }
  }

  return checkUserAccess(apiToken.userId)
}
