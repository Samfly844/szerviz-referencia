import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getDayAvailability } from '@/lib/booking'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { sendAppointmentConfirmationEmail } from '@/lib/email'
import { getSubscription, canAccess } from '@/lib/plan'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

const BookingSchema = z.object({
  ugyfelNev: z.string().min(2, 'Név kötelező').max(120),
  ugyfelEmail: z.string().email('Érvénytelen email').optional().or(z.literal('')),
  ugyfelTelefon: z.string().max(40).optional().or(z.literal('')),
  rendszam: z.string().max(20).optional().or(z.literal('')),
  megjegyzes: z.string().max(500).optional().or(z.literal('')),
  serviceTypeId: z.string().uuid().optional().or(z.literal('')),
  datum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ido: z.string().regex(/^\d{2}:\d{2}$/),
})

async function resolveOwner(token: string) {
  const user = await prisma.user.findUnique({
    where: { bookingToken: token },
    select: { id: true, name: true, company: true, phone: true },
  })
  if (!user) return null
  // Csak aktív, appointments-jogosult fióknál engedjük a publikus foglalást
  const sub = await getSubscription(user.id)
  if (!sub || !sub.isActive || !canAccess(sub, 'appointments')) return null
  return user
}

// Publikus cégadat + aktív szolgáltatások (a foglaló oldal fejlécéhez)
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const owner = await resolveOwner(token)
  if (!owner) return NextResponse.json({ error: 'Ismeretlen vagy inaktív foglaló oldal' }, { status: 404 })

  const serviceTypes = await prisma.serviceType.findMany({
    where: { userId: owner.id, aktiv: true },
    orderBy: [{ sorrend: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, nev: true, idotartamPerc: true },
  })

  return NextResponse.json({
    szervizNev: owner.company || owner.name || 'Szerviz',
    szervizTelefon: owner.phone || null,
    serviceTypes,
  })
}

// Publikus foglalás létrehozása
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const ip = getClientIp(req)
  const rl = rateLimit(`public-booking:${ip}`, 8, 60 * 60 * 1000) // 8 / óra / IP
  if (!rl.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'Appointment', ip, userAgent: req.headers.get('user-agent'), details: { endpoint: '/api/public/booking/[token]' } })
    return NextResponse.json({ error: 'Túl sok próbálkozás, próbálja később.' }, { status: 429 })
  }

  const owner = await resolveOwner(token)
  if (!owner) return NextResponse.json({ error: 'Ismeretlen vagy inaktív foglaló oldal' }, { status: 404 })

  const parsed = BookingSchema.safeParse(await req.json())
  if (!parsed.success) {
    return NextResponse.json({ error: 'Érvénytelen adatok', details: parsed.error.flatten() }, { status: 400 })
  }
  const b = parsed.data

  // Múltbeli időpontot ne lehessen foglalni
  const when = new Date(`${b.datum}T${b.ido}:00.000Z`)
  if (when.getTime() < Date.now()) {
    return NextResponse.json({ error: 'A választott időpont már elmúlt.' }, { status: 400 })
  }

  // Szabad-e még a slot? (verseny ellen újraellenőrizzük létrehozás előtt)
  const av = await getDayAvailability(owner.id, b.datum)
  if (!av.open || !av.freeSlots.includes(b.ido)) {
    return NextResponse.json({ error: 'Ez az időpont időközben betelt. Válasszon másikat.' }, { status: 409 })
  }

  // Időtartam a szolgáltatásból (ha van), különben a slot hossza
  let idotartamPerc = av.slotPerc
  if (b.serviceTypeId) {
    const st = await prisma.serviceType.findFirst({
      where: { id: b.serviceTypeId, userId: owner.id },
      select: { idotartamPerc: true },
    })
    if (st) idotartamPerc = st.idotartamPerc
  }

  const liftId = av.freeLiftBySlot[b.ido] ?? null
  const kezelToken = randomUUID()

  const appt = await prisma.appointment.create({
    data: {
      userId: owner.id,
      liftId,
      serviceTypeId: b.serviceTypeId || null,
      ugyfelNev: b.ugyfelNev.trim(),
      ugyfelEmail: b.ugyfelEmail || null,
      ugyfelTelefon: b.ugyfelTelefon || null,
      rendszam: b.rendszam ? b.rendszam.toUpperCase() : null,
      megjegyzes: b.megjegyzes || null,
      datum: when,
      idotartamPerc,
      statusz: 'foglalt',
      forrasPublic: true,
      kezelToken,
    },
  })

  if (b.ugyfelEmail) {
    try {
      const base = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
      await sendAppointmentConfirmationEmail({
        to: b.ugyfelEmail,
        ugyfelNev: b.ugyfelNev,
        datum: when,
        rendszam: b.rendszam || undefined,
        megjegyzes: b.megjegyzes || undefined,
        szervizNev: owner.company || owner.name || 'Szerviz',
        szervizTelefon: owner.phone || undefined,
        kezelUrl: base ? `${base}/idopont/${kezelToken}` : undefined,
      })
      await prisma.appointment.update({ where: { id: appt.id }, data: { emailKikulve: true } })
    } catch (err) {
      console.error('Public booking email failed:', err)
    }
  }

  return NextResponse.json({ ok: true, datum: when.toISOString(), kezelToken }, { status: 201 })
}
