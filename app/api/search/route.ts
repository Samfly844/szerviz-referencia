import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const url = new URL(req.url)
  const qRaw = url.searchParams.get('q') || ''
  const q = qRaw.trim()
  if (q.length < 2) {
    return NextResponse.json({ results: [] })
  }

  const userId = getWorkshopUserId(session)
  const limit = 8

  const [felvetelek, autok, alkatreszek, szamlak, appointments] = await Promise.all([
    prisma.felvetel.findMany({
      where: {
        userId,
        OR: [
          { rendszam: { contains: q, mode: 'insensitive' } },
          { ugyfelNev: { contains: q, mode: 'insensitive' } },
          { ugyfelEmail: { contains: q, mode: 'insensitive' } },
          { ugyfelTelefon: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { id: true, rendszam: true, ugyfelNev: true, statusz: true, createdAt: true },
    }),
    prisma.auto.findMany({
      where: {
        userId,
        OR: [
          { rendszam: { contains: q, mode: 'insensitive' } },
          { marka: { contains: q, mode: 'insensitive' } },
          { tipus: { contains: q, mode: 'insensitive' } },
          { ugyfelNev: { contains: q, mode: 'insensitive' } },
          { ugyfelEmail: { contains: q, mode: 'insensitive' } },
          { alvazsszam: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      select: { id: true, rendszam: true, marka: true, tipus: true, ugyfelNev: true },
    }),
    prisma.alkatresz.findMany({
      where: {
        userId,
        OR: [
          { nev: { contains: q, mode: 'insensitive' } },
          { cikkszam: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      select: { id: true, nev: true, cikkszam: true, keszlet: true, egyseg: true },
    }),
    prisma.szamla.findMany({
      where: {
        userId,
        OR: [
          { szamlaszam: { contains: q, mode: 'insensitive' } },
          { ugyfelNev: { contains: q, mode: 'insensitive' } },
          { ugyfelEmail: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { id: true, szamlaszam: true, ugyfelNev: true, bruttoOsszeg: true, statusz: true },
    }),
    prisma.appointment.findMany({
      where: {
        userId,
        OR: [
          { ugyfelNev: { contains: q, mode: 'insensitive' } },
          { rendszam: { contains: q, mode: 'insensitive' } },
          { ugyfelEmail: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: { datum: 'desc' },
      take: limit,
      select: { id: true, ugyfelNev: true, rendszam: true, datum: true, statusz: true },
    }),
  ])

  return NextResponse.json({
    q,
    results: {
      felvetelek: felvetelek.map(f => ({
        type: 'felvetel',
        url: `/dashboard/videocheck/${f.id}`,
        title: f.rendszam,
        subtitle: f.ugyfelNev || '',
        meta: f.statusz,
        date: f.createdAt,
      })),
      autok: autok.map(a => ({
        type: 'auto',
        url: `/dashboard/munkak`,
        title: `${a.rendszam} – ${a.marka} ${a.tipus}`,
        subtitle: a.ugyfelNev || '',
      })),
      alkatreszek: alkatreszek.map(a => ({
        type: 'alkatresz',
        url: `/dashboard/alkatreszek`,
        title: a.nev,
        subtitle: a.cikkszam || '',
        meta: `${a.keszlet} ${a.egyseg}`,
      })),
      szamlak: szamlak.map(s => ({
        type: 'szamla',
        url: `/dashboard/szamlak/${s.id}`,
        title: s.szamlaszam || 'Vázlat',
        subtitle: s.ugyfelNev,
        meta: `${s.bruttoOsszeg.toString()} Ft · ${s.statusz}`,
      })),
      appointments: appointments.map(a => ({
        type: 'appointment',
        url: `/dashboard/appointments`,
        title: a.ugyfelNev,
        subtitle: a.rendszam || '',
        meta: a.statusz,
        date: a.datum,
      })),
    },
  })
}
