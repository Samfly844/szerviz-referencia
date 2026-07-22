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

```bash
# 1. Környezeti változók
cp .env.example .env.local     # töltsd ki az értékeket

# 2. Függőségek
npm install

# 3. Adatbázis (PostgreSQL)
npx prisma generate
npx prisma migrate deploy      # vagy: npx prisma db push

# 4. Fejlesztői szerver
npm run dev                    # http://localhost:3000  → átirányít a bejelentkezésre
```

A gyökér (`/`) közvetlenül a bejelentkezésre irányít — a rendszer a bejelentkezés utáni
munkafelületet (dashboard) mutatja be.
