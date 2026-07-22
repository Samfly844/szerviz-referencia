import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import { statusLabel } from '@/lib/felvetelStatus'

function esc(s: string | null | undefined): string {
  if (!s) return ''
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('hu-HU', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

const kategoriaLabel: Record<string, string> = {
  kulso: 'Külső', belso: 'Belső', motor: 'Motor', alvaz: 'Alváz', egyeb: 'Egyéb',
}

interface WorkshopConfig {
  cim?: string; adoszam?: string; web?: string
}

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive || !canAccess(sub, 'customers')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const rendszam = req.nextUrl.searchParams.get('rendszam')
  const ugyfelnev = req.nextUrl.searchParams.get('ugyfelnev')
  if (!rendszam && !ugyfelnev) {
    return NextResponse.json({ error: 'Hiányzó paraméter' }, { status: 400 })
  }

  const ownerId = getWorkshopUserId(session)
  const where: Record<string, unknown> = { userId: ownerId }
  if (rendszam) where.rendszam = rendszam.toUpperCase()
  else if (ugyfelnev) where.ugyfelNev = ugyfelnev

  const [felvetelek, owner] = await Promise.all([
    prisma.felvetel.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, rendszam: true, ugyfelNev: true, ugyfelEmail: true, ugyfelTelefon: true,
        tipus: true, statusz: true, createdAt: true, keszito: true, megjegyzes: true,
        kategoria: true, ajanlat: true,
        auto: { select: { marka: true, tipus: true, evjarat: true, kmOra: true, alvazsszam: true } },
        alkatreszek: { include: { alkatresz: { select: { nev: true, cikkszam: true, egyseg: true } } } },
      },
    }),
    prisma.user.findUnique({ where: { id: ownerId }, select: { name: true, company: true, email: true, phone: true, workshopConfig: true } }),
  ])

  if (felvetelek.length === 0) {
    return NextResponse.json({ error: 'Nem található adat' }, { status: 404 })
  }

  let wCfg: WorkshopConfig = {}
  try { if (owner?.workshopConfig) wCfg = JSON.parse(owner.workshopConfig) } catch { /* */ }

  const szervizNev = owner?.company || owner?.name || ''
  const szervizTel = owner?.phone || ''
  const szervizEmail = owner?.email || ''

  const ugyfelNev = felvetelek[0].ugyfelNev || ugyfelnev || ''
  const ugyfelEmail = felvetelek[0].ugyfelEmail || ''
  const ugyfelTelefon = felvetelek[0].ugyfelTelefon || ''
  const auto = felvetelek.find(f => f.auto)?.auto
  const displayRendszam = rendszam?.toUpperCase() || [...new Set(felvetelek.map(f => f.rendszam))].join(', ')
  const today = fmtDate(new Date())

  // Összesített költ Ft
  const osszesKoltseg = felvetelek.reduce((sum, f) => {
    try {
      if (f.ajanlat) {
        const a = JSON.parse(f.ajanlat as string) as { osszeg?: number }
        return sum + (a.osszeg || 0)
      }
    } catch { /* */ }
    return sum
  }, 0)

  const tipusLabel = (t: string) => t === 'videocheck' ? 'VideoCheck' : 'Munkafelvétel'

  const sorRows = felvetelek.map((f, idx) => {
    let ajanlatOsszeg = 0
    let ajanlatLeiras = ''
    try {
      if (f.ajanlat) {
        const a = JSON.parse(f.ajanlat as string) as { osszeg?: number; leiras?: string }
        ajanlatOsszeg = a.osszeg || 0
        ajanlatLeiras = a.leiras || ''
      }
    } catch { /* */ }

    const kat = (f as Record<string, unknown>).kategoria as string | undefined
    const alkatreszSor = f.alkatreszek?.map(a => {
      const nev = esc(a.alkatresz?.nev || '')
      const menny = Number(a.mennyiseg ?? 1)
      const ar = Number(a.egysegarar ?? 0)
      const egyseg = esc(a.alkatresz?.egyseg || 'db')
      return `${nev} ${menny} ${egyseg}${ar ? ` · ${(menny * ar).toLocaleString('hu-HU')} Ft` : ''}`
    }).join('; ') || ''

    return `
    <tr class="${idx % 2 === 0 ? 'even' : ''}">
      <td class="num idx">${felvetelek.length - idx}.</td>
      <td class="date">${fmtDate(f.createdAt)}</td>
      <td>
        <span class="tipus-badge ${f.tipus === 'videocheck' ? 'vc' : 'mf'}">${tipusLabel(f.tipus)}</span>
      </td>
      <td>${esc(f.rendszam)}</td>
      <td>
        <span class="status-badge">${esc(statusLabel(f.statusz))}</span>
      </td>
      <td>${kat ? esc(kategoriaLabel[kat] || kat) : '—'}</td>
      <td style="color:#555">${esc(f.keszito || '—')}</td>
      <td style="max-width:180px">
        ${f.megjegyzes ? `<div class="note">${esc(f.megjegyzes)}</div>` : ''}
        ${ajanlatLeiras ? `<div class="note leiras">${esc(ajanlatLeiras)}</div>` : ''}
        ${alkatreszSor ? `<div class="note alkatresz">${alkatreszSor}</div>` : ''}
      </td>
      <td class="num cost">${ajanlatOsszeg ? ajanlatOsszeg.toLocaleString('hu-HU') + ' Ft' : '—'}</td>
    </tr>`
  }).join('')

  const html = `<!DOCTYPE html>
<html lang="hu">
<head>
  <meta charset="UTF-8" />
  <title>Szerviz-előzmények – ${esc(displayRendszam)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    @page { size: A4 landscape; margin: 12mm 12mm 12mm 12mm; }
    body {
      font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
      color: #111; background: #fff;
      font-size: 9.5px; line-height: 1.45;
    }
    .doc { max-width: 260mm; margin: 0 auto; }

    /* ── Fejléc ── */
    .header {
      display: grid; grid-template-columns: 1fr auto 1fr;
      align-items: flex-start; gap: 12px;
      padding-bottom: 10px; border-bottom: 2px solid #111; margin-bottom: 10px;
    }
    .header-left { font-size: 9px; line-height: 1.6; }
    .header-left .szerviz-nev { font-size: 13px; font-weight: 800; letter-spacing: 0.3px; margin-bottom: 2px; }
    .header-center { text-align: center; }
    .header-center .title { font-size: 20px; font-weight: 900; letter-spacing: 3px; color: #111; line-height: 1; }
    .header-center .subtitle { font-size: 9px; color: #666; margin-top: 3px; }
    .header-center .title-line { width: 100%; height: 2px; background: #111; margin-top: 4px; display: block; }
    .header-right { text-align: right; font-size: 9px; line-height: 1.7; }
    .header-right .rendszam { font-size: 16px; font-weight: 900; letter-spacing: 2px; font-family: monospace; }
    .header-right .ugyfelnev { font-size: 11px; font-weight: 700; margin-top: 3px; }

    /* ── Autó adatkártya ── */
    .auto-card {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
      gap: 6px 16px; padding: 8px 12px;
      background: #f9f9f9; border: 1px solid #e0e0e0; border-radius: 4px;
      margin-bottom: 10px;
    }
    .auto-item .label { font-size: 7.5px; color: #888; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 1px; }
    .auto-item .value { font-size: 10px; font-weight: 700; color: #111; }

    /* ── Táblázat ── */
    table { width: 100%; border-collapse: collapse; }
    thead tr { border-top: 1.5px solid #333; border-bottom: 1.5px solid #333; }
    th {
      font-size: 7.5px; font-weight: 800; text-transform: uppercase;
      letter-spacing: 0.8px; color: #444; padding: 4px 6px; text-align: left;
      background: transparent;
    }
    th.num, td.num { text-align: right; }
    td { padding: 5px 6px; font-size: 9px; border-bottom: 1px solid #efefef; vertical-align: top; }
    tr.even td { background: #fafafa; }
    tr:last-child td { border-bottom: 1.5px solid #333; }
    .idx { color: #aaa; font-size: 8px; }
    .date { white-space: nowrap; color: #555; }
    .tipus-badge {
      font-size: 7.5px; font-weight: 700; padding: 1px 5px; border-radius: 3px;
      white-space: nowrap; display: inline-block;
    }
    .tipus-badge.vc { background: #fbe8d4; color: #cf6f2c; }
    .tipus-badge.mf { background: #f3f4f6; color: #374151; }
    .status-badge {
      font-size: 7.5px; padding: 1px 5px; border-radius: 3px;
      background: #f3f4f6; color: #374151; display: inline-block;
    }
    .note { font-size: 8px; color: #555; line-height: 1.4; margin-top: 1px; }
    .note.leiras { color: #777; font-style: italic; }
    .note.alkatresz { color: #888; }
    .cost { font-weight: 700; white-space: nowrap; }

    /* ── Összesítő ── */
    .summary {
      margin-top: 8px; padding-top: 6px; border-top: 2px solid #111;
      display: flex; justify-content: space-between; align-items: center;
    }
    .summary-left { font-size: 8px; color: #666; line-height: 1.8; }
    .summary-right { text-align: right; }
    .summary-right .total-label { font-size: 8px; color: #666; }
    .summary-right .total-val { font-size: 16px; font-weight: 900; letter-spacing: 0.5px; }

    /* ── Lábléc ── */
    .footer { margin-top: 8px; padding-top: 6px; border-top: 1px solid #ddd; font-size: 7.5px; color: #aaa; display: flex; justify-content: space-between; }

    @media print { body { padding: 0; } }
  </style>
</head>
<body onload="window.focus(); setTimeout(function(){ window.print(); }, 250);">
<div class="doc">

  <!-- ── FEJLÉC ── -->
  <div class="header">
    <div class="header-left">
      <div class="szerviz-nev">${esc(szervizNev)}</div>
      ${wCfg.cim ? `<div>${esc(wCfg.cim)}</div>` : ''}
      <div>${[szervizTel, szervizEmail].filter(Boolean).map(esc).join(' &nbsp;·&nbsp; ')}</div>
      ${wCfg.adoszam ? `<div style="color:#888">Adószám: ${esc(wCfg.adoszam)}</div>` : ''}
      ${wCfg.web ? `<div style="color:#888">${esc(wCfg.web)}</div>` : ''}
    </div>
    <div class="header-center">
      <div class="title">SZERVIZ-ELŐZMÉNYEK</div>
      <div class="subtitle">Teljes szerviztörténet</div>
      <span class="title-line"></span>
    </div>
    <div class="header-right">
      <div class="rendszam">${esc(displayRendszam)}</div>
      ${ugyfelNev ? `<div class="ugyfelnev">${esc(ugyfelNev)}</div>` : ''}
      ${ugyfelTelefon ? `<div>${esc(ugyfelTelefon)}</div>` : ''}
      ${ugyfelEmail ? `<div>${esc(ugyfelEmail)}</div>` : ''}
      <div style="margin-top:4px;color:#888">Nyomtatva: ${today}</div>
    </div>
  </div>

  <!-- ── AUTÓ ADATOK ── -->
  ${auto || felvetelek.length > 0 ? `
  <div class="auto-card">
    <div class="auto-item">
      <div class="label">Rendszám</div>
      <div class="value">${esc(displayRendszam)}</div>
    </div>
    ${auto?.marka ? `<div class="auto-item"><div class="label">Gyártmány</div><div class="value">${esc(auto.marka)}</div></div>` : ''}
    ${auto?.tipus ? `<div class="auto-item"><div class="label">Típus</div><div class="value">${esc(auto.tipus)}</div></div>` : ''}
    ${auto?.evjarat ? `<div class="auto-item"><div class="label">Évjárat</div><div class="value">${auto.evjarat}</div></div>` : ''}
    ${auto?.kmOra ? `<div class="auto-item"><div class="label">Km óra</div><div class="value">${auto.kmOra.toLocaleString('hu-HU')} km</div></div>` : ''}
    ${auto?.alvazsszam ? `<div class="auto-item"><div class="label">Alvázszám</div><div class="value" style="font-size:8.5px;font-family:monospace">${esc(auto.alvazsszam)}</div></div>` : ''}
    <div class="auto-item">
      <div class="label">Összes bejegyzés</div>
      <div class="value">${felvetelek.length} alkalom</div>
    </div>
    <div class="auto-item">
      <div class="label">Első szerviz</div>
      <div class="value">${fmtDate(felvetelek[felvetelek.length - 1]?.createdAt)}</div>
    </div>
    <div class="auto-item">
      <div class="label">Utolsó szerviz</div>
      <div class="value">${fmtDate(felvetelek[0]?.createdAt)}</div>
    </div>
  </div>` : ''}

  <!-- ── SZERVIZ-ELŐZMÉNYEK TÁBLÁZAT ── -->
  <table>
    <thead>
      <tr>
        <th class="num" style="width:24px">#</th>
        <th style="width:70px">Dátum</th>
        <th style="width:70px">Típus</th>
        <th style="width:60px">Rendszám</th>
        <th style="width:80px">Státusz</th>
        <th style="width:55px">Kategória</th>
        <th style="width:80px">Szerelő</th>
        <th>Megjegyzés / Ajánlat / Alkatrészek</th>
        <th class="num" style="width:75px">Összeg</th>
      </tr>
    </thead>
    <tbody>
      ${sorRows}
    </tbody>
  </table>

  <!-- ── ÖSSZESÍTŐ ── -->
  <div class="summary">
    <div class="summary-left">
      <div><strong>${felvetelek.length} bejegyzés</strong> &nbsp;·&nbsp; ${fmtDate(felvetelek[felvetelek.length - 1]?.createdAt)} – ${fmtDate(felvetelek[0]?.createdAt)}</div>
      ${ugyfelNev ? `<div>Ügyfél: <strong>${esc(ugyfelNev)}</strong></div>` : ''}
    </div>
    <div class="summary-right">
      <div class="total-label">Összes számított költség</div>
      <div class="total-val">${osszesKoltseg ? osszesKoltseg.toLocaleString('hu-HU') + ' Ft' : '—'}</div>
    </div>
  </div>

  <!-- ── LÁBLÉC ── -->
  <div class="footer">
    <span>${esc(szervizNev)}${wCfg.cim ? ' · ' + esc(wCfg.cim) : ''}</span>
    <span>Generálva: ${today} &nbsp;·&nbsp; ${esc(displayRendszam)} szerviz-előzmények</span>
  </div>

</div>
</body>
</html>`

  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
