import { NextRequest, NextResponse } from 'next/server'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { randomUUID } from 'crypto'
import { r2, R2_BUCKET, R2_PUBLIC_URL } from '@/lib/r2'
import { getSession } from '@/lib/session'
import { getAiClient, isAiConfigured } from '@/packages/ai-core/client'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'
import type { LogoCrop } from '../route'

const MAX_SCAN_BYTES = 10 * 1024 * 1024  // 10 MB
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])

interface ScanResult {
  suggested: {
    cim: string
    adoszam: string
    szamlaszam: string
    web: string
    labljegyzet: string
    printFields: {
      evjarat: boolean
      km_ora: boolean
      alvaz: boolean
      uzemanyag: boolean
      szin: boolean
    }
  }
  logoDetected: boolean
  logoCrop: LogoCrop | null
  scanUrl: string
}

const SCAN_SYSTEM = `Te egy magyar autószerviz munkalap-elemző vagy.
A kép egy papíralapú szerviz munkalap szkennelt vagy lefotózott változata.
Feladatod: kinyerni a struktúrát és a mezőket, majd pontosan JSON-t visszaadni.`

const SCAN_PROMPT = `Elemezd ezt a szerviz munkalapot és add vissza KIZÁRÓLAG az alábbi JSON struktúrát, semmi mást:

{
  "cim": "a szerviz-cím ha látható, egyébként üres string",
  "adoszam": "adószám ha látható (pl. 12345678-1-23), egyébként üres string",
  "szamlaszam": "bankszámlaszám ha látható, egyébként üres string",
  "web": "weboldal URL ha látható, egyébként üres string",
  "labljegyzet": "lábjegyzet / jótállási szöveg / megjegyzés a lap alján ha van, egyébként üres string",
  "printFields": {
    "evjarat": true ha van évjárat mező a gépjármű adatoknál, egyébként false,
    "km_ora": true ha van km/kilométer-óra mező, egyébként false,
    "alvaz": true ha van alvázszám mező, egyébként false,
    "uzemanyag": true ha van üzemanyag-típus mező, egyébként false,
    "szin": true ha van szín mező, egyébként false
  },
  "hasLogo": true ha van cég logó/emblema/kép a fejlécben, false ha csak szöveges fejléc,
  "logoCropPercent": ha hasLogo=true, akkor {"x": bal oldaltól %-ban, "y": tetejétől %-ban, "w": szélesség %-ban, "h": magasság %-ban}, különben null
}

FONTOS:
- logoCropPercent koordinátái a TELJES kép méretéhez viszonyított százalékok (0-100)
- Csak valódi logót/képet jelölj — szöveges fejléc NEM logó
- Csak érvényes JSON-t adj vissza, semmi magyarázatot, semmi markdown blokkot`

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  if (session.role !== 'OWNER') return NextResponse.json({ error: 'Csak a tulajdonos végezheti el' }, { status: 403 })

  // Minden hívás valós AI-költség (Claude API) — dedikált per-user limit a
  // middleware globális IP-limitje mellé (költség-abúzus ellen). Közös kulcs a
  // munkalap-templates scan-nel: együtt max 15/óra AI-beolvasás felhasználónként.
  const limit = rateLimit(`ai-scan:user:${session.userId}`, 15, 60 * 60_000)
  if (!limit.ok) {
    void audit({
      userId: session.userId, actorEmail: session.email, action: 'RATE_LIMIT_BREACH', entity: 'User',
      details: { endpoint: '/api/workshop-config/scan', scope: 'ai-cost' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Túl sok beolvasási kísérlet. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    )
  }

  if (!isAiConfigured()) {
    return NextResponse.json({ error: 'Az AI funkció nincs beállítva (ANTHROPIC_API_KEY hiányzik)' }, { status: 503 })
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Érvénytelen multipart adat' }, { status: 400 })
  }

  const file = formData.get('image')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Hiányzó "image" mező a feltöltésből' }, { status: 400 })
  }

  const contentType = file.type || 'image/jpeg'
  if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
    return NextResponse.json({ error: 'Csak képfájl fogadható el (JPEG, PNG, WEBP, HEIC)' }, { status: 400 })
  }
  if (file.size > MAX_SCAN_BYTES) {
    return NextResponse.json({ error: 'A kép túl nagy (max 10 MB)' }, { status: 413 })
  }

  // Kép buffer-be olvasása
  const buffer = Buffer.from(await file.arrayBuffer())

  // R2-re feltöltés — configs/logos/{userId}/{uuid}.{ext}
  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'
  const key = `configs/logos/${session.userId}/${randomUUID()}.${ext}`

  await r2.send(new PutObjectCommand({
    Bucket: R2_BUCKET,
    Key: key,
    Body: buffer,
    ContentType: contentType,
  }))

  const scanUrl = `${R2_PUBLIC_URL}/${key}`

  // Claude Vision hívás
  const imageBase64 = buffer.toString('base64')
  const mediaType = contentType as 'image/jpeg' | 'image/png' | 'image/webp'

  const aiClient = getAiClient()
  const response = await aiClient.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    system: SCAN_SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: mediaType,
              data: imageBase64,
            },
          },
          {
            type: 'text',
            text: SCAN_PROMPT,
          },
        ],
      },
    ],
  })

  const rawText = response.content
    .filter(b => b.type === 'text')
    .map(b => (b as { type: 'text'; text: string }).text)
    .join('')
    .trim()
    // JSON blokk kivágása ha mégis volt markdown
    .replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')

  let parsed: {
    cim?: string
    adoszam?: string
    szamlaszam?: string
    web?: string
    labljegyzet?: string
    printFields?: Record<string, boolean>
    hasLogo?: boolean
    logoCropPercent?: { x: number; y: number; w: number; h: number } | null
  }

  try {
    parsed = JSON.parse(rawText)
  } catch {
    return NextResponse.json({ error: 'Az AI nem tudta elemezni a képet. Próbáljon élesebb, egyenesebb fotót feltölteni.' }, { status: 422 })
  }

  const result: ScanResult = {
    suggested: {
      cim: String(parsed.cim ?? ''),
      adoszam: String(parsed.adoszam ?? ''),
      szamlaszam: String(parsed.szamlaszam ?? ''),
      web: String(parsed.web ?? ''),
      labljegyzet: String(parsed.labljegyzet ?? ''),
      printFields: {
        evjarat: Boolean(parsed.printFields?.evjarat ?? true),
        km_ora: Boolean(parsed.printFields?.km_ora ?? true),
        alvaz: Boolean(parsed.printFields?.alvaz ?? true),
        uzemanyag: Boolean(parsed.printFields?.uzemanyag ?? false),
        szin: Boolean(parsed.printFields?.szin ?? false),
      },
    },
    logoDetected: Boolean(parsed.hasLogo),
    logoCrop: parsed.hasLogo && parsed.logoCropPercent
      ? {
          x: Math.max(0, Math.min(100, Number(parsed.logoCropPercent.x) || 0)),
          y: Math.max(0, Math.min(100, Number(parsed.logoCropPercent.y) || 0)),
          w: Math.max(1, Math.min(100, Number(parsed.logoCropPercent.w) || 20)),
          h: Math.max(1, Math.min(100, Number(parsed.logoCropPercent.h) || 20)),
        }
      : null,
    scanUrl,
  }

  return NextResponse.json(result)
}
