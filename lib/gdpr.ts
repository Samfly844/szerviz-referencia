import prisma from '@/lib/prisma'
import { invalidatePasswordCache } from '@/lib/session'
import { revokeUserApiTokens } from '@/lib/apiTokens'
import { revokeUserRefreshTokens } from '@/lib/refreshTokens'
import { audit } from '@/lib/audit'
import { logger } from '@/lib/observability/logger'

/**
 * GDPR adatexport összeállítása egy adott felhasználóra (gépileg olvasható JSON).
 * Közös forrás a self-service (`/api/gdpr/export`) és az admin-export számára.
 */
export async function buildGdprExport(userId: string) {
  const [user, felvetelek, appointments, autos] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, name: true, company: true, phone: true,
        role: true, createdAt: true, updatedAt: true,
        emailVerifiedAt: true,
      },
    }),
    prisma.felvetel.findMany({
      where: { userId },
      select: {
        id: true, rendszam: true, alvazsszam: true,
        ugyfelNev: true, ugyfelEmail: true, ugyfelTelefon: true,
        keszito: true, statusz: true, megjegyzes: true,
        fajlok: true, createdAt: true, updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.appointment.findMany({
      where: { userId },
      select: {
        id: true, datum: true, idotartamPerc: true,
        ugyfelNev: true, ugyfelEmail: true, ugyfelTelefon: true,
        rendszam: true, statusz: true, megjegyzes: true, createdAt: true,
      },
      orderBy: { datum: 'desc' },
    }),
    prisma.auto.findMany({
      where: { userId },
      select: {
        id: true, rendszam: true, marka: true, tipus: true,
        evjarat: true, alvazsszam: true, createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return {
    exportedAt: new Date().toISOString(),
    exportVersion: '1.0',
    gdprNote: 'Ez a fájl tartalmazza a felhasználó összes személyes adatát, amelyet a rendszerünk tárol. Az adatok JSON formátumban találhatók, gépileg olvasható formában.',
    user,
    recordings: felvetelek,
    appointments,
    vehicles: autos,
  }
}

/**
 * GDPR „right to erasure" pipeline egy adott felhasználóra.
 *
 * SZÁNDÉKOSAN NEM azonnali hard-cascade törlés (egy munkatárs törlése a cascade miatt
 * a műhely felvételeit is vinné). Helyette: azonnali hozzáférés-megvonás (deaktiválás +
 * minden session visszavonása) + a User-rekord SAJÁT PII-mezőinek azonnali anonimizálása
 * (szerepkörtől függetlenül — a GDPR törlés nem várhat a purge-cronra). OWNER-nél emellett
 * a meglévő purge-pipeline is ütemezésre kerül a MŰHELY operatív adataira (felvételek/autók/
 * R2-fájlok, subscription.dataDeletesAt = most → a cron törli őket; Stripe előfizetés
 * lemondása) — ez a rész marad halasztott, mert egy másik cascade-törlés (üzleti adatok)
 * dolga, nem az owner saját PII-jáé.
 *
 * A `deactivatedReason` MINDIG 'gdpr_erasure' — erre épül az isUserGdprErased webhook-guard.
 * Közös forrás a self-service (`/api/gdpr/delete`) és az admin-törlés számára.
 */
export async function eraseUser(
  userId: string,
  opts: { deactivatedBy: string; actorEmail: string; reason?: string; ip?: string | null; userAgent?: string | null },
): Promise<{ role: string }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, workshopId: true },
  })
  if (!user) throw new Error('user_not_found')

  const now = new Date()

  // 1) Azonnali deaktiválás — a checkUserAccess innentől minden kérést tilt.
  await prisma.user.update({
    where: { id: user.id },
    data: { deactivatedAt: now, deactivatedBy: opts.deactivatedBy, deactivatedReason: 'gdpr_erasure' },
  })

  // 2) Minden session visszavonása (web JWT cache + refresh + mobil API tokenek).
  invalidatePasswordCache(user.id)
  await revokeUserRefreshTokens(user.id)
  await revokeUserApiTokens(user.id)

  // 3) SAJÁT PII azonnali anonimizálása — OWNER-re és munkatársra egyaránt vonatkozik.
  await prisma.user.update({
    where: { id: user.id },
    data: {
      email: `erased-${user.id}@deleted.local`,
      name: null,
      company: null,
      phone: null,
      passwordHash: 'gdpr-erased',
      deviceFingerprint: null,
      registrationIp: null,
      totpSecret: null,
      totpEnabledAt: null,
      emailVerifyToken: null,
      emailVerifyTokenExpiry: null,
      passwordResetToken: null,
      passwordResetTokenExpiry: null,
    },
  })

  // 4) OWNER: a MŰHELY operatív adatainak (felvételek/autók/R2) purge-ütemezése.
  //    (REFERENCIA/DEMO: a fizetési előfizetés-lemondás lépés el lett távolítva.)
  if (user.role === 'OWNER') {
    await prisma.simplePayOrder.updateMany({
      where: { userId: user.id, status: 'PENDING' },
      data: { status: 'CANCELLED_GDPR' },
    })
    await prisma.subscription.updateMany({
      where: { userId: user.id, dataPurgedAt: null },
      data: { dataDeletesAt: now },
    })
  }

  await audit({
    userId: user.id,
    workshopId: user.workshopId ?? user.id,
    actorEmail: opts.actorEmail,
    action: 'USER_DEACTIVATE',
    entity: 'User',
    entityId: user.id,
    details: { kind: 'GDPR_ERASURE_REQUEST', role: user.role, reason: opts.reason ?? null },
    ip: opts.ip ?? null,
    userAgent: opts.userAgent ?? null,
  })

  return { role: user.role }
}

/**
 * Webhook sink-guard: igaz, ha a felhasználó GDPR-törlést kért.
 *
 * A fizetési webhookoknak (Stripe, SimplePay) TILOS reaktiválniuk az előfizetést
 * vagy visszaállítaniuk a `dataDeletesAt` / `dataPurgedAt` mezőket erre a felhasználóra,
 * mert ez némán visszacsinálná az `app/api/cron/cleanup` által ütemezett purge-ot,
 * és a felhasználó adatai a megőrzési ablakon túl bennmaradnának a rendszerben.
 *
 * Az `app/api/gdpr/delete` először deaktiválja a felhasználót (`deactivatedAt`,
 * `deactivatedReason='gdpr_erasure'`), ezért a sinkek ezt a függvényt hívva
 * fail-closed módon viselkednek bármilyen késleltetett webhook-ra.
 */
export async function isUserGdprErased(userId: string): Promise<boolean> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { deactivatedAt: true, deactivatedReason: true },
  })
  return !!u?.deactivatedAt && u.deactivatedReason === 'gdpr_erasure'
}
