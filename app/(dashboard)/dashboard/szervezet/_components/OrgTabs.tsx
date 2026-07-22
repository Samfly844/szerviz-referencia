'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { href: '/dashboard/szervezet/telephelyek', label: 'Telephelyek' },
  { href: '/dashboard/szervezet/riportok', label: 'Riportok' },
  { href: '/dashboard/szervezet/munkatarsak', label: 'Munkatársak' },
]

export default function OrgTabs() {
  const pathname = usePathname()
  return (
    <div style={{ display: 'flex', gap: 4, marginBottom: '1.5rem', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
      {TABS.map(tab => {
        const active = pathname === tab.href || pathname.startsWith(tab.href + '/')
        return (
          <Link
            key={tab.href}
            href={tab.href}
            style={{
              padding: '0.6rem 1.1rem',
              color: active ? 'var(--text)' : 'var(--text2)',
              borderBottom: active ? '2px solid var(--accent2)' : '2px solid transparent',
              fontWeight: active ? 600 : 500,
              fontSize: '0.88rem',
              textDecoration: 'none',
              marginBottom: -1,
            }}
          >
            {tab.label}
          </Link>
        )
      })}
    </div>
  )
}
