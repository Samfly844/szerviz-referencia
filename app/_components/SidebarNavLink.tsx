'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Icon, { type IconName } from './Icon'

interface Props {
  href: string
  icon: IconName
  label: string
  /** Ha igaz, a link nem elérhető (csomag-korlát) — zárolt megjelenés, nincs navigáció. */
  locked?: boolean
  lockTitle?: string
}

/**
 * Sidebar navigációs link, amely felismeri az aktuális route-ot (usePathname) és
 * ez alapján adja hozzá az `.active` osztályt — ezt a szerver-komponens layout.tsx
 * korábban nem tudta megtenni (nincs pathname szerver oldalon).
 *
 * FONTOS: a TourGuide komponens `querySelector('a[href="..."].sidebar-link')`-lal
 * keresi meg ezeket az elemeket, ezért a kimenetnek MINDIG egy <a class="sidebar-link ...">
 * elemnek kell lennie pontos href-fel — a locked ág ezért <div>-et renderel (mint korábban).
 */
export default function SidebarNavLink({ href, icon, label, locked, lockTitle }: Props) {
  const pathname = usePathname()
  const active = href === '/dashboard'
    ? pathname === '/dashboard'
    : pathname === href || pathname.startsWith(href + '/')

  if (locked) {
    return (
      <div className="sidebar-link locked" title={lockTitle}>
        <span className="icon"><Icon name={icon} size={16} /></span>
        <span className="sidebar-link-text">{label}</span>
        <span className="lock-icon"><Icon name="lock" size={11} /></span>
      </div>
    )
  }

  return (
    <Link
      href={href}
      className={`sidebar-link${active ? ' active' : ''}`}
      aria-current={active ? 'page' : undefined}
    >
      <span className="icon"><Icon name={icon} size={16} /></span>
      <span className="sidebar-link-text">{label}</span>
    </Link>
  )
}
