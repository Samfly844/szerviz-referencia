import { NextResponse } from 'next/server'
import { requireAdminApi } from '@/lib/requireAdmin'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { logger } from '@/lib/observability/logger'
import { auditCodeChanges } from '@/packages/ai-core/agents/securityAgent'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

// In-app biztonsági audit végpont (admin-only). Kód-módosítást OWASP-checklist szerint vizsgál.
// A drága AI-hívás miatt szigorú rate limit (admin-onként 5 / 24h).
export async function POST(req: Request) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const rl = rateLimit(`security-audit:${guard.userId}`, 5, 24 * 60 * 60_000)
  if (!rl.ok) {
    void audit({
      userId: guard.userId, actorEmail: guard.email, action: 'RATE_LIMIT_BREACH', entity: 'User',
      details: { endpoint: '/api/automation/security', scope: 'ai-cost' },
      ip: getClientIp(req as unknown as { headers: Headers }), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Napi audit-limit elérve. Próbáld újra később.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    )
  }

  const body = await req.json().catch(() => ({}))
  const code = typeof body.code === 'string' ? body.code : ''
  if (!code.trim()) return NextResponse.json({ error: 'Hiányzó kód (code)' }, { status: 400 })
  if (code.length > 100_000) {
    return NextResponse.json({ error: 'Túl nagy bemenet (max 100 000 karakter)' }, { status: 400 })
  }

  const files = Array.isArray(body.files) ? body.files.filter((f: unknown) => typeof f === 'string').slice(0, 50) : undefined
  const context = typeof body.context === 'string' ? body.context.slice(0, 2000) : undefined

  try {
    const report = await auditCodeChanges({ code, files, context })

    // Audit trail (syslog): ki, mit, milyen kockázattal — a riport tartalma NEM kerül logba (lehet érzékeny).
    logger.info('security_audit.run', {
      adminId: guard.userId,
      adminEmail: guard.email,
      ip: getClientIp(req as unknown as { headers: Headers }),
      files: files?.length ?? 0,
      configured: report.configured,
      riskLevel: report.riskLevel,
      findingsCount: report.findings.length,
    })

    return NextResponse.json(report)
  } catch (err) {
    logger.error('security_audit.failed', { adminId: guard.userId, error: String(err) })
    return NextResponse.json({ error: 'A biztonsági audit technikai hiba miatt nem futott le.' }, { status: 500 })
  }
}
