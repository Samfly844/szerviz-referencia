import { NextRequest, NextResponse } from 'next/server'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import { LiftSchema } from '@/lib/schemas'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'

// TIV-2 (ws2-coverage-audit.md, HIGH): tenant-szűrés NÉLKÜLI findUnique + külön
// összehasonlítás — a kód a mismatch pillanatában TUDJA, hogy idegen tenant
// erőforrásához próbáltak hozzáférni, de eddig ez néma maradt. Az authorize()-beli
// tenantViolationAudit() mintát követi (lib/authorize.ts).
async function auditLiftTenantMismatch(
  req: NextRequest, session: { userId: string; workshopId: string | null; email: string },
  action: string, liftId: string, actualOwnerId: string | null,
): Promise<void> {
  try {
    await audit({
      userId: session.userId,
      workshopId: session.workshopId ?? session.userId,
      actorEmail: session.email,
      action: 'TENANT_ISOLATION_VIOLATION',
      entity: 'Lift',
      entityId: liftId,
      details: { attemptedAction: action, actualOwnerId },
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent'),
    })
  } catch { /* best-effort */ }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const { id } = await params
  const lift = await prisma.lift.findUnique({ where: { id } })
  if (!lift || lift.userId !== ownerId) {
    if (lift) await auditLiftTenantMismatch(req, session, 'lift:update', id, lift.userId)
    return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  }

  const body = await req.json()
  const parsed = LiftSchema.partial().safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const updated = await prisma.lift.update({ where: { id }, data: parsed.data })
  return NextResponse.json(updated)
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('settings:manage')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const { id } = await params
  const lift = await prisma.lift.findUnique({ where: { id } })
  if (!lift || lift.userId !== ownerId) {
    if (lift) await auditLiftTenantMismatch(req, session, 'lift:delete', id, lift.userId)
    return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  }

  await prisma.lift.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
