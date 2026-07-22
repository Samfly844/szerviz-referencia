import { NextRequest, NextResponse } from 'next/server'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { randomUUID } from 'crypto'
import { r2, R2_BUCKET, R2_PUBLIC_URL } from '@/lib/r2'
import { resolveMobileUser } from '@/lib/accessControl'
import { getSubscription, canExceed, getPlanLimits } from '@/lib/plan'
import { getWorkshopUsage } from '@/lib/usage'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { mobileCors } from '@/lib/mobileCors'
import { audit } from '@/lib/audit'
import {
  ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB,
  mimeToExt, normalizeContentType, isMimeSpoofed,
} from '@/lib/uploads'

export const dynamic = 'force-dynamic'

function cors(res: NextResponse, req: NextRequest): NextResponse {
  return mobileCors(res, req.headers.get('origin'), 'POST, OPTIONS')
}

export async function OPTIONS(req: NextRequest) {
  return cors(new NextResponse(null, { status: 204 }), req)
}

export async function POST(req: NextRequest) {
  const auth = await resolveMobileUser(req.headers.get('x-api-key'))
  if (!auth.ok) {
    return cors(NextResponse.json({ hiba: auth.error }, { status: auth.status }), req)
  }
  const { userId, ownerId } = auth

  // Per-user rate limit (M1) — a feltöltés-spam / resource-exhaustion ellen.
  const rl = rateLimit(`upload:user:${userId}`, 120, 60_000)
  if (!rl.ok) {
    void audit({
      userId, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: userId,
      details: { endpoint: '/api/mobile/upload', scope: 'mobile-upload' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return cors(NextResponse.json(
      { hiba: 'Túl sok feltöltés. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    ), req)
  }

  // Tárhely-kvóta (M2) — a nyers feltöltő eddig nem ellenőrizte, így korlátlan R2-költést engedett.
  const sub = await getSubscription(ownerId)
  const usage = await getWorkshopUsage(ownerId)
  if (!canExceed(sub, 'storage', usage.storageGB)) {
    const limit = sub ? getPlanLimits(sub.plan).storageGB : 0
    return cors(NextResponse.json(
      { hiba: `Elérted a ${limit} GB tárhely limitet. Válts magasabb csomagra a folytatáshoz.` },
      { status: 403 },
    ), req)
  }

  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) {
      return cors(NextResponse.json({ hiba: 'Fájl hiányzik' }, { status: 400 }), req)
    }

    const contentType = normalizeContentType(file.type || 'application/octet-stream')
    if (!ALLOWED_MIME_TYPES.has(contentType)) {
      return cors(NextResponse.json({ hiba: 'Nem engedélyezett fájltípus' }, { status: 400 }), req)
    }
    if (file.size <= 0) {
      return cors(NextResponse.json({ hiba: 'Üres fájl' }, { status: 400 }), req)
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return cors(NextResponse.json({ hiba: `Fájl túl nagy (max ${MAX_UPLOAD_MB} MB)` }, { status: 413 }), req)
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    // Magic-byte ellenőrzés (M2): a fájl tartalma ne mondjon ellent a bejelentett típusnak.
    if (isMimeSpoofed(contentType, buffer.subarray(0, 16))) {
      return cors(NextResponse.json({ hiba: 'A fájl tartalma nem egyezik a megadott típussal.' }, { status: 400 }), req)
    }

    const ext = mimeToExt(contentType)
    const now = new Date()
    const pad = (n: number) => String(n).padStart(2, '0')
    const ts = `${now.getUTCFullYear()}${pad(now.getUTCMonth()+1)}${pad(now.getUTCDate())}_${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
    const key = `uploads/${userId}/${ts}_${randomUUID()}.${ext}`

    await r2.send(new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }))

    const publicUrl = `${R2_PUBLIC_URL}/${key}`
    return cors(NextResponse.json({ publicUrl, key }), req)
  } catch (err) {
    console.error('Upload hiba:', err)
    return cors(NextResponse.json({ hiba: 'Feltöltési hiba a szerveren' }, { status: 500 }), req)
  }
}
