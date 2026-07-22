import Link from 'next/link'
import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'

export const dynamic = 'force-dynamic'

interface Props {
  searchParams: Promise<{
    tab?: string
    entity?: string
    action?: string
    email?: string
    page?: string
  }>
}

const PAGE_SIZE = 50

const ACTION_LABELS: Record<string, string> = {
  CREATE: 'Létrehozás',
  UPDATE: 'Módosítás',
  DELETE: 'Törlés',
  LOGIN: 'Bejelentkezés',
  LOGOUT: 'Kijelentkezés',
  LOGIN_FAIL: 'Sikertelen belépés',
  PASSWORD_CHANGE: 'Jelszó változás',
  PASSWORD_RESET: 'Jelszó visszaállítás',
  EXPORT: 'Export',
  INVOICE_CREATE: 'Számla kiállítás',
  INVOICE_SEND: 'Számla küldés',
  STATUS_CHANGE: 'Állapot változás',
  PERMISSION_DENY: 'Hozzáférés megtagadva',
  INVITE_SEND: 'Meghívó küldés',
  INVITE_ACCEPT: 'Meghívó elfogadás',
  SUBSCRIPTION_CHANGE: 'Előfizetés változás',
  ADMIN_LOGIN: 'Admin belépés',
  ADMIN_LOGIN_FAIL: 'Admin belépés sikertelen',
  ADMIN_LOGOUT: 'Admin kijelentkezés',
  USER_DEACTIVATE: 'Felhasználó deaktiválás',
  USER_REACTIVATE: 'Felhasználó újraaktiválás',
  ADMIN_VIEW: 'Admin megtekintés',
  // Biztonsági audit típusok
  JWT_VIOLATION: 'JWT szabálysértés',
  TENANT_ISOLATION_VIOLATION: 'Tenant-izolációs sértés',
  RATE_LIMIT_BREACH: 'Rate limit breach',
  SECURITY_ALERT: 'Biztonsági riasztás',
  ADMIN_OTP_FAIL: 'Admin OTP sikertelen',
  PERMISSION_CHANGE: 'Jogosultság változás',
}

const ENTITY_LABELS: Record<string, string> = {
  Felvetel: 'Felvétel',
  Auto: 'Autó',
  Alkatresz: 'Alkatrész',
  Szamla: 'Számla',
  Ajanlat: 'Árajánlat',
  User: 'Felhasználó',
  Appointment: 'Időpont',
  Subscription: 'Előfizetés',
  EmployeeInvite: 'Meghívó',
  Lift: 'Emelő',
  WorkingHours: 'Munkaidő',
  SecurityEvent: 'Biztonsági esemény',
}

const SYSTEM_ACTIONS = [
  'LOGIN',
  'LOGOUT',
  'LOGIN_FAIL',
  'PASSWORD_CHANGE',
  'PASSWORD_RESET',
  'PERMISSION_DENY',
  'ADMIN_LOGIN',
  'ADMIN_LOGIN_FAIL',
  'ADMIN_LOGOUT',
  'USER_DEACTIVATE',
  'USER_REACTIVATE',
  'ADMIN_VIEW',
  'SUBSCRIPTION_CHANGE',
  // Biztonsági audit típusok
  'JWT_VIOLATION',
  'TENANT_ISOLATION_VIOLATION',
  'RATE_LIMIT_BREACH',
  'SECURITY_ALERT',
  'ADMIN_OTP_FAIL',
  'PERMISSION_CHANGE',
]

