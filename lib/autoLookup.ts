// Rendszám-alapú autóadat-lekérés (F1).
//
// Kétszintű stratégia:
//   1) Saját DB — ha a műhely már rögzítette ezt a rendszámot, azonnal visszaadjuk
//      (nincs külső hívás, nincs költség, működik credentials nélkül is).
//   2) Külső adatforrás (adapter, env-gated) — pl. hivatalos jármű-nyilvántartás
//      vagy kereskedelmi VIN/rendszám API. Csak akkor aktív, ha be van állítva
//      az AUTO_LOOKUP_PROVIDER + a hozzá tartozó kulcs.
//
// A külső szolgáltató pontos szerződése országfüggő; itt egy tiszta adapter-réteget
// adunk, amelybe a valós provider HTTP-hívása később bedrótozható (lásd fetchFromProvider).

import prisma from './prisma'

export interface AutoLookupResult {
  rendszam: string
  marka?: string | null
  tipus?: string | null
  evjarat?: number | null
  alvazsszam?: string | null
  motorkod?: string | null
  // Honnan jött az adat — a UI ezt jelezheti ("korábbi rögzítés" vs "lekérdezés")
  forras: 'sajat_db' | 'kulso' | 'nincs'
  // Ha saját DB-ből jött, az ügyféladatokat is felkínáljuk
  ugyfelNev?: string | null
  ugyfelEmail?: string | null
  ugyfelTelefon?: string | null
}

// Rendszám normalizálás: nagybetű, csak betű/szám (a kötőjelet/szóközt elhagyjuk az egyezéshez)
export function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

// Megjeleníthető formátum visszaadásához megtartjuk az eredetit is.
function platesMatch(a: string, b: string): boolean {
  return normalizePlate(a) === normalizePlate(b)
}

async function lookupOwnDb(userId: string, rendszam: string): Promise<AutoLookupResult | null> {
  // A műhely saját autói közül keresünk (tenant-izolált). Több találatnál a legutóbbi.
  const norm = normalizePlate(rendszam)
  const candidates = await prisma.auto.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    take: 50,
    select: {
      rendszam: true, marka: true, tipus: true, evjarat: true,
      alvazsszam: true, motorkod: true, ugyfelNev: true, ugyfelEmail: true, ugyfelTelefon: true,
    },
  })
  const hit = candidates.find((c) => normalizePlate(c.rendszam) === norm)
  if (!hit) return null
  return {
    rendszam: hit.rendszam,
    marka: hit.marka,
    tipus: hit.tipus,
    evjarat: hit.evjarat,
    alvazsszam: hit.alvazsszam,
    motorkod: hit.motorkod,
    ugyfelNev: hit.ugyfelNev,
    ugyfelEmail: hit.ugyfelEmail,
    ugyfelTelefon: hit.ugyfelTelefon,
    forras: 'sajat_db',
  }
}

export function isExternalLookupConfigured(): boolean {
  const provider = (process.env.AUTO_LOOKUP_PROVIDER || 'none').toLowerCase()
  if (provider === 'none' || provider === '') return false
  return !!process.env.AUTO_LOOKUP_API_KEY
}

// Külső provider hívása — env-gated. A konkrét végpont/parsing a választott
// szolgáltatótól függ; a váz készen áll, csak a valós HTTP-hívás hiányzik.
async function fetchFromProvider(rendszam: string): Promise<AutoLookupResult | null> {
  if (!isExternalLookupConfigured()) return null

  const provider = (process.env.AUTO_LOOKUP_PROVIDER || '').toLowerCase()
  const apiKey = process.env.AUTO_LOOKUP_API_KEY as string
  const baseUrl = process.env.AUTO_LOOKUP_BASE_URL

  try {
    switch (provider) {
      // Generikus REST-adapter: GET {baseUrl}?plate=XXX, Bearer auth.
      // A mező-mapping a legtöbb rendszám-API-ra ráhúzható; éles bekötéskor finomítható.
      case 'generic': {
        if (!baseUrl) return null
        const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}plate=${encodeURIComponent(normalizePlate(rendszam))}`
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
          // 5s után ne lógjon a felvétel-űrlap
          signal: AbortSignal.timeout(5000),
        })
        if (!res.ok) return null
        const d = (await res.json()) as Record<string, unknown>
        return {
          rendszam,
          marka: (d.make ?? d.marka ?? null) as string | null,
          tipus: (d.model ?? d.tipus ?? null) as string | null,
          evjarat: toYear(d.year ?? d.evjarat),
          alvazsszam: (d.vin ?? d.alvazsszam ?? null) as string | null,
          motorkod: (d.engineCode ?? d.motorkod ?? null) as string | null,
          forras: 'kulso',
        }
      }
      default:
        return null
    }
  } catch {
    // Hálózati hiba / timeout esetén némán visszaesünk (a saját DB már lefutott)
    return null
  }
}

function toYear(v: unknown): number | null {
  const n = typeof v === 'string' ? parseInt(v, 10) : typeof v === 'number' ? v : NaN
  return Number.isInteger(n) && n >= 1900 && n <= 2100 ? n : null
}

// Fő belépési pont: előbb saját DB, ha nincs és van külső provider, az is.
export async function lookupAuto(userId: string, rendszam: string): Promise<AutoLookupResult> {
  const own = await lookupOwnDb(userId, rendszam)
  if (own) return own

  const external = await fetchFromProvider(rendszam)
  if (external) return external

  return { rendszam, forras: 'nincs' }
}

export { platesMatch }
