import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3'
import prisma from '@/lib/prisma'
import { r2, R2_BUCKET, R2_PUBLIC_URL } from '@/lib/r2'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess, canExceed, getPlanLimits } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import { getWorkshopUsage } from '@/lib/usage'
import { logger } from '@/lib/observability/logger'
import { getLatencyMs, resolveTraceId } from '@/lib/observability/opentelemetry'
import { ALLOWED_EXTENSIONS, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, extToTipus } from '@/lib/uploads'
import { authorize } from '@/lib/authorize'
import { creatorStamp } from '@/lib/attribution'

interface IncomingFajl {
  url?: string
  public_id?: string
  tipus?: string
  size?: number
}

function isOwnUploadKey(publicId: string | undefined, userId: string): boolean {
  if (!publicId || typeof publicId !== 'string') return false
  if (publicId.includes('..') || publicId.includes('\\')) return false
  return publicId.startsWith(`uploads/${userId}/`)
}

async function getR2Size(key: string): Promise<number> {
  try {
    const res = await r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: key }))
    return Number(res.ContentLength ?? 0)
  } catch {
    return 0
  }
}

// POST - create new felvetel with file upload
export async function POST(req: NextRequest) {
  const auth = await authorize('felvetel:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const startedAt = performance.now()
  const traceId = resolveTraceId(req.headers)

  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'felvetelek_new')) {
    return NextResponse.json({ error: 'Ehhez Professzionális csomag szükséges' }, { status: 403 })
  }

  // Havi videó limit kikényszerítése (workshop-szinten, a panellel/bannerrel egyezően)
  const usage = await getWorkshopUsage(ownerId)
  if (!canExceed(sub, 'videos', usage.videos)) {
    const limit = getPlanLimits(sub.plan).videosPerMonth
    return NextResponse.json(
      { error: `Elérted a havi videó limitet (${limit}). Válts magasabb csomagra a folytatáshoz.` },
      { status: 403 },
    )
  }
  if (!canExceed(sub, 'storage', usage.storageGB)) {
    const limit = getPlanLimits(sub.plan).storageGB
    return NextResponse.json(
      { error: `Elérted a ${limit} GB tárhely limitet. Válts magasabb csomagra a folytatáshoz.` },
      { status: 403 },
    )
  }

  try {
    const contentType = req.headers.get('content-type') || ''

    // JSON kérelmek méretlimit ellenőrzése (multipart feltöltéseknél nem alkalmazzuk)
    if (!contentType.includes('multipart/form-data')) {
      const contentLength = parseInt(req.headers.get('content-length') ?? '0', 10)
      if (contentLength > 1 * 1024 * 1024) {
        return NextResponse.json({ error: 'Kérelem túl nagy (max 1 MB JSON)' }, { status: 413 })
      }
    }

    let rendszam = '', alvazsszam = '', ugyfelNev = '', ugyfelEmail = ''
    let keszito = '', kesziteTelefon = '', megjegyzes = '', autoId = ''
    const savedFiles: Array<{ url: string; public_id: string; tipus: string; size?: number; uploadedById: string; uploadedByName: string }> = []
    const stamp = await creatorStamp(session.userId, session.email)

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData()

      rendszam = (formData.get('rendszam') as string || '').toUpperCase()
      alvazsszam = formData.get('alvazsszam') as string || ''
      ugyfelNev = formData.get('ugyfelNev') as string || ''
      ugyfelEmail = formData.get('ugyfelEmail') as string || ''
      keszito = formData.get('keszito') as string || ''
      kesziteTelefon = formData.get('kesziteTelefon') as string || ''
      megjegyzes = formData.get('megjegyzes') as string || ''
      autoId = formData.get('autoId') as string || ''

      const files = formData.getAll('fajlok') as File[]
      for (const file of files) {
        if (file.size === 0) continue
        if (file.size > MAX_UPLOAD_BYTES) {
          return NextResponse.json({ error: `Fájl túl nagy (max ${MAX_UPLOAD_MB} MB): ${file.name}` }, { status: 413 })
        }
        const ext = (file.name.split('.').pop() ?? '').toLowerCase()
        if (!ALLOWED_EXTENSIONS.has(ext)) {
          return NextResponse.json({ error: `Nem engedélyezett fájltípus: ${file.name}` }, { status: 400 })
        }
        const key = `uploads/${session.userId}/${randomUUID()}.${ext}`
        const buffer = Buffer.from(await file.arrayBuffer())
        await r2.send(new PutObjectCommand({
          Bucket: R2_BUCKET,
          Key: key,
          Body: buffer,
          ContentType: file.type || 'application/octet-stream',
        }))
        savedFiles.push({ url: `${R2_PUBLIC_URL}/${key}`, public_id: key, tipus: extToTipus(ext), size: file.size, uploadedById: stamp.createdById, uploadedByName: stamp.createdByName })
      }
    } else {
      const body = await req.json()
      rendszam = (body.rendszam || '').toUpperCase()
      alvazsszam = body.alvazsszam || ''
      ugyfelNev = body.ugyfelNev || ''
      ugyfelEmail = body.ugyfelEmail || ''
      keszito = body.keszito || ''
      kesziteTelefon = body.kesziteTelefon || ''
      megjegyzes = body.megjegyzes || ''
      autoId = body.autoId || ''
      // JSON-ágon a fajlok kliens-controlled — minden public_id-t a saját userId-prefix
      // ellen validálunk, és a méretet R2-ből kérjük le (kliens által hazudható).
      if (Array.isArray(body.fajlok)) {
        if (body.fajlok.length > 50) {
          return NextResponse.json({ error: 'Túl sok fájl (max 50)' }, { status: 400 })
        }
        for (const raw of body.fajlok as IncomingFajl[]) {
          if (!isOwnUploadKey(raw.public_id, session.userId)) {
            return NextResponse.json({ error: 'Érvénytelen fájl-referencia.' }, { status: 400 })
          }
          const actualSize = await getR2Size(raw.public_id as string)
          if (actualSize === 0) {
            return NextResponse.json({ error: 'Fájl nem található az objektum-tárolón.' }, { status: 400 })
          }
          const ext = (raw.public_id as string).split('.').pop()?.toLowerCase() ?? ''
          savedFiles.push({
            url: raw.url || `${R2_PUBLIC_URL}/${raw.public_id}`,
            public_id: raw.public_id as string,
            tipus: raw.tipus === 'video' || raw.tipus === 'kep' ? raw.tipus : extToTipus(ext),
            size: actualSize,
            uploadedById: stamp.createdById,
            uploadedByName: stamp.createdByName,
          })
        }
      }
    }

    if (!rendszam) {
      return NextResponse.json({ error: 'Rendszám kötelező' }, { status: 400 })
    }

    // Cross-tenant scope: csak a saját workshop autójához rendelhető hozzá a felvétel.
    if (autoId) {
      const owns = await prisma.auto.findFirst({
        where: { id: autoId, userId: ownerId },
        select: { id: true },
      })
      if (!owns) {
        return NextResponse.json({ error: 'Az autó nem található vagy nem a saját workshop-é.' }, { status: 400 })
      }
    }

    const meretMb = Math.round(savedFiles.reduce((s, f) => s + (Number(f.size) || 0), 0) / 1048576)
    const normRendszam = rendszam.trim().toUpperCase()

    // Ha az elmúlt 8 órán belül már van 'uj' státuszú felvétel ugyanerre a rendszámra,
    // ne hozzon létre új rekordot — appendálja a fájlokat a meglévőhöz (a mobil
    // feltöltéssel egyező összevonás, hogy ugyanazon autó feltöltései egy felvételbe kerüljenek).
    const mergeWindow = new Date(Date.now() - 8 * 60 * 60 * 1000)
    const existing = await prisma.felvetel.findFirst({
      where: { userId: ownerId, rendszam: normRendszam, statusz: 'uj', createdAt: { gte: mergeWindow } },
      orderBy: { createdAt: 'desc' },
    })

    if (existing) {
      let existingFajlok: IncomingFajl[] = []
      try { existingFajlok = JSON.parse(existing.fajlok || '[]') } catch { /* */ }
      const mergedFajlok = [...existingFajlok, ...savedFiles]

      const updated = await prisma.felvetel.update({
        where: { id: existing.id },
        data: {
          fajlok: mergedFajlok.length > 0 ? JSON.stringify(mergedFajlok) : existing.fajlok,
          meretMb: existing.meretMb + meretMb,
          alvazsszam: existing.alvazsszam ?? (alvazsszam || null),
          ugyfelNev: existing.ugyfelNev ?? (ugyfelNev || null),
          ugyfelEmail: existing.ugyfelEmail ?? (ugyfelEmail || null),
          keszito: existing.keszito ?? (keszito || null),
          kesziteTelefon: existing.kesziteTelefon ?? (kesziteTelefon || null),
          megjegyzes: existing.megjegyzes ?? (megjegyzes || null),
          autoId: existing.autoId ?? (autoId || null),
        },
      })

      logger.info('felvetel.create.merged', {
        traceId, userId: session.userId, felvetelId: updated.id, latencyMs: getLatencyMs(startedAt),
      })

      return NextResponse.json(updated, { status: 200 })
    }

    const felvetel = await prisma.felvetel.create({
      data: {
        userId: ownerId,
        createdById: stamp.createdById,
        createdByName: stamp.createdByName,
        rendszam: normRendszam,
        alvazsszam: alvazsszam || null,
        ugyfelNev: ugyfelNev || null,
        ugyfelEmail: ugyfelEmail || null,
        keszito: keszito || null,
        kesziteTelefon: kesziteTelefon || null,
        megjegyzes: megjegyzes || null,
        fajlok: savedFiles.length > 0 ? JSON.stringify(savedFiles) : null,
        meretMb,
        autoId: autoId || null,
        statusz: 'uj',
      },
    })

    logger.info('felvetel.create.success', {
      traceId, userId: session.userId, felvetelId: felvetel.id, latencyMs: getLatencyMs(startedAt),
    })

    return NextResponse.json(felvetel, { status: 201 })
  } catch (e: unknown) {
    logger.error('felvetel.create.error', {
      traceId, error: e instanceof Error ? e.message : 'unknown', latencyMs: getLatencyMs(startedAt),
    })
    return NextResponse.json({ error: 'Szerver hiba' }, { status: 500 })
  }
}
