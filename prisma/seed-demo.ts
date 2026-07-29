/**
 * REFERENCIA / DEMO SEED
 *
 * Létrehoz egy belépésre kész demo műhelyt, hogy a rendszer lokálisan
 * (http://localhost:3000) azonnal végigjárható legyen — üres adatbázis helyett
 * élethű ügyfelekkel, autókkal, felvételekkel, időpontokkal és készlettel.
 *
 * Futtatás:  npm run db:seed:demo
 *
 * Idempotens: a demo fiókot email alapján keresi, és minden hozzá tartozó
 * demo adatot újragenerál, így többször is futtatható.
 */
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../lib/password'

// A Prisma Client önmagában nem olvas .env-et scriptből (csak a Prisma CLI),
// ezért itt töltjük be — a Next.js sorrendjét követve: .env.local nyer a .env felett.
function loadEnv() {
  for (const file of ['.env', '.env.local']) {
    const path = join(process.cwd(), file)
    if (!existsSync(path)) continue
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (!match) continue
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '')
    }
  }
}
loadEnv()

const prisma = new PrismaClient()

const DEMO_EMAIL = 'demo@szerviz.local'
const DEMO_PASSWORD = 'Demo1234!'
// Fix token, hogy a publikus foglaló link seedelés után is ugyanaz maradjon.
const DEMO_BOOKING_TOKEN = 'demo-booking-token'

const DAY = 24 * 60 * 60 * 1000

function napokkal(napok: number): Date {
  return new Date(Date.now() + napok * DAY)
}

