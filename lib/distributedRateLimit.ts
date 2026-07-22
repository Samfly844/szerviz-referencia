// Elosztott rate limit (3. réteg) — Upstash Redis REST API-n, KÜLSŐ FÜGGŐSÉG NÉLKÜL (fetch).
// Edge-kompatibilis (a middleware is használhatja).
//
// Tervezési elv: FAIL-OPEN a meglévő viselkedésre. Ha az UPSTASH env nincs beállítva,
// vagy a Redis-hívás hibázik, `null`-t adunk vissza → a hívó az eddigi in-memory
// limiterre esik vissza. Így egy Redis-kimaradás nem zár ki mindenkit, és env nélkül
// a viselkedés bitre azonos a maival.
//
// Aktiváláshoz (Fly secret):
//   UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN

const REST_URL = process.env.UPSTASH_REDIS_REST_URL
const REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN

export const distributedRateLimitEnabled = !!(REST_URL && REST_TOKEN)

export interface DistResult {
  ok: boolean
  retryAfterSec: number
  /** Az INCR utáni nyers számláló — a hívó ebből tudja megállapítani, hogy ez az
   *  ablak ELSŐ túllépése volt-e (count === max + 1), pl. audit-tüzelés transition-alapú
   *  limitálásához (lásd lib/edgeSecurityAudit.ts). */
  count: number
}

/**
 * Fixed-window számláló: INCR + (első kérésnél) EXPIRE. Atomikus a Redis oldalon.
 * @returns DistResult ha a Redis döntött; `null` ha nincs konfigurálva vagy hiba történt.
 */
export async function distributedRateLimit(
  key: string,
  max: number,
  windowMs: number,
): Promise<DistResult | null> {
  if (!REST_URL || !REST_TOKEN) return null
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000))
  try {
    const res = await fetch(`${REST_URL}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${REST_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, String(windowSec), 'NX'],
      ]),
      cache: 'no-store',
    })
    if (!res.ok) return null
    const data = (await res.json()) as Array<{ result?: number; error?: string }>
    const count = Number(data?.[0]?.result ?? 0)
    if (!Number.isFinite(count) || count <= 0) return null
    if (count > max) return { ok: false, retryAfterSec: windowSec, count }
    return { ok: true, retryAfterSec: 0, count }
  } catch {
    return null // bármilyen hiba → in-memory fallback
  }
}
