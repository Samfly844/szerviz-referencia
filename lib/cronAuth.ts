// Timing-safe CRON_SECRET ellenőrzés a /api/cron/* route-okhoz.
// Minden cron endpoint ezt használja — a sima === összehasonlítás nemcsak timing-leaky,
// de a copy-paste minta is hibás lehet (pl. fail-open ha a secret undefined).

import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'

const BEARER_PREFIX = 'Bearer '

// Visszaad: NextResponse 401 ha nem auth, null ha minden OK.
// Használat: `const denied = requireCronSecret(req); if (denied) return denied;`
export function requireCronSecret(req: NextRequest | Request): NextResponse | null {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'CRON_SECRET nincs konfigurálva' }, { status: 503 })
  }

  const authHeader = req.headers.get('authorization') ?? ''
  if (!authHeader.startsWith(BEARER_PREFIX)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const provided = authHeader.slice(BEARER_PREFIX.length)

  const expectedBuf = Buffer.from(secret)
  const providedBuf = Buffer.from(provided)
  if (expectedBuf.length !== providedBuf.length) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!timingSafeEqual(expectedBuf, providedBuf)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return null
}