export default async function AdminAuditPage({ searchParams }: Props) {
  await requireAdminPage()

  const params = await searchParams
  const tab = params.tab === 'system' ? 'system' : 'global'
  const entity = (params.entity || '').slice(0, 64)
  const action = (params.action || '').slice(0, 64)
  const email = (params.email || '').slice(0, 254).toLowerCase()
  const page = Math.max(1, Math.min(10000, parseInt(params.page || '1', 10) || 1))

  // Prisma where — minden szöveges szűrőt explicit (pontos egyezésre) szűrünk,
  // a substring keresést kerüljük indexelés híján (audit log nagy táblát ad)
  const baseWhere: Record<string, unknown> = {}
  if (tab === 'system') {
    baseWhere.action = action && SYSTEM_ACTIONS.includes(action) ? action : { in: SYSTEM_ACTIONS }
  } else if (action) {
    baseWhere.action = action
  }
  if (entity) baseWhere.entity = entity
  if (email) baseWhere.actorEmail = email

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: baseWhere,
      orderBy: { createdAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    }),
    prisma.auditLog.count({ where: baseWhere }),
  ])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  function buildHref(overrides: Record<string, string | number | undefined>) {
    const merged: Record<string, string | number | undefined> = {
      tab,
      entity,
      action,
      email,
      page,
      ...overrides,
    }
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== '' && v !== null) qs.set(k, String(v))
    }
    return `/admin/audit?${qs.toString()}`
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1rem', gap: '1rem', flexWrap: 'wrap' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', margin: 0 }}>
          Audit napló
        </h1>
        <Link
          href="/admin/audit/security"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.85rem', borderRadius: 7, background: 'rgba(220,38,38,.08)', border: '1px solid rgba(220,38,38,.25)', fontSize: '0.78rem', fontWeight: 600, color: '#dc2626', textDecoration: 'none' }}
        >
          <Icon name="shield" size={14} /> Biztonsági Audit Napló (jogi)
        </Link>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 16, borderBottom: '1px solid var(--border)' }}>
        <Link
          href={buildHref({ tab: 'global', page: 1 })}
          style={tabStyle(tab === 'global')}
        >
          Globális ({tab === 'global' ? total : '…'})
        </Link>
        <Link
          href={buildHref({ tab: 'system', page: 1 })}
          style={tabStyle(tab === 'system')}
        >
          Rendszer események
        </Link>
      </div>

      <form
        method="GET"
        style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}
      >
        <input type="hidden" name="tab" value={tab} />
        <select name="entity" defaultValue={entity} className="input" style={{ minWidth: 160 }}>
          <option value="">Összes entitás</option>
          {Object.entries(ENTITY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select name="action" defaultValue={action} className="input" style={{ minWidth: 200 }}>
          <option value="">Összes művelet</option>
          {Object.entries(ACTION_LABELS)
            .filter(([k]) => tab === 'global' || SYSTEM_ACTIONS.includes(k))
            .map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
        </select>
        <input
          name="email"
          defaultValue={email}
          placeholder="email szűrő"
          className="input"
          style={{ minWidth: 200 }}
          maxLength={254}
        />
        <button type="submit" className="btn btn-primary btn-sm">Szűrés</button>
        {(entity || action || email) && (
          <Link href={buildHref({ entity: '', action: '', email: '', page: 1 })} className="btn btn-ghost btn-sm">
            Törlés
          </Link>
        )}
      </form>

      <div style={{ color: 'var(--text2)', fontSize: '0.8rem', marginBottom: 8 }}>
        Összes bejegyzés a szűrésnek megfelelően: <strong>{total.toLocaleString('hu-HU')}</strong>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              <th style={th}>Időpont</th>
              <th style={th}>Felhasználó</th>
              <th style={th}>Művelet</th>
              <th style={th}>Entitás</th>
              <th style={th}>IP</th>
              <th style={th}>Részletek</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>
                  Nincs napló bejegyzés a szűrésnek megfelelően.
                </td>
              </tr>
            )}
            {logs.map(log => (
              <tr key={log.id} style={{ borderTop: '1px solid var(--border)' }}>
                <td style={td}>{new Date(log.createdAt).toLocaleString('hu-HU')}</td>
                <td style={td}>{log.actorEmail || '—'}</td>
                <td style={td}>
                  <span style={badgeStyle(log.action)}>
                    {ACTION_LABELS[log.action] || log.action}
                  </span>
                </td>
                <td style={td}>
                  {ENTITY_LABELS[log.entity] || log.entity}
                  {log.entityId && (
                    <span style={{ color: 'var(--text2)', fontSize: '0.7rem', marginLeft: 4 }}>
                      {log.entityId.slice(0, 8)}
                    </span>
                  )}
                </td>
                <td style={{ ...td, fontFamily: 'monospace', fontSize: '0.7rem' }}>
                  {log.ip || '—'}
                </td>
                <td
                  style={{
                    ...td,
                    maxWidth: 360,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontSize: '0.75rem',
                    color: 'var(--text2)',
                  }}
                  title={log.details || ''}
                >
                  {log.details ? log.details : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div style={{ display: 'flex', gap: 6, marginTop: 16, justifyContent: 'center' }}>
          {page > 1 && (
            <Link href={buildHref({ page: page - 1 })} className="btn btn-ghost btn-sm">
              <Icon name="arrow-left" size={12} /> Előző
            </Link>
          )}
          <span style={{ alignSelf: 'center', color: 'var(--text2)', fontSize: '0.85rem' }}>
            {page} / {totalPages} oldal
          </span>
          {page < totalPages && (
            <Link href={buildHref({ page: page + 1 })} className="btn btn-ghost btn-sm">
              Következő <Icon name="arrow-right" size={12} />
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

const th: React.CSSProperties = {
  padding: '0.65rem 1rem',
  textAlign: 'left',
  fontWeight: 600,
  fontSize: '0.7rem',
  textTransform: 'uppercase',
  letterSpacing: 0.4,
  color: 'var(--text2)',
}

const td: React.CSSProperties = {
  padding: '0.6rem 1rem',
  color: 'var(--text)',
  verticalAlign: 'middle',
}

function tabStyle(active: boolean): React.CSSProperties {
  return {
    padding: '0.55rem 1rem',
    color: active ? 'var(--text)' : 'var(--text2)',
    borderBottom: active ? '2px solid var(--accent2)' : '2px solid transparent',
    fontWeight: active ? 600 : 500,
    fontSize: '0.85rem',
    textDecoration: 'none',
    marginBottom: -1,
  }
}

function badgeStyle(action: string): React.CSSProperties {
  const colorMap: Record<string, { bg: string; fg: string }> = {
    CREATE: { bg: 'rgba(34,197,94,0.12)', fg: '#22c55e' },
    UPDATE: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
    DELETE: { bg: 'rgba(239,68,68,0.12)', fg: '#ef4444' },
    LOGIN: { bg: 'rgba(168,85,247,0.12)', fg: '#a855f7' },
    LOGIN_FAIL: { bg: 'rgba(239,68,68,0.18)', fg: '#ef4444' },
    LOGOUT: { bg: 'rgba(100,116,139,0.18)', fg: '#94a3b8' },
    ADMIN_LOGIN: { bg: 'rgba(249,115,22,0.15)', fg: '#f97316' },
    ADMIN_LOGIN_FAIL: { bg: 'rgba(239,68,68,0.25)', fg: '#ef4444' },
    ADMIN_OTP_FAIL: { bg: 'rgba(239,68,68,0.25)', fg: '#ef4444' },
    USER_DEACTIVATE: { bg: 'rgba(239,68,68,0.18)', fg: '#fca5a5' },
    USER_REACTIVATE: { bg: 'rgba(34,197,94,0.18)', fg: '#86efac' },
    // Biztonsági audit színek
    JWT_VIOLATION: { bg: 'rgba(220,38,38,0.18)', fg: '#dc2626' },
    TENANT_ISOLATION_VIOLATION: { bg: 'rgba(220,38,38,0.25)', fg: '#dc2626' },
    RATE_LIMIT_BREACH: { bg: 'rgba(37,99,235,0.15)', fg: '#2563eb' },
    SECURITY_ALERT: { bg: 'rgba(217,119,6,0.15)', fg: '#d97706' },
    PERMISSION_DENY: { bg: 'rgba(37,99,235,0.12)', fg: '#2563eb' },
  }
  const c = colorMap[action] || { bg: 'rgba(100,116,139,0.18)', fg: '#94a3b8' }
  return {
    background: c.bg,
    color: c.fg,
    padding: '2px 8px',
    borderRadius: 4,
    fontSize: '0.7rem',
    fontWeight: 600,
    display: 'inline-block',
    whiteSpace: 'nowrap',
  }
}
