# Autószerviz digitalizációs rendszer — referencia verzió

Ez a repó egy **autószerviz-menedzsment rendszer referencia (demo) változata**,
bemutató céllal összeállítva. A rendszer célja egy modern műhely teljes digitális
munkafolyamatának lefedése: állapotfelméréstől az időpontfoglaláson át a számlázásig.

> **Referencia build:** ez a változat nem tartalmaz fizetési modult, előfizetést vagy
> csomag- (tier-) alapú korlátozást. Minden felhasználó teljes hozzáférést kap az összes
> funkcióhoz, lejárat és limitek nélkül — így a termék minden képessége szabadon kipróbálható.

## Fő funkciók

- **VideoCheck állapotfelmérés** — videós/fotós járműállapot-rögzítés, ügyfélnek küldhető megosztó linkkel
- **Digitális munkalap** — elektronikus munkalap ügyfél-aláírással
- **Ügyfél- és jármű-nyilvántartás (CRM)** — ügyfelek, autók, szerviztörténet
- **Időpontfoglalás** — publikus foglalási felület, szerelő-kapacitás és munkarend kezelés, e-mail visszaigazolás
- **Árajánlat** — ajánlatküldés és digitális elfogadás
- **Számlázás** — díjbekérő és számla kiállítás (Számlázz.hu / Billingo integráció)
- **Alkatrész- és készletkezelés**
- **Statisztikák és riportok** — napi munkák, elfogadási arány, bevétel
- **Több telephely / szervezet** támogatás
- **Mobilalkalmazás** (`mobilapp/`)
- **Admin felület** — felhasználó-, audit- és biztonsági kezelés

## Technológia

- **Next.js** (App Router) + TypeScript
- **Prisma** ORM (PostgreSQL)
- **Tailwind CSS**
- Cloudflare R2 (média tárolás), Resend (e-mail), opcionális Twilio (SMS)
- Sentry hibafigyelés

## Helyi futtatás

Előfeltétel: **Node.js 20+** és egy futó **PostgreSQL** (a séma Postgres-only, SQLite-tal nem működik).

```bash
# 1. Környezeti változók
#    A Prisma CLI a `.env`-et olvassa, a Next.js a `.env.local`-t is — a legegyszerűbb
#    lokálisan egyetlen `.env` fájlt használni.
cp .env.example .env           # a DATABASE_URL / DIRECT_URL már lokális Postgres-re mutat

# 2. Adatbázis létrehozása (ha még nincs)
createdb szerviz
psql -c "CREATE ROLE szerviz WITH LOGIN PASSWORD 'szerviz' SUPERUSER;"

# 3. Függőségek
npm install

# 4. Séma felhúzása
npx prisma generate
npx prisma migrate deploy      # vagy: npx prisma db push

# 5. Demo adatok (opcionális, de erősen ajánlott)
npm run db:seed:demo

# 6. Fejlesztői szerver
npm run dev                    # http://localhost:3000  → átirányít a bejelentkezésre
```

A gyökér (`/`) közvetlenül a bejelentkezésre irányít — a rendszer a bejelentkezés utáni
munkafelületet (dashboard) mutatja be.

### Demo belépés

A `prisma/seed-demo.ts` létrehoz egy belépésre kész műhelyt élethű adatokkal
(6 autó, 8 felvétel a teljes státusz-életciklussal, 6 időpont, 8 alkatrész,
munkarend és szolgáltatás-típusok), így a felület nem üresen indul.
A script idempotens — többször is futtatható.

| | |
|---|---|
| Bejelentkezés | http://localhost:3000/login |
| Email | `demo@szerviz.local` |
| Jelszó | `Demo1234!` |
| Publikus foglaló | http://localhost:3000/foglalas/demo-booking-token |

A referencia build minden fiókot teljes (Enterprise) hozzáférésűnek tekint, ezért
a fenti fiókkal minden modul elérhető: Munkák, Járművek, Időpontok, Alkatrészek,
Árajánlatok, Számlák, Statisztikák, Munkatársak.

> A régi `/dashboard/videocheck` és `/dashboard/felvetelek` útvonalak nem önálló
> listák — a felvételek a **Munkák** panelbe épültek be (keresés + státusz + „Videós" szűrő).

### Külső szolgáltatások lokálisan

E-mail (Resend), médiatárolás (Cloudflare R2), SMS (Twilio) és Sentry kulcsok nélkül
is elindul a rendszer — az érintett funkciók egyszerűen no-op-ként viselkednek.
Videó/fotó feltöltéshez R2 kulcsok kellenek, ajánlat-e-mail kiküldéshez Resend kulcs.
