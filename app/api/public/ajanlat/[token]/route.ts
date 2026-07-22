import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { audit } from '@/lib/audit'
import { getClientIp, rateLimit } from '@/lib/rateLimit'
import { sendGenericEmail } from '@/lib/email'
import { escapeHtml as esc } from '@/lib/htmlEscape'
import {
  normalizeIndices,
  computeSelectedTotals,
  selectionStatus,
  type AjanlatTetel,
} from '@/lib/ajanlatSelection'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const ActionSchema = z.object({
  action: z.enum(['accept', 'reject']),
  alairo: z.string().max(200).optional(),
  // Részleges elfogadás: a kiválasztott tétel-indexek. Ha hiányzik az "accept"-nél,
  // a teljes ajánlat elfogadásnak számít (visszafelé kompatibilis).
  valasztott: z.array(z.number()).max(100).optional(),
})

const LOCKED_STATUSES = ['ELFOGADVA', 'RESZBEN_ELFOGADVA', 'ELUTASITVA']

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const ip = getClientIp(req)
  const limit = rateLimit(`ajanlat-public:${ip}`, 20, 5 * 60_000)
  if (!limit.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'Ajanlat', ip, userAgent: req.headers.get('user-agent'), details: { endpoint: '/api/public/ajanlat/[token]' } })
    return NextResponse.json({ error: 'Túl sok kérés' }, { status: 429 })
  }

  const { token } = await params
  const ajanlat = await prisma.ajanlat.findUnique({ where: { publicToken: token } })
  if (!ajanlat) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  if (LOCKED_STATUSES.includes(ajanlat.statusz) || ajanlat.alairva) {
    return NextResponse.json({ error: 'Az ajánlat már le van zárva' }, { status: 409 })
  }

  if (ajanlat.ervenyesIg && ajanlat.ervenyesIg < new Date()) {
    await prisma.ajanlat.update({ where: { id: ajanlat.id }, data: { statusz: 'LEJART' } })
    return NextResponse.json({ error: 'Az ajánlat lejárt' }, { status: 410 })
  }

  const body = await req.json()
  const parsed = ActionSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })

  let tetelek: AjanlatTetel[] = []
  try { tetelek = JSON.parse(ajanlat.tetelek) } catch { tetelek = [] }
  const total = tetelek.length

  // ----- ELUTASÍTÁS -----
  if (parsed.data.action === 'reject') {
    const updated = await prisma.ajanlat.update({
      where: { id: ajanlat.id },
      data: {
        statusz: 'ELUTASITVA',
        alairva: false,
        alairo: parsed.data.alairo || null,
        elfogadasIdo: new Date(),
        elfogadasIp: ip,
      },
    })
    await audit({
      userId: ajanlat.userId,
      actorEmail: parsed.data.alairo || ajanlat.ugyfelEmail,
      action: 'STATUS_CHANGE',
      entity: 'Ajanlat',
      entityId: ajanlat.id,
      details: { from: ajanlat.statusz, to: 'ELUTASITVA', signedBy: parsed.data.alairo },
      ip,
      userAgent: req.headers.get('user-agent'),
    })
    if (ajanlat.felvetelId) {
      await prisma.felvetel.updateMany({
        where: { id: ajanlat.felvetelId, userId: ajanlat.userId },
        data: { statusz: 'elutasitva' },
      }).catch(() => {})
    }
    await notifySzerviz(ajanlat, 'ELUTASITVA', [], tetelek, null, parsed.data.alairo).catch(() => {})
    return NextResponse.json({ ok: true, statusz: updated.statusz })
  }

  // ----- ELFOGADÁS (teljes vagy részleges) -----
  // Ha nincs explicit kiválasztás, a teljes ajánlatot fogadja el.
  const selected = parsed.data.valasztott === undefined
    ? tetelek.map((_, i) => i)
    : normalizeIndices(parsed.data.valasztott, total)

  if (selected.length === 0) {
    return NextResponse.json({ error: 'Válasszon legalább egy tételt az elfogadáshoz' }, { status: 400 })
  }

  const { netto, brutto } = computeSelectedTotals(tetelek, selected, ajanlat.afaKulcs)
  const newStatus = selectionStatus(selected.length, total)

  const updated = await prisma.ajanlat.update({
    where: { id: ajanlat.id },
    data: {
      statusz: newStatus,
      alairva: true,
      alairo: parsed.data.alairo || null,
      elfogadasIdo: new Date(),
      elfogadasIp: ip,
      valasztottTetelek: JSON.stringify(selected),
      elfogadottNetto: netto,
      elfogadottBrutto: brutto,
    },
  })

  await audit({
    userId: ajanlat.userId,
    actorEmail: parsed.data.alairo || ajanlat.ugyfelEmail,
    action: 'STATUS_CHANGE',
    entity: 'Ajanlat',
    entityId: ajanlat.id,
    details: { from: ajanlat.statusz, to: newStatus, signedBy: parsed.data.alairo, selected, elfogadottBrutto: brutto },
    ip,
    userAgent: req.headers.get('user-agent'),
  })
  if (ajanlat.felvetelId) {
    await prisma.felvetel.updateMany({
      where: { id: ajanlat.felvetelId, userId: ajanlat.userId },
      data: { statusz: 'elfogadva' },
    }).catch(() => {})
  }
  await notifySzerviz(ajanlat, newStatus, selected, tetelek, brutto, parsed.data.alairo).catch(() => {})

  return NextResponse.json({ ok: true, statusz: updated.statusz, elfogadottBrutto: brutto, valasztott: selected })
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const ajanlat = await prisma.ajanlat.findUnique({
    where: { publicToken: token },
    select: {
      id: true,
      ugyfelNev: true,
      rendszam: true,
      tetelek: true,
      nettoOsszeg: true,
      bruttoOsszeg: true,
      afaKulcs: true,
      statusz: true,
      ervenyesIg: true,
      megjegyzes: true,
      createdAt: true,
      alairva: true,
      elfogadasIdo: true,
      valasztottTetelek: true,
      elfogadottNetto: true,
      elfogadottBrutto: true,
      userId: true,
    },
  })
  if (!ajanlat) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const owner = await prisma.user.findUnique({
    where: { id: ajanlat.userId },
    select: { name: true, company: true, email: true, phone: true },
  })

  return NextResponse.json({
    ajanlat: {
      ...ajanlat,
      nettoOsszeg: ajanlat.nettoOsszeg.toString(),
      bruttoOsszeg: ajanlat.bruttoOsszeg.toString(),
      elfogadottNetto: ajanlat.elfogadottNetto?.toString() ?? null,
      elfogadottBrutto: ajanlat.elfogadottBrutto?.toString() ?? null,
    },
    szerviz: { name: owner?.company || owner?.name, email: owner?.email, phone: owner?.phone },
  })
}

