export type AlertSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'

export type AlertType =
  | 'AMOUNT_ANOMALY'
  | 'FREQUENCY_ANOMALY'
  | 'RECONCILIATION_MISMATCH'
  | 'GRACE_ABUSE'
  | 'DEFERRED_ABUSE'

export interface DetectorResult {
  type: AlertType
  score: number
  title: string
  details: Record<string, unknown>
}

export interface PaymentEvent {
  userId: string
  eventType:
    | 'payment_succeeded'
    | 'payment_failed'
    | 'grace_period_started'
    | 'bank_transfer_received'
  amount?: number
  entityType: string
  entityId: string
  metadata?: Record<string, unknown>
}

export interface BaselineData {
  sampleCount: number
  avgAmount: number
  stdAmount: number
  avgDaysBetween: number
  lastPaymentAt: Date | null
  monthlyTxAvg: number
  gracePeriodAbuses: number
  pastDueEpisodes: number
}
