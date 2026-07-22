import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdminApi } from '@/lib/requireAdmin'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'
import prisma from '@/lib/prisma'

// Globális FAQ-tábla mutációi — CSAK SUPERADMIN (admin session). Lásd faqs/route.ts.

const PatchSchema = z
  .object({
    kerdes: z.string().trim().min(1, 'Kérdés megadása kötelező').max(500).optional(),
    valasz: z.string().trim().min(1, 'Válasz megadása kötelező').max(5000).optional(),
    sorrend: z.number().int().min(0).optional(),
  })
  .refine(d => d.kerdes !== undefined || d.valasz !== undefined || d.sorrend !== undefined, {
    message: 'Nincs módosítandó mező',
  })

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const { id } = await params

  let parsed
  try {
    parsed = PatchSchema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Érvénytelen kérés' }, { status: 400 })
  }

  const faq = await prisma.faq.update({ where: { id }, data: parsed.data })

  await audit({
    userId: guard.userId,
    actorEmail: guard.email,
    action: 'UPDATE',
    entity: 'User',
    entityId: id,
    details: { faq: 'update', fields: Object.keys(parsed.data) },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json(faq)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const { id } = await params
  await prisma.faq.delete({ where: { id } })

  await audit({
    userId: guard.userId,
    actorEmail: guard.email,
    action: 'DELETE',
    entity: 'User',
    entityId: id,
    details: { faq: 'delete' },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json({ ok: true })
}