/**
 * Email-értesítés a szerviznek az ügyfél döntéséről (elfogadás/részleges/elutasítás).
 * Hibatűrő: a hívó .catch()-eli, hogy az ügyfél döntésének mentését ne blokkolja.
 */
async function notifySzerviz(
  ajanlat: { id: string; userId: string; ugyfelNev: string; rendszam: string | null; bruttoOsszeg: { toString(): string } },
  statusz: 'ELFOGADVA' | 'RESZBEN_ELFOGADVA' | 'ELUTASITVA',
  selected: number[],
  tetelek: AjanlatTetel[],
  elfogadottBrutto: number | null,
  alairo?: string,
) {
  const owner = await prisma.user.findUnique({
    where: { id: ajanlat.userId },
    select: { email: true },
  })
  if (!owner?.email) return

  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://szerviz-videocheck.fly.dev').replace(/\/$/, '')
  const detailUrl = `${baseUrl}/dashboard/ajanlatok/${ajanlat.id}`

  const cimke = statusz === 'ELFOGADVA'
    ? 'elfogadta a teljes ajánlatot'
    : statusz === 'RESZBEN_ELFOGADVA'
      ? `részben fogadta el az ajánlatot (${selected.length}/${tetelek.length} tétel)`
      : 'elutasította az ajánlatot'

  const szin = statusz === 'ELUTASITVA' ? '#dc2626' : '#16a34a'

  const sorok = statusz === 'ELUTASITVA'
    ? ''
    : selected.map(i => {
        const t = tetelek[i]
        if (!t) return ''
        return `<tr>
          <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;">${esc(t.megnevezes)}</td>
          <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${t.mennyiseg} ${esc(t.egyseg)}</td>
          <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${(t.nettoAr * t.mennyiseg).toLocaleString('hu-HU')} Ft</td>
        </tr>`
      }).join('')

  const tablaBlokk = sorok ? `
    <table width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;margin:8px 0 16px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
      <thead><tr style="background:#f1f5f9;">
        <th style="padding:8px 10px;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;">Kért tétel</th>
        <th style="padding:8px 10px;text-align:right;font-size:11px;color:#64748b;text-transform:uppercase;">Menny.</th>
        <th style="padding:8px 10px;text-align:right;font-size:11px;color:#64748b;text-transform:uppercase;">Összesen</th>
      </tr></thead>
      <tbody>${sorok}</tbody>
    </table>
    ${elfogadottBrutto != null ? `<p style="margin:0 0 16px;font-size:15px;"><strong>Elfogadott összeg (bruttó): ${elfogadottBrutto.toLocaleString('hu-HU')} Ft</strong></p>` : ''}` : ''

  const html = `<!DOCTYPE html><html lang="hu"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;padding:0;background:#f8fafc;font-family:Arial,sans-serif;}</style>
</head><body>
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:32px 8px;">
  <tr><td align="center">
    <table cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);width:100%;max-width:560px;">
      <tr><td style="background:#1e293b;padding:22px 32px;">
        <p style="margin:0;color:#94a3b8;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;">Ügyfél-döntés</p>
        <h1 style="margin:6px 0 0;color:#fff;font-size:20px;font-weight:700;">Ajánlat #${esc(ajanlat.id.slice(0, 8).toUpperCase())}</h1>
      </td></tr>
      <tr><td style="padding:28px 32px;">
        <p style="margin:0 0 16px;color:#334155;font-size:15px;line-height:1.6;">
          <strong>${esc(ajanlat.ugyfelNev || 'Az ügyfél')}</strong>${ajanlat.rendszam ? ` (${esc(ajanlat.rendszam)})` : ''}
          <span style="color:${szin};font-weight:700;"> ${esc(cimke)}</span>.
        </p>
        ${tablaBlokk}
        ${alairo ? `<p style="margin:0 0 16px;font-size:13px;color:#64748b;">Aláíró: <strong>${esc(alairo)}</strong></p>` : ''}
        <div style="text-align:center;margin:24px 0 4px;">
          <a href="${esc(detailUrl)}" style="display:inline-block;background:#e63946;color:#fff;text-decoration:none;padding:13px 28px;border-radius:8px;font-weight:700;font-size:14px;">
            Ajánlat megnyitása →
          </a>
        </div>
      </td></tr>
      <tr><td style="padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;">
        <p style="margin:0;color:#94a3b8;font-size:12px;text-align:center;">Ezt az értesítést automatikusan küldte a Szerviz VideoCheck rendszer.</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`

  const targy = statusz === 'ELUTASITVA'
    ? `Ajánlat elutasítva – ${ajanlat.ugyfelNev}`
    : statusz === 'RESZBEN_ELFOGADVA'
      ? `Ajánlat részben elfogadva – ${ajanlat.ugyfelNev}`
      : `Ajánlat elfogadva – ${ajanlat.ugyfelNev}`

  await sendGenericEmail('ajanlat_dontes', owner.email, targy, html)
}
