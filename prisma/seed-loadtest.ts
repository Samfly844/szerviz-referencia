/**
 * prisma/seed-loadtest.ts
 *
 * ⚠️ CSAK a staging (`staging-loadtest` Neon branch, `szerviz-videocheck-staging` Fly app)
 *    adatbázisán futtatható. SOHA ne futtasd a prod adatbázis ellen.
 *
 * Ez a script egy FIX, DOKUMENTÁLT (tehát NEM titkos) teszt-jelszóval hoz létre
 * fixture-felhasználókat (lásd LOADTEST_PASSWORD lent) — prod ellen futtatva ez
 * valós biztonsági kockázat lenne (bárki, aki ezt a fájlt olvassa, ismerné a
 * jelszót). A guard (lásd lent) ezt hivatott megakadályozni, de a végső
 * felelősség a futtatás helyének ellenőrzése a hívó oldalán van.
 *
 * Cél: 2-tenant teszt-fixture a docs/SECURITY_TESTING_STRATEGY.md 0. szakasza
 * (16. és 20. sor) szerint, a WS4.2 k6 terhelésteszthez (Hovány-profil):
 *   Tenant A = STARTER (belső kód: VIDEOCHECK) — ownerA + mechanicA + receptionistA
 *   Tenant B = PRO      (belső kód: PROFESSIONAL) — ownerB + mechanicB
 *
 * Futtatás KIZÁRÓLAG a staging Fly konténeren belülről (ahol a DATABASE_URL már
 * a staging-loadtest Neon branch-re mutat, Fly secretként — ezt NEM olvassuk ki,
 * a Node process env-jéből automatikusan érkezik):
 *
 *   fly ssh console -a szerviz-videocheck-staging
 *   cd /app   # vagy ahova a release épült
 *   LOADTEST_SEED_CONFIRM=RUN_ON_STAGING_ONLY \
 *     npx ts-node --compiler-options '{"module":"CommonJS"}' prisma/seed-loadtest.ts
 *
 * Idempotens: `upsert` email (User) / userId (Subscription) kulcson — újrafuttatva
 * nem duplikál, csak frissíti a jelszó-hash-t/csomagot/aktiválási állapotot.
 */

import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../lib/password'

const prisma = new PrismaClient()

// ── Guard 1: explicit megerősítés kötelező ──────────────────────────────────
// Ez NEM helyettesíti az óvatosságot — csak azt akadályozza meg, hogy ez a
// script véletlenül (pl. egy másolt parancssorból, rossz shell-ből) prod ellen
// induljon el. A staging konténeren belül ezt manuálisan kell beállítani.
const REQUIRED_CONFIRM = 'RUN_ON_STAGING_ONLY'
if (process.env.LOADTEST_SEED_CONFIRM !== REQUIRED_CONFIRM) {
  console.error(
    `[ABORT] Ez a script KIZÁRÓLAG a staging adatbázison futhat.\n` +
      `Állítsd be a LOADTEST_SEED_CONFIRM=${REQUIRED_CONFIRM} env-változót, és futtasd\n` +
      `a staging Fly konténeren belülről (fly ssh console -a szerviz-videocheck-staging).`,
  )
  process.exit(1)
}

// Fix, DOKUMENTÁLT teszt-jelszó minden seedelt fixture-fióknál. Csak a
// staging-loadtest DB-n él; a staging teljes életciklusa ideiglenes (a k6
// futtatás lezárása után a Fly app + Neon branch törlendő — lásd fly.staging.toml fejléc).
export const LOADTEST_PASSWORD = 'LoadtestHovany#2026'

interface SeedUser {
  email: string
  name: string
  role: 'OWNER' | 'MECHANIC' | 'RECEPTIONIST'
  company?: string
}

// Tenant A — STARTER (VIDEOCHECK): 3 fő (owner+mechanic+receptionist) — a
// STARTER seat-limit (FEATURE_LIMITS.VIDEOCHECK.users = 2, lásd lib/pricing.ts)
// TUDATOSAN már a seedelésnél elérve/túllépve, hogy a seat-limit tesztek
// (RBAC-03/04) egy már-a-határon-lévő tenantot találjanak.
const TENANT_A_OWNER: SeedUser = {
  email: 'ownera@hovany-loadtest.internal',
  name: 'Loadtest OwnerA',
  role: 'OWNER',
  company: 'Hovány Loadtest — Tenant A (STARTER)',
}
const TENANT_A_MECHANIC: SeedUser = {
  email: 'mechanica@hovany-loadtest.internal',
  name: 'Loadtest MechanicA',
  role: 'MECHANIC',
}
const TENANT_A_RECEPTIONIST: SeedUser = {
  email: 'receptionista@hovany-loadtest.internal',
  name: 'Loadtest ReceptionistA',
  role: 'RECEPTIONIST',
}

