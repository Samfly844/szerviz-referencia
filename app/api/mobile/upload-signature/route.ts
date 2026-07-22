import { NextRequest, NextResponse } from 'next/server'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { randomUUID } from 'crypto'
import { r2, R2_BUCKET, R2_PUBLIC_URL } from '@/lib/r2'
import { resolveMobileUser } from '@/lib/accessControl'
import { getSubscription, canExceed, getPlanLimits } from '@/lib/plan'
import { getWorkshopUsage } from '@/lib/usage'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { mobileCors } from '@/lib/mobileCors'
import { audit } from '@/lib/audit'
import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, mimeToExt, normalizeContentType } from '@/lib/uploads'

export const dynamic = 'force-dynamic'

function cors(res: NextResponse, req: NextRequest): NextResponse {
  return mobileCors(res, req.headers.get('origin'), 'GET, OPTIONS')
}

export async function OPTIONS(req: NextRequest) {
  return cors(new NextResponse(null, { status: 204 }), req)
}

export async function GET(req: NextRequest) {
  const auth = await resolveMobileUser(req.headers.get('x-api-key'))
  if (!auth.ok) {
    return cors(NextResponse.json({ hiba: auth.error }, { status: auth.status }), req)
  }
  const { userId, ownerId } = auth

  // Per-user rate limit (M1)
  const rl = rateLimit(`upload:user:${userId}`, 120, 60_000)
  if (!rl.ok) {
    void audit({
      userId, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: userId,
      details: { endpoint: '/api/mobile/upload-signature', scope: 'mobile-upload' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return cors(NextResponse.json(
      { hiba: 'Túl sok feltöltés. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    ), req)
  }

  const { searchParams } = new URL(req.url)
  const contentType = normalizeContentType(searchParams.get('content_type') || 'image/jpeg')
  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    return cors(NextResponse.json({ hiba: 'Nem engedélyezett fájltípus' }, { status: 400 }), req)
  }

  const sizeParam = searchParams.get('size')
  const size = sizeParam ? parseInt(sizeParam, 10) : NaN
  if (!Number.isFinite(size) || size <= 0) {
    return cors(NextResponse.json({ hiba: 'A pontos fájlméret (size byte-ban) kötelező' }, { status: 400 }), req)
  }
  if (size > MAX_UPLOAD_BYTES) {
    return cors(NextResponse.json({ hiba: `Fájl túl nagy (max ${MAX_UPLOAD_MB} MB)` }, { status: 413 }), req)
  }

  // Tárhely-kvóta (M2): a bejelentett mérettel előre ellenőrizzük (a feltöltés közvetlen R2-re megy).
  const sub = await getSubscription(ownerId)
  const usage = await getWorkshopUsage(ownerId)
  if (!canExceed(sub, 'storage', usage.storageGB + size / (1024 * 1024 * 1024))) {
    const limit = sub ? getPlanLimits(sub.plan).storageGB : 0
    return cors(NextResponse.json(
      { hiba: `Elérted a ${limit} GB tárhely limitet. Válts magasabb csomagra a folytatáshoz.` },
      { status: 403 },
    ), req)
  }

  const ext = mimeToExt(contentType)
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const ts = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}_${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
  const key = `uploads/${userId}/${ts}_${randomUUID()}.${ext}`

  // ContentLength az aláírás része: a kliens csak pontosan ennyit tölthet fel.
  const command = new PutObjectCommand({
    Bucket: R2_BUCKET,
    Key: key,
    ContentType: contentType,
    ContentLength: size,
  })

  const uploadUrl = await getSignedUrl(r2, command, {
    expiresIn: 300,
    unhoistableHeaders: new Set(['content-length']),
  })
  const publicUrl = `${R2_PUBLIC_URL}/${key}`

  return cors(NextResponse.json({ uploadUrl, publicUrl, key }), req)
}
