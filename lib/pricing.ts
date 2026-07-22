// Tiszta, prisma-mentes árazás/csomag konfiguráció.
// Kliens komponensek (pl. landing) is importálhatják. A lib/plan.ts innen re-exportál.

export type Plan = 'TRIAL' | 'VIDEOCHECK' | 'PROFESSIONAL' | 'PREMIUM'

// Megjelenített csomagnevek (belső kód → marketing név).
// A belső kódok szándékosan változatlanok, hogy a DB és a 15+ hivatkozó fájl ne törjön.
export const PLAN_DISPLAY_NAME: Record<Plan, string> = {
  TRIAL: 'Próbaidőszak',
  VIDEOCHECK: 'Starter',
  PROFESSIONAL: 'Pro',
  PREMIUM: 'Enterprise',
}

export const PLAN_LEVELS: Record<Plan, number> = {
  TRIAL: 0,
  VIDEOCHECK: 1,
  PROFESSIONAL: 2,
  PREMIUM: 3,
}

// ============================================================================
// PRÓBAIDŐSZAK — kétfázisú ingyenes onboarding ablak
// ============================================================================
// A regisztráció `trialEndsAt = now + TRIAL_TOTAL_DAYS` értékkel jön létre.
// Az ablak két szakaszra bomlik:
//   • 1–TRIAL_PRO_DAYS. nap → teljes Pro (PROFESSIONAL) hozzáférés
//   • TRIAL_PRO_DAYS+1 – TRIAL_TOTAL_DAYS. nap → Starter (VIDEOCHECK) szint,
//     a Pro-funkciók lezárva
//   • TRIAL_TOTAL_DAYS. nap után → EXPIRED (teljes tiltás, fizetés szükséges)
// A két szakasz határa `trialEndsAt`-ból visszafelé számolva derül ki, így
// nincs szükség külön DB-mezőre (a meglévő 30 napos trialEndsAt-ekre is hat).
export const TRIAL_TOTAL_DAYS = 30
export const TRIAL_PRO_DAYS = 14

// ============================================================================
// ÁRAZÁS — egy helyen, bármikor módosítható (szerver oldalon env-ből is)
// ============================================================================

/**
 * Bruttó havi alapár HUF-ban (a 27% ÁFA bele van kalkulálva — tax_behavior: inclusive).
 * Szerver oldalon felülírható: PLAN_PRICE_<KÓD>.
 */
export const BASE_MONTHLY_PRICE: Record<Exclude<Plan, 'TRIAL'>, number> = {
  VIDEOCHECK: envInt('PLAN_PRICE_VIDEOCHECK', 25000),
  PROFESSIONAL: envInt('PLAN_PRICE_PROFESSIONAL', 55000),
  PREMIUM: envInt('PLAN_PRICE_PREMIUM', 0), // egyedi áras, értékesítési kapcsolatfelvétel szükséges
}

/**
 * Egyszeri belépési (setup) díj HUF-ban. Felülírható: PLAN_SETUP_<KÓD>.
 * Jelenleg 0 — nincs külön belépési díj, a Starter maga a belépési szint, és a
 * próbaidőszak alatt nincs terhelés. (Ha később kell, env-ből vagy itt állítható.)
 */
export const SETUP_FEE: Record<Exclude<Plan, 'TRIAL'>, number> = {
  VIDEOCHECK: envInt('PLAN_SETUP_VIDEOCHECK', 0),
  PROFESSIONAL: envInt('PLAN_SETUP_PROFESSIONAL', 0),
  PREMIUM: envInt('PLAN_SETUP_PREMIUM', 0),
}

export type BillingInterval = 'monthly' | 'semiannual' | 'annual'

/** Számlázási ciklusok és kedvezményük. A havi árhoz képest spórolsz. */
export const BILLING_INTERVALS: Record<BillingInterval, { months: number; discountPct: number; label: string }> = {
  monthly: { months: 1, discountPct: 0, label: 'Havi' },
  semiannual: { months: 6, discountPct: 10, label: 'Féléves' },
  annual: { months: 12, discountPct: 20, label: 'Éves' },
}

