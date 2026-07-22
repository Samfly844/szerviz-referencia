import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { logger } from '@/lib/observability/logger'

const Schema = z.object({
  event: z.string().min(1).max(64),
  props: z.record(z.unknown()).optional().default({}),
})

// Rate limit egyszerűen: max 30 event/percig per IP (durva becslés, nem token bucket)
const ipCount = new Map<string, { n: number; resetAt: number }>()

function rateLimited(ip: string): boolean {
  const now = Date.now()
  const entry = ipCount.get(ip)
  if (!entry || now > entry.resetAt) {
    ipCount.set(ip, { n: 1, resetAt: now + 60_000 })
    return false
  }
  if (entry.n >= 30) return true
  entry.n++
  return false
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  if (rateLimited(ip)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  const body = await req.json().catch(() => null)
  const parsed = Schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  const { event, props } = parsed.data
  logger.info(`analytics.client.${event}`, { event, ip, ...props })

  if (process.env.MIXPANEL_TOKEN) {
    fetch('https://api.mixpanel.com/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{
        event,
        properties: {
          token: process.env.MIXPANEL_TOKEN,
          distinct_id: (props as Record<string, unknown>).userId ?? ip,
          time: Math.floor(Date.now() / 1000),
          ...props,
        },
      }]),
    }).catch(() => {})
  }

  return NextResponse.json({ ok: true })
}
