import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import { statusLabel, statusColor, pickActiveFelvetel } from '@/lib/felvetelStatus'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import PizzaTracker from './PizzaTracker'

export function generateMetadata(): Metadata {
  return { robots: { index: false, follow: false } }
}

interface PortalAjanlat {
  publicToken: string
  statusz: string
  bruttoOsszeg: unknown // Prisma Decimal — megjelenítés Number()-rel
  ervenyesIg: Date | null
}

interface Felvetel {
  id: string
  statusz: string
  megjegyzes: string | null
  fajlok: string | null
  ajanlat: string | null
  createdAt: Date
  ajanlatok: PortalAjanlat[]
}

interface PortalData {
  userId: string
  rendszam: string
  marka: string
  tipus: string
  evjarat: number | null
  muszakiLejarat: Date | null
  kmOra: number | null
  ugyfelNev: string | null
  user: { name: string | null; company: string | null; phone: string | null }
  felvetelek: Felvetel[]
}

function AjanlatCtaLink({ ajanlat }: { ajanlat: PortalAjanlat }) {
  const jovahagyhato = ajanlat.statusz === 'KIKULVE' && (!ajanlat.ervenyesIg || new Date(ajanlat.ervenyesIg) > new Date())
  return (
    <a href={`/ajanlat/${ajanlat.publicToken}`} style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10,
      background: 'var(--accent-glow)', border: '1px solid var(--border2)',
      borderRadius: 'var(--radius-sm)', padding: '12px 16px', marginTop: 10,
      textDecoration: 'none', color: 'var(--accent)', fontWeight: 700, fontSize: 14,
    }}>
      <span>{jovahagyhato ? 'Tételes ajánlat megtekintése és jóváhagyása' : 'Ajánlat megtekintése'}</span>
      <span style={{ whiteSpace: 'nowrap' }}>{Number(ajanlat.bruttoOsszeg).toLocaleString('hu-HU')} Ft →</span>
    </a>
  )
}

