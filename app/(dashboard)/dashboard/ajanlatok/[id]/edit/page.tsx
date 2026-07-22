import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import prisma from '@/lib/prisma'
import AjanlatForm from '../../_components/AjanlatForm'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ id: string }>
}

export default async function AjanlatEditPage({ params }: Props) {
  const { id } = await params
  const session = await getSession()
  if (!session) redirect('/login')

  const userId = getWorkshopUserId(session)
  const sub = await getSubscription(userId)
  if (!isFeatureEnabled(sub, 'ajanlat')) redirect('/dashboard/ajanlatok')
  const ajanlat = await prisma.ajanlat.findFirst({ where: { id, userId } })
  if (!ajanlat) return notFound()

  // Kiküldött ajánlat nem szerkeszthető
  if (ajanlat.statusz !== 'DRAFT') redirect(`/dashboard/ajanlatok/${id}`)

  let tetelek = []
  try { tetelek = JSON.parse(ajanlat.tetelek) } catch { tetelek = [] }

  return (
    <AjanlatForm
      mode="edit"
      id={id}
      initialData={{
        ugyfelNev: ajanlat.ugyfelNev,
        ugyfelEmail: ajanlat.ugyfelEmail,
        ugyfelTelefon: ajanlat.ugyfelTelefon,
        rendszam: ajanlat.rendszam,
        ervenyesIg: ajanlat.ervenyesIg,
        megjegyzes: ajanlat.megjegyzes,
        afaKulcs: ajanlat.afaKulcs,
        tetelek,
      }}
    />
  )
}
