import { NextResponse } from 'next/server'
import type { JWTPayload } from '@/lib/jwt'
import { getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, isFeatureEnabled, requiredPlanFor, PLAN_DISPLAY_NAME } from '@/lib/plan'

/**
 * Feature-gate API route-okhoz. A workshop TULAJDONOS előfizetése alapján dönt
 * (a meghívott munkatársak — MECHANIC/RECEPTIONIST — a tulajdonos csomagját öröklik,
 * ezért getWorkshopUserId, nem session.userId). Ha a feature nincs a csomagban (vagy
 * az előfizetés nem aktív), kész 403 választ ad vissza; egyébként null → a route
 * folytatódhat. Használat:
 *
 *   const gate = await featureGuard(session, 'ajanlat')
 *   if (gate) return gate
 */
export async function featureGuard(session: JWTPayload, feature: string): Promise<NextResponse | null> {
  const sub = await getSubscription(getWorkshopUserId(session))
  if (!isFeatureEnabled(sub, feature)) {
    const planName = PLAN_DISPLAY_NAME[requiredPlanFor(feature)]
    return NextResponse.json(
      { error: `Ez a funkció a(z) ${planName} csomagtól érhető el.` },
      { status: 403 },
    )
  }
  return null
}
