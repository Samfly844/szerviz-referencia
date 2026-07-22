// Security agent: kód-módosítások (git diff / fájltartalom) OWASP-alapú biztonsági auditja.
// Az általános `security-reviewer` Claude Code subagent termék-oldali megfelelője:
// ugyanaz a checklist és priorizálás, de in-app, a Claude API-n keresztül.
// Env-gated: ANTHROPIC_API_KEY nélkül configured=false (nem omlik össze).

import { complete, isAiConfigured, AI_MODEL } from '@/packages/ai-core/client'

export type Severity = 'critical' | 'high' | 'medium' | 'low'

export interface SecurityFinding {
  severity: Severity
  title: string
  location: string | null // fájl:sor, ha azonosítható
  problem: string
  recommendation: string
}

export interface SecurityReport {
  configured: boolean // false → az AI nincs beállítva, az audit nem futott
  summary: string
  findings: SecurityFinding[]
  riskLevel: Severity | 'none'
}

export interface SecurityAuditInput {
  /** Git diff vagy nyers kódrészlet a vizsgálathoz. */
  code: string
  /** Érintett fájlnevek (kontextushoz). */
  files?: string[]
  /** Extra kontextus (pl. "új public endpoint", "fizetési flow"). */
  context?: string
}

const SYSTEM = [
  'Te egy web/SaaS kódbázis biztonsági auditora vagy, OWASP-alapú checklist szerint, multi-tenant SaaS fókusszal.',
  'Kizárólag feltárás és jelentés — NEM írsz kódot. Magyarul, tömören, technikailag pontosan jelentesz.',
  'Bizonyíték-alapú: minden megállapításhoz fájl:sor hivatkozás (ha azonosítható) + rövid indok.',
  'Ne gyárts hamis pozitívokat: egy valós kritikus rés többet ér tíz kozmetikai észrevételnél.',
  'Élő, működő app — ne javasolj nagy architekturális átírást valódi, kihasználható sebezhetőség nélkül.',
].join(' ')

const CHECKLIST = [
  'Input validation: minden user input validált; nincs raw input DB-be; fájlfeltöltés limit + MIME-check; parameterized query (nincs string-concat SQL).',
  'Authentication: jelszó-hash bcrypt/argon2; nincs plain token tárolás; session-lejárat; brute-force védelem (login rate limit); token httpOnly cookie-ban.',
  'Authorization: RBAC; resource-level check (nem csak endpoint); tenant/owner isolation MINDEN lekérésben (IDOR: id-alapú lekérés/írás owner-scope nélkül).',
  'API: rate limiting (drága/érzékeny endpointon — auth, AI, email, fizetés); CORS explicit whitelist (nem *); nincs érzékeny adat error-response-ban.',
  'Business logic: nincs client-trust (ár/jogosultság kizárólag szerver-oldali); webhook/IPN aláírás-ellenőrzés (HMAC, timingSafeEqual) + idempotencia.',
  'Secrets/logging: nincs hardcode-olt titok; PII nincs logolva; nincs dangerouslySetInnerHTML/eval; Math.random() nem biztonsági tokenhez.',
].map((c, i) => `${i + 1}. ${c}`).join('\n')

/**
 * Kód-módosítás biztonsági auditja. Ha az AI nincs konfigurálva → configured=false.
 * A modell strukturált JSON-t ad vissza, amit szigorúan parse-olunk.
 */
export async function auditCodeChanges(input: SecurityAuditInput): Promise<SecurityReport> {
  const code = input.code?.trim()
  if (!code) {
    return { configured: true, summary: 'Nincs vizsgálandó kód.', findings: [], riskLevel: 'none' }
  }

  if (!isAiConfigured()) {
    return {
      configured: false,
      summary: 'Az AI nincs beállítva (ANTHROPIC_API_KEY hiányzik) — a biztonsági audit nem futott.',
      findings: [],
      riskLevel: 'none',
    }
  }

  const prompt = [
    'OWASP-alapú checklist:',
    CHECKLIST,
    '',
    input.files?.length ? `Érintett fájlok: ${input.files.join(', ')}` : '',
    input.context ? `Kontextus: ${input.context}` : '',
    '',
    'Vizsgálandó kód / diff:',
    '```',
    code.slice(0, 24000), // token-védelem
    '```',
    '',
    'Add vissza KIZÁRÓLAG egy JSON objektumot (nincs markdown, nincs magyarázat előtte/utána):',
    '{',
    '  "summary": "1-3 mondat magyarul az általános állapotról és a legsúlyosabb találatról",',
    '  "riskLevel": "critical|high|medium|low|none",',
    '  "findings": [',
    '    {',
    '      "severity": "critical|high|medium|low",',
    '      "title": "rövid cím",',
    '      "location": "fájl:sor vagy null",',
    '      "problem": "mi és miért kihasználható",',
    '      "recommendation": "konkrét, minimális fix"',
    '    }',
    '  ]',
    '}',
    'Ha nincs valós találat, a findings üres tömb és riskLevel "none".',
  ].filter(Boolean).join('\n')

  // 4096 token: egy részletes, több-találatos JSON riport is elfér (a 2000 levágta a választ).
  const raw = await complete({ system: SYSTEM, prompt, model: AI_MODEL.smart, maxTokens: 4096 })
  return parseReport(raw)
}

const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low']

/** A modell JSON-válaszának szigorú, hibatűrő feldolgozása. */
function parseReport(raw: string): SecurityReport {
  const json = extractJson(raw)
  if (!json) {
    return {
      configured: true,
      summary: 'A biztonsági audit lefutott, de a válasz nem volt feldolgozható.',
      findings: [],
      riskLevel: 'none',
    }
  }

  const findings: SecurityFinding[] = Array.isArray(json.findings)
    ? json.findings
        .filter((f: unknown): f is Record<string, unknown> => !!f && typeof f === 'object')
        .map((f: Record<string, unknown>) => ({
          severity: SEVERITIES.includes(f.severity as Severity) ? (f.severity as Severity) : 'low',
          title: String(f.title ?? 'Névtelen találat'),
          location: f.location != null ? String(f.location) : null,
          problem: String(f.problem ?? ''),
          recommendation: String(f.recommendation ?? ''),
        }))
    : []

  const riskLevel: SecurityReport['riskLevel'] =
    json.riskLevel === 'none' || SEVERITIES.includes(json.riskLevel as Severity)
      ? (json.riskLevel as SecurityReport['riskLevel'])
      : highestSeverity(findings)

  return {
    configured: true,
    summary: String(json.summary ?? 'Biztonsági audit kész.'),
    findings,
    riskLevel,
  }
}

function highestSeverity(findings: SecurityFinding[]): SecurityReport['riskLevel'] {
  for (const s of SEVERITIES) {
    if (findings.some(f => f.severity === s)) return s
  }
  return 'none'
}

/** Kihámozza az első JSON objektumot a szövegből (markdown-fence vagy nyers). */
function extractJson(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    return JSON.parse(raw.slice(start, end + 1))
  } catch {
    return null
  }
}
