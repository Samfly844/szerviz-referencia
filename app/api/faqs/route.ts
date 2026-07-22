import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdminApi } from '@/lib/requireAdmin'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'
import prisma from '@/lib/prisma'

// A FAQ globális, SaaS-szintű tábla (landing page + support agent), nem tenant-scoped.
// Olvasás publikus; írás CSAK SUPERADMIN (admin session), nem műhely-szintű OWNER.

export async function GET() {
  const faqs = await prisma.faq.findMany({ orderBy: { sorrend: 'asc' } })
  return NextResponse.json(faqs)
}

const PostSchema = z.object({
  kerdes: z.string().trim().min(1, 'Kérdés megadása kötelező').max(500),
  valasz: z.string().trim().min(1, 'Válasz megadása kötelező').max(5000),
})

export async function POST(req: Request) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  let parsed
  try {
    parsed = PostSchema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Érvénytelen kérés' }, { status: 400 })
  }

  const { kerdes, valasz } = parsed.data
  const count = await prisma.faq.count()
  const faq = await prisma.faq.create({ data: { kerdes, valasz, sorrend: count } })

  await audit({
    userId: guard.userId,
    actorEmail: guard.email,
    action: 'CREATE',
    entity: 'User',
    entityId: faq.id,
    details: { faq: 'create', kerdes },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json(faq)
}
