import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import MunkakWorkspace from './MunkakWorkspace'
import type { MunkaItem } from './types'

export const metadata = { title: 'Munkák – Szerviz VideoCheck' }

export default async function MunkakPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive) redirect('/')

  const canCreate = canAccess(sub, 'felvetelek_new')
  const ownerId = getWorkshopUserId(session)

  const rawFelvetelek = await prisma.felvetel.findMany({
    where: { userId: ownerId },
    orderBy: { createdAt: 'desc' },
    take: 300,
    select: {
      id: true, rendszam: true, ugyfelNev: true, ugyfelEmail: true,
      ugyfelTelefon: true, statusz: true, createdAt: true,
      fajlok: true, checklist: true, ajanlat: true,
      tipus: true, kategoria: true, megjegyzes: true, keszito: true,
    },
  })

  const munkak: MunkaItem[] = rawFelvetelek.map((f) => {
    let fajlokArr: unknown[] = []
    let checklistData: { tetelek?: { allapot?: string }[] } | null = null
    let ajanlatData: { osszeg?: number } | null = null
    try { fajlokArr = f.fajlok ? JSON.parse(f.fajlok) : [] } catch { /* ignore */ }
    try { checklistData = f.checklist ? JSON.parse(f.checklist) : null } catch { /* ignore */ }
    try { ajanlatData = f.ajanlat ? JSON.parse(f.ajanlat) : null } catch { /* ignore */ }

    const tetelek = checklistData?.tetelek ?? []
    const kesz = tetelek.filter((t) => t.allapot === 'ok' || t.allapot === 'hiba').length

    return {
      id: f.id,
      rendszam: f.rendszam,
      ugyfelNev: f.ugyfelNev,
      ugyfelEmail: f.ugyfelEmail,
      ugyfelTelefon: f.ugyfelTelefon,
      statusz: f.statusz,
      createdAt: f.createdAt.toISOString(),
      fajlokCount: fajlokArr.length,
      checklistProgress: tetelek.length > 0 ? { kesz, osszes: tetelek.length } : null,
      ajanlatOsszeg: ajanlatData?.osszeg ?? null,
      tipus: f.tipus,
      kategoria: f.kategoria,
      megjegyzes: f.megjegyzes,
      keszito: f.keszito,
    }
  })

  return (
    <MunkakWorkspace initialMunkak={munkak} canCreate={canCreate} />
  )
}
