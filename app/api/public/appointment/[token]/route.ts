import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

async function load(token: string) {
  return prisma.appointment.findUnique({
    where: { kezelToken: token },
    select: {
      id: true, datum: true, statusz: true, rendszam: true, idotartamPerc: true,
      user: { select: { name: true, company: true, phone: true } },
    },
  })
}

function dto(a: NonNullable<Awaited<ReturnType<typeof load>>>) {
  return {
    datum: a.datum.toISOString(),
    statusz: a.statusz,
    rendszam: a.rendszam,
    szervizNev: a.user.company || a.user.name || 'Szerviz',
    szervizTelefon: a.user.phone || null,
    mult: a.datum.getTime() < Date.now(),
  }
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const a = await load(token)
  if (!a) return NextResponse.json({ error: 'Ismeretlen időpont' }, { status: 404 })
  return NextResponse.json(dto(a))
}

const ActionSchema = z.object({ action: z.enum(['confirm', 'cancel']) })

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const ip = getClientIp(req)
  const rl = rateLimit(`appt-manage:${ip}`, 20, 60 * 60 * 1000)
  if (!rl.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'Appointment', ip, userAgent: req.headers.get('user-agent'), details: { endpoint: '/api/public/appointment/[token]' } })
    return NextResponse.json({ error: 'Túl sok próbálkozás.' }, { status: 429 })
  }

  const parsed = ActionSchema.safeParse(await req.json())
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen művelet' }, { status: 400 })

  const a = await load(token)
  if (!a) return NextResponse.json({ error: 'Ismeretlen időpont' }, { status: 404 })

  if (parsed.data.action === 'cancel') {
    if (a.statusz === 'lemondott') return NextResponse.json(dto(a))
    if (a.datum.getTime() < Date.now()) {
      return NextResponse.json({ error: 'A múltbeli időpont nem mondható le.' }, { status: 400 })
    }
    await prisma.appointment.update({ where: { id: a.id }, data: { statusz: 'lemondott' } })
    const fresh = await load(token)
    return NextResponse.json(fresh ? dto(fresh) : { statusz: 'lemondott' })
  }

  // confirm = visszaigazolás (nincs külön státusz, csak nyugtázzuk)
  return NextResponse.json({ ...dto(a), confirmed: true })
}
