import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { encryptSecret, decryptSecretOrLegacy } from '@/lib/secretBox'

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, name: true, company: true, phone: true, role: true, createdAt: true, szamlazzApiKey: true },
  })

  if (!user) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })
  // API kulcsot csak maskolt formában küldjük (biztonság) — a maszkoláshoz visszafejtjük,
  // hogy a valódi kulcs utolsó 4 karaktere látszódjon, ne a ciphertexté.
  const szamlazzKeyPlain = decryptSecretOrLegacy(user.szamlazzApiKey)
  return NextResponse.json({
    ...user,
    szamlazzApiKey: szamlazzKeyPlain ? '***' + szamlazzKeyPlain.slice(-4) : null,
    hasSzamlazzKey: !!szamlazzKeyPlain,
  })
}

const UpdateSchema = z.object({
  name: z.string().min(1).optional(),
  company: z.string().optional(),
  phone: z.string().optional(),
})

const SzamlazzKeySchema = z.object({
  szamlazzApiKey: z.string().min(10),
})

export async function PATCH(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const body = await req.json()

  if ('szamlazzApiKey' in body) {
    if (session.role !== 'OWNER') return NextResponse.json({ error: 'Nincs jogosultság' }, { status: 403 })
    const parsed = SzamlazzKeySchema.safeParse(body)
    if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen API kulcs' }, { status: 400 })
    // Nyugalmi állapotban titkosítva tároljuk (AES-256-GCM) — DB-szivárgás esetén a
    // harmadik-fél számlázó fiók ne kompromittálódjon.
    await prisma.user.update({ where: { id: session.userId }, data: { szamlazzApiKey: encryptSecret(parsed.data.szamlazzApiKey) } })
    return NextResponse.json({ message: 'API kulcs elmentve' })
  }

  const parsed = UpdateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const user = await prisma.user.update({
    where: { id: session.userId },
    data: parsed.data,
    select: { id: true, email: true, name: true, company: true, phone: true },
  })

  return NextResponse.json(user)
}
