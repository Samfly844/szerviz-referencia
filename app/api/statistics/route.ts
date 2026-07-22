import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const userId = getWorkshopUserId(session)
  // Bevétel-analitika csak Pro/Enterprise csomagban
  const sub = await getSubscription(userId)
  const showRevenue = isFeatureEnabled(sub, 'analytics_revenue')
  const now = new Date()
  const startOf30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  const startOfYear = new Date(now.getFullYear(), 0, 1)

  const [
    totalFelvetelek,
    ujFelvetelek,
    elfogadvaFelvetelek,
    elutasitvaFelvetelek,
    totalAutok,
    totalUgyfelek,
    felvetelek30,
    appointments30,
    alkatreszLowStock,
    szamlakOsszeg,
  ] = await Promise.all([
    prisma.felvetel.count({ where: { userId } }),
    prisma.felvetel.count({ where: { userId, statusz: 'uj' } }),
    prisma.felvetel.count({ where: { userId, statusz: 'elfogadva' } }),
    prisma.felvetel.count({ where: { userId, statusz: 'elutasitva' } }),
    prisma.auto.count({ where: { userId } }),
    prisma.felvetel.groupBy({
      by: ['ugyfelEmail'],
      where: { userId, ugyfelEmail: { not: null } },
      _count: true,
    }).then(r => r.length),
    prisma.felvetel.findMany({
      where: { userId, createdAt: { gte: startOf30Days } },
      select: { createdAt: true, statusz: true, ajanlat: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.appointment.count({ where: { userId, datum: { gte: startOf30Days } } }),
    prisma.alkatresz.count({ where: { userId, keszlet: { lte: prisma.alkatresz.fields.minimumKeszlet } } }).catch(() => 0),
    prisma.szamla.aggregate({
      where: { userId, statusz: { in: ['KIALLITVA', 'FIZETVE'] }, createdAt: { gte: startOfYear } },
      _sum: { bruttoOsszeg: true },
    }).catch(() => ({ _sum: { bruttoOsszeg: null } })),
  ])

  // Havi eloszlás az elmúlt 6 hónapra
  const monthlyData: Record<string, { felvetelek: number; bevétel: number }> = {}
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    monthlyData[key] = { felvetelek: 0, bevétel: 0 }
  }

  for (const f of felvetelek30) {
    const key = `${f.createdAt.getFullYear()}-${String(f.createdAt.getMonth() + 1).padStart(2, '0')}`
    if (monthlyData[key]) {
      monthlyData[key].felvetelek++
      if (f.ajanlat) {
        try {
          const aj = JSON.parse(f.ajanlat) as { osszeg?: number }
          if (f.statusz === 'elfogadva' && aj.osszeg) {
            monthlyData[key].bevétel += aj.osszeg
          }
        } catch {}
      }
    }
  }

  // Elfogadási arány
  const responded = elfogadvaFelvetelek + elutasitvaFelvetelek
  const elfogadasiArany = responded > 0 ? Math.round((elfogadvaFelvetelek / responded) * 100) : null

  return NextResponse.json({
    felvetelek: {
      total: totalFelvetelek,
      uj: ujFelvetelek,
      elfogadva: elfogadvaFelvetelek,
      elutasitva: elutasitvaFelvetelek,
      elfogadasiArany,
    },
    autok: totalAutok,
    ugyfelek: totalUgyfelek,
    appointments30,
    alkatreszLowStock,
    szamlakEviBevétel: showRevenue ? Number(szamlakOsszeg._sum.bruttoOsszeg ?? 0) : null,
    monthly: Object.entries(monthlyData).map(([honap, adat]) => ({
      honap,
      felvetelek: adat.felvetelek,
      bevétel: showRevenue ? adat.bevétel : 0,
    })),
  })
}
