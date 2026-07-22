// Felvétel (videó/fotó) retenciós szabályok — workshop-szinten konfigurálható.
//
// Alapértelmezett: 5 év (1825 nap) — PONTOSAN megegyezik a korábbi, hardcoded
// FIVE_YEARS_MS konstanssal (app/api/cron/cleanup/route.ts korábbi verziója:
// `5 * 365 * 24 * 60 * 60 * 1000` ms = 1825 nap). Migráció után SENKI viselkedése
// nem változik, amíg a workshop tulajdonosa be nem állít egy egyedi értéket
// (User.felvetelRetentionDays) — lásd docs/VEZENYLESI_TERV_KOCKAZATCSOKKENTES.md WS3.1.
//
// Pure függvények — prisma/DB nélkül tesztelhetők (tests/unit/retention.test.ts).

import { isClosedStatus } from './felvetelStatus'

export const FELVETEL_RETENTION_DEFAULT_DAYS = 1825 // 5 × 365 nap — a korábbi FIVE_YEARS_MS-sel bitre azonos
export const FELVETEL_RETENTION_MIN_DAYS = 30 // ennél rövidebb tiltott — véletlen azonnali törlés elleni védelem
export const FELVETEL_RETENTION_MAX_DAYS = 3650 // 10 év — ésszerű felső korlát (engineering safety cap, nem üzleti szabály)

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * A ténylegesen érvényes retenciós napok száma: az egyedi (workshop-szintű)
 * beállítás, vagy — ha nincs egyedi érték (null/undefined) — az 5 éves alapértelmezett.
 *
 * Defenzív korlátozás: ha a tárolt érték valamiért (pl. jövőbeli bug, kézi DB-módosítás)
 * a megengedett sávon kívül esne, a purge-oldalon SOSEM szabad ennél kevesebb napot
 * alkalmazni, mint a minimum — ezért itt clamp-eljük, ne bízzunk kizárólag az
 * írás-oldali (API/Zod) validációban egy visszafordíthatatlan törlési logikánál.
 */
export function effectiveRetentionDays(felvetelRetentionDays: number | null | undefined): number {
  if (felvetelRetentionDays == null) return FELVETEL_RETENTION_DEFAULT_DAYS
  return Math.min(FELVETEL_RETENTION_MAX_DAYS, Math.max(FELVETEL_RETENTION_MIN_DAYS, felvetelRetentionDays))
}

/** A vágási dátum: ennél régebbi (createdAt <= cutoff) felvétel jogosult a törlésre (a státusz-feltétel mellett). */
export function retentionCutoffDate(days: number, now: Date = new Date()): Date {
  return new Date(now.getTime() - days * DAY_MS)
}

/** Napok → kerekített évek, kizárólag a UI megjelenítéshez ("≈ 5 év" segédszöveg). */
export function retentionDaysToApproxYears(days: number): number {
  return Math.round((days / 365) * 10) / 10
}

export interface RetentionUserInput {
  id: string
  felvetelRetentionDays: number | null
}

export interface RetentionGroup {
  days: number
  cutoff: Date
  userIds: string[]
}

/**
 * A cron-purge N+1-mentes csoportosítása: az EGYEDI (nem null) retenciót beállító
 * workshopokat a saját napértékük szerint csoportokba rendezi, hogy a hívó legfeljebb
 * (egyedi napértékek száma) db `felvetel.findMany` hívást indítson — NEM egy külön
 * lekérdezést minden egyes userre. A null-retenciós (alapértelmezett) workshopokat a
 * hívó (app/api/cron/cleanup/route.ts) EGYETLEN globális lekérdezéssel kezeli, ez a
 * függvény csak az egyedi beállítású usereket csoportosítja.
 */
export function groupCustomRetentionUsers(
  users: RetentionUserInput[],
  now: Date = new Date(),
): RetentionGroup[] {
  const map = new Map<number, string[]>()
  for (const u of users) {
    if (u.felvetelRetentionDays == null) continue
    const days = effectiveRetentionDays(u.felvetelRetentionDays)
    const arr = map.get(days)
    if (arr) arr.push(u.id)
    else map.set(days, [u.id])
  }
  return [...map.entries()].map(([days, userIds]) => ({
    days,
    cutoff: retentionCutoffDate(days, now),
    userIds,
  }))
}

export interface PurgeCandidate {
  createdAt: Date
  statusz: string
}

/**
 * Egy felvétel akkor jogosult törlésre, ha (a) a retenciós idő lejárt ÉS (b) a
 * hozzá tartozó munka LEZÁRT állapotban van (`isClosedStatus` — lib/felvetelStatus.ts,
 * jelenleg: szamlazott | elutasitva). Élő (nem lezárt) munkalaphoz kötött felvétel
 * SOSEM törölhető, függetlenül attól, hogy a retenciós idő már lejárt — a törlés
 * csak azután esedékes, hogy a munka lezárul.
 *
 * Ez a függvény a DB-szintű where-szűrés MELLETT, extra (belt-and-suspenders) védelemként
 * hívandó közvetlenül a tényleges törlés előtt — visszafordíthatatlan műveletnél ez a
 * plusz, nulla-költségű ellenőrzés megéri.
 */
export function isPurgeEligible(f: PurgeCandidate, cutoff: Date): boolean {
  return f.createdAt.getTime() <= cutoff.getTime() && isClosedStatus(f.statusz)
}
