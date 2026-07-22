import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { lookupAuto, normalizePlate } from '@/lib/autoLookup'

// GET /api/autok/lookup?rendszam=ABC-123
// Rendszám-alapú autóadat-lekérés: saját DB + (env-gated) külső adatforrás.
export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive || !canAccess(sub, 'autok')) {
    return NextResponse.json({ error: 'Ehhez Professzionális csomag szükséges' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const rendszamRaw = (searchParams.get('rendszam') || '').trim()
  if (!rendszamRaw || normalizePlate(rendszamRaw).length < 3) {
    return NextResponse.json({ error: 'Érvénytelen rendszám' }, { status: 400 })
  }

  // A lekérés a session userId-jére (műhelyre) izolált — a saját DB ág sosem szivárogtat más tenant adatot.
  const ownerId = session.workshopId ?? session.userId
  const result = await lookupAuto(ownerId, rendszamRaw)
  return NextResponse.json(result)
}
