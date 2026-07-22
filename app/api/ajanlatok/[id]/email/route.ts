import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'
import { sendGenericEmail } from '@/lib/email'
import { escapeHtml as esc } from '@/lib/htmlEscape'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('ajanlat:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'ajanlat')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)

  const ajanlat = await prisma.ajanlat.findFirst({ where: { id, userId } })
  if (!ajanlat) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!ajanlat.ugyfelEmail) return NextResponse.json({ error: 'Az ajánlathoz nincs ügyfél email-cím megadva' }, { status: 400 })

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://szerviz-videocheck.fly.dev'
  const publicUrl = `${baseUrl}/ajanlat/${ajanlat.publicToken}`

  let tetelek: Array<{ megnevezes: string; mennyiseg: number; egyseg: string; nettoAr: number }> = []
  try { tetelek = JSON.parse(ajanlat.tetelek) } catch { tetelek = [] }

  const osszesFt = Number(ajanlat.bruttoOsszeg).toLocaleString('hu-HU')
  const tetelSorok = tetelek.map(t =>
    `<tr>
      <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;">${esc(t.megnevezes)}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${t.mennyiseg} ${esc(t.egyseg)}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${(t.nettoAr * t.mennyiseg).toLocaleString('hu-HU')} Ft</td>
    </tr>`
  ).join('')

  const ervenyesStr = ajanlat.ervenyesIg
    ? new Date(ajanlat.ervenyesIg).toLocaleDateString('hu-HU')
    : null

  const html = `<!DOCTYPE html><html lang="hu"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;padding:0;background:#f8fafc;font-family:Arial,sans-serif;}</style>
</head><body>
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:32px 8px;">
  <tr><td align="center">
    <table cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);width:100%;max-width:560px;">
      <tr><td style="background:#1e293b;padding:22px 32px;">
        <p style="margin:0;color:#94a3b8;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;">Árajánlat</p>
        <h1 style="margin:6px 0 0;color:#fff;font-size:20px;font-weight:700;">${esc(ajanlat.ugyfelNev || '')}</h1>
      </td></tr>
      <tr><td style="padding:28px 32px;">
        <p style="margin:0 0 6px;color:#64748b;font-size:14px;">Kedves ${esc(ajanlat.ugyfelNev || 'Ügyfelünk')},</p>
        <p style="margin:0 0 20px;color:#334155;font-size:15px;line-height:1.6;">
          az alábbi árajánlatot készítettük el az Ön részére${ajanlat.rendszam ? ` (<strong>${esc(ajanlat.rendszam)}</strong> rendszámú járműhöz)` : ''}.
        </p>
        <table width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;margin-bottom:16px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:8px 10px;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;">Megnevezés</th>
              <th style="padding:8px 10px;text-align:right;font-size:11px;color:#64748b;text-transform:uppercase;">Menny.</th>
              <th style="padding:8px 10px;text-align:right;font-size:11px;color:#64748b;text-transform:uppercase;">Összesen</th>
            </tr>
          </thead>
          <tbody>${tetelSorok}</tbody>
        </table>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 18px;margin-bottom:24px;">
          <div style="display:flex;justify-content:space-between;font-size:13px;color:#64748b;margin-bottom:4px;">
            <span>Nettó:</span><strong style="color:#1e293b;">${Number(ajanlat.nettoOsszeg).toLocaleString('hu-HU')} Ft</strong>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:13px;color:#64748b;margin-bottom:4px;">
            <span>ÁFA (${ajanlat.afaKulcs}%):</span><strong style="color:#1e293b;">${(Number(ajanlat.bruttoOsszeg) - Number(ajanlat.nettoOsszeg)).toLocaleString('hu-HU')} Ft</strong>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:16px;font-weight:700;border-top:1px solid #e2e8f0;padding-top:8px;margin-top:4px;">
            <span>Bruttó:</span><span style="color:#0ea5e9;">${osszesFt} Ft</span>
          </div>
          ${ervenyesStr ? `<p style="margin:8px 0 0;font-size:12px;color:#94a3b8;">Érvényes: ${ervenyesStr}</p>` : ''}
        </div>
        <div style="text-align:center;margin:28px 0;">
          <a href="${esc(publicUrl)}" style="display:inline-block;background:linear-gradient(135deg,#2DD4BF,#22D3EE);color:#04211d;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:700;font-size:15px;">
            Ajánlat megtekintése →
          </a>
        </div>
        ${ajanlat.megjegyzes ? `<div style="background:#f8fafc;border-left:3px solid #3b82f6;padding:12px 16px;border-radius:4px;"><p style="margin:0 0 4px;font-weight:700;color:#1e293b;font-size:13px;">Megjegyzés</p><p style="margin:0;color:#475569;font-size:14px;line-height:1.5;">${esc(ajanlat.megjegyzes)}</p></div>` : ''}
      </td></tr>
      <tr><td style="padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;">
        <p style="margin:0;color:#94a3b8;font-size:12px;text-align:center;">Ezt az emailt automatikusan küldte a rendszer.</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`

  try {
    await sendGenericEmail(
      'ajanlat_email',
      ajanlat.ugyfelEmail,
      `Árajánlat${ajanlat.rendszam ? ` – ${ajanlat.rendszam}` : ''} (#${id.slice(0, 8).toUpperCase()})`,
      html,
    )
  } catch {
    return NextResponse.json({ error: 'Email küldés sikertelen' }, { status: 500 })
  }

  // Státusz frissítése KIKULVE-re, ha eddig DRAFT volt
  if (ajanlat.statusz === 'DRAFT') {
    await prisma.ajanlat.update({ where: { id }, data: { statusz: 'KIKULVE' } })
  }

  await audit({
    userId: session.userId,
    workshopId: userId,
    actorEmail: session.email,
    action: 'INVOICE_SEND',
    entity: 'Ajanlat',
    entityId: id,
    details: { to: ajanlat.ugyfelEmail },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json({ ok: true })
}
