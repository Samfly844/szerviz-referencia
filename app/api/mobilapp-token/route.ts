import { NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { randomBytes } from 'crypto'
import { hashApiToken } from '@/lib/apiTokens'

// A token listája — a NYERS token soha nem kérdezhető vissza (csak hash van a DB-ben).
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const tokens = await prisma.apiToken.findMany({
    where: { userId: session.userId },
    orderBy: { createdAt: 'desc' },
    select: { id: true, label: true, deviceId: true, platform: true, expiresAt: true, lastUsedAt: true, createdAt: true },
  })
  return NextResponse.json(tokens)
}

export async function POST(req: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const label = body.label || 'mobilapp'
  const raw = randomBytes(32).toString('hex')

  const created = await prisma.apiToken.create({
    data: {
      userId: session.userId,
      tokenHash: hashApiToken(raw),
      label,
      platform: 'mobilapp',
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    },
    select: { id: true, label: true, createdAt: true, expiresAt: true },
  })
  // A nyers tokent CSAK most adjuk vissza (a kliens jegyezze fel / mutassa QR-ben).
  return NextResponse.json({ ...created, token: raw }, { status: 201 })
}

export async function DELETE(req: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: 'id hiányzik' }, { status: 400 })

  await prisma.apiToken.deleteMany({ where: { id, userId: session.userId } })
  return NextResponse.json({ ok: true })
}
