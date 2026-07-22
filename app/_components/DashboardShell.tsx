'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import Icon from './Icon'
import SupportChat from './SupportChat'
import MobileAppButton from './MobileAppButton'
import TourGuide from './TourGuide'

interface Props {
  sidebar: ReactNode
  topbar: ReactNode
  children: ReactNode
}

export default function DashboardShell({ sidebar, topbar, children }: Props) {
  // mobile drawer (open/closed)
  const [open, setOpen] = useState(false)
  // desktop: icon-only collapse
  const [iconOnly, setIconOnly] = useState(false)
  const pathname = usePathname()

  // Perzisztens desktop preferencia (dark-only — light téma eltávolítva)
  useEffect(() => {
    try {
      if (localStorage.getItem('sidebar_icon_only') === '1') setIconOnly(true)
    } catch {}
  }, [])

  // Mobile drawer-t zárjuk útvonal váltáskor
  useEffect(() => { setOpen(false) }, [pathname])

  // ESC → mobile drawer zárása
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Body scroll lock mobilon, ha nyitva van a drawer
  useEffect(() => {
    if (open) {
      const prev = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => { document.body.style.overflow = prev }
    }
  }, [open])

  function toggleIconOnly() {
    setIconOnly(v => {
      const next = !v
      try { localStorage.setItem('sidebar_icon_only', next ? '1' : '0') } catch {}
      return next
    })
  }

  return (
    <>
      <a href="#main-content" className="skip-link">Ugrás a tartalomhoz</a>

      <aside className={`sidebar${open ? ' open' : ''}${iconOnly ? ' icon-only' : ''}`} aria-label="Oldalsáv">

        {/* Bezárás gomb — csak mobile drawerben látható */}
        <button
          type="button"
          className="sidebar-close-btn"
          onClick={() => setOpen(false)}
          aria-label="Menü bezárása"
        >
          <Icon name="x" size={18} />
        </button>

        {/* Desktop hamburger — a sidebar logo sávban jelenik meg */}
        <button
          type="button"
          className="sidebar-desktop-toggle"
          onClick={toggleIconOnly}
          aria-label={iconOnly ? 'Menü kibontása' : 'Menü összecsukása'}
          title={iconOnly ? 'Menü kibontása' : 'Menü összecsukása'}
        >
          <Icon name="menu" size={17} />
        </button>

        {sidebar}
      </aside>

      <div
        className={`sidebar-backdrop${open ? ' open' : ''}`}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />

      <main className="main-content" id="main-content" tabIndex={-1}>
        <div className="dashboard-topbar" role="toolbar" aria-label="Gyorselérés">
          {/* Bal oldal: mobil hamburger + QR app gomb */}
          <div className="topbar-left-group">
            <div className="dashboard-topbar-left">
              <button
                type="button"
                className="mobile-menu-btn"
                onClick={() => setOpen(true)}
                aria-label="Menü megnyitása"
              >
                <Icon name="menu" size={20} />
              </button>
            </div>
            {pathname === '/dashboard' && <MobileAppButton />}
          </div>
          {/* Jobb oldal: tour gomb + témaváltó + egyéb topbar tartalom */}
          <div className="topbar-right-group">
            <TourGuide />
            {topbar}
          </div>
        </div>
        {children}
        <SupportChat />
      </main>
    </>
  )
}
