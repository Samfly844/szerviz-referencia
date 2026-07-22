import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { getWorkshopUsage } from '@/lib/usage'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'

function escCsv(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return ''
  const s = String(val)
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

function row(...cols: (string | number | null | undefined)[]): string {
  return cols.map(escCsv).join(',')
}

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, name: true, email: true, role: true, workshopId: true },
  })
  if (!user) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  // A teljes műhely-adatexport (összes munkatárs + ügyfél-felvétel) csak a
  // tulajdonosé (OWNER) — a UI is csak neki mutatja a gombot, itt szerveroldalon
  // is kikényszerítjük, hogy munkatárs közvetlen API-hívással se exportálhasson.
  if (user.role !== 'OWNER') {
    return NextResponse.json(
      { error: 'Ehhez a művelethez tulajdonosi (OWNER) jogosultság szükséges.' },
      { status: 403 },
    )
  }

  const ownerId = user.id
  const usage = await getWorkshopUsage(ownerId)

  const [users, felvetelek] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: usage.userIds } },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.felvetel.findMany({
      where: { userId: { in: usage.userIds } },
      select: {
        id: true, rendszam: true, ugyfelNev: true, statusz: true,
        meretMb: true, createdAt: true, userId: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 5000,
    }),
  ])

  const userMap = new Map(users.map(u => [u.id, u.name || u.email]))
  const now = new Date()
  const dateStr = now.toISOString().split('T')[0]

  const lines: string[] = []

  lines.push('# SZERVIZ RENDSZER – USAGE EXPORT')
  lines.push(`# Exportálva: ${now.toLocaleString('hu-HU')}`)
  lines.push('')

  lines.push('## ÖSSZESÍTŐ')
  lines.push(row('Felhasználók', usage.users))
  lines.push(row('Felvételek (e hó)', usage.videos))
  lines.push(row('Tárhely (GB)', usage.storageGB))
  lines.push('')

  lines.push('## FELHASZNÁLÓK')
  lines.push(row('ID', 'Név', 'Email', 'Szerepkör', 'Regisztrált'))
  for (const u of users) {
    lines.push(row(u.id, u.name, u.email, u.role, u.createdAt.toLocaleDateString('hu-HU')))
  }
  lines.push('')

  lines.push('## FELVÉTELEK')
  lines.push(row('ID', 'Rendszám', 'Ügyfél', 'Státusz', 'Méret (MB)', 'Készítő', 'Dátum'))
  for (const f of felvetelek) {
    lines.push(row(
      f.id, f.rendszam, f.ugyfelNev, f.statusz,
      f.meretMb, userMap.get(f.userId),
      f.createdAt.toLocaleDateString('hu-HU'),
    ))
  }

  await audit({
    userId: user.id,
    workshopId: user.workshopId ?? user.id,
    actorEmail: user.email,
    action: 'EXPORT',
    entity: 'User',
    entityId: user.id,
    details: { format: 'csv', scope: 'usage', users: usage.users, felvetelek: felvetelek.length },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  const csv = lines.join('\r\n')
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="szerviz-usage-${dateStr}.csv"`,
    },
  })
}
