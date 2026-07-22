import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { resolveMobileUser } from '@/lib/accessControl'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await resolveMobileUser(req.headers.get('x-api-key'))
  if (!auth.ok) return NextResponse.json({ hiba: auth.error }, { status: auth.status })
  const userId = auth.userId

  const { id } = await params
  const f = await prisma.felvetel.findFirst({ where: { id, userId } })
  if (!f) return NextResponse.json({ hiba: 'Nem található!' }, { status: 404 })

  return NextResponse.json(f)
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await resolveMobileUser(req.headers.get('x-api-key'))
  if (!auth.ok) return NextResponse.json({ hiba: auth.error }, { status: auth.status })
  const userId = auth.userId

  // Per-user rate limit (M1)
  const rl = rateLimit(`api:user:${userId}`, 120, 60_000)
  if (!rl.ok) {
    void audit({
      userId, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: userId,
      details: { endpoint: '/api/mobile/felvetelek/[id]', scope: 'mobile-api' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { hiba: 'Túl sok kérés. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    )
  }

  const { id } = await params
  const f = await prisma.felvetel.findFirst({ where: { id, userId } })
  if (!f) return NextResponse.json({ hiba: 'Nem található!' }, { status: 404 })

  const { megjegyzes, seruelesek } = await req.json()

  await prisma.felvetel.update({
    where: { id },
    data: {
      megjegyzes: megjegyzes ?? '',
      seruelesek: JSON.stringify(seruelesek ?? []),
      statusz: 'elemzett',
    },
  })

  return NextResponse.json({ uzenet: 'Mentve!' })
}
