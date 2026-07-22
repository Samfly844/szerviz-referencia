import Link from 'next/link'
import type { ReactNode } from 'react'
import { getAdminSession } from '@/lib/adminSession'
import Icon from '@/app/_components/Icon'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Admin — Szerviz VideoCheck',
  robots: { index: false, follow: false, nocache: true },
}

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // A layout NEM redirectel — a session-checket az authed page-ek külön végzik
  // (lásd lib/requireAdmin.ts). Így a /admin/login oldal is itt rendererelődik
  // belépés nélkül, infinite-redirect veszély nélkül.
  const session = await getAdminSession()

  if (!session) {
    return <div className="admin-shell admin-shell-loose">{children}</div>
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-sidebar-header">
          <div className="admin-sidebar-logo">
            <Icon name="shield" size={16} />
          </div>
          <div>
            <div className="admin-sidebar-title">ADMIN</div>
            <div className="admin-sidebar-subtitle">SUPERADMIN PANEL</div>
          </div>
        </div>

        <nav className="admin-sidebar-nav">
          <Link href="/admin" className="sidebar-link">
            <span className="icon"><Icon name="grid" size={16} /></span>
            Áttekintés
          </Link>
          <Link href="/admin/workshops" className="sidebar-link">
            <span className="icon"><Icon name="briefcase" size={16} /></span>
            Szervizek
          </Link>
          <Link href="/admin/users" className="sidebar-link">
            <span className="icon"><Icon name="users" size={16} /></span>
            Felhasználók
          </Link>
          <Link href="/admin/subscriptions" className="sidebar-link">
            <span className="icon"><Icon name="card" size={16} /></span>
            Előfizetések
          </Link>
          <Link href="/admin/partner-admins" className="sidebar-link">
            <span className="icon"><Icon name="star" size={16} /></span>
            Partner adminok
          </Link>
          <Link href="/admin/communications" className="sidebar-link">
            <span className="icon"><Icon name="mail" size={16} /></span>
            Email / SMS log
          </Link>
          <Link href="/admin/audit" className="sidebar-link">
            <span className="icon"><Icon name="clipboard" size={16} /></span>
            Audit napló
          </Link>
          <Link href="/admin/audit/security" className="sidebar-link">
            <span className="icon"><Icon name="download" size={16} /></span>
            Jogi audit
          </Link>
          <Link href="/admin/security" className="sidebar-link">
            <span className="icon"><Icon name="shield" size={16} /></span>
            Biztonság
          </Link>
          <Link href="/admin/system" className="sidebar-link">
            <span className="icon"><Icon name="settings" size={16} /></span>
            Rendszer
          </Link>
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-sidebar-userblock">
            Bejelentkezve:
            <div className="admin-sidebar-user-email">{session.email}</div>
          </div>
          <div className="admin-sidebar-actions">
            <form action="/api/admin/auth/logout" method="POST" style={{ flex: 1 }}>
              <button type="submit" className="btn btn-ghost btn-sm btn-full">
                Kijelentkezés
              </button>
            </form>
          </div>
        </div>
      </aside>

      <main className="admin-main">
        <div className="admin-warning">
          <Icon name="alert" size={14} />
          Korlátozott hozzáférésű terület — minden művelet naplózásra kerül.
        </div>
        {children}
      </main>

      <style>{`
        .admin-shell {
          min-height: 100vh;
          display: flex;
          background: var(--bg);
        }
        .admin-shell-loose {
          min-height: 100vh;
          background: var(--bg);
        }
        .admin-sidebar {
          width: 240px;
          flex-shrink: 0;
          background: var(--sidebar-bg);
          border-right: 1px solid var(--border);
          padding: 1.25rem 0.75rem;
          display: flex;
          flex-direction: column;
          gap: 0.25rem;
          position: sticky;
          top: 0;
          height: 100vh;
          overflow-y: auto;
        }
        .admin-sidebar-header {
          padding: 0 0.5rem 1rem;
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .admin-sidebar-logo {
          width: 32px;
          height: 32px;
          border-radius: 6px;
          background: linear-gradient(135deg, #ef4444, #f97316);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: #fff;
          flex-shrink: 0;
        }
        .admin-sidebar-title {
          font-weight: 800;
          font-size: 0.95rem;
          color: var(--text);
        }
        .admin-sidebar-subtitle {
          font-size: 0.65rem;
          color: var(--text2);
          letter-spacing: 0.5px;
        }
        .admin-sidebar-nav {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .admin-sidebar-footer {
          margin-top: auto;
          padding: 0.5rem;
        }
        .admin-sidebar-userblock {
          padding: 0.5rem 0.6rem;
          font-size: 0.7rem;
          color: var(--text2);
          border-top: 1px solid var(--border);
          margin-bottom: 0.5rem;
        }
        .admin-sidebar-user-email {
          color: var(--text);
          font-weight: 600;
          margin-top: 2px;
          word-break: break-all;
        }
        .admin-sidebar-actions {
          display: flex;
          gap: 6px;
        }
        .admin-main {
          flex: 1;
          padding: 2rem;
          overflow: auto;
          min-width: 0;
        }
        .admin-warning {
          background: rgba(239, 68, 68, 0.08);
          border: 1px solid rgba(239, 68, 68, 0.25);
          color: #fca5a5;
          padding: 0.5rem 0.85rem;
          border-radius: 6px;
          font-size: 0.75rem;
          margin-bottom: 1.25rem;
          display: inline-flex;
          align-items: center;
          gap: 8px;
        }
        @media (max-width: 1024px) {
          .admin-sidebar { width: 210px; }
          .admin-main { padding: 1.5rem; }
        }
        @media (max-width: 860px) {
          .admin-shell { flex-direction: column; }
          .admin-sidebar {
            width: 100%;
            height: auto;
            position: static;
            padding: 0.85rem 0.75rem;
            border-right: none;
            border-bottom: 1px solid var(--border);
            display: grid;
            grid-template-columns: auto 1fr auto;
            grid-template-areas:
              "header nav nav"
              "footer footer footer";
            gap: 0.5rem;
            align-items: center;
          }
          .admin-sidebar-header { grid-area: header; padding: 0; }
          .admin-sidebar-nav {
            grid-area: nav;
            flex-direction: row;
            overflow-x: auto;
            gap: 4px;
            padding-bottom: 4px;
            margin: 0 -0.25rem;
          }
          .admin-sidebar-nav .sidebar-link {
            white-space: nowrap;
            margin-bottom: 0;
            padding: 0.5rem 0.7rem;
          }
          .admin-sidebar-footer {
            grid-area: footer;
            margin-top: 0;
            padding: 0;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 0.75rem;
            border-top: 1px solid var(--border);
            padding-top: 0.65rem;
          }
          .admin-sidebar-userblock {
            margin: 0;
            padding: 0;
            border-top: none;
            flex: 1;
            min-width: 0;
          }
          .admin-sidebar-actions { flex-shrink: 0; }
          .admin-main { padding: 1.25rem; }
        }
        @media (max-width: 600px) {
          .admin-sidebar {
            grid-template-columns: 1fr auto;
            grid-template-areas:
              "header footer"
              "nav nav";
            gap: 0.75rem;
          }
          .admin-sidebar-footer {
            padding-top: 0;
            border-top: none;
            justify-content: flex-end;
            flex-direction: column;
            align-items: stretch;
          }
          .admin-sidebar-userblock { font-size: 0.65rem; }
          .admin-sidebar-actions { width: 100%; }
          .admin-main { padding: 1rem; }
        }
      `}</style>
    </div>
  )
}
