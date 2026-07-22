import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { lookupAlkatresz } from '@/lib/alkatreszLookup'

// GET /api/alkatreszek/lookup?q=fékbetét
export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  const gate = await featureGuard(session, 'alkatreszek')
  if (gate) return gate

  const { searchParams } = new URL(req.url)
  const q = (searchParams.get('q') || '').trim()
  if (!q || q.length < 2) return NextResponse.json([])

  const ownerId = getWorkshopUserId(session)
  const results = await lookupAlkatresz(ownerId, q)
  return NextResponse.json(results)
}
