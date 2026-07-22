// Egységes hozzáférés-ellenőrzés (2. réteg): tenant + seat_status + role egyben.
//
//  1) getSession  — be van-e jelentkezve (és a token érvényes-e)
//  2) checkUserAccess — seat_status: deaktivált / inaktív előfizetés / kereten túli munkatárs tilt
//  3) roleCan     — a szerepkör engedélyezi-e az adott action-t
//  4) tenant-egyezés — ha konkrét erőforrás tenant-ját adták meg
//
// Minden tiltás strukturált deny-auditot ír (6. réteg detektálás).

import { headers } from 'next/headers'
import { getSession } from './session'
import { checkUserAccess } from './accessControl'
import { roleCan, type Action } from './rbac'
import { audit, type AuditEntity } from './audit'
import type { JWTPayload } from './jwt'

export type AuthorizeResult =
  | { ok: true; session: JWTPayload; tenantId: string }
  | { ok: false; status: number; error: string }

interface AuthorizeOpts {
  /** Ha megadod, az erőforrás tenant-jának egyeznie kell a felhasználó tenant-jával. */
  resourceTenantId?: string
  /** Audit entity a deny-naplóhoz (alapértelmezés: User). */
  entity?: AuditEntity
  entityId?: string
}

export async function authorize(action: Action, opts: AuthorizeOpts = {}): Promise<AuthorizeResult> {
  const session = await getSession()
  if (!session) return { ok: false, status: 401, error: 'Nincs bejelentkezve' }

  // seat_status (ABAC)
  const access = await checkUserAccess(session.userId)
  if (!access.ok) {
    await denyAudit(session, action, 'access_denied', opts)
    return { ok: false, status: access.status, error: access.error }
  }

  // role (RBAC)
  if (!roleCan(session.role, action)) {
    await denyAudit(session, action, 'role_denied', opts)
    return { ok: false, status: 403, error: 'Nincs jogosultság' }
  }

  // tenant (ABAC) — idegen erőforrásnál 404 (ne szivárogjon a létezés)
  if (opts.resourceTenantId && opts.resourceTenantId !== access.ownerId) {
    await tenantViolationAudit(session, action, opts)
    return { ok: false, status: 404, error: 'Nem található' }
  }

  return { ok: true, session, tenantId: access.ownerId }
}

async function denyAudit(
  session: JWTPayload,
  action: Action,
  reason: 'access_denied' | 'role_denied',
  opts: AuthorizeOpts,
): Promise<void> {
  try {
    const h = await headers()
    await audit({
      userId: session.userId,
      workshopId: session.workshopId ?? session.userId,
      actorEmail: session.email,
      action: 'PERMISSION_DENY',
      entity: opts.entity ?? 'User',
      entityId: opts.entityId ?? null,
      details: { action, reason },
      ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
      userAgent: h.get('user-agent'),
    })
  } catch {
    /* best-effort — a deny-audit hibája ne akassza meg a választ */
  }
}

async function tenantViolationAudit(
  session: JWTPayload,
  action: Action,
  opts: AuthorizeOpts,
): Promise<void> {
  try {
    const h = await headers()
    await audit({
      userId: session.userId,
      workshopId: session.workshopId ?? session.userId,
      actorEmail: session.email,
      action: 'TENANT_ISOLATION_VIOLATION',
      entity: opts.entity ?? 'User',
      entityId: opts.entityId ?? null,
      details: {
        attemptedAction: action,
        targetWorkshopId: opts.resourceTenantId,
        attemptedEntity: opts.entity ?? null,
        attemptedEntityId: opts.entityId ?? null,
      },
      ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
      userAgent: h.get('user-agent'),
    })
  } catch {
    /* best-effort */
  }
}
