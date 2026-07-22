// GET /api/health/deep  Authorization: Bearer <HEALTH_DEEP_SECRET>
//
// Mély, függőség-ellenőrző health-check — KÜLÖN route a sekély `/api/health`-től
// (arra a `fly.toml [checks.health].path` mutat, AZ marad módosítatlan, hogy a
// Fly-restart-logika ne induljon el egy átmeneti DB/R2 kiesésnél — lásd
// .superpowers/risk_reduction/ws2-coverage-audit.md 2. rész specifikációja).
//
// Kockázatok, amiket ez a route kezel:
//  1) Timeout-ütközés a Fly 5s health-check timeout-jával: a megosztott `prisma`
//     singleton (lib/prisma.ts) beépített retry-cascade-ot futtat Neon cold-startra
//     (~1.4s backoff + tényleges connect idő) — ezért a DB/R2-check SAJÁT, 2.5s-os
//     timeout-ot kap (Promise.race), nem várjuk ki a teljes retry-türelmet.
//  2) DoS-vektor: mély check publikus, cache nélküli elérése minden hívásra friss
//     DB/R2 round-tripet váltana ki (Neon connection_limit=5!) — ezért in-memory,
//     modul-szintű cache, 7s TTL (a lib/rateLimit.ts globalFor* mintáját követve).
//  3) Neon auto-suspend: a válasz MINDIG 200 OK (a degradáció a body-ban jelenik
//     meg) — egy külső uptime-monitor 5xx-re esetleg saját eszkalációt indítana,
//     amit itt nem akarunk kombinálni a process-liveness jelzéssel.
//
// Env: HEALTH_DEEP_SECRET (min 20 karakter, openssl rand -base64 20) — ha hiányzik,
// a route mindig 401-et ad (fail-closed, ugyanaz a minta, mint app/api/metrics/route.ts).
//
// [PLACEHOLDER — WS2.3-nak ellenőrzendő élesben] Helyi (.env, dev) R2-hitelesítéssel a
// HeadBucketCommand 403-at adott (élőben tesztelve, DB-check viszont sikeres volt) — ez
// valószínűleg a helyi R2 API-token objektum-szintű (nem bucket-listázási) scope-jából
// fakad, NEM kódhiba. A Fly-en élesített R2_ACCESS_KEY_ID/SECRET más jogosultsági körrel
// rendelkezhet — deploy után éles hívással megerősítendő, hogy a checks.r2.ok ott true-t ad.
// Ha nem, a token scope-ját kell bővíteni (bucket-szintű Read), NEM a kódot átírni írásra —
// egy health-check-nek szándékosan NEM szabad mellékhatásos (write) műveletet végeznie.

import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { HeadBucketCommand } from '@aws-sdk/client-s3'
import prisma from '@/lib/prisma'
import { r2, R2_BUCKET } from '@/lib/r2'

export const dynamic = 'force-dynamic'

const CHECK_TIMEOUT_MS = 2500
const CACHE_TTL_MS = 7000

interface CheckResult {
  ok: boolean
  latencyMs: number
}

interface DeepHealthBody {
  status: 'ok' | 'degraded'
  checks: { db: CheckResult; r2: CheckResult }
  cachedAt: string
}

const globalForDeepHealth = globalThis as typeof globalThis & {
  __deepHealthCache?: { data: DeepHealthBody; expiresAt: number }
}

// A `promise`-ra mindenképp attach-elünk .then/.catch-et, hogy egy a timeout UTÁN
// beérkező resolve/reject NE váljon unhandled-rejection-né (a race már eldőlt,
// de a forrás-promise-t "elkapjuk").
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (v) => { clearTimeout(timer); resolve(v) },
      (e) => { clearTimeout(timer); reject(e) },
    )
  })
}

async function checkDb(): Promise<CheckResult> {
  const start = Date.now()
  try {
    await withTimeout(prisma.$queryRaw`SELECT 1`, CHECK_TIMEOUT_MS)
    return { ok: true, latencyMs: Date.now() - start }
  } catch {
    return { ok: false, latencyMs: Date.now() - start }
  }
}

async function checkR2(): Promise<CheckResult> {
  const start = Date.now()
  try {
    await withTimeout(r2.send(new HeadBucketCommand({ Bucket: R2_BUCKET })), CHECK_TIMEOUT_MS)
    return { ok: true, latencyMs: Date.now() - start }
  } catch {
    return { ok: false, latencyMs: Date.now() - start }
  }
}

async function getDeepHealth(): Promise<DeepHealthBody> {
  const now = Date.now()
  const cached = globalForDeepHealth.__deepHealthCache
  if (cached && cached.expiresAt > now) return cached.data

  const [db, r2Check] = await Promise.all([checkDb(), checkR2()])
  const data: DeepHealthBody = {
    status: db.ok && r2Check.ok ? 'ok' : 'degraded',
    checks: { db, r2: r2Check },
    cachedAt: new Date().toISOString(),
  }
  globalForDeepHealth.__deepHealthCache = { data, expiresAt: now + CACHE_TTL_MS }
  return data
}

function authenticate(req: NextRequest): boolean {
  const secret = process.env.HEALTH_DEEP_SECRET
  if (!secret) return false

  const auth = req.headers.get('authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return false

  const provided = auth.slice(7)
  try {
    const expected = Buffer.from(secret)
    const given = Buffer.from(provided)
    return expected.length === given.length && timingSafeEqual(expected, given)
  } catch {
    return false
  }
}

export async function GET(req: NextRequest) {
  if (!authenticate(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await getDeepHealth()
  // Mindig 200 — a tényleges állapot a body.status mezőben (lásd fejléc-komment 3. pont).
  return NextResponse.json(body, { status: 200 })
}