// Tenant B — PRO (PROFESSIONAL): 2 fő (owner+mechanic).
const TENANT_B_OWNER: SeedUser = {
  email: 'ownerb@hovany-loadtest.internal',
  name: 'Loadtest OwnerB',
  role: 'OWNER',
  company: 'Hovány Loadtest — Tenant B (PRO)',
}
const TENANT_B_MECHANIC: SeedUser = {
  email: 'mechanicb@hovany-loadtest.internal',
  name: 'Loadtest MechanicB',
  role: 'MECHANIC',
}

async function upsertOwner(u: SeedUser, plan: 'VIDEOCHECK' | 'PROFESSIONAL') {
  const passwordHash = hashPassword(LOADTEST_PASSWORD)
  const now = new Date()
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

  const owner = await prisma.user.upsert({
    where: { email: u.email },
    update: {
      passwordHash,
      name: u.name,
      company: u.company,
      role: 'OWNER',
      deactivatedAt: null,
      emailVerifiedAt: now,
    },
    create: {
      email: u.email,
      passwordHash,
      name: u.name,
      company: u.company,
      role: 'OWNER',
      emailVerifiedAt: now,
      mfaBackupCodes: [],
    },
  })

  await prisma.subscription.upsert({
    where: { userId: owner.id },
    update: {
      plan,
      status: 'ACTIVE',
      currentPeriodEnd: periodEnd,
    },
    create: {
      userId: owner.id,
      plan,
      status: 'ACTIVE',
      trialEndsAt: now,
      currentPeriodEnd: periodEnd,
    },
  })

  return owner
}

async function upsertEmployee(u: SeedUser, ownerId: string) {
  const passwordHash = hashPassword(LOADTEST_PASSWORD)
  const now = new Date()

  return prisma.user.upsert({
    where: { email: u.email },
    update: {
      passwordHash,
      name: u.name,
      role: u.role,
      workshopId: ownerId,
      deactivatedAt: null,
      emailVerifiedAt: now,
    },
    create: {
      email: u.email,
      passwordHash,
      name: u.name,
      role: u.role,
      workshopId: ownerId,
      emailVerifiedAt: now,
      mfaBackupCodes: [],
    },
  })
}

async function main() {
  // Guard 2 (heurisztikus, védelmi réteg a Guard 1 MELLETT, nem helyette): egy
  // valódi prod DB-ben ennél jóval több user van; egy friss staging-loadtest
  // branch-en ez sosem igaz. Ha ez a szám mégis nagy, valami nincs rendben a
  // futtatás célpontjával — inkább megszakítunk, mint kockáztatunk.
  const SAFETY_MAX_USERS = 500
  const existingUserCount = await prisma.user.count()
  if (existingUserCount > SAFETY_MAX_USERS) {
    console.error(
      `[ABORT] A user tábla már ${existingUserCount} sort tartalmaz (> ${SAFETY_MAX_USERS}) — ` +
        `ez NEM egy friss staging-loadtest DB profilja. Megszakítva a biztonság kedvéért.`,
    )
    process.exit(1)
  }

  const ownerA = await upsertOwner(TENANT_A_OWNER, 'VIDEOCHECK')
  const mechanicA = await upsertEmployee(TENANT_A_MECHANIC, ownerA.id)
  const receptionistA = await upsertEmployee(TENANT_A_RECEPTIONIST, ownerA.id)

  const ownerB = await upsertOwner(TENANT_B_OWNER, 'PROFESSIONAL')
  const mechanicB = await upsertEmployee(TENANT_B_MECHANIC, ownerB.id)

  console.log('=== 2-tenant loadtest seed KÉSZ ===')
  console.log(
    JSON.stringify(
      {
        tenantA: {
          plan: 'VIDEOCHECK (STARTER)',
          owner: { id: ownerA.id, email: ownerA.email },
          mechanic: { id: mechanicA.id, email: mechanicA.email },
          receptionist: { id: receptionistA.id, email: receptionistA.email },
        },
        tenantB: {
          plan: 'PROFESSIONAL (PRO)',
          owner: { id: ownerB.id, email: ownerB.email },
          mechanic: { id: mechanicB.id, email: mechanicB.email },
        },
        password_hint: 'LOADTEST_PASSWORD ebben a fájlban — staging-only fixture, nem prod secret.',
      },
      null,
      2,
    ),
  )
}

main()
  .catch(e => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
