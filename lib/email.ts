import { Resend } from 'resend'
import { logger } from '@/lib/observability/logger'
import * as Sentry from '@sentry/nextjs'
import { escapeHtml as esc } from '@/lib/htmlEscape'

function getResend() {
  return new Resend(process.env.RESEND_API_KEY)
}

function getFrom() {
  return process.env.RESEND_FROM || 'onboarding@resend.dev'
}

/**
 * Bizalmat építő feladó: a megjelenített NÉV a szervizé (amit az ügyfél felismer),
 * a cím marad a hitelesített/rendszer-domainé. Így az ügyfél nem ismeretlen
 * "onboarding@resend.dev" feladót lát, hanem pl. "Kovács Autószerviz".
 * A domain-hitelesítés ettől függetlenül, párhuzamosan intézhető.
 */
function buildFrom(displayName?: string | null) {
  const addr = getFrom()
  const clean = displayName?.replace(/["<>\r\n]/g, '').trim()
  // Ha nincs név, vagy a cím már "Név <email>" formátumú, hagyjuk változatlanul.
  if (!clean || addr.includes('<')) return addr
  // Idézőjelben: így a vesszőt/speciális karaktert tartalmazó cégnév (pl. "Kovács, Bt.") sem
  // töri el a From-fejlécet (RFC 5322). A " karaktert fent már kiszűrtük.
  return `"${clean}" <${addr}>`
}

async function sendAndLog(kind: string, to: string, payload: Parameters<ReturnType<typeof getResend>['emails']['send']>[0]) {
  try {
    const res = await getResend().emails.send(payload)
    if (res.error) {
      logger.error('email.send_failed', { kind, to, errorName: res.error.name, errorMessage: res.error.message })
    } else {
      logger.info('email.sent', { kind, to, providerId: res.data?.id })
    }
    return res
  } catch (e) {
    logger.error('email.send_threw', { kind, to, error: e instanceof Error ? e.message : 'unknown' })
    Sentry.captureException(e, { tags: { component: 'email', kind }, extra: { to } })
    throw e
  }
}

const BASE_STYLE = `
  body{margin:0;padding:0;background:#f8fafc;font-family:Arial,sans-serif;}
  a{color:#e63946;text-decoration:none;}
`

function emailWrapper(content: string): string {
  return `<!DOCTYPE html><html lang="hu"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>${BASE_STYLE}</style></head>
<body>
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:32px 8px;">
  <tr><td align="center">
    <table cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);width:100%;max-width:560px;">
      <tr>
        <td style="background:#1e293b;padding:22px 32px;">
          <p style="margin:0;color:#94a3b8;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;">Szerviz VideoCheck</p>
        </td>
      </tr>
      <tr><td style="padding:32px 32px 24px;">${content}</td></tr>
      <tr>
        <td style="padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;">
          <p style="margin:0;color:#94a3b8;font-size:12px;text-align:center;">
            Ezt az emailt automatikusan küldte a Szerviz VideoCheck rendszer.
          </p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body></html>`
}

export async function sendGenericEmail(kind: string, to: string, subject: string, html: string) {
  return sendAndLog(kind, to, { from: getFrom(), to, subject, html })
}

interface SupportEscalationParams {
  to: string
  userEmail: string
  userName?: string | null
  workshopName?: string | null
  question: string
}

// Support AI-chat eszkaláció: ha az AI nem tud válaszolni, a kérdés emberi ügyintézőhöz kerül.
export async function sendSupportEscalationEmail(params: SupportEscalationParams) {
  const { to, userEmail, userName, workshopName, question } = params
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Megválaszolatlan súgó-kérdés</h2>
    <p style="margin:0 0 20px;color:#64748b;font-size:14px;">A súgó-asszisztens nem talált választ — emberi visszajelzés szükséges.</p>
    <div style="background:#f8fafc;border-left:3px solid #e63946;padding:14px 18px;border-radius:4px;margin-bottom:20px;">
      <p style="margin:0;color:#334155;font-size:15px;line-height:1.6;white-space:pre-wrap;">${esc(question)}</p>
    </div>
    <div style="margin-top:16px;padding-top:16px;border-top:1px solid #e2e8f0;">
      <p style="margin:0 0 4px;color:#475569;font-size:14px;">Felhasználó: <strong>${esc(userName || userEmail)}</strong></p>
      <p style="margin:0 0 4px;font-size:14px;"><a href="mailto:${esc(userEmail)}">✉ ${esc(userEmail)}</a></p>
      ${workshopName ? `<p style="margin:0;color:#475569;font-size:14px;">Szerviz: ${esc(workshopName)}</p>` : ''}
    </div>
  `)
  return sendAndLog('support_escalation', to, {
    from: getFrom(),
    to,
    replyTo: userEmail,
    subject: `Súgó-kérdés válaszra vár – ${userName || userEmail}`,
    html,
  })
}

// Sales contact mostantól a központi esc() helpert használja (előtte saját inline esc volt).

interface SalesContactParams {
  to: string
  name: string
  email: string
  phone?: string
  company?: string
  message?: string
}

// Enterprise érdeklődő (pricing → "Kapcsolatfelvétel"). Az admin/sales címre megy, replyTo az érdeklődő.
export async function sendSalesContactEmail(params: SalesContactParams) {
  const { to, name, email, phone, company, message } = params
  const row = (label: string, value?: string) =>
    value ? `<p style="margin:0 0 6px;color:#475569;font-size:14px;">${label}: <strong>${esc(value)}</strong></p>` : ''
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Új Enterprise érdeklődés</h2>
    <p style="margin:0 0 20px;color:#64748b;font-size:14px;">Valaki kapcsolatfelvételt kért az Enterprise csomaghoz az árazás oldalról.</p>
    <div style="margin-bottom:20px;">
      ${row('Név', name)}
      <p style="margin:0 0 6px;font-size:14px;color:#475569;">Email: <a href="mailto:${esc(email)}">${esc(email)}</a></p>
      ${row('Telefon', phone)}
      ${row('Cég / szerviz', company)}
    </div>
    ${message ? `
    <div style="background:#f8fafc;border-left:3px solid #3b82f6;padding:14px 18px;border-radius:4px;">
      <p style="margin:0 0 4px;font-weight:700;color:#1e293b;font-size:13px;">Üzenet</p>
      <p style="margin:0;color:#334155;font-size:15px;line-height:1.6;white-space:pre-wrap;">${esc(message)}</p>
    </div>` : ''}
  `)
  return sendAndLog('sales_contact', to, {
    from: getFrom(),
    to,
    replyTo: email,
    subject: `Enterprise érdeklődés – ${name}${company ? ` (${company})` : ''}`,
    html,
  })
}

export async function sendWelcomeEmail(to: string, name: string | null, trialDays = 30) {
  const displayName = esc(name || 'Kedves Felhasználó')
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Üdvözöljük, ${displayName}! 🎉</h2>
    <p style="margin:0 0 20px;color:#64748b;font-size:14px;">Köszönjük a regisztrációt a Szerviz VideoCheck rendszerben.</p>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:18px 22px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-weight:700;color:#15803d;font-size:14px;">✓ ${trialDays} napos ingyenes próbaidőszak aktiválva</p>
      <p style="margin:0;color:#166534;font-size:13px;">Minden funkció elérhető – bankkártya nem szükséges.</p>
    </div>
    <p style="margin:0 0 20px;color:#475569;font-size:14px;line-height:1.7;">
      A próbaidőszak alatt korlátlanul használhatja a rendszer összes funkcióját:<br>
      videofelvételek rögzítése, ügyfél értesítések, PDF ajánlatok, statisztikák és még sok más.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${process.env.NEXT_PUBLIC_APP_URL || 'https://szerviz-videocheck.fly.dev'}/dashboard"
        style="display:inline-block;background:#e63946;color:#fff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:700;font-size:15px;">
        Dashboard megnyitása →
      </a>
    </div>
  `)
  return sendAndLog('welcome', to, {
    from: getFrom(),
    to,
    subject: `Üdvözöljük a Szerviz VideoCheck-ben! (${trialDays} napos próba aktiválva)`,
    html,
  })
}

export type UpsellStage = 7 | 14 | 21

// Próbaidőszak alatti upsell/megtartó email-sorozat (7. / 14. / 21. nap).
// A cron (upsell-emails) és a manuális teszt-endpoint is ezt hívja.
export async function sendUpsellEmail(to: string, name: string | null, stage: UpsellStage) {
  const displayName = esc(name || 'Kedves Felhasználó')
  const appBase = (process.env.NEXT_PUBLIC_APP_URL || 'https://szerviz-videocheck.fly.dev').replace(/\/$/, '')
  const support = process.env.SUPPORT_EMAIL?.trim() || process.env.SALES_EMAIL?.trim()

  const cta = (href: string, label: string) => `
    <div style="text-align:center;margin:28px 0 4px;">
      <a href="${href}" style="display:inline-block;background:#e63946;color:#fff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:700;font-size:15px;">${label}</a>
    </div>`

  const variants: Record<UpsellStage, { subject: string; body: string; replyTo?: string }> = {
    7: {
      subject: 'Kevesebb telefonálgatás: SMS-emlékeztetők a Pro csomagban',
      body: `
        <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">SMS-sel egyszerűbb az ügyfélkapcsolat</h2>
        <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">
          Kedves ${displayName}, egy hete használja a rendszert – reméljük, beváltotta a hozzá fűzött reményeket.
        </p>
        <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">
          A <strong>Pro csomaggal</strong> automatikus <strong>SMS-emlékeztetőket</strong> küldhet az ügyfeleknek az
          időpontokról és az elkészült munkákról – kevesebb meg-nem-jelenés, kevesebb telefonálgatás.
        </p>
        ${cta(`${appBase}/#pricing`, 'Pro csomag megtekintése →')}`,
    },
    14: {
      subject: 'Napi 2 óra megtakarítás: naptár-szinkron + automatizáció',
      body: `
        <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Spóroljon napi 2 órát automatizációval</h2>
        <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">
          Kedves ${displayName}, a Pro csomag <strong>naptár-szinkronja</strong> és <strong>automatikus
          munkafolyamatai</strong> (email + SMS visszaigazolás, emlékeztetők, ajánlat-elfogadás) az adminisztráció
          nagy részét leveszik a válláról.
        </p>
        <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">
          A legtöbb szerviz napi 1–2 órát spórol vele. Még a próbaidőszak alatt bármikor válthat.
        </p>
        ${cta(`${appBase}/#pricing`, 'Váltok Pro-ra →')}`,
    },
    21: {
      subject: 'Segíthetünk, hogy a legtöbbet hozza ki a rendszerből?',
      replyTo: support,
      body: `
        <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Beszéljük át, mire van szüksége</h2>
        <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">
          Kedves ${displayName}, a próbaidőszaka lassan a vége felé jár. Ha valamiben elakadt, vagy nem találta meg a
          megfelelő csomagot, szívesen segítünk személyesen.
        </p>
        <p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.7;">
          Csak <strong>válaszoljon erre az emailre</strong>, és átnézzük együtt, hogyan hozhatja ki a legtöbbet a
          rendszerből a szervize számára.
        </p>
        ${cta(`${appBase}/dashboard`, 'Vissza a rendszerbe →')}`,
    },
  }

  const v = variants[stage]
  return sendAndLog(`upsell_day${stage}`, to, {
    from: getFrom(),
    to,
    ...(v.replyTo ? { replyTo: v.replyTo } : {}),
    subject: v.subject,
    html: emailWrapper(v.body),
  })
}

export async function sendVerificationEmail(to: string, name: string | null, verifyUrl: string) {
  const displayName = esc(name || 'Felhasználó')
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Erősítse meg email-jét</h2>
    <p style="margin:0 0 20px;color:#64748b;font-size:14px;">Kedves ${displayName},</p>
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7;">
      Köszönjük a regisztrációt. Kattintson az alábbi gombra az email-cím megerősítéséhez.
      A link <strong>24 óráig</strong> érvényes.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${verifyUrl}"
        style="display:inline-block;background:#e63946;color:#fff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:700;font-size:15px;">
        Email-cím megerősítése →
      </a>
    </div>
    <p style="margin:24px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
      Ha nem Ön regisztrált, hagyja figyelmen kívül ezt az emailt.<br>
      A link nem működik? Másolja be a böngészőbe:<br>
      <span style="color:#64748b;word-break:break-all;">${verifyUrl}</span>
    </p>
  `)
  return sendAndLog('verify', to, {
    from: getFrom(),
    to,
    subject: 'Erősítse meg email-cím – Szerviz VideoCheck',
    html,
  })
}

