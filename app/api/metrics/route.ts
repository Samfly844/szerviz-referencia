// GET /api/metrics  Authorization: Bearer <METRICS_SECRET>
// Prometheus scrape endpoint — Grafana, VictoriaMetrics, vagy Prometheus Agent számára.
//
// Grafana Cloud / Prometheus scrape config:
//   scrape_configs:
//     - job_name: szerviz-api
//       scheme: https
//       static_configs:
//         - targets: [szerviz-videocheck.fly.dev]
//       metrics_path: /api/metrics
//       bearer_token: <METRICS_SECRET>
//
// Env: METRICS_SECRET (min 20 karakter, openssl rand -base64 20)

import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { collectMetrics } from '@/lib/observability/metrics'

function authenticate(req: NextRequest): boolean {
  const secret = process.env.METRICS_SECRET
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
    return new NextResponse('Unauthorized\n', {
      status: 401,
      headers: { 'Content-Type': 'text/plain' },
    })
  }

  try {
    const body = await collectMetrics()
    return new NextResponse(body, {
      headers: { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' },
    })
  } catch (err) {
    return new NextResponse(`# scrape error: ${String(err)}\n`, {
      status: 500,
      headers: { 'Content-Type': 'text/plain' },
    })
  }
}
