import prisma from './prisma'
import { Plan, PLAN_LEVELS, getPlanLimits, TRIAL_TOTAL_DAYS, TRIAL_PRO_DAYS, type PlanLimits } from './pricing'

// Tiszta árazás/csomag konfig külön modulban (kliens is importálhatja).
export * from './pricing'

export type SubStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'EXPIRED'

// Próbaidőszak aktuális szakasza (lásd TRIAL_PRO_DAYS / TRIAL_TOTAL_DAYS).
export type TrialPhase = 'PRO' | 'STARTER'

export interface SubscriptionInfo {
  plan: Plan
  // A ténylegesen érvényes csomag a jogosultság-/limit-számításhoz.
  // Nem-trial esetén = plan. Aktív trial alatt a fázistól függ:
  // Pro-szakasz → PROFESSIONAL, Starter-szakasz → VIDEOCHECK.
  effectivePlan: Plan
  trialPhase: TrialPhase | null    // csak aktív TRIAL alatt értelmezett
  status: SubStatus
  trialEndsAt: Date
  trialProEndsAt: Date | null      // a Pro-szakasz vége (trialEndsAt − (TOTAL−PRO) nap)
  proTrialDaysLeft: number | null  // hátralévő Pro-napok (Starter-szakaszban 0)
  currentPeriodEnd: Date | null
  isActive: boolean
  trialDaysLeft: number | null
  dataDeletesAt: Date | null
  dataDaysLeft: number | null
  pendingPlan: string | null       // ütemezett leváltás célcsomagja
  pendingPlanAt: Date | null       // mikor lép életbe
  stripeCustomerId?: string | null
  stripeSubscriptionId?: string | null
  setupFeePaid: boolean
  addonsRaw: unknown               // Subscription.addons JSON (for add-on checks)
}

const DAY_MS = 1000 * 60 * 60 * 24

interface TrialPhaseResult {
  phase: TrialPhase | null         // null = a próbaidőszak lejárt
  effectivePlan: Plan
  proEndsAt: Date | null           // a Pro-szakasz vége
  proDaysLeft: number | null       // hátralévő Pro-napok (Starter-szakaszban 0)
}

/**
 * Egy aktív próbaidőszak fázisának kiszámítása a `trialEndsAt` (a 30 napos ablak
 * vége) alapján. A Pro-szakasz a kezdettől TRIAL_PRO_DAYS napig tart, ami
 * `trialEndsAt`-ból visszafelé (TRIAL_TOTAL_DAYS − TRIAL_PRO_DAYS) nap. Pure
 * függvény — tesztelhető prisma nélkül.
 */
export function trialPhaseFor(trialEndsAt: Date, now: Date = new Date()): TrialPhaseResult {
  // Lejárt próbaidő → nincs fázis, az effektív csomag a tárolt (TRIAL) marad.
  if (trialEndsAt <= now) {
    return { phase: null, effectivePlan: 'TRIAL', proEndsAt: null, proDaysLeft: null }
  }
  const starterDays = TRIAL_TOTAL_DAYS - TRIAL_PRO_DAYS
  const proEndsAt = new Date(trialEndsAt.getTime() - starterDays * DAY_MS)
  if (now < proEndsAt) {
    return {
      phase: 'PRO',
      effectivePlan: 'PROFESSIONAL',
      proEndsAt,
      proDaysLeft: Math.ceil((proEndsAt.getTime() - now.getTime()) / DAY_MS),
    }
  }
  // 14. nap után, de a 30 napos ablakon belül → Starter szint.
  return { phase: 'STARTER', effectivePlan: 'VIDEOCHECK', proEndsAt, proDaysLeft: 0 }
}

// ============================================================================
// FEATURE GATING — EGYETLEN FORRÁS: feature → minimum csomag, amely eléri
// ============================================================================
// A csomagok szigorúan hierarchikusak (Starter < Pro < Enterprise), ezért a
// gate egyetlen küszöb: a feature elérhető, ha az effektív csomag szintje >= a
// minimumáénak. Két accessor olvas erről a térképről, eltérő ismeretlen-kulcs
// alapértékkel:
//   • canAccess (nav/sidebar) — ismeretlen kulcs NYITOTT,
//   • isFeatureEnabled (backend gate) — ismeretlen kulcs ZÁRT (fail-safe).
// Belső kódok: VIDEOCHECK=Starter, PROFESSIONAL=Pro, PREMIUM=Enterprise.
const FEATURE_MIN_PLAN: Record<string, Exclude<Plan, 'TRIAL'>> = {
  // Starter (és felette) — nav-menüpontok + alap-képességek
  videocheck: 'VIDEOCHECK',
  statistics: 'VIDEOCHECK',
  customers: 'VIDEOCHECK',
  felvetelek_new: 'VIDEOCHECK',
  autok: 'VIDEOCHECK',
  upload: 'VIDEOCHECK',
  appointments: 'VIDEOCHECK',
  videocheck_basic: 'VIDEOCHECK',
  customer_crm: 'VIDEOCHECK',
  booking_basic: 'VIDEOCHECK',
  worksheet_basic: 'VIDEOCHECK',
  // Pro (és felette)
  ajanlat: 'PROFESSIONAL',
  alkatreszek: 'PROFESSIONAL',
  szamlak: 'PROFESSIONAL',
  videocheck_templates: 'PROFESSIONAL',
  munkalap_templates: 'PROFESSIONAL',
  workflow_automation: 'PROFESSIONAL',
  sms_communication: 'PROFESSIONAL',
  calendar_sync: 'PROFESSIONAL',
  analytics_revenue: 'PROFESSIONAL',
  // Enterprise
  advanced_analytics: 'PREMIUM',
  multi_user: 'PREMIUM',
  ai_modules: 'PREMIUM',
  white_label: 'PREMIUM',
  multi_location: 'PREMIUM',
  api_access: 'PREMIUM',
  priority_support: 'PREMIUM',
  customer_portal_tracker: 'PREMIUM',
  felvetel_status_notification: 'PREMIUM',
}

