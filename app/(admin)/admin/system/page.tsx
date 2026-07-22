import { requireAdminPage } from '@/lib/requireAdmin'
import { getAllFlags, KNOWN_FLAGS } from '@/lib/systemFlags'
import Icon from '@/app/_components/Icon'
import SystemFlagsForm from './SystemFlagsForm'

export const dynamic = 'force-dynamic'

export default async function AdminSystemPage() {
  await requireAdminPage()
  const current = await getAllFlags()

  return (
    <div>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', margin: '0 0 0.5rem' }}>
        <Icon name="settings" size={20} /> Rendszer beállítások
      </h1>
      <p style={{ color: 'var(--text2)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
        Globális flag-ek. A változtatás 30 másodpercen belül érvénybe lép minden szerveren.
      </p>

      <div className="card" style={{ padding: '1.25rem' }}>
        <SystemFlagsForm flags={KNOWN_FLAGS} values={current} />
      </div>

      <div
        style={{
          marginTop: '1.5rem',
          padding: '0.75rem 1rem',
          borderRadius: 6,
          background: 'rgba(245,158,11,0.08)',
          border: '1px solid rgba(245,158,11,0.25)',
          fontSize: '0.8rem',
          color: '#f59e0b',
        }}
      >
        <strong>Hatás:</strong> A <code>REGISTRATION_DISABLED</code> azonnal letiltja az új regisztrációkat
        (503 válasz a <code>/api/auth/register</code>-en). A <code>BANNER_MESSAGE</code> és{' '}
        <code>MAINTENANCE_MODE</code> figyelmeztető banner-t jelenít meg minden dashboard oldal tetején — a
        funkciók továbbra is működnek (használd üzemzavar/karbantartás bejelentésére).
      </div>
    </div>
  )
}
