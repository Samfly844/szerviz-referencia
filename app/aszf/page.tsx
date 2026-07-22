import Link from 'next/link'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Általános Szerződési Feltételek',
  description: 'ÁSZF — a VideoCheck SaaS előfizetési szolgáltatás feltételei.',
  robots: 'index, follow',
}

const LAST_UPDATED = '2026. június 12.'
const COMPANY_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'support@videocheck.example'
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://app.videocheck.example'

export default function AszfPage() {
  return (
    <main className="legal-page">
      <div className="legal-container">
        <nav className="legal-nav">
          <Link href="/">← Vissza a főoldalra</Link>
        </nav>

        <h1>Általános Szerződési Feltételek (ÁSZF)</h1>
        <p className="legal-meta">Utolsó módosítás: {LAST_UPDATED} &nbsp;·&nbsp; Verzió: 1.0</p>

        {/* ── 1. Általános rendelkezések ── */}
        <section>
          <h2>1. Általános rendelkezések</h2>
          <p>
            A jelen Általános Szerződési Feltételek (a továbbiakban: <strong>ÁSZF</strong>) a{' '}
            <strong>Szerviz VideoCheck Pro</strong> (a továbbiakban: <strong>Szolgáltató</strong>)
            és az előfizetési szolgáltatást igénybe vevő természetes vagy jogi személy
            (a továbbiakban: <strong>Előfizető</strong>) között létrejövő jogviszonyra vonatkoznak.
          </p>
          <p>
            Az ÁSZF hatálya kiterjed a <a href={APP_URL}>{APP_URL}</a> weboldalon és API-n keresztül
            nyújtott valamennyi SaaS szolgáltatásra.
          </p>
          <p>
            Az előfizetési folyamat megkezdésével az Előfizető elismeri, hogy a jelen ÁSZF-et és az{' '}
            <Link href="/adatvedelmi-nyilatkozat">Adatvédelmi Nyilatkozatot</Link> megismerte és elfogadja.
          </p>
        </section>

        {/* ── 2. A szolgáltatás leírása ── */}
        <section>
          <h2>2. A szolgáltatás leírása</h2>
          <p>
            A Szerviz VideoCheck Pro egy autószervizeit kiszolgáló SaaS (Software as a Service) platform,
            amely az alábbi főbb modulokat tartalmazza:
          </p>
          <ul>
            <li>VideoCheck — jármű-állapot felvételi és dokumentációs rendszer</li>
            <li>CRM — ügyfél- és járműnyilvántartás</li>
            <li>Időpontfoglalás — online és belső naptárkezelés</li>
            <li>Árajánlat és számla — digitális dokumentumkészítés</li>
            <li>Munkalap — digitális szervizdokumentáció</li>
            <li>Alkatrész-nyilvántartás és statisztikák</li>
          </ul>
          <p>
            A Szolgáltató vállalja, hogy a szoftvert legalább <strong>99 % rendelkezésre állással</strong> üzemelteti
            havi alapon (tervezett karbantartásokon és vis maior eseményeken kívül).
          </p>
        </section>

        {/* ── 3. Előfizetési csomagok és árak ── */}
        <section>
          <h2>3. Előfizetési csomagok és árak</h2>
          <p>
            Az érvényes csomagokat és árakat a <Link href="/#pricing">főoldal árazási szekciója</Link> tartalmazza.
            Minden ár <strong>bruttó, 27% ÁFÁ-t tartalmaz</strong>, magyar forintban (HUF) értendő.
          </p>
          <h3>3.1 Ingyenes próbaidőszak</h3>
          <p>
            Az Előfizető regisztrációtól számított <strong>30 napig</strong> ingyenesen próbálhatja a platformot
            bankkártya megadása nélkül. A próbaidőszak első 14 napja Pro-szintű, az azt követő 16 nap Starter-szintű
            hozzáférést biztosít.
          </p>
          <h3>3.2 Fizetési ciklus</h3>
          <p>
            Elérhető számlázási ciklusok: havi, féléves, éves. Féléves és éves esetén kedvezményes ár érvényes.
            A díj a Stripe biztonságos fizetési felületén, bankkártyával fizetendő.
          </p>
          <h3>3.3 Belépési díj</h3>
          <p>
            Egyes csomagoknál egyszeri belépési (onboarding) díj kerülhet felszámításra az első fizetéskor.
            Ennek összege a checkout folyamatban egyértelműen feltüntetésre kerül.
          </p>
          <h3>3.4 Add-onok</h3>
          <p>
            Az alap csomagokhoz opcionális kiegészítő modulok vehetők igénybe havi díj ellenében
            (pl. SMS-csomag, extra tárhely, AI modul). Ezek bármikor hozzáadhatók vagy eltávolíthatók.
          </p>
        </section>

        {/* ── 4. Megrendelés és szerződéskötés ── */}
        <section>
          <h2>4. Megrendelés és szerződéskötés</h2>
          <ol>
            <li>Az Előfizető a regisztráció és a checkout folyamat sikeres befejezésével ajánlatot tesz.</li>
            <li>A Szolgáltató a fizetés sikeres feldolgozásával és az előfizetés aktiválásával fogadja el az ajánlatot.</li>
            <li>A Stripe által küldött fizetési visszaigazolás az elektronikus szerződéskötés dokumentuma.</li>
            <li>A szerződés határozatlan időre, az előfizetési ciklus lejártáig szól, és automatikusan megújul.</li>
          </ol>
        </section>

        {/* ── 5. Elállási jog ── */}
        <section>
          <h2>5. Elállási jog és felmondás</h2>
          <h3>5.1 Fogyasztói elállási jog (14 nap)</h3>
          <p>
            Ha az Előfizető természetes személy fogyasztó (nem cég), az elektronikus kereskedelemről szóló
            2001. évi CVIII. törvény és a fogyasztó és vállalkozás közötti szerződések részletes szabályairól szóló
            45/2014. (II.26.) Korm. rendelet alapján a szerződéskötéstől számított{' '}
            <strong>14 naptári napon belül indoklás nélkül elállhat</strong> a szerződéstől.
          </p>
          <p>
            <strong>Fontos:</strong> Az elállási jog nem érvényesíthető, ha az Előfizető a 14 napos határidőn belül
            a digitális tartalom lejátszását / letöltését a Szolgáltató előzetes tájékoztatása és hozzájárulása mellett
            megkezdte (45/2014. Korm. r. 29. § (1) m) pont).
          </p>
          <p>
            Elállási szándékát kérjük írásban jelezze a{' '}
            <a href={`mailto:${COMPANY_EMAIL}`}>{COMPANY_EMAIL}</a> e-mail-círe az
            „Elállás — {'{'}felhasználói email{'}'}" tárgysorral. Az elállás esetén a befizetett díjat
            <strong> 14 napon belül</strong> visszautaljuk az Előfizető bankszámlájára.
          </p>
          <h3>5.2 Rendes felmondás</h3>
          <p>
            Az Előfizető az előfizetést bármikor felmondhatja a Dashboard → Beállítások → Előfizetés oldalon.
            A felmondás az aktuális számlázási időszak végén lép érvénybe — a már kifizetett időszakra
            visszatérítés nem jár. Az adatokat a lejáratot követő 30 napig megőrizzük, majd véglegesen töröljük.
          </p>
          <h3>5.3 Azonnali felmondás a Szolgáltató részéről</h3>
          <p>
            A Szolgáltató azonnali hatállyal felmondhatja a szerződést, ha az Előfizető:
          </p>
          <ul>
            <li>a jelen ÁSZF-et súlyosan megsérti,</li>
            <li>a szolgáltatást jogellenes célra használja,</li>
            <li>visszaélés-szerű tevékenységet folytat (spam, automatizált adatgyűjtés, rendszer terhelése).</li>
          </ul>
        </section>

        {/* ── 6. Fizetési feltételek ── */}
        <section>
          <h2>6. Fizetési feltételek és késedelem</h2>
          <ul>
            <li>A díj az előfizetési ciklus elején, előre esedékes.</li>
            <li>Sikertelen fizetés esetén a Stripe automatikusan 3 alkalommal próbálja újra a terhelést.</li>
            <li>Ha a fizetés 7 napon belül nem sikerül, az előfizetés <code>PAST_DUE</code> státuszba kerül
              és a funkciók korlátozásra kerülnek.</li>
            <li>Ha a fizetés 30 napon belül sem sikerül, az előfizetés megszűnik és az adatok törlési
              folyamata elindul.</li>
          </ul>
        </section>

        {/* ── 7. Adatvédelem ── */}
        <section>
          <h2>7. Adatvédelem</h2>
          <p>
            Az adatkezelési feltételeket az{' '}
            <Link href="/adatvedelmi-nyilatkozat">Adatvédelmi Nyilatkozat</Link> szabályozza,
            amely a jelen ÁSZF elválaszthatatlan mellékletét képezi.
          </p>
        </section>

        {/* ── 8. Szavatosság és felelősség ── */}
        <section>
          <h2>8. Szavatosság és felelősségkorlátozás</h2>
          <p>
            A Szolgáltató a szoftvert <em>„ahogy van"</em> (as-is) alapon nyújtja, és törekszik
            a folyamatos, hibamentes működésre. A Szolgáltató nem vállal felelősséget:
          </p>
          <ul>
            <li>Harmadik fél szolgáltatások (Stripe, Cloudflare, Neon) kieséseiért</li>
            <li>Az Előfizető által feltöltött adatok tartalmáért</li>
            <li>Az Előfizető rendszeréből eredő biztonsági incidensekért</li>
            <li>Elmaradt haszonért vagy közvetett károkért</li>
          </ul>
          <p>
            A Szolgáltató felelőssége minden esetben az Előfizető által az adott naptári évben
            megfizetett előfizetési díj összegére korlátozódik.
          </p>
        </section>

        {/* ── 9. Panaszkezelés ── */}
        <section>
          <h2>9. Panaszkezelés</h2>
          <p>
            Az Előfizető panaszát a <a href={`mailto:${COMPANY_EMAIL}`}>{COMPANY_EMAIL}</a> e-mail-círen
            terjesztheti elő. A Szolgáltató a panaszt annak beérkezésétől számított{' '}
            <strong>30 naptári napon belül</strong> megvizsgálja és írásban válaszol.
          </p>
          <p>
            Vitás esetben az Előfizető a lakóhelye vagy tartózkodási helye szerint illetékes
            <strong> Fogyasztóvédelmi Főosztályhoz</strong> fordulhat (fogyasztovedelem.gov.hu),
            illetve a <strong>Budapesti Békéltető Testülethez</strong> (bekeltet.hu).
          </p>
        </section>

        {/* ── 10. ÁSZF módosítása ── */}
        <section>
          <h2>10. Az ÁSZF módosítása</h2>
          <p>
            A Szolgáltató fenntartja a jogot az ÁSZF egyoldalú módosítására. A módosítást legalább{' '}
            <strong>30 nappal</strong> a hatálybalépés előtt e-mailben jelezzük az Előfizetőknek.
            Ha az Előfizető a módosítással nem ért egyet, a hatálybalépés előtt felmondhatja az előfizetést.
            A szolgáltatás folyamatos használata a módosítás elfogadását jelenti.
          </p>
        </section>

        {/* ── 11. Irányadó jog ── */}
        <section>
          <h2>11. Irányadó jog és joghatóság</h2>
          <p>
            A jelen ÁSZF-re a <strong>magyar jog</strong> az irányadó. Jogvita esetén a Felek elsődlegesen
            tárgyalásos úton kísérlik meg a megállapodást. Amennyiben ez nem vezet eredményre, a hatáskörrel
            és illetékességgel rendelkező magyar bíróság jár el.
          </p>
          <p>
            Fogyasztói jogvitákban az Európai Online Vitarendezési platform (ec.europa.eu/consumers/odr)
            is igénybe vehető.
          </p>
        </section>

        {/* ── 12. Kapcsolat ── */}
        <section>
          <h2>12. Kapcsolat</h2>
          <p>
            Bármely ÁSZF-fel kapcsolatos kérdéssel forduljon hozzánk:{' '}
            <a href={`mailto:${COMPANY_EMAIL}`}>{COMPANY_EMAIL}</a>
          </p>
        </section>

        <footer className="legal-footer">
          <Link href="/adatvedelmi-nyilatkozat">Adatvédelmi Nyilatkozat</Link>
          <span>·</span>
          <Link href="/">Főoldal</Link>
        </footer>
      </div>

      <style>{`
        .legal-page {
          min-height: 100vh;
          background: var(--background, #fff);
          color: var(--foreground, #111);
          padding: 2rem 1rem 4rem;
        }
        .legal-container {
          max-width: 860px;
          margin: 0 auto;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          line-height: 1.7;
        }
        .legal-nav { margin-bottom: 2rem; }
        .legal-nav a { color: var(--primary, #2563eb); text-decoration: none; font-size: 0.9rem; }
        .legal-nav a:hover { text-decoration: underline; }
        h1 { font-size: 2rem; font-weight: 700; margin-bottom: 0.25rem; }
        .legal-meta { color: #6b7280; font-size: 0.875rem; margin-bottom: 2.5rem; }
        section { margin-bottom: 2.5rem; }
        h2 { font-size: 1.25rem; font-weight: 700; margin-bottom: 0.75rem; padding-bottom: 0.375rem; border-bottom: 1px solid #e5e7eb; }
        h3 { font-size: 1rem; font-weight: 600; margin: 1.25rem 0 0.5rem; }
        ul, ol { padding-left: 1.5rem; }
        li { margin-bottom: 0.4rem; }
        a { color: var(--primary, #2563eb); }
        code { background: #f3f4f6; padding: 0.1rem 0.35rem; border-radius: 4px; font-size: 0.85em; }
        .legal-footer { margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid #e5e7eb; display: flex; gap: 1rem; font-size: 0.875rem; color: #6b7280; }
        .legal-footer a { color: inherit; }
        .legal-footer a:hover { color: var(--primary, #2563eb); }
        @media (max-width: 600px) {
          h1 { font-size: 1.5rem; }
        }
      `}</style>
    </main>
  )
}
