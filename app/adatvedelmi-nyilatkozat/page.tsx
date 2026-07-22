import Link from 'next/link'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Adatvédelmi Nyilatkozat',
  description: 'Adatvédelmi tájékoztató és adatkezelési szabályzat — GDPR-megfelelő, magyar nyelvű.',
  robots: 'index, follow',
}

const LAST_UPDATED = '2026. június 12.'
const COMPANY_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'support@videocheck.example'
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://app.videocheck.example'

export default function AdatvedelmiNyilatkozatPage() {
  return (
    <main className="legal-page">
      <div className="legal-container">
        <nav className="legal-nav">
          <Link href="/">← Vissza a főoldalra</Link>
        </nav>

        <h1>Adatvédelmi Nyilatkozat</h1>
        <p className="legal-meta">Utolsó módosítás: {LAST_UPDATED} &nbsp;·&nbsp; Verzió: 1.0</p>

        {/* ── 1. Adatkezelő ── */}
        <section>
          <h2>1. Az adatkezelő azonosítása</h2>
          <p>
            Az adatkezelő a <strong>Szerviz VideoCheck Pro</strong> szolgáltatás üzemeltetője
            (a továbbiakban: <strong>Adatkezelő</strong>).
          </p>
          <table className="legal-table">
            <tbody>
              <tr><th>Kapcsolattartás</th><td><a href={`mailto:${COMPANY_EMAIL}`}>{COMPANY_EMAIL}</a></td></tr>
              <tr><th>Szolgáltatás URL</th><td><a href={APP_URL}>{APP_URL}</a></td></tr>
              <tr><th>Alkalmazandó jog</th><td>Magyar jog; EU GDPR (2018/679 rendelet)</td></tr>
            </tbody>
          </table>
        </section>

        {/* ── 2. Gyűjtött adatok ── */}
        <section>
          <h2>2. Kezelt személyes adatok köre</h2>

          <h3>2.1 Regisztrációs adatok</h3>
          <ul>
            <li><strong>Kötelező:</strong> e-mail cím, jelszó (bcrypt hash formában tárolva), szerviz neve</li>
            <li><strong>Opcionális:</strong> teljes név, cégnév, telefonszám</li>
          </ul>

          <h3>2.2 Számlázási adatok (Stripe feldolgozással)</h3>
          <ul>
            <li>Bankkártya-adatokat <strong>nem tárolunk</strong> — ezeket kizárólag a Stripe, Inc. kezeli PCI DSS L1 tanúsítvánnyal</li>
            <li>A mi rendszerünkben: Stripe Customer ID, Stripe Subscription ID, előfizetési csomag neve, számlázási ciklus, aktuális időszak vége</li>
          </ul>

          <h3>2.3 Szerviz-tevékenységi adatok</h3>
          <ul>
            <li>Ügyfél-felvételek (rendszám, alvázszám, ügyfél neve/email/telefon, felvétel fájljai)</li>
            <li>Időpontok (ügyfél neve, email, telefon, rendszám, dátum)</li>
            <li>Jármű-adatok (rendszám, márka, típus, évjárat, alvázszám)</li>
            <li>Munkalapok, árajánlatok, számlák</li>
          </ul>

          <h3>2.4 Technikai és biztonsági adatok</h3>
          <ul>
            <li>IP-cím (login, GDPR-kérelmek auditálásához)</li>
            <li>User Agent (böngésző azonosítása biztonsági célból)</li>
            <li>Session tokenek (JWT; httpOnly cookie-ban, nem localStorage-ban)</li>
            <li>Hiba- és telemetria-naplók (Sentry — személyazonosítókat nem tartalmaznak)</li>
          </ul>
        </section>

        {/* ── 3. Jogalap ── */}
        <section>
          <h2>3. Az adatkezelés jogalapja</h2>
          <table className="legal-table">
            <thead><tr><th>Adatkör</th><th>Jogalap (GDPR 6. cikk)</th></tr></thead>
            <tbody>
              <tr><td>Regisztrációs adatok, hozzáférés biztosítása</td><td>6(1)(b) — szerződés teljesítése</td></tr>
              <tr><td>Számlázás, fizetési tranzakciók</td><td>6(1)(b) — szerződés teljesítése; 6(1)(c) — jogi kötelezettség (NAV)</td></tr>
              <tr><td>Biztonsági naplók, IP-cím</td><td>6(1)(f) — jogos érdek (visszaélés megelőzése)</td></tr>
              <tr><td>Marketing e-mailek (opcionális)</td><td>6(1)(a) — hozzájárulás</td></tr>
            </tbody>
          </table>
        </section>

        {/* ── 4. Megőrzés ── */}
        <section>
          <h2>4. Adatmegőrzési idők</h2>
          <table className="legal-table">
            <thead><tr><th>Adatkör</th><th>Megőrzési idő</th></tr></thead>
            <tbody>
              <tr><td>Aktív előfizetés alatt</td><td>A szerződés fennállásáig + 5 év (jogi igény)</td></tr>
              <tr><td>Lemondás / törlés után</td><td>30 nap türelmi idő, majd végleges törlés (cron purge)</td></tr>
              <tr><td>Számlák, pénzügyi dokumentumok</td><td>8 év (Sztv. 169. §)</td></tr>
              <tr><td>Biztonsági naplók</td><td>90 nap</td></tr>
              <tr><td>GDPR törlési kérelem</td><td>Azonnali anonimizálás + fenti cron purge</td></tr>
            </tbody>
          </table>
        </section>

        {/* ── 5. Sub-processorok ── */}
        <section>
          <h2>5. Adatfeldolgozók (Sub-processzorok)</h2>
          <p>
            A GDPR 28. cikke alapján az alábbi adatfeldolgozók kezelik az adatokat az Adatkezelő megbízásából,
            EU Standard Contractual Clauses (SCC) keretei között:
          </p>
          <table className="legal-table">
            <thead><tr><th>Feldolgozó</th><th>Cél</th><th>Székhely</th></tr></thead>
            <tbody>
              <tr><td><strong>Stripe, Inc.</strong></td><td>Fizetési feldolgozás, előfizetés-kezelés</td><td>USA (EU SCC)</td></tr>
              <tr><td><strong>Neon, Inc.</strong></td><td>PostgreSQL adatbázis (eu-central-1)</td><td>USA (EU SCC, EU régió)</td></tr>
              <tr><td><strong>Cloudflare R2</strong></td><td>Videók és fotók tárolása</td><td>USA (EU SCC)</td></tr>
              <tr><td><strong>Resend, Inc.</strong></td><td>Tranzakciós e-mailek küldése</td><td>USA (EU SCC)</td></tr>
              <tr><td><strong>Sentry, Inc.</strong></td><td>Hibanaplózás (személyes adat nélkül)</td><td>USA (EU SCC)</td></tr>
              <tr><td><strong>Fly.io, Inc.</strong></td><td>Alkalmazás-hosting</td><td>USA (EU régió)</td></tr>
            </tbody>
          </table>
        </section>

        {/* ── 6. Érintett jogai ── */}
        <section>
          <h2>6. Az érintett jogai</h2>
          <p>A GDPR III. fejezete alapján Ön az alábbi jogokat gyakorolhatja:</p>
          <ul>
            <li><strong>Hozzáférési jog (15. cikk):</strong> Adatexport kérhető a Dashboard → Beállítások → Adatvédelem oldalon, vagy e-mailben a fenti elérhetőségen.</li>
            <li><strong>Helyesbítési jog (16. cikk):</strong> A Dashboard → Beállítások oldalon módosítható a név, cégnév, telefon.</li>
            <li><strong>Törlési jog / „elfeledtetéshez való jog" (17. cikk):</strong> Dashboard → Beállítások → Fiók törlése gomb, vagy e-mail kérelem.</li>
            <li><strong>Adathordozhatóság (20. cikk):</strong> JSON formátumú export letölthető a Dashboard → Beállítások → Adatok exportálása funkcióval.</li>
            <li><strong>Tiltakozás (21. cikk):</strong> Jogos érdeken alapuló adatkezelés ellen e-mailben tiltakozhat.</li>
            <li><strong>Panasz:</strong> A Nemzeti Adatvédelmi és Információszabadság Hatósághoz (NAIH) panasz nyújtható: <a href="https://naih.hu" target="_blank" rel="noopener noreferrer">naih.hu</a></li>
          </ul>
          <p>A kérelmekre <strong>30 napon belül</strong> válaszolunk az Ön e-mail-cíére.</p>
        </section>

        {/* ── 7. Cookie-k ── */}
        <section>
          <h2>7. Cookie-k és munkamenet-tokenek</h2>
          <table className="legal-table">
            <thead><tr><th>Cookie neve</th><th>Cél</th><th>Érvényesség</th></tr></thead>
            <tbody>
              <tr><td><code>__session</code></td><td>Belépési munkamenet (JWT, httpOnly, Secure)</td><td>1 nap / session</td></tr>
              <tr><td><code>__refresh</code></td><td>Automatikus session megújítás (httpOnly, Secure)</td><td>30 nap</td></tr>
              <tr><td><code>__admin_session</code></td><td>Admin panel külön munkamenet</td><td>4 óra</td></tr>
            </tbody>
          </table>
          <p>Harmadik feles tracking cookie-t <strong>nem használunk</strong>. A Stripe saját cookie-kat helyezhet el a fizetési felületén — ezekre a Stripe saját <a href="https://stripe.com/privacy" target="_blank" rel="noopener noreferrer">adatvédelmi nyilatkozata</a> irányadó.</p>
        </section>

        {/* ── 8. Biztonság ── */}
        <section>
          <h2>8. Adatbiztonság</h2>
          <ul>
            <li>Minden kommunikáció TLS 1.2+ titkosítással zajlik</li>
            <li>Jelszavak bcrypt hash-ben tárolódnak (nem visszafejthetők)</li>
            <li>Bankkártya-adatokat nem tárolunk (PCI DSS delegálva a Stripe-ra)</li>
            <li>HMAC-SHA256 webhook-aláírás ellenőrzés minden Stripe eseménynél</li>
            <li>Rate limiting az összes autentikációs végponton</li>
            <li>GDPR-törlés: azonnali session revoke + adatanonimizálás</li>
          </ul>
        </section>

        {/* ── 9. Módosítás ── */}
        <section>
          <h2>9. A nyilatkozat módosítása</h2>
          <p>
            Az Adatkezelő fenntartja a jogot jelen nyilatkozat módosítására. Lényeges változásokról
            e-mailben értesítjük a felhasználókat legalább <strong>30 nappal</strong> a hatályba lépés előtt.
            A folyamatos használat a módosítások elfogadását jelenti.
          </p>
        </section>

        {/* ── 10. Kapcsolat ── */}
        <section>
          <h2>10. Kapcsolat</h2>
          <p>
            Adatvédelmi kérdésekkel, törlési vagy exportálási kérelmekkel keressenek minket:{' '}
            <a href={`mailto:${COMPANY_EMAIL}`}>{COMPANY_EMAIL}</a>
          </p>
        </section>

        <footer className="legal-footer">
          <Link href="/aszf">Általános Szerződési Feltételek</Link>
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
        ul { padding-left: 1.5rem; }
        li { margin-bottom: 0.4rem; }
        a { color: var(--primary, #2563eb); }
        .legal-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; margin: 0.75rem 0; }
        .legal-table th, .legal-table td { text-align: left; padding: 0.5rem 0.75rem; border: 1px solid #e5e7eb; }
        .legal-table thead th { background: #f9fafb; font-weight: 600; }
        .legal-table th:first-child { width: 30%; }
        code { background: #f3f4f6; padding: 0.1rem 0.35rem; border-radius: 4px; font-size: 0.85em; }
        .legal-footer { margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid #e5e7eb; display: flex; gap: 1rem; font-size: 0.875rem; color: #6b7280; }
        .legal-footer a { color: inherit; }
        .legal-footer a:hover { color: var(--primary, #2563eb); }
        @media (max-width: 600px) {
          h1 { font-size: 1.5rem; }
          .legal-table th:first-child { width: auto; }
        }
      `}</style>
    </main>
  )
}
