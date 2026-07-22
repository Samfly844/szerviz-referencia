// Alkatrész-kereső + beszállítói API adapter (F4)
//
// Kétszintű: 1) Saját DB (keszlet, ár) 2) Külső API (env-gated)
// Env: ALKATRESZ_PROVIDER=generic|none, ALKATRESZ_API_KEY, ALKATRESZ_API_URL

import prisma from './prisma'

export interface AlkatreszLookupResult {
  cikkszam?: string | null
  nev: string
  keszlet?: number | null
  egysegarBrutto?: number | null
  egyseg?: string | null
  forras: 'sajat_db' | 'kulso' | 'nincs'
  // Ha saját DB-ből jött
  alkatreszId?: string
}

export function isExternalAlkatreszConfigured(): boolean {
  const prov = (process.env.ALKATRESZ_PROVIDER || 'none').toLowerCase()
  return prov !== 'none' && !!process.env.ALKATRESZ_API_KEY
}

async function lookupOwnDb(userId: string, q: string): Promise<AlkatreszLookupResult[]> {
  const ownerId = userId
  const results = await prisma.alkatresz.findMany({
    where: {
      userId: ownerId,
      OR: [
        { nev: { contains: q, mode: 'insensitive' } },
        { cikkszam: { contains: q, mode: 'insensitive' } },
      ],
    },
    take: 20,
    orderBy: { nev: 'asc' },
  })
  return results.map((a) => ({
    cikkszam: a.cikkszam,
    nev: a.nev,
    keszlet: a.keszlet,
    egysegarBrutto: Number(a.egysegarar),
    egyseg: a.egyseg,
    forras: 'sajat_db' as const,
    alkatreszId: a.id,
  }))
}

async function fetchFromProvider(q: string): Promise<AlkatreszLookupResult[]> {
  if (!isExternalAlkatreszConfigured()) return []

  const apiKey = process.env.ALKATRESZ_API_KEY as string
  const baseUrl = process.env.ALKATRESZ_API_URL
  if (!baseUrl) return []

  try {
    const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}q=${encodeURIComponent(q)}`
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return []
    const data = (await res.json()) as unknown
    const arr = Array.isArray(data) ? data : (data as Record<string, unknown>).data
    if (!Array.isArray(arr)) return []
    return arr.slice(0, 20).map((item: Record<string, unknown>) => ({
      cikkszam: (item.sku ?? item.cikkszam ?? null) as string | null,
      nev: ((item.name ?? item.nev ?? '') as string),
      keszlet: typeof item.stock === 'number' ? item.stock : null,
      egysegarBrutto: typeof item.price === 'number' ? item.price : null,
      egyseg: (item.unit ?? 'db') as string,
      forras: 'kulso' as const,
    }))
  } catch {
    return []
  }
}

export async function lookupAlkatresz(
  userId: string,
  q: string,
): Promise<AlkatreszLookupResult[]> {
  const [own, external] = await Promise.all([
    lookupOwnDb(userId, q),
    fetchFromProvider(q),
  ])
  return [...own, ...external.filter((e) => !own.some((o) => o.cikkszam && o.cikkszam === e.cikkszam))]
}
