import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import AutoTorteneteList from './AutoTorteneteList'
import MaintenanceSuggestionsPanel from './MaintenanceSuggestionsPanel'

export default async function AutoTortenetePage({
  searchParams,
}: {
  searchParams: Promise<{ rendszam?: string; ugyfelnev?: string }>
}) {
  const session = await getSession()
  if (!session) redirect('/login')

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive) redirect('/')
  if (!canAccess(sub, 'customers')) redirect('/')

  const { rendszam, ugyfelnev } = await searchParams
  if (!rendszam && !ugyfelnev) notFound()

  const where: Record<string, unknown> = { userId: ownerId }
  if (rendszam) where.rendszam = rendszam.toUpperCase()
  else if (ugyfelnev) where.ugyfelNev = ugyfelnev

  const felvetelek = await prisma.felvetel.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, rendszam: true, ugyfelNev: true, ugyfelEmail: true, ugyfelTelefon: true,
      tipus: true, statusz: true,
      createdAt: true, updatedAt: true, keszito: true, kesziteTelefon: true, megjegyzes: true,
      kategoria: true, alvazsszam: true, ajanlat: true, autoId: true,
      auto: { select: { marka: true, tipus: true, evjarat: true, kmOra: true } },
    },
  })

  if (felvetelek.length === 0) notFound()

  // Rendszámok csoportosítása (ugyfelnev keresés esetén több lehet)
  const rendszamok = [...new Set(felvetelek.map(f => f.rendszam))]
  const ugyfelNev = felvetelek[0].ugyfelNev
  const auto = felvetelek.find(f => f.auto)?.auto
  // Az első elérhető autoId (maintenance javaslatok triggeréhez)
  const vehicleAutoId = felvetelek.find(f => f.autoId)?.autoId ?? null

  // Printhez átadott adatok URL-ben
  const printUrl = rendszam
    ? `/api/auto-tortenete-print?rendszam=${encodeURIComponent(rendszam)}`
    : `/api/auto-tortenete-print?ugyfelnev=${encodeURIComponent(ugyfelnev!)}`

  return (
    <>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href="/dashboard/customers" className="btn btn-ghost btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Icon name="arrow-left" size={14} />
            Ügyfelek
          </Link>
          <div>
            <div className="page-title" style={{ fontFamily: 'var(--font-display)', letterSpacing: 1 }}>
              {rendszam ? rendszam.toUpperCase() : ugyfelNev || ugyfelnev}
            </div>
            <div className="page-subtitle">
              {ugyfelNev && rendszam ? `${ugyfelNev} · ` : ''}
              {felvetelek.length} bejegyzés
              {auto ? ` · ${[auto.marka, auto.tipus].filter(Boolean).join(' ')}` : ''}
              {rendszamok.length > 1 ? ` · ${rendszamok.length} rendszám` : ''}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {vehicleAutoId && (
            <MaintenanceSuggestionsPanel
              vehicleId={vehicleAutoId}
              rendszam={rendszam?.toUpperCase() ?? rendszamok[0]}
            />
          )}
          <a
            href={printUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon name="printer" size={15} />
            Előzmények nyomtatása
          </a>
        </div>
      </div>

      <div className="page-body">
        {/* Autó összefoglaló kártya */}
        {(auto || rendszam) && (
          <div className="card" style={{ marginBottom: '1.5rem', display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text2)', marginBottom: 2 }}>Rendszám</div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.25rem', letterSpacing: 1 }}>
                {rendszam?.toUpperCase() || rendszamok.join(', ')}
              </div>
            </div>
            {auto?.marka && (
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text2)', marginBottom: 2 }}>Gyártmány / Típus</div>
                <div style={{ fontWeight: 600 }}>{[auto.marka, auto.tipus].filter(Boolean).join(' ')}</div>
              </div>
            )}
            {auto?.evjarat && (
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text2)', marginBottom: 2 }}>Évjárat</div>
                <div style={{ fontWeight: 600 }}>{auto.evjarat}</div>
              </div>
            )}
            {auto?.kmOra && (
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text2)', marginBottom: 2 }}>Km óra</div>
                <div style={{ fontWeight: 600 }}>{auto.kmOra.toLocaleString('hu-HU')} km</div>
              </div>
            )}
            {ugyfelNev && (
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text2)', marginBottom: 2 }}>Ügyfél</div>
                <div style={{ fontWeight: 600 }}>{ugyfelNev}</div>
              </div>
            )}
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center' }}>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text2)', marginBottom: 2 }}>Első bejegyzés</div>
                <div style={{ fontWeight: 600 }}>
                  {new Date(felvetelek[felvetelek.length - 1].createdAt).toLocaleDateString('hu-HU')}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Idővonal / lista */}
        <AutoTorteneteList
          felvetelek={felvetelek.map(f => ({
            id: f.id,
            rendszam: f.rendszam,
            ugyfelNev: f.ugyfelNev,
            ugyfelEmail: f.ugyfelEmail,
            ugyfelTelefon: f.ugyfelTelefon,
            tipus: f.tipus,
            statusz: f.statusz,
            createdAt: f.createdAt.toISOString(),
            updatedAt: f.updatedAt.toISOString(),
            keszito: f.keszito,
            kesziteTelefon: f.kesziteTelefon,
            megjegyzes: f.megjegyzes,
            kategoria: f.kategoria,
            alvazsszam: f.alvazsszam,
            ajanlat: f.ajanlat as string | null,
          }))}
        />
      </div>
    </>
  )
}