// Egy feature minimum-szintje a hierarchiában (undefined = ismeretlen kulcs).
function minLevelFor(feature: string): number | undefined {
  const plan = FEATURE_MIN_PLAN[feature]
  return plan === undefined ? undefined : PLAN_LEVELS[plan]
}

const DATA_RETENTION_DAYS = 30

export async function getSubscription(
  userId: string,
  _opts?: { persistDataDeletesAt?: boolean },
): Promise<SubscriptionInfo | null> {
  // ── REFERENCIA / DEMO BUILD ────────────────────────────────────────────────
  // A fizetési és a 3-csomagos (tier) rendszer ki van kapcsolva. Minden fiók
  // teljes Enterprise (PREMIUM) hozzáférést kap, lejárat és limitek nélkül — így
  // a termék összes funkciója fizetési fal nélkül bemutatható. A DB Subscription
  // sora (ha egyáltalán van) nem befolyásolja a jogosultságot; csak a meglévő
  // stripe-azonosítókat/add-on adatokat olvassuk vissza kompatibilitás céljából.
  const sub = await prisma.subscription.findUnique({ where: { userId } })
  const now = new Date()
  const farFuture = new Date(now.getTime() + 100 * 365 * DAY_MS)

  return {
    plan: 'PREMIUM',
    effectivePlan: 'PREMIUM',
    trialPhase: null,
    status: 'ACTIVE',
    trialEndsAt: farFuture,
    trialProEndsAt: null,
    proTrialDaysLeft: null,
    currentPeriodEnd: farFuture,
    isActive: true,
    trialDaysLeft: null,
    dataDeletesAt: null,
    dataDaysLeft: null,
    pendingPlan: null,
    pendingPlanAt: null,
    stripeCustomerId: sub?.stripeCustomerId ?? null,
    stripeSubscriptionId: sub?.stripeSubscriptionId ?? null,
    setupFeePaid: true,
    addonsRaw: sub?.addons ?? [],
  }
}

// A jogosultság-/limit-számítás alapja: aktív trial alatt a fázis szerinti
// effektív csomag (Pro vagy Starter), egyébként a tárolt csomag.
function planForGating(sub: SubscriptionInfo): Plan {
  return sub.effectivePlan ?? sub.plan
}

export function canAccess(_sub: SubscriptionInfo | null, _feature: string): boolean {
  // REFERENCIA/DEMO: a csomag-kapuzás kikapcsolva — minden funkció elérhető.
  return true
}

/**
 * A legalacsonyabb csomag, ami eléri a megnevezett feature-t (FEATURE_MIN_PLAN).
 * A sidebar lock-feliratához: így a tooltip mindig a tényleges szinthez illő csomagnevet mutatja.
 * Ismeretlen kulcs → a legalacsonyabb csomag (VIDEOCHECK).
 */
export function requiredPlanFor(feature: string): Exclude<Plan, 'TRIAL'> {
  return FEATURE_MIN_PLAN[feature] ?? 'VIDEOCHECK'
}

type LimitedResource = 'users' | 'videos' | 'storage' | 'locations'

const RESOURCE_TO_LIMIT: Record<LimitedResource, keyof PlanLimits> = {
  users: 'users',
  videos: 'videosPerMonth',
  storage: 'storageGB',
  locations: 'locations',
}

/**
 * Megengedett-e még egy erőforrás-egység felvétele (a `current` jelenlegi darabszám/mennyiség mellett).
 * null limit = korlátlan → mindig true. Inaktív előfizetés → false.
 */
export function canExceed(_sub: SubscriptionInfo | null, _resource: LimitedResource, _current: number): boolean {
  // REFERENCIA/DEMO: nincsenek csomag-limitek — minden erőforrás korlátlan.
  return true
}

/**
 * Engedélyezett-e a megnevezett feature az előfizetés csomagjában.
 * Aktív TRIAL alatt a fázis dönt: a Pro-szakaszban (1–14. nap) a Pro-funkciók is
 * elérhetők, a Starter-szakaszban (15–30. nap) már csak a Starter-szint. Az
 * Enterprise-only funkciók (ai_modules, white_label, …) próbaidő alatt zárva.
 * Ismeretlen feature → false (fail-safe).
 */
export function isFeatureEnabled(_sub: SubscriptionInfo | null, _feature: string): boolean {
  // REFERENCIA/DEMO: a feature-gating kikapcsolva — minden funkció engedélyezett.
  return true
}