export interface PriceBreakdown {
  baseMonthly: number   // kedvezmény nélküli havi alapár
  months: number        // ciklus hossza hónapban
  discountPct: number   // ciklus kedvezménye (%)
  monthly: number       // tényleges havi ár a kedvezménnyel
  total: number         // a teljes ciklusra fizetendő összeg
  savings: number       // mennyit spórolsz a havi ciklushoz képest
}

/** Egy csomag árának kiszámítása adott számlázási ciklusra. */
export function getPrice(plan: Exclude<Plan, 'TRIAL'>, interval: BillingInterval = 'monthly'): PriceBreakdown {
  const baseMonthly = BASE_MONTHLY_PRICE[plan]
  const { months, discountPct } = BILLING_INTERVALS[interval]
  const total = roundTo(baseMonthly * months * (1 - discountPct / 100), 10)
  const monthly = Math.round(total / months)
  return {
    baseMonthly,
    months,
    discountPct,
    monthly,
    total,
    savings: baseMonthly * months - total,
  }
}

export function getSetupFee(plan: Exclude<Plan, 'TRIAL'>): number {
  return SETUP_FEE[plan]
}

/**
 * Stripe price ID az adott csomaghoz és ciklushoz (csak szerver oldalon ad értéket).
 * Env minta: STRIPE_PRICE_PROFESSIONAL (havi), STRIPE_PRICE_PROFESSIONAL_ANNUAL, _SEMIANNUAL.
 */
export function stripePriceId(plan: Exclude<Plan, 'TRIAL'>, interval: BillingInterval = 'monthly'): string {
  const suffix = interval === 'monthly' ? '' : `_${interval.toUpperCase()}`
  return process.env[`STRIPE_PRICE_${plan}${suffix}`] || ''
}

// ============================================================================
// LIMITEK — csomagonként (null = korlátlan)
// ============================================================================

export interface PlanLimits {
  users: number | null
  videosPerMonth: number | null
  storageGB: number | null
  locations: number | null
  smsIncluded: boolean
  aiEnabled: boolean
}

export const FEATURE_LIMITS: Record<Plan, PlanLimits> = {
  TRIAL: { users: 1, videosPerMonth: 40, storageGB: 10, locations: 1, smsIncluded: false, aiEnabled: false },
  VIDEOCHECK: { users: 2, videosPerMonth: 40, storageGB: 20, locations: 1, smsIncluded: false, aiEnabled: false },
  PROFESSIONAL: { users: 10, videosPerMonth: 250, storageGB: 200, locations: 3, smsIncluded: true, aiEnabled: false },
  PREMIUM: { users: null, videosPerMonth: null, storageGB: null, locations: null, smsIncluded: true, aiEnabled: true },
}

export function getPlanLimits(plan: Plan): PlanLimits {
  return FEATURE_LIMITS[plan] ?? FEATURE_LIMITS.TRIAL
}

// ============================================================================
// CSOMAG-KONFIG (megjelenítéshez)
// ============================================================================

export interface PlanConfig {
  id: Plan
  name: string
  tagline: string
  priceMonthly: string
  price: number
  setupFee: number
  priceId: (interval?: BillingInterval) => string
  description: string
  popular?: boolean
  customPrice?: boolean // true = egyedi ár, kapcsolatfelvétel szükséges
  features: readonly string[]
  featuresMissing: readonly string[]
}

