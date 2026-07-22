import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import BackButton from '@/app/_components/BackButton'
import AjanlatActions from './AjanlatActions'
import { AJANLAT_STATUS_LABEL } from '@/lib/ajanlatStatus'

export const dynamic = 'force-dynamic'

const STATUS_BANNER: Record<string, { bg: string; border: string; fg: string; icon: 'check' | 'x'; text: string }> = {
  ELFOGADVA:  { bg: 'rgba(34,197,94,0.1)',  border: 'rgba(34,197,94,0.4)',  fg: '#16a34a', icon: 'check', text: 'Az ügyfél elfogadta ezt az ajánlatot' },
  RESZBEN_ELFOGADVA: { bg: 'rgba(34,197,94,0.08)', border: 'rgba(34,197,94,0.4)', fg: '#16a34a', icon: 'check', text: 'Az ügyfél RÉSZBEN fogadta el ezt az ajánlatot — csak a megjelölt tételeket kérte' },
  ELUTASITVA: { bg: 'rgba(239,68,68,0.1)',  border: 'rgba(239,68,68,0.4)',  fg: '#dc2626', icon: 'x',     text: 'Az ügyfél elutasította ezt az ajánlatot' },
}

interface Props {
  params: Promise<{ id: string }>
}

export default async function AjanlatDetailPage({ params }: Props) {
  const { id } = await params
  const session = await getSession()
  if (!session) redirect('/login')

  const userId = getWorkshopUserId(session)
  const sub = await getSubscription(userId)
  if (!isFeatureEnabled(sub, 'ajanlat')) redirect('/dashboard/ajanlatok')
  const ajanlat = await prisma.ajanlat.findFirst({ where: { id, userId } })
  if (!ajanlat) return notFound()

  let tetelek: Array<{ megnevezes: string; mennyiseg: number; egyseg: string; nettoAr: number; afaKulcs: number }> = []
  try { tetelek = JSON.parse(ajanlat.tetelek) } catch { tetelek = [] }

  // Ügyfél tételenkénti választása (részleges elfogadás)
  let valasztott: number[] | null = null
  if (ajanlat.valasztottTetelek) {
    try {
      const arr = JSON.parse(ajanlat.valasztottTetelek)
      if (Array.isArray(arr)) valasztott = arr.filter((n: unknown): n is number => typeof n === 'number')
    } catch { valasztott = null }
  }
  const showMarks = (ajanlat.statusz === 'ELFOGADVA' || ajanlat.statusz === 'RESZBEN_ELFOGADVA') && valasztott != null
  const markSet = new Set(valasztott ?? [])

  const banner = STATUS_BANNER[ajanlat.statusz]

  return (
    <div className="page">
      <div className="page-header" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 className="page-title" style={{ marginBottom: 10 }}>
              <Icon name="receipt" size={20} /> Árajánlat
              <span style={{ fontSize: '0.7rem', color: 'var(--text2)', marginLeft: 12 }}>
                #{ajanlat.id.slice(0, 8).toUpperCase()}
              </span>
            </h1>
            <AjanlatActions
              id={ajanlat.id}
              statusz={ajanlat.statusz}
              ugyfelEmail={ajanlat.ugyfelEmail}
            />
          </div>
          <BackButton fallback="/dashboard/ajanlatok" />
        </div>
      </div>

      {banner && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10,
          background: banner.bg, border: `1px solid ${banner.border}`,
          color: banner.fg, fontWeight: 700,
          padding: '0.75rem 1rem', borderRadius: 10, marginBottom: 16,
        }}>
          <Icon name={banner.icon} size={18} strokeWidth={3} />
          {banner.text}
        </div>
      )}

      <div className="card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text2)', marginBottom: 4 }}>Ügyfél</div>
            <div style={{ fontWeight: 600 }}>{ajanlat.ugyfelNev}</div>
            {ajanlat.ugyfelEmail && <div style={{ fontSize: '0.85rem', color: 'var(--text2)' }}>{ajanlat.ugyfelEmail}</div>}
            {ajanlat.ugyfelTelefon && <div style={{ fontSize: '0.85rem', color: 'var(--text2)' }}>{ajanlat.ugyfelTelefon}</div>}
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text2)', marginBottom: 4 }}>Rendszám</div>
            <div style={{ fontWeight: 600 }}>{ajanlat.rendszam || '—'}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text2)', marginBottom: 4 }}>Állapot</div>
            <div style={{ fontWeight: 600 }}>{AJANLAT_STATUS_LABEL[ajanlat.statusz] ?? ajanlat.statusz}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text2)', marginBottom: 4 }}>Érvényes</div>
            <div>{ajanlat.ervenyesIg ? new Date(ajanlat.ervenyesIg).toLocaleDateString('hu-HU') : '—'}</div>
          </div>
          {ajanlat.createdByName && (
            <div>
              <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text2)', marginBottom: 4 }}>Rögzítette</div>
              <div style={{ fontWeight: 600 }}>{ajanlat.createdByName}</div>
            </div>
          )}
          {ajanlat.felvetelId && (
            <div>
              <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text2)', marginBottom: 4 }}>Forrás</div>
              <Link href={`/dashboard/videocheck/${ajanlat.felvetelId}`} style={{ fontWeight: 600, color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Icon name="arrow-left" size={13} /> Felvétel
              </Link>
            </div>
          )}
          {ajanlat.alairo && (
            <div>
              <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text2)', marginBottom: 4 }}>Aláíró</div>
              <div style={{ fontWeight: 600 }}>{ajanlat.alairo}</div>
            </div>
          )}
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem', marginBottom: 16 }}>
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              {showMarks && <th style={{ ...th, width: 40, textAlign: 'center' }}>Kért</th>}
              <th style={th}>Megnevezés</th>
              <th style={{ ...th, textAlign: 'right' }}>Menny.</th>
              <th style={{ ...th, textAlign: 'right' }}>Egységár</th>
              <th style={{ ...th, textAlign: 'right' }}>Összesen</th>
            </tr>
          </thead>
          <tbody>
            {tetelek.map((t, i) => {
              const marked = markSet.has(i)
              const dimmed = showMarks && !marked
              return (
                <tr key={i} style={{ borderTop: '1px solid var(--border)', opacity: dimmed ? 0.45 : 1 }}>
                  {showMarks && (
                    <td style={{ ...td, textAlign: 'center', color: marked ? '#16a34a' : 'var(--text2)', fontWeight: 700 }}>
                      {marked ? '✓' : '—'}
                    </td>
                  )}
                  <td style={{ ...td, textDecoration: dimmed ? 'line-through' : 'none' }}>{t.megnevezes}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{t.mennyiseg.toLocaleString('hu-HU')} {t.egyseg}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{t.nettoAr.toLocaleString('hu-HU')} Ft</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{(t.nettoAr * t.mennyiseg).toLocaleString('hu-HU')} Ft</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {ajanlat.statusz === 'RESZBEN_ELFOGADVA' && ajanlat.elfogadottBrutto != null && (
          <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.4)', padding: '0.85rem 1.25rem', borderRadius: 8, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
              <span style={{ color: 'var(--text2)' }}>Ügyfél által elfogadott (nettó):</span>
              <strong>{Number(ajanlat.elfogadottNetto ?? 0).toLocaleString('hu-HU')} Ft</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, paddingTop: 6, borderTop: '1px solid rgba(34,197,94,0.3)', fontSize: '1.05rem' }}>
              <strong style={{ color: '#15803d' }}>Elfogadott bruttó:</strong>
              <strong style={{ color: '#15803d' }}>{Number(ajanlat.elfogadottBrutto).toLocaleString('hu-HU')} Ft</strong>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: '0.78rem', color: 'var(--text2)' }}>
              ({markSet.size}/{tetelek.length} tétel) — a teljes ajánlat bruttó értéke lentebb.
            </p>
          </div>
        )}

        <div style={{ background: 'var(--surface2)', padding: '1rem 1.25rem', borderRadius: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text2)' }}>Nettó:</span>
            <strong>{Number(ajanlat.nettoOsszeg).toLocaleString('hu-HU')} Ft</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
            <span style={{ color: 'var(--text2)' }}>ÁFA ({ajanlat.afaKulcs}%):</span>
            <strong>{(Number(ajanlat.bruttoOsszeg) - Number(ajanlat.nettoOsszeg)).toLocaleString('hu-HU')} Ft</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: '1.05rem' }}>
            <strong>Bruttó:</strong>
            <strong style={{ color: 'var(--accent)' }}>{Number(ajanlat.bruttoOsszeg).toLocaleString('hu-HU')} Ft</strong>
          </div>
        </div>

        {ajanlat.megjegyzes && (
          <div style={{ marginTop: 16, padding: 12, background: 'var(--surface2)', borderRadius: 8 }}>
            <strong>Megjegyzés: </strong>{ajanlat.megjegyzes}
          </div>
        )}
      </div>
    </div>
  )
}

const th: React.CSSProperties = { padding: '0.5rem 0.75rem', textAlign: 'left', fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text2)', fontWeight: 600 }
const td: React.CSSProperties = { padding: '0.5rem 0.75rem', verticalAlign: 'top' }
