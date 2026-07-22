import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import CustomersClient from './CustomersClient'

export default async function CustomersPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive) redirect('/')
  if (!canAccess(sub, 'customers')) redirect('/')

  // Egységes tenant-szkópolás: a lista ugyanazt a workshop-adathalmazt mutatja,
  // mint az Előélet modal (/api/autok/eloelet) — munkatárs sessionnel is (WR-05).
  const workshopUserId = getWorkshopUserId(session)
  const felvetelek = await prisma.felvetel.findMany({
    where: { userId: workshopUserId, rendszam: { not: '' } },
    select: { ugyfelNev: true, ugyfelEmail: true, ugyfelTelefon: true, rendszam: true, createdAt: true, statusz: true },
    orderBy: { createdAt: 'desc' },
  })

  // Jármű-központú nézet: rendszám szerint csoportosítva (egy autó előélete egy helyen)
  const vehicleMap = new Map<string, { ugyfelNev: string | null; email: string | null; telefon: string | null; felvetelek: typeof felvetelek }>()
  for (const f of felvetelek) {
    const key = (f.rendszam || '').toUpperCase()
    if (!key) continue
    if (!vehicleMap.has(key)) {
      vehicleMap.set(key, { ugyfelNev: f.ugyfelNev, email: f.ugyfelEmail, telefon: f.ugyfelTelefon, felvetelek: [] })
    }
    vehicleMap.get(key)!.felvetelek.push(f)
  }

  const vehicles = Array.from(vehicleMap.entries()).map(([rendszam, data]) => ({
    rendszam,
    ugyfelNev: data.ugyfelNev,
    email: data.email,
    telefon: data.telefon,
    count: data.felvetelek.length,
    lastDate: data.felvetelek[0]?.createdAt?.toISOString() ?? null,
  }))

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title"><Icon name="car" size={22} /> Járművek</div>
          <div className="page-subtitle">Felvételek alapján összeállított jármű-lista · {vehicles.length} jármű</div>
        </div>
      </div>

      <div className="page-body">
        {vehicles.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '4rem 2rem', color: 'var(--text2)' }}>
            <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center', color: 'var(--accent)' }}>
              <Icon name="car" size={48} strokeWidth={1.5} />
            </div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', marginBottom: '0.5rem' }}>
              Még nincs jármű
            </div>
            <div style={{ fontSize: '0.875rem' }}>
              A járművek automatikusan megjelennek, ahogy felvételeket rögzít.
            </div>
          </div>
        ) : (
          <CustomersClient vehicles={vehicles} />
        )}
      </div>
    </>
  )
}
