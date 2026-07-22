import { notFound } from 'next/navigation'
import prisma from '@/lib/prisma'
import AjanlatPublicView from './AjanlatPublicView'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ token: string }>
}

export default async function PublicAjanlatPage({ params }: Props) {
  const { token } = await params

  const ajanlat = await prisma.ajanlat.findUnique({
    where: { publicToken: token },
    include: {
      felvetel: { select: { fajlok: true } },
    },
  })
  if (!ajanlat) return notFound()

  const owner = await prisma.user.findUnique({
    where: { id: ajanlat.userId },
    select: { name: true, company: true, email: true, phone: true },
  })

  let tetelek: Array<{ megnevezes: string; mennyiseg: number; egyseg: string; nettoAr: number; afaKulcs: number }> = []
  try { tetelek = JSON.parse(ajanlat.tetelek) } catch { tetelek = [] }

  // Korábbi (részleges) elfogadáskor rögzített tétel-választás
  let valasztott: number[] | null = null
  if (ajanlat.valasztottTetelek) {
    try {
      const arr = JSON.parse(ajanlat.valasztottTetelek)
      if (Array.isArray(arr)) valasztott = arr.filter((n: unknown): n is number => typeof n === 'number')
    } catch { valasztott = null }
  }

  const ervenyes = ajanlat.ervenyesIg ? new Date(ajanlat.ervenyesIg).toISOString() : null
  const lejart = ajanlat.ervenyesIg ? ajanlat.ervenyesIg < new Date() : false

  // Felvétel médiaanyagainak kinyerése (képek/videók a public preview-hoz)
  let mediaFajlok: Array<{ url: string; tipus: string }> = []
  try {
    const rawFajlok = ajanlat.felvetel?.fajlok
    if (rawFajlok) mediaFajlok = JSON.parse(rawFajlok)
  } catch { mediaFajlok = [] }

  return (
    <div data-theme="light" style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <AjanlatPublicView
        token={token}
        ajanlat={{
          id: ajanlat.id,
          ugyfelNev: ajanlat.ugyfelNev,
          rendszam: ajanlat.rendszam,
          tetelek,
          nettoOsszeg: ajanlat.nettoOsszeg.toString(),
          bruttoOsszeg: ajanlat.bruttoOsszeg.toString(),
          afaKulcs: ajanlat.afaKulcs,
          statusz: lejart ? 'LEJART' : ajanlat.statusz,
          ervenyesIg: ervenyes,
          megjegyzes: ajanlat.megjegyzes,
          createdAt: ajanlat.createdAt.toISOString(),
          alairva: ajanlat.alairva,
          mediaFajlok,
          valasztott,
          elfogadottNetto: ajanlat.elfogadottNetto?.toString() ?? null,
          elfogadottBrutto: ajanlat.elfogadottBrutto?.toString() ?? null,
        }}
        szerviz={{
          name: owner?.company || owner?.name || '',
          email: owner?.email || '',
          phone: owner?.phone || '',
        }}
      />
    </div>
  )
}
