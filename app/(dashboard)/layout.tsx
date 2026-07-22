import { redirect } from 'next/navigation'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess, requiredPlanFor, PLAN_DISPLAY_NAME } from '@/lib/plan'
import { getFlag, getBoolFlag } from '@/lib/systemFlags'
import prisma from '@/lib/prisma'
import Icon, { type IconName } from '@/app/_components/Icon'
import ImpersonationBanner from '@/app/_components/ImpersonationBanner'
import DashboardShell from '@/app/_components/DashboardShell'
import SessionSync from '@/app/_components/SessionSync'
import { isPartnerAdmin } from '@/lib/partnerAdmin'
import OrgInviteBanner from '@/app/_components/OrgInviteBanner'
import ThemeProvider from '@/app/_components/ThemeProvider'
import ThemeToggle from '@/app/_components/ThemeToggle'
import SidebarNavLink from '@/app/_components/SidebarNavLink'

interface NavItem {
  href: string
  icon: IconName
  label: string
  feature?: string
}

const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard',       icon: 'grid',      label: 'Áttekintés' },
  { href: '/dashboard/munkak', icon: 'briefcase', label: 'Munkák', feature: 'videocheck' },
]

const NAV_VIDEOCHECK: NavItem[] = [
  { href: '/dashboard/statistics',      icon: 'chart',     label: 'Statisztikák',      feature: 'statistics' },
  { href: '/dashboard/customers',       icon: 'car',       label: 'Járművek',          feature: 'customers' },
]

