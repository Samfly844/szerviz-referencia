import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdminApi } from '@/lib/requireAdmin'
import { setFlag, KNOWN_FLAGS, type SystemFlagKey } from '@/lib/systemFlags'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'

const KNOWN_KEYS = new Set(KNOWN_FLAGS.map(f => f.key))

const PostSchema = z.object({
  key: z.string().max(64),
  value: z.string().max(500),
})

export async function POST(req: NextRequest) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  let parsed
  try {
    parsed = PostSchema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  if (!parsed?.success) {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }

  const { key, value } = parsed.data
  if (!KNOWN_KEYS.has(key as SystemFlagKey)) {
    return NextResponse.json({ error: 'Ismeretlen flag' }, { status: 400 })
  }

  // Bool-típusú flagek normalizálása: '1' vagy '' (kikapcsolt)
  const flagMeta = KNOWN_FLAGS.find(f => f.key === key)!
  const normalized = flagMeta.type === 'bool'
    ? (value === '1' || value === 'true' ? '1' : '')
    : value.slice(0, 500)

  await setFlag(key as SystemFlagKey, normalized, guard.email)

  await audit({
    userId: guard.userId,
    actorEmail: guard.email,
    action: 'UPDATE',
    entity: 'User',
    entityId: null,
    details: { systemFlag: key, value: normalized },
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent'),
  })

  return NextResponse.json({ ok: true, key, value: normalized })
}
