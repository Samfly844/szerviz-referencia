import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { getAiClient, isAiConfigured } from '@/packages/ai-core/client'
import { parseLayout } from '@/lib/munkalap/schema'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

const MAX_BYTES = 10 * 1024 * 1024 // 10 MB
const ALLOWED_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
const PDF_TYPE = 'application/pdf'

const SCAN_SYSTEM = `Te egy magyar autószerviz munkalap-elemző vagy.
A bemenet egy papíralapú szerviz munkalap fotója vagy PDF-je.
Feladatod KIZÁRÓLAG a STRUKTÚRA kinyerése: mely szekciók szerepelnek, milyen sorrendben,
milyen mezők/oszlopok vannak, és milyen a stílus. Konkrét értékeket NEM adsz vissza.`

// A prompt CSAK struktúrát kér; a layout-séma eleve nem tartalmaz érték-/PII-mezőt,
// így az adat-szivárgás strukturálisan kizárt (nem statisztikailag valószínűtlen).
const SCAN_PROMPT = `Elemezd a munkalap ELRENDEZÉSÉT és add vissza KIZÁRÓLAG az alábbi JSON-t, semmi mást.

TILOS bármilyen konkrét érték: ügyfélnév, rendszám, telefonszám, e-mail, cím, adószám,
ár, összeg, dátum, kézírás, pecsét. CSAK a sablon szerkezetét írd le (mely mezők LÉTEZNEK).

{
  "version": 1,
  "style": {
    "surusege": "laza" | "normal" | "tomor"  (mennyire sűrű az elrendezés)
  },
  "header": {
    "cegnevPozicio": "bal" | "kozep",
    "mutatCim": true ha van cím a fejlécben,
    "mutatAdoszam": true ha van adószám mező,
    "mutatSzamlaszam": true ha van bankszámlaszám,
    "mutatWeb": true ha van weboldal
  },
  "sections": [
    // CSAK a ténylegesen jelenlévő szekciók, a lapon látható SORRENDBEN. Lehetséges elemek:
    { "id": "jarmu", "enabled": true, "mezok": [ a jelenlévők ezek közül: "rendszam","marka_tipus","evjarat","km_ora","alvaz","uzemanyag","szin" ] },
    { "id": "munkak", "enabled": true, "oszlopok": [ a jelenlévők ezek közül: "idx","megnevezes","mennyiseg","egysegar","afa","osszeg" ] },
    { "id": "checklist", "enabled": true },
    { "id": "osszesites", "enabled": true, "mutatAfa": true ha van ÁFA-bontás },
    { "id": "alairas", "enabled": true }
  ]
}

Csak érvényes JSON-t adj vissza, magyarázat és markdown nélkül.`

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  if (session.role !== 'OWNER') return NextResponse.json({ error: 'Csak a tulajdonos végezheti el' }, { status: 403 })

  // Minden hívás valós AI-költség (Claude API) — dedikált per-user limit a
  // middleware globális IP-limitje mellé (költség-abúzus ellen).
  const limit = rateLimit(`ai-scan:user:${session.userId}`, 15, 60 * 60_000)
  if (!limit.ok) {
    void audit({
      userId: session.userId, actorEmail: session.email, action: 'RATE_LIMIT_BREACH', entity: 'User',
      details: { endpoint: '/api/munkalap-templates/scan', scope: 'ai-cost' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Túl sok beolvasási kísérlet. Próbáld újra később.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    )
  }

  const sub = await getSubscription(session.userId)
  if (!isFeatureEnabled(sub, 'munkalap_templates')) {
    return NextResponse.json({ error: 'A sablon-beolvasás PRO és Enterprise csomaggal érhető el.' }, { status: 403 })
  }
  if (!isAiConfigured()) {
    return NextResponse.json({ error: 'Az AI funkció nincs beállítva (ANTHROPIC_API_KEY hiányzik)' }, { status: 503 })
  }

  let formData: FormData
  try { formData = await req.formData() } catch { return NextResponse.json({ error: 'Érvénytelen multipart adat' }, { status: 400 }) }

  const file = formData.get('file')
  if (!(file instanceof File)) return NextResponse.json({ error: 'Hiányzó "file" mező' }, { status: 400 })

  const contentType = file.type || 'image/jpeg'
  const isPdf = contentType === PDF_TYPE
  if (!isPdf && !ALLOWED_IMAGE.has(contentType)) {
    return NextResponse.json({ error: 'Kép (JPEG/PNG/WEBP/HEIC) vagy PDF fogadható el' }, { status: 400 })
  }
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'A fájl túl nagy (max 10 MB)' }, { status: 413 })

  const base64 = Buffer.from(await file.arrayBuffer()).toString('base64')
  const sourceBlock = isPdf
    ? { type: 'document' as const, source: { type: 'base64' as const, media_type: 'application/pdf' as const, data: base64 } }
    : { type: 'image' as const, source: { type: 'base64' as const, media_type: contentType as 'image/jpeg' | 'image/png' | 'image/webp', data: base64 } }

  let rawText: string
  try {
    const response = await getAiClient().messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      system: SCAN_SYSTEM,
      messages: [{ role: 'user', content: [sourceBlock, { type: 'text', text: SCAN_PROMPT }] }],
    })
    rawText = response.content
      .filter(b => b.type === 'text')
      .map(b => (b as { type: 'text'; text: string }).text)
      .join('')
      .trim()
      .replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
  } catch {
    return NextResponse.json({ error: 'Az AI-elemzés nem sikerült. Próbáld újra, vagy tölts fel élesebb fotót.' }, { status: 502 })
  }

  // parseLayout: érvénytelen/hiányos JSON → klasszikus fallback; accentSzin hex-validált (XSS-biztos);
  // a séma csak struktúrát tárol → semmilyen kinyert PII/érték nem maradhat a layoutban.
  const layout = parseLayout(rawText)
  return NextResponse.json({ layout })
}