export default async function PortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params

  const auto = await prisma.auto.findUnique({
    where: { portalToken: token },
    select: {
      userId: true,
      rendszam: true,
      marka: true,
      tipus: true,
      evjarat: true,
      muszakiLejarat: true,
      kmOra: true,
      ugyfelNev: true,
      user: { select: { name: true, company: true, phone: true } },
      felvetelek: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          statusz: true,
          megjegyzes: true,
          fajlok: true,
          ajanlat: true,
          createdAt: true,
          ajanlatok: {
            where: { statusz: { not: 'DRAFT' } },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { publicToken: true, statusz: true, bruttoOsszeg: true, ervenyesIg: true },
          },
        },
      },
    },
  }) as PortalData | null

  if (!auto) notFound()

  // Publikus, nem-authentikált GET — a DB-write mellékhatás (dataDeletesAt perzisztálása)
  // itt nem elfogadható, csak a számított érték kell a válaszhoz.
  const sub = await getSubscription(auto.userId, { persistDataDeletesAt: false })
  const premium = isFeatureEnabled(sub, 'customer_portal_tracker')

  // Kiemelt kártya: a legfrissebb, még le nem zárt felvétel (csak Enterprise-nál).
  const aktiv = premium ? pickActiveFelvetel(auto.felvetelek) : null
  const tortenet = aktiv ? auto.felvetelek.filter((f) => f.id !== aktiv.id) : auto.felvetelek

  let aktivFiles: Array<{ url: string; tipus: string }> = []
  try { if (aktiv?.fajlok) aktivFiles = JSON.parse(aktiv.fajlok) } catch {}

  const szerviz = auto.user.company || auto.user.name || 'Szerviz'

  return (
    <div data-theme="light" style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'var(--font-body, system-ui, sans-serif)' }}>
      <header style={{
        background: 'var(--surface)',
        borderBottom: '1px solid var(--border)',
        padding: '18px 24px',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
      }}>
        <div style={{
          width: 38, height: 38, borderRadius: 10,
          background: 'linear-gradient(135deg, var(--accent), var(--accent2))',
          display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
          boxShadow: 'var(--shadow-blue)',
        }}>
          <Icon name="wrench" size={20} />
        </div>
        <div>
          <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '1.5px', fontWeight: 700 }}>Szerviz VideoCheck</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{szerviz}</div>
        </div>
      </header>

      <main style={{ maxWidth: 760, margin: '0 auto', padding: '28px 16px' }}>
        <div style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius)',
          padding: 24,
          marginBottom: 20,
          boxShadow: 'var(--shadow)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
            <div style={{
              width: 54, height: 54, borderRadius: 12,
              background: 'var(--accent-glow)',
              border: '1px solid var(--border2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)',
            }}>
              <Icon name="car" size={28} />
            </div>
            <div>
              <div style={{ fontFamily: 'var(--font-display, inherit)', fontSize: 24, fontWeight: 800, letterSpacing: 1, color: 'var(--text)' }}>{auto.rendszam}</div>
              <div style={{ color: 'var(--text2)', fontSize: 14 }}>{auto.marka} {auto.tipus}{auto.evjarat ? ` (${auto.evjarat})` : ''}</div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
            {auto.kmOra && (
              <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 14px' }}>
                <div style={{ fontSize: 10, color: 'var(--text3)', marginBottom: 2, fontWeight: 700, letterSpacing: '0.5px' }}>KM ÓRAÁLLÁS</div>
                <div style={{ fontWeight: 700, color: 'var(--text)' }}>{auto.kmOra.toLocaleString('hu-HU')} km</div>
              </div>
            )}
            {auto.muszakiLejarat && (
              <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 14px' }}>
                <div style={{ fontSize: 10, color: 'var(--text3)', marginBottom: 2, fontWeight: 700, letterSpacing: '0.5px' }}>MŰSZAKI LEJÁRAT</div>
                <div style={{ fontWeight: 700, color: 'var(--text)' }}>{new Date(auto.muszakiLejarat).toLocaleDateString('hu-HU')}</div>
              </div>
            )}
            {auto.ugyfelNev && (
              <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 14px' }}>
                <div style={{ fontSize: 10, color: 'var(--text3)', marginBottom: 2, fontWeight: 700, letterSpacing: '0.5px' }}>TULAJDONOS</div>
                <div style={{ fontWeight: 700, color: 'var(--text)' }}>{auto.ugyfelNev}</div>
              </div>
            )}
          </div>
        </div>

        {aktiv && (
          <section style={{
            background: 'var(--surface)', border: '1px solid var(--border2)',
            borderRadius: 'var(--radius)', padding: 24, marginBottom: 20, boxShadow: 'var(--shadow)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '1.5px', fontWeight: 700 }}>
                Aktuális javítás
              </div>
              <div style={{ fontSize: 13, color: 'var(--text2)' }}>
                {new Date(aktiv.createdAt).toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' })}
              </div>
            </div>
            <PizzaTracker statusz={aktiv.statusz} />
            {aktivFiles.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
                {aktivFiles.filter((x) => x.tipus === 'kep').slice(0, 4).map((img, i) => (
                  <a key={i} href={img.url} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- R2 presigned URL; next/image inkompatibilis lejáró aláírt URL-ekkel */}
                    <img src={img.url} alt="" style={{ width: 80, height: 60, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }} />
                  </a>
                ))}
                {aktivFiles.filter((x) => x.tipus === 'video').map((v, i) => (
                  <a key={i} href={v.url} target="_blank" rel="noopener noreferrer"
                    style={{ width: 80, height: 60, background: 'linear-gradient(135deg, var(--accent), var(--accent-deep))', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', textDecoration: 'none' }}>
                    <Icon name="play" size={22} />
                  </a>
                ))}
              </div>
            )}
            {aktiv.ajanlatok[0] && <AjanlatCtaLink ajanlat={aktiv.ajanlatok[0]} />}
          </section>
        )}

        {/* Ha minden felvétel a kiemelt (aktív) kártyán van, a törtenet-szekció felesleges és
            félrevezető ("0 felvétel" + üres állapot) — teljesen elrejtjük. Ha viszont nincs
            aktív kártya sem és felvétel sincs, az eredeti üres-állapot továbbra is megjelenik. */}
        {!(tortenet.length === 0 && aktiv) && (
          <>
            <h2 style={{ fontFamily: 'var(--font-display, inherit)', fontSize: 17, fontWeight: 700, margin: '0 0 14px', color: 'var(--text)' }}>
              Szerviztörténet ({tortenet.length} felvétel)
            </h2>

            {tortenet.length === 0 ? (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: 32, textAlign: 'center', color: 'var(--text2)' }}>
                Még nincs rögzített felvétel ehhez az autóhoz.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {tortenet.map((f) => {
                  const files = f.fajlok ? JSON.parse(f.fajlok) as Array<{ url: string; tipus: string }> : []
                  const kepek = files.filter(x => x.tipus === 'kep')
                  const videok = files.filter(x => x.tipus === 'video')
                  let ajanlat: { osszeg?: number; leiras?: string; tetelek?: { leiras: string; osszeg: number }[] } | null = null
                  try { if (f.ajanlat) ajanlat = JSON.parse(f.ajanlat) } catch {}

                  return (
                    <div key={f.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', overflow: 'hidden', boxShadow: 'var(--shadow)' }}>
                      <div style={{ padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)' }}>
                        <div style={{ fontSize: 13, color: 'var(--text2)' }}>
                          {new Date(f.createdAt).toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' })}
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 6, padding: '4px 10px', background: `${statusColor(f.statusz)}20`, color: statusColor(f.statusz) }}>
                          {statusLabel(f.statusz)}
                        </span>
                      </div>

                      {(kepek.length > 0 || videok.length > 0) && (
                        <div style={{ padding: '12px 20px', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {kepek.slice(0, 4).map((img, i) => (
                            <a key={i} href={img.url} target="_blank" rel="noopener noreferrer">
                              {/* eslint-disable-next-line @next/next/no-img-element -- R2 presigned URL (lejáró aláírt URL); next/image optimizer inkompatibilis presigned/expiring URL-ekkel */}
                              <img src={img.url} alt="" style={{ width: 80, height: 60, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }} />
                            </a>
                          ))}
                          {videok.map((v, i) => (
                            <a key={i} href={v.url} target="_blank" rel="noopener noreferrer"
                              style={{ width: 80, height: 60, background: 'linear-gradient(135deg, var(--accent), var(--accent-deep))', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', textDecoration: 'none' }}>
                              <Icon name="play" size={22} />
                            </a>
                          ))}
                        </div>
                      )}

                      {(f.megjegyzes || ajanlat || (premium && f.ajanlatok[0])) && (
                        <div style={{ padding: '12px 20px', paddingTop: 0 }}>
                          {f.megjegyzes && (
                            <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--text2)', lineHeight: 1.55 }}>{f.megjegyzes}</p>
                          )}
                          {!(premium && f.ajanlatok[0]) && ajanlat && ajanlat.osszeg && (
                            <div style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 'var(--radius-sm)', padding: '10px 14px' }}>
                              {ajanlat.tetelek && ajanlat.tetelek.length > 0 && (
                                <div style={{ marginBottom: 6 }}>
                                  {ajanlat.tetelek.map((t, i) => (
                                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text2)', padding: '2px 0' }}>
                                      <span>{t.leiras}</span>
                                      <span style={{ fontWeight: 600, marginLeft: 12 }}>{t.osszeg.toLocaleString('hu-HU')} Ft</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <span style={{ fontWeight: 700, color: 'var(--success)', fontSize: 15 }}>
                                Ajánlat: {ajanlat.osszeg.toLocaleString('hu-HU')} Ft
                              </span>
                              {ajanlat.leiras && <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text2)' }}>{ajanlat.leiras}</p>}
                            </div>
                          )}
                          {premium && f.ajanlatok[0] && <AjanlatCtaLink ajanlat={f.ajanlatok[0]} />}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}

        {auto.user.phone && (
          <div style={{ marginTop: 24, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: 20, textAlign: 'center', boxShadow: 'var(--shadow)' }}>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 8 }}>Kérdése van? Hívja a szervizt:</div>
            <a href={`tel:${auto.user.phone}`} style={{ fontSize: 18, fontWeight: 700, color: 'var(--accent)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Icon name="phone" size={18} />
              {auto.user.phone}
            </a>
          </div>
        )}
      </main>
    </div>
  )
}