export const PLANS: Record<string, PlanConfig> = {
  VIDEOCHECK: {
    id: 'VIDEOCHECK',
    name: PLAN_DISPLAY_NAME.VIDEOCHECK, // Starter
    tagline: 'Digitalizáld a szervized havi egy gumicserényi árból.',
    priceMonthly: formatHuf(BASE_MONTHLY_PRICE.VIDEOCHECK) + '/hó',
    price: BASE_MONTHLY_PRICE.VIDEOCHECK,
    setupFee: SETUP_FEE.VIDEOCHECK,
    priceId: (interval = 'monthly') => stripePriceId('VIDEOCHECK', interval),
    description: '1–3 szerelős műhelyeknek, akik most kezdik a digitalizációt',
    features: [
      'VideoCheck állapotfelmérés (videó + fotó)',
      'Ügyfélnek küldhető megosztó link',
      'Digitális munkalap + aláírás',
      'Publikus időpontfoglalás + email visszaigazolás',
      'Napi munkák dashboard, alap státuszok',
      '2 felhasználó · 40 videó/hó · 20 GB · 1 telephely',
    ],
    featuresMissing: ['Árajánlat', 'Számlázás', 'Alkatrészkezelés', 'SMS', 'Naptár szinkron', 'AI', 'API'],
  },
  PROFESSIONAL: {
    id: 'PROFESSIONAL',
    name: PLAN_DISPLAY_NAME.PROFESSIONAL, // Pro
    tagline: 'Legyen profi digitális szervized – SMS, naptár, automatizáció.',
    priceMonthly: formatHuf(BASE_MONTHLY_PRICE.PROFESSIONAL) + '/hó',
    price: BASE_MONTHLY_PRICE.PROFESSIONAL,
    setupFee: SETUP_FEE.PROFESSIONAL,
    priceId: (interval = 'monthly') => stripePriceId('PROFESSIONAL', interval),
    description: '3–15 fős, növekvő szervizeknek – ez a fő csomag',
    popular: true,
    features: [
      'Minden, ami a Starterben',
      'Videó sablonok + checklisták + kategóriák',
      'Ajánlatküldés + digitális elfogadás',
      'Számlázás + alkatrész- és készletkezelés',
      'Naptár szinkron + szerelő kapacitás + slot kezelés',
      'Automatikus email + SMS emlékeztetők',
      'Bevétel- és conversion analitika',
      '10 felhasználó · 250 videó/hó · 200 GB · 3 telephely',
    ],
    featuresMissing: ['AI modulok', 'White-label', 'Korlátlan telephely', 'API hozzáférés'],
  },
  PREMIUM: {
    id: 'PREMIUM',
    name: PLAN_DISPLAY_NAME.PREMIUM, // Enterprise
    tagline: 'Építs modern, AI-támogatott autószerviz rendszert.',
    priceMonthly: 'Egyedi ár',
    price: BASE_MONTHLY_PRICE.PREMIUM,
    setupFee: SETUP_FEE.PREMIUM,
    priceId: (interval = 'monthly') => stripePriceId('PREMIUM', interval),
    description: 'Prémium szervizeknek, flottáknak, márkaszervizeknek, franchise-nak',
    customPrice: true,
    features: [
      'Minden, ami a Próban',
      'AI modulok: sérülésfelismerés, összefoglaló, javaslatok',
      'White-label: saját domain, logó, branding',
      'Multi-telephely: központi dashboard + jogosultságok',
      'API + számlázó/ERP/DMS/CRM integráció',
      'Dedikált onboarding + account manager',
      'Prioritás support (SLA), haladó KPI analitika',
      'Korlátlan felhasználó · videó · tárhely · telephely',
    ],
    featuresMissing: [],
  },
}

// ============================================================================
// Segédfüggvények
// ============================================================================

function envInt(key: string, fallback: number): number {
  const v = process.env[key]
  if (!v) return fallback
  const n = parseInt(v, 10)
  return Number.isFinite(n) ? n : fallback
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step
}

export function formatHuf(amount: number): string {
  return amount.toLocaleString('hu-HU') + ' Ft'
}

/**
 * Egy számlázási ciklusnyi időt ad a dátumhoz (UTC, hónap-vége túlcsordulás kezelve,
 * pl. jan.31 + 1 hó → feb.28). Az ipn/charge route a megújítási dátumhoz használja.
 */
