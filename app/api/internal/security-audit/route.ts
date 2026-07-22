// POST /api/internal/security-audit  Header: x-internal-audit-secret: <INTERNAL_AUDIT_SECRET>
//
// Belső, Node-runtime relay-route a middleware (Edge runtime, nincs Prisma) számára —
// a middleware ide "továbbítja" (fire-and-forget, event.waitUntil) a JWT_VIOLATION /
// RATE_LIMIT_BREACH eseményeket, amik máskülönben néma vakfoltok maradnának
// (lásd .superpowers/risk_reduction/ws2-coverage-audit.md JWT-2 + RLB-C1,
// lib/edgeSecurityAudit.ts fejléc-kommentje).
//
// NEM publikus végpont: nincs session/JWT-ellenőrzés itt, mert épp a JWT-ellenőrzés
// hiányát/áttörését jelezhetjük be — timingSafeEqual-lel védett megosztott titok
// védi (CLAUDE.md konvenció, app/api/metrics/route.ts mintája).
//
// A middleware.ts KIZÁRJA ezt az útvonalat a saját globális IP-rate-limiteréből
// (ne essen át a route-ot magát is auditáló ágon — öngerjesztő hurok elkerülése),
// ezért itt SAJÁT, szerényebb rate-limitet kap (secret-szivárgás elleni védőháló).
//
// Env: INTERNAL_AUDIT_SECRET (min 20 karakter, openssl rand -base64 32) — ha hiányzik,
// a route mindig 401-et ad (fail-closed), a middleware oldali relayAudit() pedig
// csendben kihagyja a hívást (fail-safe — lásd lib/edgeSecurityAudit.ts).

import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { z } from 'zod'
import { audit } from '@/lib/audit'
import { rateLimit } from '@/lib/rateLimit'

const Schema = z.object({
  action: z.enum(['JWT_VIOLATION', 'RATE_LIMIT_BREACH']),
  context: z.string().min(1).max(60),
  path: z.string().min(1).max(200),
  ip: z.string().max(64).nullable().optional(),
  userAgent: z.string().max(500).nullable().optional(),
  reason: z.string().max(60).optional(),
  tokenPrefix: z.string().max(40).optional(),
  limitKey: z.string().max(200).optional(),
})

function authenticate(req: NextRequest): boolean {
  const secret = process.env.INTERNAL_AUDIT_SECRET
  if (!secret) return false

  const provided = req.headers.get('x-internal-audit-secret') ?? ''
  try {
    const expected = Buffer.from(secret)
    const given = Buffer.from(provided)
    return expected.length === given.length && timingSafeEqual(expected, given)
  } catch {
    return false
  }
}

export async function POST(req: NextRequest) {
  if (!authenticate(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Másodlagos védőháló hitelesített hívóra is: secret-szivárgás vagy hibás
  // middleware-logika esetén se válhasson a relay maga is DoS-vektorrá.
  const limit = rateLimit('internal:security-audit', 300, 60_000)
  if (!limit.ok) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }
  const parsed = Schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }
  const p = parsed.data

  try {
    if (p.action === 'JWT_VIOLATION') {
      await audit({
        action: 'JWT_VIOLATION',
        entity: 'SecurityEvent',
        details: { reason: p.reason ?? 'unknown', context: p.context, path: p.path, tokenPrefix: p.tokenPrefix },
        ip: p.ip ?? null,
        userAgent: p.userAgent ?? null,
      })
    } else {
      await audit({
        action: 'RATE_LIMIT_BREACH',
        entity: 'User',
        details: { context: p.context, path: p.path, limitKey: p.limitKey, scope: 'middleware' },
        ip: p.ip ?? null,
        userAgent: p.userAgent ?? null,
      })
    }
  } catch {
    /* best-effort — az audit-persist hibája ne buktassa a relay-választ */
  }

  return NextResponse.json({ ok: true })
}
