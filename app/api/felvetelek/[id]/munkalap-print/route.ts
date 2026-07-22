import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import { renderMunkalapDocument } from '@/lib/munkalap/render'
import { parseLayout } from '@/lib/munkalap/schema'
import { klasszikusFromConfig } from '@/lib/munkalap/presets'
import { PrintBodySchema } from '@/lib/munkalap/printSchema'
import type { MunkalapData } from '@/lib/munkalap/data'

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('hu-HU', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

interface ChecklistItem { szoveg: string; kotelezo?: boolean; allapot?: string; megjegyzes?: string }
interface ChecklistData { templateId?: string; templateNev?: string; tetelek?: ChecklistItem[] }
interface WorkshopConfig {
  cim?: string; adoszam?: string; szamlaszam?: string; web?: string
  defaultChecklistId?: string | null; labljegyzet?: string
  printFields?: { evjarat?: boolean; km_ora?: boolean; alvaz?: boolean; uzemanyag?: boolean; szin?: boolean }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'videocheck')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const { id } = await params
  const sorszam = req.nextUrl.searchParams.get('sorszam') || ''

  const [f, owner, checklists, munkalapTpl] = await Promise.all([
    prisma.felvetel.findUnique({
      where: { id, userId: ownerId },
      include: {
        auto: true,
        user: { select: { name: true, company: true, email: true, phone: true, workshopConfig: true } },
        alkatreszek: { include: { alkatresz: { select: { nev: true, cikkszam: true, egyseg: true } } } },
      },
    }),
    prisma.user.findUnique({ where: { id: ownerId }, select: { name: true, company: true, email: true, phone: true, workshopConfig: true } }),
    prisma.checklistTemplate.findMany({ where: { userId: ownerId, aktiv: true }, select: { id: true, nev: true, tetelek: true } }),
    prisma.munkalapTemplate.findFirst({ where: { userId: ownerId, aktiv: true, alapertelmezett: true } }),
  ])

  if (!f) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  // Workshop konfig
  let wCfg: WorkshopConfig = {}
  try { if (owner?.workshopConfig) wCfg = JSON.parse(owner.workshopConfig) } catch { /* */ }

  // Szerviz adatok
  const szervizNev = owner?.company || owner?.name || ''
  const szervizTel = owner?.phone || ''
  const szervizEmail = owner?.email || ''

  // Felhasznált checklist
  let checklist: ChecklistData | null = null
  try { if (f.checklist) checklist = JSON.parse(f.checklist as string) } catch { /* */ }

  // Ha nincs kitöltött checklist a felvételen, a sablon alapértelmezettjét töltjük
  let templateItems: ChecklistItem[] = []
  let templateNev = ''
  if (checklist?.tetelek?.length) {
    templateItems = checklist.tetelek
    templateNev = checklist.templateNev || ''
  } else if (wCfg.defaultChecklistId) {
    const tmpl = checklists.find(t => t.id === wCfg.defaultChecklistId)
    if (tmpl) {
      try { templateItems = JSON.parse(tmpl.tetelek as string) } catch { /* */ }
      templateNev = tmpl.nev
    }
  }

  // Felhasznált alkatrészek
  const alkatreszek = f.alkatreszek ?? []

  // Ajánlat (tételekkel — ezekből töltjük a munkalap sorait, ha nincs külön alkatrész)
  let ajanlat: { osszeg?: number; leiras?: string; afaKulcs?: number; tetelek?: { leiras?: string; osszeg?: number; mennyiseg?: number; egyseg?: string; nettoAr?: number }[] } | null = null
  try { if ((f as unknown as Record<string, unknown>).ajanlat) ajanlat = JSON.parse((f as unknown as Record<string, unknown>).ajanlat as string) } catch { /* */ }
  const ajanlatTetelek = ajanlat?.tetelek?.filter(t => (t.leiras ?? '').trim() || t.osszeg) ?? []

  const today = fmtDate(new Date())
  const ev = new Date().getFullYear()
  const sorszamDisplay = sorszam ? `${ev}/${sorszam}` : `${ev}/______`

  // Autó adatok (auto táblából vagy felvételből)
  const autoMarka = f.auto?.marka || ''
  const autoTipus = f.auto?.tipus || ''
  const autoEvjarat = f.auto?.evjarat ? String(f.auto.evjarat) : ''
  const autoKm = f.auto?.kmOra ? `${f.auto.kmOra.toLocaleString('hu-HU')} km` : ''
  const autoAlvaz = f.alvazsszam || f.auto?.alvazsszam || ''

  // Layout: explicit alapértelmezett sablon, vagy a workshopConfig-ból épített klasszikus (backward-compat)
  const layout = munkalapTpl ? parseLayout(munkalapTpl.layout) : klasszikusFromConfig(wCfg)

  // Munkasorok (a meglévő alkatrész/ajánlat logikából)
  const rows = alkatreszek.length > 0
    ? alkatreszek.map(a => {
        const menny = Number(a.mennyiseg ?? 1)
        const ar = Number(a.egysegarar ?? 0)
        const osszeg = menny * ar
        const cikk = a.alkatresz?.cikkszam ? ` (${a.alkatresz.cikkszam})` : ''
        return { megnevezes: `${a.alkatresz?.nev ?? ''}${cikk}`, mennyiseg: `${menny} ${a.alkatresz?.egyseg ?? 'db'}`,
          egysegar: ar ? ar.toLocaleString('hu-HU') + ' Ft' : '—', afa: '',
          osszeg: osszeg ? osszeg.toLocaleString('hu-HU') + ' Ft' : '—' }
      })
    : ajanlatTetelek.map(t => {
        const ar = Number(t.osszeg ?? 0)
        return { megnevezes: t.leiras || '', mennyiseg: t.mennyiseg ? `${t.mennyiseg} ${t.egyseg ?? 'db'}` : '1 db',
          egysegar: t.nettoAr ? t.nettoAr.toLocaleString('hu-HU') + ' Ft' : '—', afa: '',
          osszeg: ar ? ar.toLocaleString('hu-HU') + ' Ft' : '—' }
      })

  const afaKulcs = ajanlat?.afaKulcs ?? 27
  const totals = ajanlat?.osszeg
    ? { netto: Math.round(ajanlat.osszeg / (1 + afaKulcs / 100)).toLocaleString('hu-HU') + ' Ft',
        afa: Math.round(ajanlat.osszeg - ajanlat.osszeg / (1 + afaKulcs / 100)).toLocaleString('hu-HU') + ' Ft',
        brutto: ajanlat.osszeg.toLocaleString('hu-HU') + ' Ft' }
    : null

  const format = req.nextUrl.searchParams.get('format')
  if (format === 'json') {
    return NextResponse.json({ rows })
  }

  const data: MunkalapData = {
    szerviz: { nev: szervizNev, cim: wCfg.cim ?? '', tel: szervizTel, email: szervizEmail,
      adoszam: wCfg.adoszam ?? '', szamlaszam: wCfg.szamlaszam ?? '', web: wCfg.web ?? '',
      logoUrl: (wCfg as { logoUrl?: string }).logoUrl,
      logoScanUrl: (wCfg as { logoScanUrl?: string }).logoScanUrl,
      logoCrop: (wCfg as { logoCrop?: { x: number; y: number; w: number; h: number } }).logoCrop },
    doc: { sorszam: sorszamDisplay, kelt: today, ugyfelNev: f.ugyfelNev ?? '',
      ugyfelTel: f.ugyfelTelefon ?? '', ugyfelEmail: f.ugyfelEmail ?? '' },
    jarmu: { rendszam: f.rendszam ?? '', marka_tipus: [autoMarka, autoTipus].filter(Boolean).join(' '),
      evjarat: autoEvjarat, km_ora: autoKm, alvaz: autoAlvaz, uzemanyag: '', szin: '' },
    rows,
    checklistNev: templateNev,
    checklist: templateItems.map(t => ({ szoveg: t.szoveg, kotelezo: !!t.kotelezo,
      allapot: (t.allapot === 'ok' || t.allapot === 'hiba') ? t.allapot : '', megjegyzes: t.megjegyzes ?? '' })),
    totals,
  }

  const html = renderMunkalapDocument(layout, data)

  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'videocheck')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const { id } = await params

  let body: unknown
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Érvénytelen JSON' }, { status: 400 })
  }

  const parsed = PrintBodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  const { sorszam, rows: overrideRows } = parsed.data

  const [f, owner, checklists, munkalapTpl] = await Promise.all([
    prisma.felvetel.findUnique({
      where: { id, userId: ownerId },
      include: {
        auto: true,
        user: { select: { name: true, company: true, email: true, phone: true, workshopConfig: true } },
      },
    }),
    prisma.user.findUnique({
      where: { id: ownerId },
      select: { name: true, company: true, email: true, phone: true, workshopConfig: true },
    }),
    prisma.checklistTemplate.findMany({ where: { userId: ownerId, aktiv: true }, select: { id: true, nev: true, tetelek: true } }),
    prisma.munkalapTemplate.findFirst({ where: { userId: ownerId, aktiv: true, alapertelmezett: true } }),
  ])

  if (!f) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  let wCfg: WorkshopConfig = {}
  try { if (owner?.workshopConfig) wCfg = JSON.parse(owner.workshopConfig) } catch { /* */ }

  const szervizNev = owner?.company || owner?.name || ''
  const szervizTel = owner?.phone || ''
  const szervizEmail = owner?.email || ''

  const today = fmtDate(new Date())
  const ev = new Date().getFullYear()
  const sorszamDisplay = sorszam ? `${ev}/${sorszam}` : `${ev}/______`

  const autoMarka = f.auto?.marka || ''
  const autoTipus = f.auto?.tipus || ''
  const autoEvjarat = f.auto?.evjarat ? String(f.auto.evjarat) : ''
  const autoKm = f.auto?.kmOra ? `${f.auto.kmOra.toLocaleString('hu-HU')} km` : ''
  const autoAlvaz = f.alvazsszam || f.auto?.alvazsszam || ''

  const layout = munkalapTpl ? parseLayout(munkalapTpl.layout) : klasszikusFromConfig(wCfg)

  // Felhasznált checklist (ugyanaz a logika, mint a GET-ben: felvétel kitöltött listája, különben az alapértelmezett sablon)
  let checklistRaw: ChecklistData | null = null
  try { if (f.checklist) checklistRaw = JSON.parse(f.checklist as string) } catch { /* */ }

  let templateItems: ChecklistItem[] = []
  let templateNev = ''
  if (checklistRaw?.tetelek?.length) {
    templateItems = checklistRaw.tetelek
    templateNev = checklistRaw.templateNev || ''
  } else if (wCfg.defaultChecklistId) {
    const tmpl = checklists.find(t => t.id === wCfg.defaultChecklistId)
    if (tmpl) {
      try { templateItems = JSON.parse(tmpl.tetelek as string) } catch { /* */ }
      templateNev = tmpl.nev
    }
  }

  // Összesítő a szerkesztett sorok 'osszeg' mezőiből számolva.
  // hu-HU: a vessző a tizedes-elválasztó, a szóköz az ezres-csoport — csak az egész részt vesszük
  // (pl. "5 000 Ft" → 5000, "1 234,50 Ft" → 1234), így a fillér/tizedes nem fújja fel az összeget.
  const sumBrutto = overrideRows.reduce((acc, r) => {
    const n = Number((r.osszeg || '').split(',')[0].replace(/[^\d]/g, ''))
    return acc + (Number.isFinite(n) ? n : 0)
  }, 0)
  const totals = sumBrutto > 0
    ? { netto: Math.round(sumBrutto / 1.27).toLocaleString('hu-HU') + ' Ft',
        afa: Math.round(sumBrutto - sumBrutto / 1.27).toLocaleString('hu-HU') + ' Ft',
        brutto: sumBrutto.toLocaleString('hu-HU') + ' Ft' }
    : null

  const data: MunkalapData = {
    szerviz: {
      nev: szervizNev, cim: wCfg.cim ?? '', tel: szervizTel, email: szervizEmail,
      adoszam: wCfg.adoszam ?? '', szamlaszam: wCfg.szamlaszam ?? '', web: wCfg.web ?? '',
      logoUrl: (wCfg as { logoUrl?: string }).logoUrl,
      logoScanUrl: (wCfg as { logoScanUrl?: string }).logoScanUrl,
      logoCrop: (wCfg as { logoCrop?: { x: number; y: number; w: number; h: number } }).logoCrop,
    },
    doc: {
      sorszam: sorszamDisplay, kelt: today,
      ugyfelNev: f.ugyfelNev ?? '', ugyfelTel: f.ugyfelTelefon ?? '', ugyfelEmail: f.ugyfelEmail ?? '',
    },
    jarmu: {
      rendszam: f.rendszam ?? '', marka_tipus: [autoMarka, autoTipus].filter(Boolean).join(' '),
      evjarat: autoEvjarat, km_ora: autoKm, alvaz: autoAlvaz, uzemanyag: '', szin: '',
    },
    rows: overrideRows,
    checklistNev: templateNev,
    checklist: templateItems.map(t => ({ szoveg: t.szoveg, kotelezo: !!t.kotelezo,
      allapot: (t.allapot === 'ok' || t.allapot === 'hiba') ? t.allapot : '', megjegyzes: t.megjegyzes ?? '' })),
    totals,
  }

  const html = renderMunkalapDocument(layout, data)

  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
