import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess, isFeatureEnabled } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import { grossToNet } from '@/lib/felvetelToAjanlat'

function escapeHtml(s: string | null | undefined): string {
  if (!s) return ''
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatHuf(n: number | undefined): string {
  if (!n && n !== 0) return '—'
  return new Intl.NumberFormat('hu-HU').format(n) + ' Ft'
}

function formatDate(d: Date | string): string {
  return new Date(d).toLocaleDateString('hu-HU', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'videocheck')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }
  // Számlázás Pro-funkció — a számla-nyomtatás is csak Pro/Enterprise csomaggal.
  if (!isFeatureEnabled(sub, 'szamlak')) {
    return NextResponse.json({ error: 'A számlázás Pro és Enterprise csomaggal érhető el.' }, { status: 403 })
  }

  const { id } = await params
  const f = await prisma.felvetel.findUnique({
    where: { id, userId: ownerId },
    include: { auto: true, user: { select: { name: true, company: true, email: true, phone: true } } },
  })
  if (!f) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const ajanlat = f.ajanlat
    ? (JSON.parse(f.ajanlat) as {
        osszeg?: number
        leiras?: string
        ervenyesig?: string
        afaKulcs?: number
        tetelek?: { leiras: string; mennyiseg?: number; egyseg?: string; nettoAr?: number; osszeg: number }[]
      })
    : null

  const szamlaszam = `VC-${new Date(f.createdAt).getFullYear()}-${f.id.slice(0, 8).toUpperCase()}`
  const afaKulcs = ajanlat?.afaKulcs ?? 27
  const bruttoOsszeg = ajanlat?.osszeg ?? 0
  const nettoOsszeg = Math.round(bruttoOsszeg / (1 + afaKulcs / 100))
  const afaOsszeg = bruttoOsszeg - nettoOsszeg

  // Tételes bontás, ha a gyors ajánlathoz alkatrész/munkadíj sorokat rögzítettek — egyébként
  // a régi szabadszöveges leírás soronkénti felsorolása marad a fallback.
  const tetelSorok = ajanlat?.tetelek && ajanlat.tetelek.length > 0
    ? ajanlat.tetelek.map(t => ({
        megnevezes: t.leiras,
        mennyiseg: `${t.mennyiseg ?? 1} ${t.egyseg ?? 'db'}`,
        netto: t.nettoAr ? Math.round(t.nettoAr * (t.mennyiseg ?? 1)) : grossToNet(t.osszeg, afaKulcs),
      }))
    : (ajanlat?.leiras
        ? ajanlat.leiras.split('\n').filter(s => s.trim()).map(s => s.trim())
        : ['Szolgáltatás']
      ).map((megnevezes, i) => ({ megnevezes, mennyiseg: '1 db', netto: i === 0 ? nettoOsszeg : 0 }))

  const cegnev = f.user.company || f.user.name || ''
  const cegemail = f.user.email || ''
  const cegtel = f.user.phone || ''

  const html = `<!DOCTYPE html>
<html lang="hu">
<head>
  <meta charset="UTF-8" />
  <title>Számla ${escapeHtml(szamlaszam)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #111;
      background: #fff;
      padding: 24px;
      font-size: 12px;
      line-height: 1.5;
    }
    .doc { max-width: 800px; margin: 0 auto; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #111;
      padding-bottom: 16px;
      margin-bottom: 24px;
    }
    .header h1 { font-size: 24px; font-weight: 800; letter-spacing: 2px; }
    .header .meta { text-align: right; font-size: 11px; }
    .header .meta b { display: inline-block; min-width: 110px; }
    .parties {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      margin-bottom: 28px;
    }
    .party h3 {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 1.5px;
      color: #555;
      margin-bottom: 6px;
    }
    .party .name { font-weight: 700; font-size: 13px; margin-bottom: 4px; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 24px;
    }
    th, td {
      padding: 8px 10px;
      text-align: left;
      border-bottom: 1px solid #ddd;
    }
    th {
      background: #f5f5f5;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #555;
    }
    td.num, th.num { text-align: right; }
    .totals {
      margin-left: auto;
      width: 280px;
      margin-bottom: 24px;
    }
    .totals .row {
      display: flex;
      justify-content: space-between;
      padding: 6px 0;
      border-bottom: 1px solid #eee;
    }
    .totals .row.total {
      font-size: 16px;
      font-weight: 700;
      border-top: 2px solid #111;
      border-bottom: none;
      padding-top: 10px;
      margin-top: 4px;
    }
    .footer {
      margin-top: 40px;
      padding-top: 16px;
      border-top: 1px solid #ddd;
      font-size: 10px;
      color: #777;
      text-align: center;
    }
    .vehicle-info {
      background: #f9f9f9;
      border-left: 3px solid #ef8e4e;
      padding: 10px 14px;
      margin-bottom: 20px;
      font-size: 11px;
    }
    @media print {
      body { padding: 0; }
      .doc { max-width: 100%; }
    }
  </style>
</head>
<body onload="window.focus(); setTimeout(function(){ window.print(); }, 200);">
  <div class="doc">
    <div class="header">
      <div>
        <h1>SZÁMLA</h1>
        <div style="margin-top:6px; font-size:11px; color:#555;">Sorszám: <b>${escapeHtml(szamlaszam)}</b></div>
      </div>
      <div class="meta">
        <div><b>Kelt:</b> ${formatDate(new Date())}</div>
        <div><b>Teljesítés:</b> ${formatDate(new Date())}</div>
        <div><b>Fiz. határidő:</b> ${formatDate(new Date(Date.now() + 8 * 24 * 60 * 60 * 1000))}</div>
        <div><b>Fizetési mód:</b> Átutalás</div>
      </div>
    </div>

    <div class="parties">
      <div class="party">
        <h3>Szállító</h3>
        <div class="name">${escapeHtml(cegnev)}</div>
        ${cegemail ? `<div>${escapeHtml(cegemail)}</div>` : ''}
        ${cegtel ? `<div>${escapeHtml(cegtel)}</div>` : ''}
      </div>
      <div class="party">
        <h3>Vevő</h3>
        <div class="name">${escapeHtml(f.ugyfelNev || '—')}</div>
        ${f.ugyfelEmail ? `<div>${escapeHtml(f.ugyfelEmail)}</div>` : ''}
        ${f.ugyfelTelefon ? `<div>${escapeHtml(f.ugyfelTelefon)}</div>` : ''}
      </div>
    </div>

    <div class="vehicle-info">
      <b>Jármű:</b> ${escapeHtml(f.rendszam)}${f.auto ? ` &middot; ${escapeHtml(f.auto.marka)} ${escapeHtml(f.auto.tipus || '')}` : ''}${f.alvazsszam ? ` &middot; Alvázszám: ${escapeHtml(f.alvazsszam)}` : ''}
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:50px;">#</th>
          <th>Megnevezés</th>
          <th class="num" style="width:90px;">Mennyiség</th>
          <th class="num" style="width:120px;">Nettó ár</th>
        </tr>
      </thead>
      <tbody>
        ${tetelSorok.map((t, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${escapeHtml(t.megnevezes)}</td>
            <td class="num">${escapeHtml(t.mennyiseg)}</td>
            <td class="num">${formatHuf(t.netto)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>

    <div class="totals">
      <div class="row"><span>Nettó összeg:</span><b>${formatHuf(nettoOsszeg)}</b></div>
      <div class="row"><span>ÁFA (${afaKulcs}%):</span><b>${formatHuf(afaOsszeg)}</b></div>
      <div class="row total"><span>Fizetendő:</span><span>${formatHuf(bruttoOsszeg)}</span></div>
    </div>

    ${f.megjegyzes ? `
      <div style="margin-top:24px;">
        <h3 style="font-size:10px; text-transform:uppercase; letter-spacing:1.5px; color:#555; margin-bottom:6px;">Megjegyzés</h3>
        <div style="font-size:11px;">${escapeHtml(f.megjegyzes)}</div>
      </div>
    ` : ''}

    <div class="footer">
      Ez a dokumentum a VideoCheck rendszerből származik &middot; ${formatDate(new Date())}
    </div>
  </div>
</body>
</html>`

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}