export function addBillingInterval(date: Date, interval: BillingInterval): Date {
  const months = BILLING_INTERVALS[interval].months
  const d = new Date(date)
  const target = d.getUTCMonth() + months
  const expectedMonth = ((target % 12) + 12) % 12
  d.setUTCMonth(target)
  if (d.getUTCMonth() !== expectedMonth) d.setUTCDate(0)
  return d
}

// ============================================================================
// FEATURE-ÖSSZEHASONLÍTÓ MÁTRIX (landing pricing táblázat)
// ============================================================================
// Megjelenítési szabály (lásd app/page.tsx ComparisonCell):
//   flag=false → „—"; flag=true && !soon → ✓; flag=true && soon → „Hamarosan" pill.
// A `soon` a még nem leszállított roadmap-funkciókat jelöli (őszinte marketing).

export interface ComparisonRow {
  label: string
  starter: boolean
  pro: boolean
  enterprise: boolean
  soon?: boolean
}

export interface ComparisonGroup {
  title: string
  rows: ComparisonRow[]
}

export const PLAN_COMPARISON: ComparisonGroup[] = [
  {
    title: 'Alapok – minden csomagban',
    rows: [
      { label: 'VideoCheck állapotfelmérés (videó + fotó)', starter: true, pro: true, enterprise: true },
      { label: 'Ügyfél CRM (ügyfél + autó adatlap)', starter: true, pro: true, enterprise: true },
      { label: 'Digitális munkalap + aláírás', starter: true, pro: true, enterprise: true },
      { label: 'Publikus időpontfoglalás', starter: true, pro: true, enterprise: true },
      { label: 'Email emlékeztetők', starter: true, pro: true, enterprise: true },
      { label: 'Mobilapp (iOS / Android)', starter: true, pro: true, enterprise: true },
    ],
  },
  {
    title: 'Pro és felette',
    rows: [
      { label: 'Bevétel-dashboard', starter: false, pro: true, enterprise: true },
      { label: 'KPI analitika (jegyátlag, elfogadási %)', starter: false, pro: true, enterprise: true },
      { label: 'Conversion analitika', starter: false, pro: true, enterprise: true },
      { label: 'Ajánlatküldés + digitális elfogadás', starter: false, pro: true, enterprise: true },
      { label: 'Számlázás (díjbekérő + számla kiállítás)', starter: false, pro: true, enterprise: true },
      { label: 'Alkatrész- és készletkezelés', starter: false, pro: true, enterprise: true },
      { label: 'Videó / munkalap sablonok + checklisták', starter: false, pro: true, enterprise: true },
      { label: 'SMS emlékeztetők', starter: false, pro: true, enterprise: true, soon: true },
      { label: 'Naptár szinkron (Google / iCal)', starter: false, pro: true, enterprise: true, soon: true },
    ],
  },
  {
    title: 'Enterprise',
    rows: [
      { label: 'Multi-telephely menedzsment', starter: false, pro: false, enterprise: true },
      { label: 'Élő ügyfél-portál státuszkövetéssel', starter: false, pro: false, enterprise: true },
      { label: 'Dedikált account manager', starter: false, pro: false, enterprise: true },
      { label: 'Prioritás support (1–2h SLA)', starter: false, pro: false, enterprise: true },
      { label: 'AI sérülésfelismerés', starter: false, pro: false, enterprise: true, soon: true },
      { label: 'AI javaslatok / összefoglaló', starter: false, pro: false, enterprise: true, soon: true },
      { label: 'White-label (domain, logó, branding)', starter: false, pro: false, enterprise: true, soon: true },
      { label: 'API integrációk (REST + webhook)', starter: false, pro: false, enterprise: true, soon: true },
      { label: 'Revenue forecasting', starter: false, pro: false, enterprise: true, soon: true },
    ],
  },
]