export async function sendPasswordResetEmail(to: string, name: string | null, resetUrl: string) {
  const displayName = esc(name || 'Felhasználó')
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Jelszó visszaállítása</h2>
    <p style="margin:0 0 20px;color:#64748b;font-size:14px;">Kedves ${displayName},</p>
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7;">
      Jelszó-visszaállítási kérelmet kaptunk a fiókjához.<br>
      Kattintson az alábbi gombra az új jelszó beállításához. A link <strong>1 óráig</strong> érvényes.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${resetUrl}"
        style="display:inline-block;background:#e63946;color:#fff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:700;font-size:15px;">
        Jelszó visszaállítása →
      </a>
    </div>
    <div style="background:#fef9c3;border:1px solid #fde047;border-radius:8px;padding:14px 18px;margin-top:24px;">
      <p style="margin:0;color:#854d0e;font-size:13px;">
        ⚠ Ha nem Ön kezdeményezte, azonnal változtasson jelszót, és ellenőrizze a fiókját.
      </p>
    </div>
    <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
      A link nem működik? Másolja be a böngészőbe:<br>
      <span style="color:#64748b;word-break:break-all;">${resetUrl}</span>
    </p>
  `)
  return sendAndLog('password_reset', to, {
    from: getFrom(),
    to,
    subject: 'Jelszó visszaállítása – Szerviz VideoCheck',
    html,
  })
}

interface AppointmentEmailParams {
  to: string
  ugyfelNev: string
  datum: Date
  rendszam?: string
  megjegyzes?: string
  szervizNev: string
  szervizTelefon?: string
  // Ha megadva, az emailben megjelenik egy "Időpont kezelése" gomb (megerősít/lemond)
  kezelUrl?: string
}

export async function sendAppointmentConfirmationEmail(params: AppointmentEmailParams) {
  const { to, ugyfelNev, datum, rendszam, megjegyzes, szervizNev, szervizTelefon, kezelUrl } = params
  const datumIso = datum.toISOString()
  const dateDisplay = datum.toLocaleDateString('hu-HU', {
    timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
  })
  const timeDisplay = datumIso.slice(11, 16)

  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Időpont visszaigazolás</h2>
    <p style="margin:0 0 20px;color:#64748b;font-size:14px;">Kedves ${esc(ugyfelNev)},</p>
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 8px;font-weight:700;color:#1d4ed8;font-size:14px;text-transform:uppercase;letter-spacing:.5px;">📅 Foglalt időpontja</p>
      <p style="margin:0 0 4px;font-size:24px;font-weight:700;color:#1e293b;">${timeDisplay}</p>
      <p style="margin:0;color:#475569;font-size:14px;">${dateDisplay}</p>
      ${rendszam ? `<p style="margin:8px 0 0;color:#475569;font-size:14px;">🚗 Rendszám: <strong>${esc(rendszam)}</strong></p>` : ''}
    </div>
    ${megjegyzes ? `
    <div style="background:#f8fafc;border-left:3px solid #3b82f6;padding:12px 16px;border-radius:4px;margin-bottom:20px;">
      <p style="margin:0 0 4px;font-weight:700;color:#1e293b;font-size:13px;">Megjegyzés</p>
      <p style="margin:0;color:#475569;font-size:14px;line-height:1.5;">${esc(megjegyzes)}</p>
    </div>` : ''}
    ${kezelUrl ? `
    <div style="text-align:center;margin:8px 0 24px;">
      <a href="${esc(kezelUrl)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px;">Időpont megerősítése / lemondása</a>
      <p style="margin:10px 0 0;color:#94a3b8;font-size:12px;">Ha nem tud eljönni, kérjük mondja le itt — így másnak felszabadul az időpont.</p>
    </div>` : ''}
    <div style="margin-top:16px;padding-top:16px;border-top:1px solid #e2e8f0;">
      <p style="margin:0 0 6px;font-weight:700;color:#1e293b;font-size:12px;text-transform:uppercase;letter-spacing:.5px;">Szerviz</p>
      <p style="margin:0 0 4px;color:#334155;font-size:14px;font-weight:600;">${esc(szervizNev)}</p>
      ${szervizTelefon ? `<p style="margin:0;font-size:14px;"><a href="tel:${esc(szervizTelefon)}" style="color:#2563eb;">📞 ${esc(szervizTelefon)}</a></p>` : ''}
    </div>
  `)

  return sendAndLog('appointment_confirmation', to, {
    from: getFrom(),
    to,
    subject: `Időpont visszaigazolás – ${dateDisplay} ${timeDisplay}`,
    html,
  })
}

