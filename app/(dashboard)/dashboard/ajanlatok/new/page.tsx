import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { getAjanlatPrefill } from '@/lib/felvetelToAjanlat'
import AjanlatForm from '../_components/AjanlatForm'

export const dynamic = 'force-dynamic'

export default async function NewAjanlatPage({
  searchParams,
}: {
  searchParams: Promise<{ felvetelId?: string }>
}) {
  const { felvetelId } = await searchParams

  const session = await getSession()
  if (!session) redirect('/login')

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!isFeatureEnabled(sub, 'ajanlat')) redirect('/dashboard/ajanlatok')

  if (!felvetelId) return <AjanlatForm mode="new" />

  const prefill = await getAjanlatPrefill(felvetelId, ownerId)

  // Idegen/elavult/törölt felvetelId esetén ne maradjon zavaró, hibás query-vel
  // előtöltetlen üres űrlap — irányítsunk a tiszta új-ajánlat oldalra.
  if (!prefill) redirect('/dashboard/ajanlatok/new')

  return (
    <AjanlatForm mode="new" initialData={prefill} felvetelId={felvetelId} />
  )
}
