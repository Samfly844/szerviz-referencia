/**
 * Server-side analytics event tracking.
 *
 * Architektúra: vendor-agnosztikus wrapper.
 * - Minden event JSON structured log-ként kerül a Fly.io stdout-ra (Loki/Grafana)
 * - Ha MIXPANEL_TOKEN env var be van állítva: HTTP API-n keresztül Mixpanel is kap
 * - Ha NEXT_PUBLIC_GA4_MEASUREMENT_ID + GA4_API_SECRET: GA4 Measurement Protocol
 *
 * Events (T4.4.1):
 *   plan_viewed        — landing pricing oldal betöltés
 *   checkout_started   — POST /api/stripe/checkout sikeres URL visszaadás
 *   upgrade_clicked    — POST /api/stripe/change-plan kérés
 *   upgrade_completed  — subscription.updated → ACTIVE (magasabb plan)
 *   feature_gate_hit   — isFeatureEnabled → false + 403 visszaadás
 *   trial_started      — regisztráció után TRIAL subscription létrejött
 *   subscription_canceled — customer.subscription.deleted webhook
 */

import { logger } from '@/lib/observability/logger'

// ─── Típusok ────────────────────────────────────────────────────────────────

export type AnalyticsEvent =
  | 'plan_viewed'
  | 'checkout_started'
  | 'upgrade_clicked'
  | 'upgrade_completed'
  | 'downgrade_scheduled'
  | 'feature_gate_hit'
  | 'trial_started'
  | 'subscription_canceled'
  | 'addon_added'
  | 'addon_removed'

export interface EventProperties {
  userId?: string
  plan?: string
  fromPlan?: string
  toPlan?: string
  interval?: string
  feature?: string
  addonType?: string
  revenue?: number      // HUF
  source?: string       // 'landing' | 'settings' | 'api'
  [key: string]: unknown
}

// ─── Core track ────────────────────────────────────────────────────────────

export async function track(event: AnalyticsEvent, props: EventProperties = {}): Promise<void> {
  // 1. Structured log (mindig)
  logger.info(`analytics.${event}`, { event, ...props })

  // 2. Mixpanel (ha konfigurálva)
  if (process.env.MIXPANEL_TOKEN) {
    trackMixpanel(event, props).catch(() => {})
  }

  // 3. GA4 Measurement Protocol (ha konfigurálva)
  if (process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID && process.env.GA4_API_SECRET) {
    trackGA4(event, props).catch(() => {})
  }
}

// ─── Mixpanel HTTP API ───────────────────────────────────────────────────────

async function trackMixpanel(event: string, props: EventProperties): Promise<void> {
  const payload = [{
    event,
    properties: {
      token: process.env.MIXPANEL_TOKEN,
      distinct_id: props.userId ?? 'anonymous',
      time: Math.floor(Date.now() / 1000),
      ...props,
    },
  }]

  await fetch('https://api.mixpanel.com/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

// ─── GA4 Measurement Protocol ───────────────────────────────────────────────

async function trackGA4(event: string, props: EventProperties): Promise<void> {
  const measurementId = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID!
  const apiSecret = process.env.GA4_API_SECRET!

  const body = {
    client_id: props.userId ?? 'server',
    events: [{
      name: event,
      params: {
        currency: 'HUF',
        value: props.revenue ?? 0,
        ...Object.fromEntries(
          Object.entries(props)
            .filter(([k]) => k !== 'revenue')
            .map(([k, v]) => [k, String(v ?? '')])
        ),
      },
    }],
  }

  await fetch(
    `https://www.google-analytics.com/mp/collect?measurement_id=${measurementId}&api_secret=${apiSecret}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  )
}

// ─── Convenience wrappers ────────────────────────────────────────────────────

export const analytics = {
  checkoutStarted: (userId: string, plan: string, interval: string, revenue: number) =>
    track('checkout_started', { userId, plan, interval, revenue }),

  upgradeClicked: (userId: string, fromPlan: string, toPlan: string, interval: string) =>
    track('upgrade_clicked', { userId, fromPlan, toPlan, interval }),

  upgradeCompleted: (userId: string, fromPlan: string, toPlan: string, revenue: number) =>
    track('upgrade_completed', { userId, fromPlan, toPlan, revenue }),

  downgradeScheduled: (userId: string, fromPlan: string, toPlan: string) =>
    track('downgrade_scheduled', { userId, fromPlan, toPlan }),

  featureGateHit: (userId: string, feature: string, plan: string) =>
    track('feature_gate_hit', { userId, feature, plan }),

  trialStarted: (userId: string) =>
    track('trial_started', { userId }),

  subscriptionCanceled: (userId: string, plan: string) =>
    track('subscription_canceled', { userId, plan }),

  addonAdded: (userId: string, addonType: string, revenue: number) =>
    track('addon_added', { userId, addonType, revenue }),

  addonRemoved: (userId: string, addonType: string) =>
    track('addon_removed', { userId, addonType }),
}
