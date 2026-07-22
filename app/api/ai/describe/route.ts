// AI MUNKALEÍRÁS FUNKCIÓ — IDEIGLENESEN KIKAPCSOLVA
// Aktiváláshoz:
//   1. console.anthropic.com → API Keys → új kulcs létrehozása
//   2. .env: ANTHROPIC_API_KEY=sk-ant-...
//   3. Fly.io: fly secrets set ANTHROPIC_API_KEY=sk-ant-...
//   4. Töröld a comment blokkot és állítsd vissza az eredeti kódot

import { NextResponse } from 'next/server'

export async function POST() {
  return NextResponse.json(
    { error: 'Az AI funkció jelenleg nincs aktiválva.' },
    { status: 503 }
  )
}

/*
import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { getSession } from '@/lib/session'
import { z } from 'zod'

const DescribeSchema = z.object({
  imageUrls: z.array(z.string().url()).min(1).max(8),
  rendszam: z.string().optional(),
  context: z.string().optional(),
})

let client: Anthropic | null = null
function getClient() {
  if (!client) {
    const key = process.env.ANTHROPIC_API_KEY
    if (!key) throw new Error('ANTHROPIC_API_KEY nincs beállítva')
    client = new Anthropic({ apiKey: key })
  }
  return client
}

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'Az AI funkció nincs konfigurálva (ANTHROPIC_API_KEY hiányzik).' }, { status: 503 })
  }

  const body = await req.json()
  const parsed = DescribeSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Érvénytelen adatok' }, { status: 400 })
  }

  const { imageUrls, rendszam, context } = parsed.data

  const imageContent: Anthropic.ImageBlockParam[] = imageUrls.map(url => ({
    type: 'image',
    source: { type: 'url', url },
  }))

  const prompt = [
    'Te egy tapasztalt autószerelő vagy.',
    rendszam ? `Az autó rendszáma: ${rendszam}.` : '',
    context ? `Kontextus: ${context}` : '',
    '',
    'Nézd meg a mellékelt képeket és adj egy tömör, szakszerű magyar leírást a látható sérülésekről, problémákról vagy állapotról.',
    'A leírás legyen:',
    '- 2-4 mondatos, tömör',
    '- Szakmai terminológiát használjon (pl. „lökhárító", „karosszéria", „fényezés")',
    '- Konkrét helyszíneket és mértékeket adjon meg ha látható',
    '- Ne tartalmazzon árat vagy ajánlatot',
    '- Csak a képeken látható dolgokat írja le',
  ].filter(Boolean).join('\n')

  try {
    const response = await getClient().messages.create({
      model: 'claude-opus-4-7',
      max_tokens: 400,
      messages: [
        {
          role: 'user',
          content: [
            ...imageContent,
            { type: 'text', text: prompt },
          ],
        },
      ],
    })

    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map(b => b.text)
      .join('')
      .trim()

    return NextResponse.json({ description: text })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ismeretlen hiba'
    return NextResponse.json({ error: `AI hiba: ${msg}` }, { status: 500 })
  }
}
*/
