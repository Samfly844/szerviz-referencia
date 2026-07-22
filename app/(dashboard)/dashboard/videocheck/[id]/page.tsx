import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import SendButton from './SendButton'
import MediaGallery from './MediaGallery'
import PrintMunkalapButton from './PrintMunkalapButton'
import FelvetelAdatokForm from './FelvetelAdatokForm'
import FelvetelAdatokReadonly from './FelvetelAdatokReadonly'
import ManagerApproval from './ManagerApproval'
import BackButton from '@/app/_components/BackButton'
import Icon from '@/app/_components/Icon'
import { statusBadgeClass, statusLabel } from '@/lib/felvetelStatus'
import { AJANLAT_STATUS_LABEL } from '@/lib/ajanlatStatus'

// Korrupt/nem-JSON mezőtartalom nem döntheti össze a részletoldalt (WR-08):
// hibás adatnál null-t adunk vissza, a mező üresként renderelődik.
function safeJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export default async function FelvetelDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession()
  if (!session) redirect('/login')

  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive) redirect('/')
  if (!canAccess(sub, 'videocheck')) redirect('/')

  const isOwner = session.role === 'OWNER'

  const { id } = await params
  // Egységes workshop-szkópolás (WR-05): a munkák lista (munkak/page.tsx) is
  // getWorkshopUserId-vel listáz — session.userId-vel a munkatárs a listából
  // megnyitott felvételre 404-et kapott volna.
  const f = await prisma.felvetel.findUnique({
    where: { id, userId: getWorkshopUserId(session) },
    include: {
      auto: true,
      ajanlatok: {
        orderBy: { createdAt: 'desc' },
        select: { id: true, statusz: true, bruttoOsszeg: true, createdAt: true },
      },
    },
  })

  if (!f) notFound()

  const fajlok = safeJson<Array<{ url: string; tipus: string; public_id?: string; uploadedById?: string; uploadedByName?: string }>>(f.fajlok) ?? []
  const ertekeles = safeJson<{ csillag?: number; szoveg?: string }>(f.ertekeles)
  const ajanlat = safeJson<{
    osszeg?: number
    leiras?: string
    ervenyesig?: string
    afaKulcs?: number
    tetelek?: { leiras: string; mennyiseg?: number; egyseg?: string; nettoAr?: number; osszeg: number }[]
  }>(f.ajanlat)
  const megtekintetteDatum = f.megtekintetteDatum
  const cls = statusBadgeClass(f.statusz)
  const label = statusLabel(f.statusz)

  return (
    <>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <BackButton fallback="/dashboard/munkak" />
          <div>
            <div className="page-title" style={{ fontFamily: 'var(--font-display)', letterSpacing: 1 }}>
              {f.rendszam}
            </div>
            <div className="page-subtitle">{f.ugyfelNev || 'Névtelen ügyfél'}</div>
            {f.createdByName && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text2)', marginTop: 2 }}>
                Rögzítette: <strong style={{ color: 'var(--text)' }}>{f.createdByName}</strong>
              </div>
            )}
          </div>
          <span className={`badge ${cls}`}>{label}</span>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
          <Link href={`/dashboard/ajanlatok/new?felvetelId=${f.id}`} className="btn btn-ghost btn-sm">
            <Icon name="receipt" size={14} /> Teljes árajánlat
          </Link>
          <PrintMunkalapButton felvetelId={f.id} />
          <SendButton felvetelId={f.id} ugyfelEmail={f.ugyfelEmail ?? null} ugyfelTelefon={f.ugyfelTelefon ?? null} />
        </div>
      </div>

      <div className="page-body">
        <div className="split-2-1">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {canAccess(sub, 'felvetelek_new') ? (
              <FelvetelAdatokForm
                felvetelId={f.id}
                initial={{
                  rendszam: f.rendszam,
                  alvazsszam: f.alvazsszam ?? '',
                  ugyfelNev: f.ugyfelNev ?? '',
                  ugyfelEmail: f.ugyfelEmail ?? '',
                  ugyfelTelefon: f.ugyfelTelefon ?? '',
                  keszito: f.keszito ?? '',
                  kesziteTelefon: f.kesziteTelefon ?? '',
                  megjegyzes: f.megjegyzes ?? '',
                  belsoMegjegyzes: f.belsoMegjegyzes ?? '',
                  kategoria: f.kategoria ?? '',
                  statusz: f.statusz ?? 'uj',
                  ajanlat,
                  isMajorWork: f.isMajorWork,
                }}
              />
            ) : (
              <div className="card">
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>Adatok</div>
                <FelvetelAdatokReadonly
                  showMegjegyzes={false}
                  f={{
                    rendszam: f.rendszam,
                    kategoria: f.kategoria,
                    alvazsszam: f.alvazsszam,
                    ugyfelNev: f.ugyfelNev,
                    ugyfelEmail: f.ugyfelEmail,
                    ugyfelTelefon: f.ugyfelTelefon,
                    keszito: f.keszito,
                    kesziteTelefon: f.kesziteTelefon,
                    createdAt: f.createdAt.toISOString(),
                    updatedAt: f.updatedAt.toISOString(),
                    megjegyzes: f.megjegyzes,
                  }}
                />
              </div>
            )}

            {f.megjegyzes && (
              <div className="card">
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.5rem' }}>Megjegyzés</div>
                <p style={{ color: 'var(--text2)', fontSize: '0.9rem', lineHeight: 1.6 }}>{f.megjegyzes}</p>
              </div>
            )}

            {f.belsoMegjegyzes && (
              <div className="card" style={{ borderColor: 'rgba(139,92,246,0.3)', background: 'rgba(139,92,246,0.04)' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="lock" size={14} />
                  Belső megjegyzés
                  <span style={{ fontSize: '0.7rem', fontWeight: 400, color: 'var(--text3)', marginLeft: 4 }}>csak csapat látja</span>
                </div>
                <p style={{ color: 'var(--text2)', fontSize: '0.9rem', lineHeight: 1.6 }}>{f.belsoMegjegyzes}</p>
              </div>
            )}

            {f.ugyfelValasz && (
              <div className="card" style={{ borderColor: 'rgba(0,212,170,0.3)', background: 'rgba(0,212,170,0.04)' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.5rem', color: 'var(--success)' }}>
                  Ügyfél válasza
                </div>
                <p style={{ color: 'var(--text2)', fontSize: '0.9rem', lineHeight: 1.6 }}>{f.ugyfelValasz}</p>
                {ertekeles && ertekeles.csillag && (
                  <div style={{ marginTop: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ color: 'var(--warning)', display: 'inline-flex', gap: 2 }}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Icon key={i} name="star" size={14} fill={i < (ertekeles.csillag ?? 0)} />
                      ))}
                    </span>
                    {ertekeles.szoveg && <span style={{ fontSize: '0.875rem', color: 'var(--text2)' }}>{ertekeles.szoveg}</span>}
                  </div>
                )}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {fajlok.length > 0 && (
              <div className="card">
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>
                  Feltöltött fájlok ({fajlok.length})
                </div>
                <MediaGallery fajlok={fajlok} />
              </div>
            )}

            {f.auto && (
              <div className="card">
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="car" size={16} />
                  Autó
                </div>
                <div style={{ fontSize: '0.875rem', color: 'var(--text2)' }}>
                  <div><strong style={{ color: 'var(--text)' }}>{f.auto.marka} {f.auto.tipus}</strong></div>
                  {f.auto.evjarat && <div>{f.auto.evjarat}</div>}
                  {f.auto.muszakiLejarat && (
                    <div style={{ marginTop: '0.25rem' }}>
                      Műszaki: <strong>{new Date(f.auto.muszakiLejarat).toLocaleDateString('hu-HU')}</strong>
                    </div>
                  )}
                </div>
                <Link href="/dashboard/munkak" className="btn btn-ghost btn-sm btn-full" style={{ marginTop: '0.75rem' }}>
                  Munkák
                </Link>
              </div>
            )}

            {/* VID-P3: Belső jóváhagyás — csak OWNER látja */}
            {isOwner && canAccess(sub, 'felvetelek_new') && (
              <ManagerApproval felvetelId={f.id} currentStatusz={f.statusz} />
            )}

            {/* Megtekintés */}
            <div className="card">
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.75rem' }}>
                Ügyfél visszajelzés
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', marginBottom: '0.5rem' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
                  background: megtekintetteDatum ? 'var(--success)' : 'var(--text2)' }} />
                {megtekintetteDatum ? (
                  <span>Megnézte: <strong>{new Date(megtekintetteDatum).toLocaleString('hu-HU')}</strong></span>
                ) : (
                  <span style={{ color: 'var(--text2)' }}>Még nem nyitotta meg</span>
                )}
              </div>
            </div>

            {/* Ajánlat */}
            {ajanlat && (
              <div className="card" style={{
                borderColor: f.statusz === 'elfogadva' ? 'rgba(22,163,74,.4)' :
                             f.statusz === 'elutasitva' ? 'rgba(220,38,38,.4)' : 'rgba(234,179,8,.3)',
              }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="money" size={16} />
                  Ajánlat
                </div>
                {ajanlat.tetelek && ajanlat.tetelek.length > 0 ? (
                  <div style={{ marginBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, marginBottom: '0.5rem' }}>
                      {ajanlat.tetelek.map((t, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', borderBottom: '1px solid var(--border)', fontSize: '0.8125rem' }}>
                          <span style={{ color: 'var(--text)' }}>
                            {t.leiras}
                            {t.mennyiseg && t.mennyiseg !== 1 ? <span style={{ color: 'var(--text3)' }}> × {t.mennyiseg}{t.egyseg ? ` ${t.egyseg}` : ''}</span> : null}
                          </span>
                          <span style={{ fontWeight: 600, whiteSpace: 'nowrap', marginLeft: 12 }}>{t.osszeg.toLocaleString('hu-HU')} Ft</span>
                        </div>
                      ))}
                    </div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 700, textAlign: 'right' }}>
                      {(ajanlat.osszeg ?? 0).toLocaleString('hu-HU')} Ft
                    </div>
                  </div>
                ) : ajanlat.osszeg && (
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.25rem' }}>
                    {ajanlat.osszeg.toLocaleString('hu-HU')} Ft
                  </div>
                )}
                {ajanlat.leiras && (
                  <div style={{ fontSize: '0.875rem', color: 'var(--text2)', marginBottom: '0.5rem', lineHeight: 1.5 }}>
                    {ajanlat.leiras}
                  </div>
                )}
                {ajanlat.ervenyesig && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>
                    Érvényes: {new Date(ajanlat.ervenyesig).toLocaleDateString('hu-HU')}
                  </div>
                )}
                <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
                  {f.statusz === 'elfogadva' && <span style={{ color: 'var(--success)', fontWeight: 600, fontSize: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}><Icon name="check" size={13} strokeWidth={3} />Ügyfél elfogadta</span>}
                  {f.statusz === 'elutasitva' && <span style={{ color: 'var(--danger)', fontWeight: 600, fontSize: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}><Icon name="x" size={13} strokeWidth={3} />Ügyfél elutasította</span>}
                  {f.statusz === 'kikulve' && <span style={{ color: 'var(--warning)', fontWeight: 600, fontSize: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}><Icon name="clock" size={13} />Válaszra vár</span>}
                </div>
                <Link
                  href={`/dashboard/ajanlatok/new?felvetelId=${f.id}`}
                  className="btn btn-ghost btn-sm btn-full"
                  style={{ marginTop: '0.5rem' }}
                >
                  <Icon name="receipt" size={13} /> Konvertálás teljes árajánlattá
                </Link>
              </div>
            )}

            {f.ajanlatok.length > 0 && (
              <div className="card">
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="receipt" size={16} />
                  Árajánlatok ({f.ajanlatok.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {f.ajanlatok.map(a => (
                    <Link
                      key={a.id}
                      href={`/dashboard/ajanlatok/${a.id}`}
                      className="btn btn-ghost btn-sm"
                      style={{ justifyContent: 'space-between', width: '100%' }}
                    >
                      <span>#{a.id.slice(0, 8).toUpperCase()}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ color: 'var(--text2)' }}>{AJANLAT_STATUS_LABEL[a.statusz] ?? a.statusz}</span>
                        <strong>{Number(a.bruttoOsszeg).toLocaleString('hu-HU')} Ft</strong>
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </>
  )
}