const NAV_PROFESSIONAL: NavItem[] = [
  { href: '/dashboard/appointments',   icon: 'calendar', label: 'Időpontok',        feature: 'appointments' },
  { href: '/dashboard/alkatreszek',    icon: 'wrench',   label: 'Alkatrészek',      feature: 'alkatreszek' },
  { href: '/dashboard/ajanlatok',      icon: 'receipt',  label: 'Árajánlatok',      feature: 'ajanlat' },
  { href: '/dashboard/szamlak',        icon: 'receipt',  label: 'Számlák',          feature: 'szamlak' },
]

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await getSession()
  if (!session) redirect('/login')

  const [sub, user, bannerMessage, maintenanceMode] = await Promise.all([
    getSubscription(session.userId),
    prisma.user.findUnique({
      where: { id: session.userId },
      select: { name: true, email: true, company: true, emailVerifiedAt: true, role: true, deactivatedAt: true, partnerAdminGrantedAt: true, parentOrgId: true },
    }),
    getFlag('BANNER_MESSAGE'),
    getBoolFlag('MAINTENANCE_MODE'),
  ])

  // Függő szervezeti telephely-meghívó a jelenlegi fiókra (csak ha még nem tartozik szervezethez)
  let orgInvite: { id: string; orgName: string } | null = null
  if (user?.role === 'OWNER' && !user.parentOrgId) {
    const pending = await prisma.orgLinkInvite.findFirst({
      where: { email: session.email.toLowerCase(), status: 'pending' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, orgHeadId: true },
    })
    if (pending) {
      const orgHead = await prisma.user.findUnique({
        where: { id: pending.orgHeadId },
        select: { company: true, name: true, email: true, partnerAdminGrantedAt: true, deactivatedAt: true },
      })
      if (orgHead && orgHead.partnerAdminGrantedAt && !orgHead.deactivatedAt) {
        orgInvite = { id: pending.id, orgName: orgHead.company || orgHead.name || orgHead.email }
      }
    }
  }

  if (!sub) redirect('/login')
  // Deaktivált fiók nem férhet hozzá (a JWT lejártáig egyébként még bejutna)
  if (user?.deactivatedAt) redirect('/login?blocked=1')

  const trialActive   = sub.status === 'TRIAL' && sub.isActive
  const trialDaysLeft = sub.trialDaysLeft
  const isOwner       = user?.role === 'OWNER'
  // Impersonate state: a token tartalmazza ki az admin, aki belépett ide
  const impersonatedByEmail = session.impersonatedByEmail || null

  const displayName = user?.name || session.email.split('@')[0]
  const initials    = displayName.slice(0, 2).toUpperCase()

  function renderNavLink(item: NavItem) {
    const accessible = !item.feature || canAccess(sub, item.feature)
    return (
      <SidebarNavLink
        key={item.href}
        href={item.href}
        icon={item.icon}
        label={item.label}
        locked={!accessible}
        lockTitle={!accessible ? `Ehhez ${item.feature ? PLAN_DISPLAY_NAME[requiredPlanFor(item.feature)] : 'magasabb'} csomag szükséges` : undefined}
      />
    )
  }

  const sidebarContent = (
    <>
      <Link href="/dashboard" className="sidebar-logo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="VideoCheck" className="sidebar-logo-img" />
      </Link>

      <nav className="sidebar-nav" aria-label="Fő navigáció">
        {NAV_ITEMS.map(item => (
          <SidebarNavLink key={item.href} href={item.href} icon={item.icon} label={item.label} />
        ))}

        <div className="sidebar-section-label">VideoCheck</div>
        {NAV_VIDEOCHECK.map(renderNavLink)}

        <div className="sidebar-section-label">Professzionális</div>
        {NAV_PROFESSIONAL.map(renderNavLink)}

        {user?.role === 'OWNER' && (
          <>
            <div className="sidebar-section-label">Csapat</div>
            <SidebarNavLink href="/dashboard/munkatarsak" icon="users" label="Munkatársak" />
          </>
        )}

        {/* Partner admin — szervezet/több telephely (csak ha a SUPERADMIN megadta) */}
        {user?.role === 'OWNER' && isPartnerAdmin(user) && (
          <>
            <div className="sidebar-section-label">Szervezet</div>
            <SidebarNavLink href="/dashboard/szervezet/telephelyek" icon="building" label="Telephelyek" />
            <SidebarNavLink href="/dashboard/szervezet/riportok" icon="chart" label="Riportok" />
            <SidebarNavLink href="/dashboard/szervezet/munkatarsak" icon="users" label="Munkatársak (összes)" />
          </>
        )}

        {/* REFERENCIA/DEMO: a „Fiók" szekció (Add-onok, Beállítások) eltávolítva.
            A világos/sötét téma-váltó a felső sávban (topbar) érhető el. */}
      </nav>

      <div className="sidebar-footer">
        {/* REFERENCIA/DEMO: a próbaidő/lejárat/előfizetés státusz-kártyák eltávolítva. */}

        {/* User info */}
        <div className="sidebar-user">
          <div className="sidebar-avatar">{initials}</div>
          <div className="sidebar-user-info">
            <div className="sidebar-user-name">{user?.company || displayName}</div>
            <div className="sidebar-user-email">{session.email}</div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
          <form action="/api/auth/logout" method="POST" style={{ flex: 1 }}>
            <button type="submit" className="btn btn-ghost btn-sm btn-full">
              Kijelentkezés
            </button>
          </form>
        </div>
      </div>
    </>
  )

  const topbarContent = (
    <>
      {/* Gyors téma-váltó — minden töréspontnál a topbaron él (light/dark/system ciklus). */}
      <ThemeToggle />
    </>
  )

  return (
    <>
      <SessionSync email={session.email} />
      {impersonatedByEmail && (
        <ImpersonationBanner targetEmail={session.email} adminEmail={impersonatedByEmail} />
      )}
      <div
        className="dashboard-layout"
        style={impersonatedByEmail ? { paddingTop: 48 } : undefined}
      >
        <ThemeProvider>
        <DashboardShell sidebar={sidebarContent} topbar={topbarContent}>
          {/* Szervezeti telephely-meghívó (elfogadás/elutasítás) */}
          {orgInvite && (
            <OrgInviteBanner inviteId={orgInvite.id} orgName={orgInvite.orgName} />
          )}

          {/* Admin által beállított globális banner */}
          {bannerMessage && (
            <div className="dash-callout dash-callout-warning" style={{ margin: '1rem 1.25rem 0' }}>
              <span className="dash-callout-icon"><Icon name="alert" size={14} /></span>
              <div className="dash-callout-body">
                <div className="dash-callout-title" style={{ fontWeight: 500 }}>{bannerMessage}</div>
              </div>
            </div>
          )}

          {/* Karbantartás banner — info, az API-k 503-mal válaszolnak */}
          {maintenanceMode && (
            <div className="dash-callout dash-callout-danger" style={{ margin: '1rem 1.25rem 0' }}>
              <span className="dash-callout-icon"><Icon name="alert" size={14} /></span>
              <div className="dash-callout-body">
                <div className="dash-callout-title">Karbantartás folyamatban</div>
                <div className="dash-callout-desc">Egyes funkciók ideiglenesen nem elérhetők.</div>
              </div>
            </div>
          )}

          {/* Email verification banner */}
          {user && !user.emailVerifiedAt && (
            <div className="dash-callout" style={{ margin: '1rem 1.25rem 0' }}>
              <span className="dash-callout-icon"><Icon name="mail" size={14} /></span>
              <div className="dash-callout-body">
                <div className="dash-callout-title" style={{ fontWeight: 500, color: 'var(--text2)' }}>Email cím nincs megerősítve – néhány funkció korlátozott lehet.</div>
              </div>
              <div className="dash-callout-actions">
                <Link href={`/verify-email-pending?email=${encodeURIComponent(session.email)}`} className="dash-callout-link">
                  Megerősítés
                  <Icon name="arrow-right" size={12} />
                </Link>
              </div>
            </div>
          )}

          {/* REFERENCIA/DEMO: a belépési díj / próbaidő-lejárat fizetési figyelmeztetők eltávolítva. */}

          {children}
        </DashboardShell>
        </ThemeProvider>
      </div>
    </>
  )
}
