// Edge-kompatibilis segédek a middleware (Edge runtime, nincs Prisma) biztonsági
// audit-vakfoltjaihoz — JWT_VIOLATION (a /dashboard és /admin első JWT-ellenőrzése)
// és RATE_LIMIT_BREACH (a globális, route-szintű limiterek ELÉ ékelődő blokkoló ág).
// Lásd .superpowers/risk_reduction/ws2-coverage-audit.md JWT-2 + RLB-C1 (2026-07-12
// kiegészítés) — mindkettő architekturálisan ugyanaz a minta: "a legszélesebb hatókörű
// ellenőrzés éppen az, amelyik nem tud auditálni", ezért EGYSÉGES megoldás.
//
// Megoldás: fire-and-forget relay-hívás egy Node-runtime route-ra
// (app/api/internal/security-audit/route.ts), ami Prisma-hozzáféréssel auditál.
// `event.waitUntil()`-lel indítva — NEM blokkolja a válasz-időt.
//
// Kritikus tervezési döntés (Omega, roast-jegyzőkönyv): NEM minden blokkolt kérésre
// tüzelünk. Egy valós brute-force/DDoS pillanatában ez saját magát verné szét
// (minden 429 mögött egy Node+Prisma round-trip, a Neon connection_limit=5 mellett).
// Csak a rate-limit ablak ELSŐ túllépésekor ("betörés pillanata") auditálunk —
// utána a window végéig csend, de a jel nem vész el.

export type EdgeAuditAction = 'JWT_VIOLATION' | 'RATE_LIMIT_BREACH'

export interface EdgeAuditPayload {
  action: EdgeAuditAction
  context: string
  path: string
  ip: string | null
  userAgent: string | null
  reason?: string
  tokenPrefix?: string
  limitKey?: string
}

/**
 * Csak a rate-limit ablak ELSŐ túllépésekor ad true-t (count === limit + 1) — pure
 * függvény, mock nélkül tesztelhető. Lásd fejléc-komment: a cél a DB-írás-amplifikáció
 * elkerülése egy valós flood alatt, nem a detekció elvesztése.
 */
export function isFirstBreachInWindow(count: number, limit: number): boolean {
  return count === limit + 1
}

export function buildJwtViolationPayload(opts: {
  context: string
  path: string
  ip: string | null
  userAgent: string | null
  reason: string
  tokenPrefix: string
}): EdgeAuditPayload {
  return { action: 'JWT_VIOLATION', ...opts }
}

export function buildRateLimitBreachPayload(opts: {
  context: string
  path: string
  ip: string | null
  userAgent: string | null
  limitKey: string
}): EdgeAuditPayload {
  return { action: 'RATE_LIMIT_BREACH', ...opts }
}

/**
 * Fire-and-forget: a hívó `event.waitUntil(relayAudit(...))`-tal indítja, hogy ne
 * blokkolja a választ. FAIL-SAFE: ha az INTERNAL_AUDIT_SECRET nincs konfigurálva
 * (Fly secret még nincs beállítva), csendben kihagyjuk — ez a viselkedés bitre
 * azonos a relay bevezetése előttivel (nem hoz létre új hibaágat), csak a
 * láthatóság hiányzik, amíg a secret nincs beállítva.
 */
export async function relayAudit(origin: string, payload: EdgeAuditPayload): Promise<void> {
  const secret = process.env.INTERNAL_AUDIT_SECRET
  if (!secret) return
  try {
    await fetch(`${origin}/api/internal/security-audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-audit-secret': secret },
      body: JSON.stringify(payload),
      cache: 'no-store',
    })
  } catch {
    /* best-effort — a relay hibája (hálózat, DNS, timeout) ne akasszon meg semmilyen kérést */
  }
}
