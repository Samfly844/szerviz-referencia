import { redirect } from 'next/navigation'
import prisma from '@/lib/prisma'
import ValaszPopup from './ValaszPopup'
import ValaszConfirm from './ValaszConfirm'
import Icon from '@/app/_components/Icon'
import { verifyFelvetelToken } from '@/lib/publicToken'

export default async function ValaszPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ token?: string; valasz?: string }>
}) {
  const { id } = await params
  const { token, valasz } = await searchParams

  if (!token || !valasz || !['elfogadva', 'elutasitva'].includes(valasz)) {
    redirect('/')
  }

  const f = await prisma.felvetel.findUnique({
    where: { id },
    select: { userId: true, statusz: true, rendszam: true },
  })
  if (!f) redirect('/')

  const tokenValid = verifyFelvetelToken(token, f.userId, id)

  const rendszam = f.rendszam

  if (!tokenValid) {
    return (
      <div data-theme="light" style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--bg)', color: 'var(--text)', padding: '1rem',
      }}>
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 'var(--radius)', padding: '2.5rem 2rem',
          boxShadow: 'var(--shadow)', maxWidth: 400, width: '100%', textAlign: 'center',
        }}>
          <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center', color: 'var(--warning)' }}>
            <Icon name="alert" size={48} strokeWidth={1.5} />
          </div>
          <h1 style={{ fontFamily: 'var(--font-display)', margin: '0 0 0.5rem', fontSize: '1.25rem', color: 'var(--text)' }}>Érvénytelen link</h1>
          <p style={{ color: 'var(--text2)', fontSize: '0.9rem', margin: 0 }}>
            Ez a link már nem érvényes vagy lejárt.
          </p>
        </div>
      </div>
    )
  }

  // Már megválaszolt ajánlat: csak a korábbi állapotot mutatjuk (nincs mutáció).
  if (f.statusz === 'elfogadva' || f.statusz === 'elutasitva') {
    return <ValaszPopup elfogadva={f.statusz === 'elfogadva'} rendszam={rendszam} marValaszolt />
  }

  // Még nincs válasz: megerősítő lépés. A mutáció NEM itt (GET render) történik,
  // hanem a ValaszConfirm gombnyomásra küldött POST kérésében — így a
  // link-prefetch / email-scanner nem tud automatikusan válaszolni.
  return (
    <ValaszConfirm
      id={id}
      token={token}
      valasz={valasz as 'elfogadva' | 'elutasitva'}
      rendszam={rendszam}
    />
  )
}
