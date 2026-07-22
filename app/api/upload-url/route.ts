import { NextRequest, NextResponse } from 'next/server'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { randomUUID } from 'crypto'
import { r2, R2_BUCKET, R2_PUBLIC_URL } from '@/lib/r2'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess, canExceed, getPlanLimits } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import { getWorkshopUsage } from '@/lib/usage'
import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, mimeToExt, normalizeContentType } from '@/lib/uploads'

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive || !canAccess(sub, 'felvetelek_new')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const contentType = normalizeContentType(searchParams.get('content_type') || 'image/jpeg')

  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    return NextResponse.json({ error: 'Nem engedélyezett fájltípus' }, { status: 400 })
  }

  const sizeParam = searchParams.get('size')
  const size = sizeParam ? parseInt(sizeParam, 10) : NaN
  if (!Number.isFinite(size) || size <= 0) {
    return NextResponse.json({ error: 'A pontos fájlméret (size byte-ban) kötelező' }, { status: 400 })
  }
  if (size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: `Fájl túl nagy (max ${MAX_UPLOAD_MB} MB)` }, { status: 413 })
  }

  // Pre-check storage limit: a presigned URL flow azelőtt limitált, hogy a fájl R2-re kerülne.
  const ownerId = getWorkshopUserId(session)
  const usage = await getWorkshopUsage(ownerId)
  const projectedGb = usage.storageGB + size / (1024 * 1024 * 1024)
  if (!canExceed(sub, 'storage', projectedGb)) {
    const limit = getPlanLimits(sub.plan).storageGB
    return NextResponse.json(
      { error: `Elérted a ${limit} GB tárhely limitet. Válts magasabb csomagra a folytatáshoz.` },
      { status: 403 },
    )
  }

  const ext = mimeToExt(contentType)
  const key = `uploads/${session.userId}/${randomUUID()}.${ext}`

  // ContentLength az aláírás része lesz: a kliens csak ennyi byte-ot tölthet fel.
  // Ez megakadályozza, hogy a 128 KB-os "image"-re kapott URL-re GB-os payload menjen.
  const command = new PutObjectCommand({
    Bucket: R2_BUCKET,
    Key: key,
    ContentType: contentType,
    ContentLength: size,
  })

  const uploadUrl = await getSignedUrl(r2, command, {
    expiresIn: 600,
    unhoistableHeaders: new Set(['content-length']),
  })
  const publicUrl = `${R2_PUBLIC_URL}/${key}`

  return NextResponse.json({ uploadUrl, publicUrl, key })
}
