// Szervezeti (multi-telephely) riport-aggregáció — egyetlen forrás a
// riport-listához és a telephely drill-down aloldalhoz. Tiszta szerver-modul.
import prisma from '@/lib/prisma'
import { getOrgLocations } from '@/lib/partnerAdmin'

export type RangeKey = 'this_month' | 'last_30d' | 'last_90d' | 'this_year' | 'all' | 'custom'

export interface DateRange {
  key: RangeKey
  from: Date | null   // null = nincs alsó határ (all)
  to: Date            // exkluzív felső határ
  prevFrom: Date | null
  prevTo: Date | null
  hasTrend: boolean
}

const DAY = 86_400_000
const MAX_SPAN_MS = 2 * 366 * DAY

function withPrev(key: RangeKey, from: Date | null, to: Date): DateRange {
  if (from === null) return { key, from, to, prevFrom: null, prevTo: null, hasTrend: false }
  const span = to.getTime() - from.getTime()
  return {
    key, from, to,
    prevTo: new Date(from.getTime()),
    prevFrom: new Date(from.getTime() - span),
    hasTrend: true,
  }
}

function parseYmd(s: string | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(s + 'T00:00:00.000Z')
  return isNaN(d.getTime()) ? null : d
}

export function resolveRange(params: { range?: string; from?: string; to?: string }): DateRange {
  const now = new Date()
  const key = params.range as RangeKey | undefined

  if (key === 'all') return withPrev('all', null, now)
  if (key === 'this_month') {
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    return withPrev('this_month', from, now)
  }
  if (key === 'last_90d') return withPrev('last_90d', new Date(now.getTime() - 90 * DAY), now)
  if (key === 'this_year') {
    const from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1))
    return withPrev('this_year', from, now)
  }
  if (key === 'custom') {
    const from = parseYmd(params.from)
    const toRaw = parseYmd(params.to)
    if (from && toRaw) {
      // a 'to' napot inkluzívvá tesszük (nap vége = +1 nap kezdete), majd jövő-vágás
      const to = new Date(Math.min(toRaw.getTime() + DAY, now.getTime()))
      if (from.getTime() < to.getTime() && to.getTime() - from.getTime() <= MAX_SPAN_MS) {
        return withPrev('custom', from, to)
      }
    }
    // érvénytelen → fallback
  }
  // default + ismeretlen → last_30d
  return withPrev('last_30d', new Date(now.getTime() - 30 * DAY), now)
}

export interface OrgScopeEntry {
  id: string
  email: string
  name: string | null
  company: string | null
  deactivatedAt: Date | null
  isHead: boolean
}

export async function getOrgScope(headId: string): Promise<OrgScopeEntry[]> {
  const [head, locations] = await Promise.all([
    prisma.user.findUnique({
      where: { id: headId },
      select: { id: true, email: true, name: true, company: true, deactivatedAt: true },
    }),
    getOrgLocations(headId),
  ])
  const scope: OrgScopeEntry[] = []
  if (head) scope.push({ ...head, isHead: true })
  for (const l of locations) {
    scope.push({ id: l.id, email: l.email, name: l.name, company: l.company, deactivatedAt: l.deactivatedAt, isHead: false })
  }
  return scope
}

export interface LocationRow extends OrgScopeEntry {
  felv: number
  appt: number
  staff: number
  revenue: number
}

export interface OrgSummary {
  rows: LocationRow[]
  totals: { felv: number; appt: number; staff: number; revenue: number }
  trend: { felv: number | null; appt: number | null; revenue: number | null } | null
  range: DateRange
}

export const STAFF_ROLES = ['MECHANIC', 'RECEPTIONIST', 'VIEWER']
export const PAID_SZAMLA = ['KIALLITVA', 'FIZETVE']

function pctChange(curr: number, prev: number): number | null {
  if (prev === 0) return null
  return Math.round(((curr - prev) / prev) * 100)
}

function dateWindow(from: Date | null, to: Date) {
  return from ? { gte: from, lt: to } : { lt: to }
}