interface KeszItoInfo {
  name?: string
  email?: string | null
  phone?: string | null
}

interface AjanlatInfo {
  osszeg?: number
  leiras?: string
  ervenyesig?: string
  tetelek?: { leiras: string; osszeg: number }[]
}

interface FelvetelEmailParams {
  to: string
  rendszam: string
  ugyfelNev?: string | null
  fajlok: Array<{ url: string; tipus: string; trackedUrl?: string }>
  megjegyzes?: string | null
  ajanlat?: AjanlatInfo | null
  keszito?: KeszItoInfo
  elfogadUrl?: string
  elutasitUrl?: string
  // A szerviz neve (company → name): a feladó-névhez, fejléchez, lábléchez.
  // Ez teszi felismerhetővé az ügyfél számára, hogy NEM csaló levél.
  szervizNev?: string | null
}

function buildImageSection(
  kepek: Array<{ url: string; trackedUrl?: string }>,
  videok: Array<{ url: string; trackedUrl?: string }>,
): string {
  const n = kepek.length
  const imgNotice = n > 0 ? `
    <div style="background:#fef9c3;border:1px solid #fde047;border-radius:6px;padding:8px 14px;margin-bottom:14px;font-size:12px;color:#854d0e;line-height:1.5;">
      📷 Ha nem látja a képeket, kérjük kattintson az email tetején megjelenő <strong>„Képek megjelenítése"</strong> opcióra.
    </div>` : ''

  let kepBlokk = ''

  if (n === 1) {
    const f = kepek[0]
    kepBlokk = `
      <a href="${f.trackedUrl ?? f.url}" style="display:block;text-decoration:none;margin-bottom:16px;">
        <img src="${f.url}" alt="Felvétel"
          style="width:100%;max-height:400px;object-fit:cover;border-radius:8px;display:block;border:1px solid #e2e8f0;" />
      </a>`
  } else if (n > 1) {
    const carouselCss = `<style type="text/css">
      .ep-slide{display:none;}
      ${kepek.map((_, i) => `
        #ep${i + 1}:checked ~ .ep-slides .ep-s${i + 1}{display:block!important;}
        #ep${i + 1}:checked ~ .ep-nav .ep-d${i + 1}{background:#1e293b!important;width:20px!important;border-radius:4px!important;}
      `).join('')}
    </style>`

    const radios = kepek.map((_, i) =>
      `<input type="radio" id="ep${i + 1}" name="ep-g" style="display:none;" ${i === 0 ? 'checked' : ''}>`
    ).join('')

    const slides = kepek.map((f, i) => `
      <div class="ep-slide ep-s${i + 1}" style="position:relative;">
        <a href="${f.trackedUrl ?? f.url}" style="display:block;text-decoration:none;">
          <img src="${f.url}" alt="Felvétel ${i + 1}"
            style="width:100%;height:280px;object-fit:cover;display:block;" />
        </a>
        <div style="position:absolute;top:10px;right:10px;background:rgba(0,0,0,.7);color:#fff;border-radius:20px;padding:3px 10px;font-size:12px;font-weight:600;">
          ${i + 1} / ${n}
        </div>
      </div>`).join('')

    const dots = kepek.map((_, i) =>
      `<label for="ep${i + 1}" class="ep-dot ep-d${i + 1}"
        style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#cbd5e1;margin:0 3px;cursor:pointer;"></label>`
    ).join('')

    const outlookRows = kepek.map((f, i) => `
      <tr><td style="padding-bottom:10px;">
        <a href="${f.trackedUrl ?? f.url}" style="display:block;text-decoration:none;">
          <img src="${f.url}" alt="Kép ${i + 1}" width="536"
            style="width:100%;border-radius:8px;display:block;border:1px solid #e2e8f0;" />
        </a>
        <p style="text-align:center;font-size:12px;color:#64748b;margin:4px 0 0;">${i + 1} / ${n}</p>
      </td></tr>`).join('')

    kepBlokk = `
      ${carouselCss}
      <!--[if mso]>
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
        ${outlookRows}
      </table>
      <![endif]-->
      <!--[if !mso]><!-->
      ${radios}
      <div class="ep-slides" style="overflow:hidden;border-radius:8px;margin-bottom:10px;background:#f1f5f9;">
        ${slides}
      </div>
      <div class="ep-nav" style="text-align:center;padding:6px 0 14px;">
        ${dots}
      </div>
      <!--<![endif]-->`
  }

  const videoBlokkok = videok.map((f, i) => `
    <a href="${f.trackedUrl ?? f.url}" style="display:block;text-decoration:none;margin-bottom:10px;">
      <table width="100%" cellpadding="0" cellspacing="0"
        style="background:#1e293b;border-radius:8px;overflow:hidden;border:1px solid #334155;">
        <tr>
          <td style="padding:18px 20px;">
            <table cellpadding="0" cellspacing="0">
              <tr>
                <td style="vertical-align:middle;" width="52">
                  <table cellpadding="0" cellspacing="0"
                    style="background:#3b82f6;border-radius:24px;width:44px;height:44px;">
                    <tr>
                      <td style="text-align:center;vertical-align:middle;color:#fff;
                                 font-size:18px;line-height:44px;padding-left:4px;
                                 font-family:Arial,sans-serif;">&#9654;</td>
                    </tr>
                  </table>
                </td>
                <td style="vertical-align:middle;padding-left:14px;">
                  <p style="margin:0 0 3px;color:#f1f5f9;font-size:14px;font-weight:700;
                             font-family:Arial,sans-serif;">Videó ${i + 1} – Kattintson a megtekintéshez</p>
                  <p style="margin:0;color:#64748b;font-size:12px;font-family:Arial,sans-serif;">
                    Megnyílik a böngészőben</p>
                </td>
                <td style="vertical-align:middle;text-align:right;padding-left:10px;">
                  <span style="color:#3b82f6;font-size:22px;font-family:Arial,sans-serif;">&#8250;</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </a>`).join('')

  return imgNotice + kepBlokk + (videoBlokkok || '')
}

