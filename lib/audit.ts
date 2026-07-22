import prisma from './prisma'
import { logger } from './observability/logger'

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'LOGIN'
  | 'LOGOUT'
  | 'LOGIN_FAIL'
  | 'MFA_ENABLED'
  | 'MFA_DISABLED'
  | 'PASSWORD_CHANGE'
  | 'PASSWORD_RESET'
  | 'EXPORT'
  | 'INVOICE_CREATE'
  | 'INVOICE_SEND'
  | 'STATUS_CHANGE'
  | 'PERMISSION_DENY'
  | 'INVITE_SEND'
  | 'INVITE_ACCEPT'
  | 'SUBSCRIPTION_CHANGE'
  | 'SUBSCRIPTION_WITHDRAWAL'
  | 'ADMIN_LOGIN'
  | 'ADMIN_LOGIN_FAIL'
  | 'ADMIN_LOGOUT'
  | 'ADMIN_OTP_REQUESTED'
  | 'ADMIN_OTP_VERIFIED'
  | 'ADMIN_OTP_FAIL'
  | 'ADMIN_OTP_SKIPPED'
  | 'USER_DEACTIVATE'
  | 'USER_REACTIVATE'
  | 'USER_PASSWORD_RESET'
  | 'USER_EMAIL_VERIFY_MANUAL'
  | 'ADMIN_VIEW'
  // Security monitoring events
  | 'JWT_VIOLATION'
  | 'RATE_LIMIT_BREACH'
  | 'TENANT_ISOLATION_VIOLATION'
  | 'SECURITY_ALERT'
  | 'PERMISSION_CHANGE'
  // Mobil API-kulcs (nem-JWT hitelesítés) érvénytelenség — funkcionálisan a JWT_VIOLATION
  // analógja, de külön értékként (ne a JWT_VIOLATION nevet terheljük túl egy más
  // mechanizmusra — lásd .superpowers/risk_reduction/ws2-coverage-audit.md 1.3.1 kiegészítés).
  | 'API_KEY_VIOLATION'

export type AuditEntity =
  | 'Felvetel'
  | 'Auto'
  | 'Alkatresz'
  | 'Szamla'
  | 'Ajanlat'
  | 'User'
  | 'Appointment'
  | 'Subscription'
  | 'EmployeeInvite'
  | 'Lift'
  | 'WorkingHours'
  | 'SecurityEvent'

interface LogParams {
  userId?: string | null
  workshopId?: string | null
  actorEmail?: string | null
  action: AuditAction
  entity: AuditEntity
  entityId?: string | null
  details?: Record<string, unknown>
  ip?: string | null
  userAgent?: string | null
}

export async function audit(params: LogParams): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId ?? null,
        workshopId: params.workshopId ?? null,
        actorEmail: params.actorEmail ?? null,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId ?? null,
        details: params.details ? JSON.stringify(params.details).slice(0, 4000) : null,
        ip: params.ip ?? null,
        userAgent: params.userAgent ? params.userAgent.slice(0, 500) : null,
      },
    })
  } catch (err) {
    logger.warn('audit.persist_failed', {
      error: String(err),
      action: params.action,
      entity: params.entity,
    })
  }
}

export function diffFields<T extends Record<string, unknown>>(
  before: T,
  after: Partial<T>,
): Record<string, { before: unknown; after: unknown }> {
  const out: Record<string, { before: unknown; after: unknown }> = {}
  for (const key of Object.keys(after)) {
    const b = before[key]
    const a = after[key]
    if (b === a) continue
    if (b instanceof Date && a instanceof Date && b.getTime() === a.getTime()) continue
    out[key] = { before: b ?? null, after: a ?? null }
  }
  return out
}