async function aggregateRows(
  scope: OrgScopeEntry[], scopeIds: string[], from: Date | null, to: Date,
): Promise<LocationRow[]> {
  const win = dateWindow(from, to)
  const [felvBy, apptBy, staffBy, revBy] = await Promise.all([
    prisma.felvetel.groupBy({ by: ['userId'], where: { userId: { in: scopeIds }, createdAt: win }, _count: { id: true } }),
    prisma.appointment.groupBy({ by: ['userId'], where: { userId: { in: scopeIds }, datum: win }, _count: { id: true } }),
    prisma.user.groupBy({ by: ['workshopId'], where: { workshopId: { in: scopeIds }, role: { in: STAFF_ROLES } }, _count: { id: true } }),
    prisma.szamla.groupBy({ by: ['userId'], where: { userId: { in: scopeIds }, statusz: { in: PAID_SZAMLA }, createdAt: win }, _sum: { bruttoOsszeg: true } }),
  ])
  const felvMap = new Map(felvBy.map(r => [r.userId, r._count.id]))
  const apptMap = new Map(apptBy.map(r => [r.userId, r._count.id]))
  const staffMap = new Map(staffBy.map(r => [r.workshopId, r._count.id]))
  const revMap = new Map(revBy.map(r => [r.userId, Number(r._sum.bruttoOsszeg ?? 0)]))
  return scope.map(s => ({
    ...s,
    felv: felvMap.get(s.id) ?? 0,
    appt: apptMap.get(s.id) ?? 0,
    staff: staffMap.get(s.id) ?? 0,
    revenue: revMap.get(s.id) ?? 0,
  }))
}

function sumTotals(rows: LocationRow[]) {
  return rows.reduce(
    (a, r) => ({ felv: a.felv + r.felv, appt: a.appt + r.appt, staff: a.staff + r.staff, revenue: a.revenue + r.revenue }),
    { felv: 0, appt: 0, staff: 0, revenue: 0 },
  )
}

export async function getOrgSummary(headId: string, range: DateRange): Promise<OrgSummary> {
  const scope = await getOrgScope(headId)
  const scopeIds = scope.map(s => s.id)

  const rows = await aggregateRows(scope, scopeIds, range.from, range.to)
  const totals = sumTotals(rows)

  let trend: OrgSummary['trend'] = null
  if (range.hasTrend && range.prevFrom && range.prevTo) {
    const prevRows = await aggregateRows(scope, scopeIds, range.prevFrom, range.prevTo)
    const prev = sumTotals(prevRows)
    trend = {
      felv: pctChange(totals.felv, prev.felv),
      appt: pctChange(totals.appt, prev.appt),
      revenue: pctChange(totals.revenue, prev.revenue),
    }
  }
  return { rows, totals, trend, range }
}

export interface ActivityItem {
  type: 'felvetel' | 'appointment' | 'szamla'
  label: string
  statusz: string
  at: Date
}
export interface StaffItem {
  name: string | null
  role: string
  deactivatedAt: Date | null
}
export interface LocationDetail {
  location: OrgScopeEntry
  kpis: { felv: number; appt: number; revenue: number; staff: number }
  trend: { felv: number | null; appt: number | null; revenue: number | null } | null
  conversion: {
    felvByStatus: Record<string, number>
    elfogadasiArany: number
    kikuldesArany: number
    ajanlatSzamlaArany: number
    szamlaCount: number
  }
  staff: StaffItem[]
  recent: ActivityItem[]
  range: DateRange
}