export async function sendEmployeeInviteEmail(
  to: string,
  ownerName: string | null,
  workshopName: string | null,
  role: string,
  inviteUrl: string
) {
  const roleLabel = role === 'MECHANIC' ? 'Szerelő' : 'Recepciós'
  const displayOwner = esc(ownerName || workshopName || 'Szerviz')
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Munkatársi meghívó</h2>
    <p style="margin:0 0 20px;color:#64748b;font-size:14px;">
      <strong>${displayOwner}</strong> meghívja Önt a Szerviz VideoCheck rendszerbe.
    </p>
    <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:18px 22px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-weight:700;color:#0369a1;font-size:14px;">Szerepkör: ${roleLabel}</p>
      <p style="margin:0;color:#0c4a6e;font-size:13px;">
        ${role === 'MECHANIC'
          ? 'Hozzáférés a felvételekhez és az időpontokhoz.'
          : 'Teljes hozzáférés a felvételekhez, autókhoz és az időpontokhoz.'}
      </p>
    </div>
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7;">
      A meghívó <strong>48 óráig</strong> érvényes. Kattintson az alábbi gombra a fiók létrehozásához.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${inviteUrl}"
        style="display:inline-block;background:#9c6b2e;color:#fff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:700;font-size:15px;">
        Meghívó elfogadása →
      </a>
    </div>
    <p style="margin:24px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
      Ha nem várta ezt az emailt, hagyja figyelmen kívül.<br>
      A link nem működik? Másolja be a böngészőbe:<br>
      <span style="color:#64748b;word-break:break-all;">${inviteUrl}</span>
    </p>
  `)
  return sendAndLog('employee_invite', to, {
    from: getFrom(),
    to,
    subject: `Munkatársi meghívó – Szerviz VideoCheck (${displayOwner})`,
    html,
  })
}

export async function sendFelvetelEmail(params: FelvetelEmailParams) {
  const { to, rendszam, ugyfelNev, fajlok, megjegyzes, ajanlat, keszito, elfogadUrl, elutasitUrl, szervizNev } = params

  // A szerviz felismerhető neve mindenhová (feladó, fejléc, lábléc). Fallback a régi márkanév.
  const sNev = szervizNev?.trim() || keszito?.name?.trim() || null
  const fejlecNev = sNev || 'Szerviz VideoCheck'

  const kepek = fajlok.filter(f => f.tipus === 'kep')
  const videok = fajlok.filter(f => f.tipus === 'video')

  const fajlokBlokk = buildImageSection(kepek, videok)

  const ajanlatTetelekBlokk = (ajanlat?.tetelek && ajanlat.tetelek.length > 0)
    ? `<div style="margin-bottom:12px;">
        ${ajanlat.tetelek.map(t => `
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #bbf7d0;font-size:13px;color:#334155;">
            <span>${esc(t.leiras)}</span>
            <span style="font-weight:600;white-space:nowrap;margin-left:12px;">${t.osszeg.toLocaleString('hu-HU')} Ft</span>
          </div>
        `).join('')}
      </div>`
    : ''

  const ajanlatBlokk = ajanlat ? `
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:20px 24px;margin:24px 0;">
      <p style="margin:0 0 12px;font-weight:700;color:#15803d;font-size:14px;text-transform:uppercase;letter-spacing:.5px;">
        💰 Ajánlat
      </p>
      ${ajanlatTetelekBlokk}
      ${ajanlat.osszeg ? `
        <p style="margin:0 0 4px;font-size:26px;font-weight:700;color:#1e293b;">
          ${ajanlat.osszeg.toLocaleString('hu-HU')} Ft
        </p>` : ''}
      ${ajanlat.leiras ? `
        <p style="margin:8px 0 0;color:#475569;font-size:14px;line-height:1.6;">${esc(ajanlat.leiras)}</p>` : ''}
      ${ajanlat.ervenyesig ? `
        <p style="margin:8px 0 0;font-size:12px;color:#94a3b8;">
          Érvényes: ${new Date(ajanlat.ervenyesig).toLocaleDateString('hu-HU')}
        </p>` : ''}
    </div>` : ''

  const valaszCim = ajanlat ? 'Elfogadja az ajánlatot?' : 'Elfogadja a felvételt?'
  const elfogadSzoveg = ajanlat ? '✓ Elfogadom az ajánlatot' : '✓ Rendben van'
  const elutasitSzoveg = ajanlat ? '✗ Elutasítom az ajánlatot' : '✗ Problémám van'

  const valaszGombok = (elfogadUrl && elutasitUrl) ? `
    <div style="margin:24px 0;text-align:center;">
      <p style="margin:0 0 16px;font-weight:700;color:#1e293b;font-size:15px;">${valaszCim}</p>
      <table class="btn-table" cellpadding="0" cellspacing="0" style="margin:0 auto;">
        <tr>
          <td class="btn-cell" style="padding-right:10px;padding-bottom:0;">
            <a href="${elfogadUrl}"
              style="display:inline-block;background:#16a34a;color:#fff;text-decoration:none;
                     padding:13px 28px;border-radius:8px;font-weight:700;font-size:14px;white-space:nowrap;">
              ${elfogadSzoveg}
            </a>
          </td>
          <td class="btn-cell" style="padding-bottom:0;">
            <a href="${elutasitUrl}"
              style="display:inline-block;background:#dc2626;color:#fff;text-decoration:none;
                     padding:13px 28px;border-radius:8px;font-weight:700;font-size:14px;white-space:nowrap;">
              ${elutasitSzoveg}
            </a>
          </td>
        </tr>
      </table>
    </div>` : ''

  const keszItoBlokk = keszito ? `
    <div style="margin-top:24px;padding-top:20px;border-top:1px solid #e2e8f0;">
      <p style="margin:0 0 6px;font-weight:700;color:#1e293b;font-size:12px;text-transform:uppercase;letter-spacing:.5px;">Kapcsolat</p>
      ${keszito.name ? `<p style="margin:0 0 4px;color:#334155;font-size:14px;font-weight:600;">${esc(keszito.name)}</p>` : ''}
      ${keszito.email ? `<p style="margin:0 0 4px;font-size:14px;"><a href="mailto:${esc(keszito.email)}" style="color:#2563eb;text-decoration:none;">✉ ${esc(keszito.email)}</a></p>` : ''}
      ${keszito.phone ? `<p style="margin:0;font-size:14px;"><a href="tel:${esc(keszito.phone)}" style="color:#2563eb;text-decoration:none;">📞 ${esc(keszito.phone)}</a></p>` : ''}
    </div>` : ''

  const html = `<!DOCTYPE html>
<html lang="hu">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style type="text/css">
    @media only screen and (max-width:620px){
      .ew{width:100%!important;border-radius:0!important;}
      .eh{padding:20px 16px!important;}
      .ep{padding:20px 16px!important;}
      .ef{padding:12px 16px!important;}
      .ep-slides img{height:200px!important;}
      .btn-table{width:100%!important;}
      .btn-cell{display:block!important;padding-right:0!important;padding-bottom:8px!important;text-align:center!important;}
      .btn-cell a{display:block!important;width:100%!important;box-sizing:border-box!important;}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:32px 8px;">
    <tr><td align="center">
      <table class="ew" cellpadding="0" cellspacing="0"
        style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);width:100%;max-width:600px;">
        <tr>
          <td class="eh" style="background:#1e293b;padding:24px 32px;">
            <p style="margin:0;color:#cbd5e1;font-size:15px;font-weight:700;letter-spacing:.3px;">${esc(fejlecNev)}</p>
            <h1 style="margin:6px 0 0;color:#fff;font-size:20px;font-weight:700;">Járműve: ${esc(rendszam)}</h1>
          </td>
        </tr>
        <tr>
          <td class="ep" style="padding:28px 32px;">
            <p style="margin:0 0 6px;color:#64748b;font-size:14px;">Kedves${ugyfelNev ? ` ${esc(ugyfelNev)}` : ''},</p>
            <p style="margin:0 0 16px;color:#334155;font-size:15px;line-height:1.6;">
              ${sNev ? `a(z) <strong>${esc(sNev)}</strong> szervizben` : 'szervizünkben'} az Ön járművéről
              (<strong>${esc(rendszam)}</strong>) videós átvizsgálás készült.
              ${kepek.length > 0 ? 'Az alábbi képekre kattintva megtekintheti a részleteket.' : fajlok.length > 0 ? 'Az alábbi anyagokon megtekintheti, mit talált a szerelő.' : ''}
            </p>
            <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 16px;margin-bottom:20px;">
              <p style="margin:0;color:#1e40af;font-size:13px;line-height:1.55;">
                🔒 Ez egy valódi, Önnek szóló üzenet${sNev ? ` a(z) <strong>${esc(sNev)}</strong> szerviztől` : ''}, mert
                járműve (<strong>${esc(rendszam)}</strong>) nálunk volt szervizen. A linkek biztonságosak.
                ${keszito?.phone ? `Kétség esetén hívjon minket: <a href="tel:${esc(keszito.phone)}" style="color:#1d4ed8;">${esc(keszito.phone)}</a>.` : 'Kétség esetén válaszoljon erre az emailre.'}
              </p>
            </div>

            ${fajlok.length > 0 ? `
            <div style="margin-bottom:24px;">
              <p style="margin:0 0 10px;font-weight:700;color:#1e293b;font-size:14px;">Felvételek (${fajlok.length} fájl)</p>
              ${fajlokBlokk}
            </div>` : ''}

            ${megjegyzes ? `
            <div style="background:#f8fafc;border-left:3px solid #3b82f6;padding:12px 16px;border-radius:4px;margin-bottom:16px;">
              <p style="margin:0 0 4px;font-weight:700;color:#1e293b;font-size:13px;">Megjegyzés</p>
              <p style="margin:0;color:#475569;font-size:14px;line-height:1.5;">${esc(megjegyzes)}</p>
            </div>` : ''}

            ${ajanlatBlokk}
            ${valaszGombok}
            ${keszItoBlokk}
          </td>
        </tr>
        <tr>
          <td class="ef" style="padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;">
            <p style="margin:0;color:#94a3b8;font-size:12px;text-align:center;line-height:1.5;">
              Ezt az üzenetet ${sNev ? `a(z) <strong style="color:#64748b;">${esc(sNev)}</strong>` : 'a szervize'} küldte Önnek,
              mert járműve (${esc(rendszam)}) nálunk volt szervizen.${keszito?.email ? ' Kérdés esetén válaszoljon erre az emailre.' : ''}
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`

  const targyPrefix = sNev ? `${sNev} – ` : ''
  return sendAndLog('felvetel', to, {
    from: buildFrom(sNev),
    to,
    // A válaszok a szervizhez fussanak be (legitimáció + az ügyfél tud reagálni).
    ...(keszito?.email ? { replyTo: keszito.email } : {}),
    subject: ajanlat
      ? `${targyPrefix}Árajánlat a járművéről (${rendszam})`
      : `${targyPrefix}Videós átvizsgálás a járművéről (${rendszam})`,
    html,
  })
}

interface FelvetelFollowupParams {
  to: string
  rendszam: string
  ugyfelNev?: string | null
  szervizNev?: string | null
  keszito?: KeszItoInfo
  elfogadUrl: string
  elutasitUrl: string
  // A megtekintés (média) linkje — főleg a "meg sem nyitotta" esetben hasznos.
  viewUrl?: string
  // true = az ügyfél már megnyitotta (látta) → döntés-fókusz; false = még nem → bizalom-fókusz.
  opened: boolean
  // Hányadik követés (1 vagy 2) — csak a logoláshoz/finomhangoláshoz.
  lepes: number
}

/**
 * Ajánlat-követő (follow-up) email: a kiküldött, de még el nem döntött felvételekre.
 * Két változat: "meg sem nyitotta" (bizalom-fókusz) vs "megnyitotta, nem döntött" (döntés-fókusz).
 * Ugyanazokat a bizalmi elemeket használja, mint az eredeti email (feladó-név, reply-to, rendszám).
 */
export async function sendFelvetelFollowupEmail(params: FelvetelFollowupParams) {
  const { to, rendszam, ugyfelNev, szervizNev, keszito, elfogadUrl, elutasitUrl, viewUrl, opened, lepes } = params
  const sNev = szervizNev?.trim() || keszito?.name?.trim() || null
  const fejlecNev = sNev || 'Szerviz VideoCheck'

  const bevezeto = opened
    ? `néhány napja megtekintette az Ön járművének (<strong>${esc(rendszam)}</strong>) videós átvizsgálását,
       de még nem döntött az ajánlatról. Ha bármi kérdése van, szívesen segítünk — vagy döntsön egy kattintással:`
    : `néhány napja küldtünk egy videós átvizsgálást az Ön járművéről (<strong>${esc(rendszam)}</strong>).
       Lehet, hogy elkerülte a figyelmét. Ez egy <strong>valódi üzenet${sNev ? ` a(z) ${esc(sNev)} szerviztől` : ''}</strong>,
       mert járműve nálunk volt — nyugodtan nyissa meg:`

  const viewGomb = (!opened && viewUrl) ? `
    <div style="text-align:center;margin:0 0 20px;">
      <a href="${esc(viewUrl)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:13px 28px;border-radius:8px;font-weight:700;font-size:14px;">
        ▶ Átvizsgálás megtekintése
      </a>
    </div>` : ''

  const keszItoBlokk = keszito ? `
    <div style="margin-top:24px;padding-top:20px;border-top:1px solid #e2e8f0;">
      <p style="margin:0 0 6px;font-weight:700;color:#1e293b;font-size:12px;text-transform:uppercase;letter-spacing:.5px;">Kapcsolat</p>
      ${keszito.name ? `<p style="margin:0 0 4px;color:#334155;font-size:14px;font-weight:600;">${esc(keszito.name)}</p>` : ''}
      ${keszito.email ? `<p style="margin:0 0 4px;font-size:14px;"><a href="mailto:${esc(keszito.email)}" style="color:#2563eb;text-decoration:none;">✉ ${esc(keszito.email)}</a></p>` : ''}
      ${keszito.phone ? `<p style="margin:0;font-size:14px;"><a href="tel:${esc(keszito.phone)}" style="color:#2563eb;text-decoration:none;">📞 ${esc(keszito.phone)}</a></p>` : ''}
    </div>` : ''

  const html = `<!DOCTYPE html><html lang="hu"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style type="text/css">
  @media only screen and (max-width:620px){
    .ew{width:100%!important;border-radius:0!important;}
    .btn-table{width:100%!important;}
    .btn-cell{display:block!important;padding-right:0!important;padding-bottom:8px!important;text-align:center!important;}
    .btn-cell a{display:block!important;width:100%!important;box-sizing:border-box!important;}
  }
</style></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:32px 8px;">
    <tr><td align="center">
      <table class="ew" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);width:100%;max-width:560px;">
        <tr>
          <td style="background:#1e293b;padding:22px 32px;">
            <p style="margin:0;color:#cbd5e1;font-size:15px;font-weight:700;letter-spacing:.3px;">${esc(fejlecNev)}</p>
            <h1 style="margin:6px 0 0;color:#fff;font-size:20px;font-weight:700;">Járműve: ${esc(rendszam)}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 32px;">
            <p style="margin:0 0 6px;color:#64748b;font-size:14px;">Kedves${ugyfelNev ? ` ${esc(ugyfelNev)}` : ''},</p>
            <p style="margin:0 0 22px;color:#334155;font-size:15px;line-height:1.6;">${bevezeto}</p>
            ${viewGomb}
            <div style="margin:8px 0;text-align:center;">
              <table class="btn-table" cellpadding="0" cellspacing="0" style="margin:0 auto;">
                <tr>
                  <td class="btn-cell" style="padding-right:10px;">
                    <a href="${esc(elfogadUrl)}" style="display:inline-block;background:#16a34a;color:#fff;text-decoration:none;padding:13px 28px;border-radius:8px;font-weight:700;font-size:14px;white-space:nowrap;">✓ Elfogadom az ajánlatot</a>
                  </td>
                  <td class="btn-cell">
                    <a href="${esc(elutasitUrl)}" style="display:inline-block;background:#dc2626;color:#fff;text-decoration:none;padding:13px 28px;border-radius:8px;font-weight:700;font-size:14px;white-space:nowrap;">✗ Elutasítom</a>
                  </td>
                </tr>
              </table>
            </div>
            ${keszItoBlokk}
          </td>
        </tr>
        <tr>
          <td style="padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;">
            <p style="margin:0;color:#94a3b8;font-size:12px;text-align:center;line-height:1.5;">
              Ezt az emlékeztetőt ${sNev ? `a(z) <strong style="color:#64748b;">${esc(sNev)}</strong>` : 'a szervize'} küldte,
              mert járműve (${esc(rendszam)}) ajánlata még döntésre vár.${keszito?.email ? ' Kérdés esetén válaszoljon erre az emailre.' : ''}
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body></html>`

  const targyPrefix = sNev ? `${sNev} – ` : ''
  return sendAndLog(`felvetel_followup${lepes}`, to, {
    from: buildFrom(sNev),
    to,
    ...(keszito?.email ? { replyTo: keszito.email } : {}),
    subject: opened
      ? `${targyPrefix}Emlékeztető: döntsön a járműve ajánlatáról (${rendszam})`
      : `${targyPrefix}Elkerülte? Videós átvizsgálás a járművéről (${rendszam})`,
    html,
  })
}

interface FelvetelReadyEmailParams {
  to: string
  rendszam: string
  ugyfelNev?: string | null
  szervizNev?: string | null
  keszito?: KeszItoInfo
}

/**
 * "Elkészült, átvehető a járműve" értesítő email — a kulcsállomás-értesítés (Enterprise) email-ága.
 * Ugyanazt a bizalmi-elem mintát követi (feladó-név, reply-to, ASCII-biztonságos escape), mint a
 * `sendFelvetelFollowupEmail`. NEM tartalmaz `belsoMegjegyzes`/`megjegyzes` mezőt (típus-szinten sem).
 */
export async function sendFelvetelReadyEmail(params: FelvetelReadyEmailParams) {
  const { to, rendszam, ugyfelNev, szervizNev, keszito } = params
  const sNev = szervizNev?.trim() || keszito?.name?.trim() || null
  const html = emailWrapper(`
    <h2 style="margin:0 0 8px;color:#1e293b;font-size:22px;">Elkeszult, atveheto a jarmuve!</h2>
    <p style="margin:0 0 20px;color:#64748b;font-size:14px;">Kedves${ugyfelNev ? ` ${esc(ugyfelNev)}` : ''},</p>
    <p style="margin:0 0 20px;color:#334155;font-size:15px;line-height:1.6;">
      ${sNev ? `a(z) <strong>${esc(sNev)}</strong> szervizben` : 'szervizünkben'} elkeszult
      a(z) <strong>${esc(rendszam)}</strong> rendszamu jarmuve javitasa, atveheto.
    </p>
    ${keszito?.phone ? `<p style="margin:0;font-size:14px;"><a href="tel:${esc(keszito.phone)}" style="color:#2563eb;">📞 ${esc(keszito.phone)}</a></p>` : ''}
  `)
  return sendAndLog('felvetel_ready', to, {
    from: buildFrom(sNev),
    to,
    ...(keszito?.email ? { replyTo: keszito.email } : {}),
    subject: `${sNev ? sNev + ' – ' : ''}Elkeszult a jarmuve (${rendszam}), atveheto`,
    html,
  })
}
