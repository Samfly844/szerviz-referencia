import { NextRequest, NextResponse } from 'next/server'
import { Upload } from '@aws-sdk/lib-storage'
import { randomUUID } from 'crypto'
import { Readable, Transform } from 'stream'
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
export const maxDuration = 300

function cors(res: NextResponse, req: NextRequest): NextResponse {
  return mobileCors(res, req.headers.get('origin'), 'POST, OPTIONS')
}

class UploadTooLargeError extends Error {
  constructor() { super('Upload exceeds size limit'); this.name = 'UploadTooLargeError' }
}
class MimeSpoofError extends Error {
  constructor() { super('Mime mismatch'); this.name = 'MimeSpoofError' }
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

  // Per-user rate limit (M1)
  const rl = rateLimit(`upload:user:${userId}`, 120, 60_000)
  if (!rl.ok) {
    void audit({
      userId, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: userId,
      details: { endpoint: '/api/mobile/upload-stream', scope: 'mobile-upload' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return cors(NextResponse.json(
      { hiba: 'Túl sok feltöltés. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    ), req)
  }

  // Tárhely-kvóta (M2)
  const sub = await getSubscription(ownerId)
  const usage = await getWorkshopUsage(ownerId)
  if (!canExceed(sub, 'storage', usage.storageGB)) {
    const limit = sub ? getPlanLimits(sub.plan).storageGB : 0
    return cors(NextResponse.json(
      { hiba: `Elérted a ${limit} GB tárhely limitet. Válts magasabb csomagra a folytatáshoz.` },
      { status: 403 },
    ), req)
  }

  if (!req.body) {
    return cors(NextResponse.json({ hiba: 'Üres kérés' }, { status: 400 }), req)
  }

  const { searchParams } = new URL(req.url)
  const contentType = normalizeContentType(searchParams.get('content_type') || 'image/jpeg')
  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    return cors(NextResponse.json({ hiba: 'Nem engedélyezett fájltípus' }, { status: 400 }), req)
  }
  const ext = mimeToExt(contentType)

  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const ts = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}_${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
  const key = `uploads/${userId}/${ts}_${randomUUID()}.${ext}`

  // WHATWG ReadableStream → Node.js Readable konverzió a SDK számára
  // @ts-ignore — Readable.fromWeb létezik Node 18+
  const nodeStream: Readable = Readable.fromWeb(req.body as unknown as never)

  // Méret-tracking + magic-byte ellenőrzés az első chunkon (M2).
  let totalBytes = 0
  let headChecked = false
  const guard = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      if (!headChecked && chunk.length >= 12) {
        headChecked = true
        if (isMimeSpoofed(contentType, chunk.subarray(0, 16))) { cb(new MimeSpoofError()); return }
      }
      totalBytes += chunk.length
      if (totalBytes > MAX_UPLOAD_BYTES) { cb(new UploadTooLargeError()); return }
      cb(null, chunk)
    },
  })
  nodeStream.pipe(guard)

  try {
    const upload = new Upload({
      client: r2,
      params: { Bucket: R2_BUCKET, Key: key, Body: guard, ContentType: contentType },
      queueSize: 2,
      partSize: 5 * 1024 * 1024,
    })

    await upload.done()

    const publicUrl = `${R2_PUBLIC_URL}/${key}`
    return cors(NextResponse.json({ publicUrl, key }), req)
  } catch (err: unknown) {
    const isTooLarge = err instanceof UploadTooLargeError ||
      (err instanceof Error && err.message === 'Upload exceeds size limit')
    const isSpoof = err instanceof MimeSpoofError ||
      (err instanceof Error && err.message === 'Mime mismatch')

    console.error('upload-stream hiba:', {
      message: err instanceof Error ? err.message : 'unknown',
      name: err instanceof Error ? err.name : undefined,
      tooLarge: isTooLarge, spoof: isSpoof,
    })

    if (isTooLarge) {
      return cors(NextResponse.json({ hiba: `Fájl túl nagy (max ${MAX_UPLOAD_MB} MB)` }, { status: 413 }), req)
    }
    if (isSpoof) {
      return cors(NextResponse.json({ hiba: 'A fájl tartalma nem egyezik a megadott típussal.' }, { status: 400 }), req)
    }
    return cors(NextResponse.json({ hiba: 'Feltöltési hiba' }, { status: 502 }), req)
  }
}