async function main() {
  // ── 1. Demo tulajdonos (OWNER, megerősített emaillel — így azonnal beléphet) ──
  const passwordHash = hashPassword(DEMO_PASSWORD)
  const owner = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: { passwordHash, emailVerifiedAt: new Date(), bookingToken: DEMO_BOOKING_TOKEN },
    create: {
      email: DEMO_EMAIL,
      passwordHash,
      name: 'Kovács Béla',
      company: 'Kovács Autószerviz',
      phone: '+36 30 123 4567',
      role: 'OWNER',
      emailVerifiedAt: new Date(),
      mfaBackupCodes: [],
      // Publikus foglaló felület bekapcsolva → /foglalas/<token>
      bookingToken: DEMO_BOOKING_TOKEN,
    },
  })

  // A referencia build minden fiókot teljes hozzáférésűnek tekint (lib/plan.ts),
  // de a Subscription sor több képernyőn is elvárt — létrehozzuk.
  await prisma.subscription.upsert({
    where: { userId: owner.id },
    update: {},
    create: {
      userId: owner.id,
      plan: 'PREMIUM',
      status: 'ACTIVE',
      trialEndsAt: napokkal(365 * 100),
      currentPeriodEnd: napokkal(365 * 100),
      setupFeePaid: true,
      onboardingStatus: 'completed',
    },
  })

  // ── 2. Korábbi demo adatok törlése (idempotencia) ──
  await prisma.appointment.deleteMany({ where: { userId: owner.id } })
  await prisma.felvetel.deleteMany({ where: { userId: owner.id } })
  await prisma.auto.deleteMany({ where: { userId: owner.id } })
  await prisma.alkatresz.deleteMany({ where: { userId: owner.id } })
  await prisma.serviceType.deleteMany({ where: { userId: owner.id } })

  // ── 3. Munkarend (hétfő–péntek 8–17, szombat 8–12) ──
  for (let nap = 1; nap <= 6; nap++) {
    await prisma.workingHours.upsert({
      where: { userId_nap: { userId: owner.id, nap } },
      update: {},
      create: {
        userId: owner.id,
        nap,
        kezdes: '08:00',
        vege: nap === 6 ? '12:00' : '17:00',
        aktiv: true,
        slotPerc: 60,
      },
    })
  }

  // ── 4. Szolgáltatás-típusok (a publikus foglaláshoz) ──
  const szolgaltatasok = [
    { nev: 'Olajcsere', idotartamPerc: 60, szin: '#2563eb', sorrend: 0 },
    { nev: 'Nagyszerviz', idotartamPerc: 180, szin: '#7c3aed', sorrend: 1 },
    { nev: 'Fékjavítás', idotartamPerc: 120, szin: '#dc2626', sorrend: 2 },
    { nev: 'Műszaki vizsga előkészítés', idotartamPerc: 90, szin: '#059669', sorrend: 3 },
    { nev: 'Gumicsere', idotartamPerc: 45, szin: '#d97706', sorrend: 4 },
  ]
  const serviceTypes = []
  for (const sz of szolgaltatasok) {
    serviceTypes.push(await prisma.serviceType.create({ data: { userId: owner.id, ...sz } }))
  }

  // ── 5. Autók + ügyfelek ──
  const autoAdatok = [
    { rendszam: 'AA-BB-123', marka: 'Volkswagen', tipus: 'Golf VII 1.6 TDI', evjarat: 2016, kmOra: 187_400, ugyfelNev: 'Nagy Andrea', ugyfelEmail: 'nagy.andrea@example.com', ugyfelTelefon: '+36 20 111 2233', muszakiLejarat: napokkal(45) },
    { rendszam: 'CD-EF-456', marka: 'Ford', tipus: 'Focus 1.5 EcoBoost', evjarat: 2019, kmOra: 92_150, ugyfelNev: 'Tóth Gábor', ugyfelEmail: 'toth.gabor@example.com', ugyfelTelefon: '+36 30 222 3344', muszakiLejarat: napokkal(210) },
    { rendszam: 'GH-IJ-789', marka: 'Opel', tipus: 'Astra J 1.7 CDTI', evjarat: 2013, kmOra: 245_800, ugyfelNev: 'Szabó Katalin', ugyfelEmail: 'szabo.katalin@example.com', ugyfelTelefon: '+36 70 333 4455', muszakiLejarat: napokkal(-12) },
    { rendszam: 'KL-MN-321', marka: 'Škoda', tipus: 'Octavia III 2.0 TDI', evjarat: 2018, kmOra: 156_300, ugyfelNev: 'Horváth Péter', ugyfelEmail: 'horvath.peter@example.com', ugyfelTelefon: '+36 20 444 5566', muszakiLejarat: napokkal(120) },
    { rendszam: 'OP-QR-654', marka: 'Toyota', tipus: 'Corolla 1.8 Hybrid', evjarat: 2021, kmOra: 48_900, ugyfelNev: 'Varga Zsuzsanna', ugyfelEmail: 'varga.zsuzsa@example.com', ugyfelTelefon: '+36 30 555 6677', muszakiLejarat: napokkal(300) },
    { rendszam: 'ST-UV-987', marka: 'BMW', tipus: '320d E90', evjarat: 2011, kmOra: 289_500, ugyfelNev: 'Kiss László', ugyfelEmail: 'kiss.laszlo@example.com', ugyfelTelefon: '+36 70 666 7788', muszakiLejarat: napokkal(20) },
  ]
  const autok = []
  for (const a of autoAdatok) {
    autok.push(await prisma.auto.create({ data: { userId: owner.id, ...a } }))
  }

  // ── 6. Felvételek (állapotfelmérések) — a teljes életciklus bemutatására ──
  const felvetelAdatok: Array<{
    auto: (typeof autok)[number]
    tipus: string
    statusz: string
    kategoria: string
    megjegyzes: string
    napokEzelott: number
    ajanlat?: { osszeg: number; leiras: string }
    isMajorWork?: boolean
  }> = [
    { auto: autok[0], tipus: 'videocheck', statusz: 'uj', kategoria: 'alvaz', megjegyzes: 'Első futómű kopogás, gumiharang szakadt. Videós rögzítés kész.', napokEzelott: 0 },
    { auto: autok[1], tipus: 'munkafelvetel', statusz: 'diagnosztika', kategoria: 'motor', megjegyzes: 'Hidegindításnál hibajelzés, OBD kiolvasás folyamatban.', napokEzelott: 1 },
    { auto: autok[2], tipus: 'videocheck', statusz: 'kikulve', kategoria: 'alvaz', megjegyzes: 'Fékcső korrodált, hátsó lengéscsillapító szivárog. Ajánlat kiküldve.', napokEzelott: 2, ajanlat: { osszeg: 184_000, leiras: 'Fékcső csere, hátsó lengéscsillapító pár csere, fékfolyadék csere' }, isMajorWork: true },
    { auto: autok[3], tipus: 'munkafelvetel', statusz: 'elfogadva', kategoria: 'kulso', megjegyzes: 'Ügyfél elfogadta az ajánlatot, alkatrész megrendelve.', napokEzelott: 4, ajanlat: { osszeg: 96_500, leiras: 'Vezérműszíj-készlet csere, vízpumpa' } },
    { auto: autok[4], tipus: 'videocheck', statusz: 'atveheto', kategoria: 'belso', megjegyzes: 'Klímatisztítás és pollenszűrő csere elkészült, autó átvehető.', napokEzelott: 5, ajanlat: { osszeg: 34_900, leiras: 'Klímatisztítás, pollenszűrő' } },
    { auto: autok[5], tipus: 'munkafelvetel', statusz: 'elutasitva', kategoria: 'motor', megjegyzes: 'Turbó felújítás — ügyfél az autó korára hivatkozva elutasította.', napokEzelott: 8, ajanlat: { osszeg: 420_000, leiras: 'Turbófeltöltő felújítás, olajcsere' }, isMajorWork: true },
    { auto: autok[0], tipus: 'munkafelvetel', statusz: 'szamlazott', kategoria: 'egyeb', megjegyzes: 'Olajcsere és szűrőkészlet — kiszámlázva.', napokEzelott: 21, ajanlat: { osszeg: 42_800, leiras: 'Motorolaj 5W30 5L, olajszűrő, levegőszűrő' } },
    { auto: autok[1], tipus: 'videocheck', statusz: 'elfogadva', kategoria: 'kulso', megjegyzes: 'Szélvédő kőfelverődés javítás — biztosítós ügy.', napokEzelott: 3, ajanlat: { osszeg: 18_000, leiras: 'Szélvédő kőfelverődés javítás' } },
  ]

  for (const f of felvetelAdatok) {
    const createdAt = new Date(Date.now() - f.napokEzelott * DAY)
    await prisma.felvetel.create({
      data: {
        userId: owner.id,
        autoId: f.auto.id,
        tipus: f.tipus,
        rendszam: f.auto.rendszam,
        ugyfelNev: f.auto.ugyfelNev,
        ugyfelEmail: f.auto.ugyfelEmail,
        ugyfelTelefon: f.auto.ugyfelTelefon,
        keszito: owner.name,
        kategoria: f.kategoria,
        megjegyzes: f.megjegyzes,
        statusz: f.statusz,
        isMajorWork: f.isMajorWork ?? false,
        ajanlat: f.ajanlat
          ? JSON.stringify({ ...f.ajanlat, ervenyesig: napokkal(14).toISOString() })
          : null,
        kuldesDatum: f.ajanlat ? createdAt : null,
        createdAt,
        createdById: owner.id,
        createdByName: owner.name,
      },
    })
  }

  // ── 7. Időpontok (a naptár-nézethez) ──
  const idopontAdatok = [
    { auto: autok[0], serviceType: serviceTypes[0], napokMulva: 1, ora: 9, statusz: 'foglalt' },
    { auto: autok[1], serviceType: serviceTypes[2], napokMulva: 1, ora: 13, statusz: 'foglalt' },
    { auto: autok[2], serviceType: serviceTypes[3], napokMulva: 2, ora: 8, statusz: 'foglalt' },
    { auto: autok[3], serviceType: serviceTypes[1], napokMulva: 3, ora: 10, statusz: 'foglalt' },
    { auto: autok[4], serviceType: serviceTypes[4], napokMulva: 4, ora: 15, statusz: 'foglalt' },
    { auto: autok[5], serviceType: serviceTypes[0], napokMulva: -2, ora: 11, statusz: 'teljesitve' },
  ]
  for (const i of idopontAdatok) {
    const datum = new Date(Date.now() + i.napokMulva * DAY)
    datum.setHours(i.ora, 0, 0, 0)
    await prisma.appointment.create({
      data: {
        userId: owner.id,
        autoId: i.auto.id,
        serviceTypeId: i.serviceType.id,
        ugyfelNev: i.auto.ugyfelNev!,
        ugyfelEmail: i.auto.ugyfelEmail,
        ugyfelTelefon: i.auto.ugyfelTelefon,
        rendszam: i.auto.rendszam,
        datum,
        idotartamPerc: i.serviceType.idotartamPerc,
        statusz: i.statusz,
        forrasPublic: i.napokMulva % 2 === 0,
        createdById: owner.id,
        createdByName: owner.name,
      },
    })
  }

  // ── 8. Alkatrész-készlet (a minimum alatti tételek riasztást is mutatnak) ──
  const alkatreszek = [
    { nev: 'Motorolaj 5W30 (1L)', cikkszam: 'OIL-5W30', keszlet: 42, egysegarar: 4_200, egyseg: 'liter', minimumKeszlet: 20 },
    { nev: 'Olajszűrő — VAG 1.6 TDI', cikkszam: 'FLT-VAG16', keszlet: 8, egysegarar: 3_100, egyseg: 'db', minimumKeszlet: 5 },
    { nev: 'Fékbetét első (Bosch)', cikkszam: 'BRK-F-BOSCH', keszlet: 3, egysegarar: 18_900, egyseg: 'készlet', minimumKeszlet: 6 },
    { nev: 'Féktárcsa hátsó', cikkszam: 'BRK-R-DISC', keszlet: 4, egysegarar: 14_500, egyseg: 'db', minimumKeszlet: 4 },
    { nev: 'Pollenszűrő aktív szenes', cikkszam: 'FLT-CABIN-AC', keszlet: 15, egysegarar: 4_800, egyseg: 'db', minimumKeszlet: 8 },
    { nev: 'Akkumulátor 60Ah', cikkszam: 'BAT-60AH', keszlet: 2, egysegarar: 34_900, egyseg: 'db', minimumKeszlet: 3 },
    { nev: 'Vezérműszíj-készlet', cikkszam: 'TMB-KIT', keszlet: 5, egysegarar: 42_000, egyseg: 'készlet', minimumKeszlet: 2 },
    { nev: 'Fékfolyadék DOT4 (1L)', cikkszam: 'BRK-FLUID-DOT4', keszlet: 11, egysegarar: 3_400, egyseg: 'liter', minimumKeszlet: 6 },
  ]
  for (const a of alkatreszek) {
    await prisma.alkatresz.create({ data: { userId: owner.id, ...a } })
  }

  console.log('\n✅ Demo adatok létrehozva.\n')
  console.log('   Bejelentkezés:  http://localhost:3000/login')
  console.log(`   Email:          ${DEMO_EMAIL}`)
  console.log(`   Jelszó:         ${DEMO_PASSWORD}\n`)
  console.log(`   Publikus foglaló:  http://localhost:3000/foglalas/${DEMO_BOOKING_TOKEN}\n`)
  console.log(`   ${autok.length} autó · ${felvetelAdatok.length} felvétel · ${idopontAdatok.length} időpont · ${alkatreszek.length} alkatrész\n`)
}

main()
  .catch(e => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