export async function getLocationDetail(
  headId: string, locationId: string, range: DateRange,
): Promise<LocationDetail | null> {
  const scope = await getOrgScope(headId)
  const entry = scope.find(s => s.id === locationId)
  if (!entry) return null // IDOR-guard: idegen telephely nem érhető el

  const win = dateWindow(range.from, range.to)
  const [felv, appt, revAgg, staffRows, felvByStatusRows, recentFelv, recentAppt, recentSzamla] = await Promise.all([
    prisma.felvetel.count({ where: { userId: locationId, createdAt: win } }),
    prisma.appointment.count({ where: { userId: locationId, datum: win } }),
    prisma.szamla.aggregate({ where: { userId: locationId, statusz: { in: PAID_SZAMLA }, createdAt: win }, _sum: { bruttoOsszeg: true }, _count: { id: true } }),
    prisma.user.findMany({ where: { workshopId: locationId, role: { in: STAFF_ROLES } }, select: { name: true, role: true, deactivatedAt: true }, orderBy: { name: 'asc' } }),
    prisma.felvetel.groupBy({ by: ['statusz'], where: { userId: locationId, createdAt: win }, _count: { id: true } }),
    prisma.felvetel.findMany({ where: { userId: locationId, createdAt: win }, orderBy: { createdAt: 'desc' }, take: 10, select: { rendszam: true, ugyfelNev: true, statusz: true, createdAt: true } }),
    prisma.appointment.findMany({ where: { userId: locationId, datum: win }, orderBy: { datum: 'desc' }, take: 10, select: { ugyfelNev: true, rendszam: true, statusz: true, datum: true } }),
    prisma.szamla.findMany({ where: { userId: locationId, createdAt: win }, orderBy: { createdAt: 'desc' }, take: 10, select: { ugyfelNev: true, bruttoOsszeg: true, statusz: true, createdAt: true } }),
  ])

  const felvByStatus: Record<string, number> = {}
  for (const g of felvByStatusRows) felvByStatus[g.statusz] = g._count.id
  const cnt = (k: string) => felvByStatus[k] ?? 0
  const osszes = Object.values(felvByStatus).reduce((a, b) => a + b, 0)
  const elfogadva = cnt('elfogadva'), elutasitva = cnt('elutasitva'), kikulve = cnt('kikulve')
  const ajanlatKuldesek = kikulve + elfogadva + elutasitva
  const szamlaCount = revAgg._count.id

  const recent: ActivityItem[] = [
    ...recentFelv.map(f => ({ type: 'felvetel' as const, label: f.rendszam + (f.ugyfelNev ? ' · ' + f.ugyfelNev : ''), statusz: f.statusz, at: f.createdAt })),
    ...recentAppt.map(a => ({ type: 'appointment' as const, label: a.ugyfelNev + (a.rendszam ? ' · ' + a.rendszam : ''), statusz: a.statusz, at: a.datum })),
    ...recentSzamla.map(s => ({ type: 'szamla' as const, label: s.ugyfelNev, statusz: s.statusz, at: s.createdAt })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 10)

  const kpis = { felv, appt, revenue: Number(revAgg._sum.bruttoOsszeg ?? 0), staff: staffRows.length }

  let trend: LocationDetail['trend'] = null
  if (range.hasTrend && range.prevFrom && range.prevTo) {
    const pWin = { gte: range.prevFrom, lt: range.prevTo }
    const [pFelv, pAppt, pRev] = await Promise.all([
      prisma.felvetel.count({ where: { userId: locationId, createdAt: pWin } }),
      prisma.appointment.count({ where: { userId: locationId, datum: pWin } }),
      prisma.szamla.aggregate({ where: { userId: locationId, statusz: { in: PAID_SZAMLA }, createdAt: pWin }, _sum: { bruttoOsszeg: true } }),
    ])
    trend = {
      felv: pctChange(kpis.felv, pFelv),
      appt: pctChange(kpis.appt, pAppt),
      revenue: pctChange(kpis.revenue, Number(pRev._sum.bruttoOsszeg ?? 0)),
    }
  }

  return {
    location: entry,
    kpis,
    trend,
    conversion: {
      felvByStatus,
      elfogadasiArany: (elfogadva + elutasitva) > 0 ? Math.round((elfogadva / (elfogadva + elutasitva)) * 100) : 0,
      kikuldesArany: osszes > 0 ? Math.round(((kikulve + elfogadva + elutasitva) / osszes) * 100) : 0,
      ajanlatSzamlaArany: ajanlatKuldesek > 0 ? Math.round((szamlaCount / ajanlatKuldesek) * 100) : 0,
      szamlaCount,
    },
    staff: staffRows.map(s => ({ name: s.name, role: s.role, deactivatedAt: s.deactivatedAt })),
    recent,
    range,
  }
}
