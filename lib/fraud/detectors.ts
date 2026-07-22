import type { DetectorResult, BaselineData } from './types'

// ── 1. Összeg-anomália (z-score alapú) ───────────────────────────────────────
// Legalább 3 minta kell, hogy elkerüljük az új fiókok hamis riasztásait.
// Küszöbök: |z| > 2.5 ≈ 1% valószínűség a normális eloszlásban.
export function detectAmountAnomaly(amount: number, baseline: BaselineData): DetectorResult {
  if (baseline.sampleCount < 3 || baseline.stdAmount < 1) {
    return {
      type: 'AMOUNT_ANOMALY',
      score: 0,
      title: 'Szokatlan fizetési összeg',
      details: { reason: 'insufficient_data', sampleCount: baseline.sampleCount },
    }
  }

  const z = Math.abs((amount - baseline.avgAmount) / baseline.stdAmount)
  let score = 0
  if (z > 4) score = 95
  else if (z > 3) score = 80
  else if (z > 2.5) score = 65
  else if (z > 2) score = 45
  else if (z > 1.5) score = 25

  return {
    type: 'AMOUNT_ANOMALY',
    score,
    title: 'Szokatlan fizetési összeg',
    details: {
      amount,
      avgAmount: Math.round(baseline.avgAmount),
      stdAmount: Math.round(baseline.stdAmount),
      zScore: +z.toFixed(2),
      sampleCount: baseline.sampleCount,
    },
  }
}

// ── 2. Frekvencia-anomália (gördülő havi átlag) ───────────────────────────────
// Ha egy aktív fizető hirtelen abbahagyja a fizetéseket (0 az utolsó 30 napban),
// vagy váratlanul megugrott a tranzakciók száma, gyanús.
export function detectFrequencyAnomaly(
  recentTxCount: number,
  baseline: BaselineData,
): DetectorResult {
  const avg = baseline.monthlyTxAvg

  if (avg < 0.5) {
    return {
      type: 'FREQUENCY_ANOMALY',
      score: 0,
      title: 'Szokatlan fizetési gyakoriság',
      details: { reason: 'no_history', monthlyTxAvg: avg },
    }
  }

  let score = 0
  let reason = ''

  if (recentTxCount === 0 && avg >= 1) {
    score = 65
    reason = 'full_nonpayment'
  } else if (recentTxCount === 0 && avg >= 0.5) {
    score = 40
    reason = 'partial_nonpayment'
  } else if (recentTxCount > avg * 3 && recentTxCount > 3) {
    score = 50
    reason = 'sudden_spike'
  }

  return {
    type: 'FREQUENCY_ANOMALY',
    score,
    title: 'Szokatlan fizetési gyakoriság',
    details: { recentTxCount, monthlyTxAvg: +avg.toFixed(2), reason },
  }
}

// ── 3. Banki egyeztetési eltérés ──────────────────────────────────────────────
// Érvénytelen hivatkozási kód (potenciális pénzmosás / véletlen utalás) vagy
// az összeg nem egyezik (részleges fizetés / szándékos alulfizetés).
export function detectReconciliationMismatch(
  receivedAmount: number,
  expectedAmount: number,
  hasValidReference: boolean,
): DetectorResult {
  if (!hasValidReference) {
    return {
      type: 'RECONCILIATION_MISMATCH',
      score: 75,
      title: 'Érvénytelen banki hivatkozási kód',
      details: { receivedAmount, expectedAmount, hasValidReference: false },
    }
  }

  if (expectedAmount <= 0) {
    return {
      type: 'RECONCILIATION_MISMATCH',
      score: 0,
      title: 'Banki egyeztetési eltérés',
      details: { reason: 'no_expected_amount' },
    }
  }

  const diff = Math.abs(receivedAmount - expectedAmount)
  const diffPct = diff / expectedAmount
  let score = 0

  if (diffPct > 0.5) score = 85
  else if (diffPct > 0.2) score = 65
  else if (diffPct > 0.1) score = 45
  else if (diff > 5000) score = 30

  return {
    type: 'RECONCILIATION_MISMATCH',
    score,
    title: 'Banki egyeztetési eltérés',
    details: {
      receivedAmount,
      expectedAmount,
      diffHuf: Math.round(diff),
      diffPct: +(diffPct * 100).toFixed(1),
    },
  }
}

// ── 4. Türelmi idő visszaélés ─────────────────────────────────────────────────
// Ismétlődő "service használat → türelmi idő lejárat előtti minimális fizetés"
// mintázat: legalább 2 eset jelent közepes kockázatot.
export function detectGraceAbuse(baseline: BaselineData): DetectorResult {
  const abuses = baseline.gracePeriodAbuses
  let score = 0
  if (abuses >= 4) score = 90
  else if (abuses >= 3) score = 75
  else if (abuses >= 2) score = 55
  else if (abuses >= 1) score = 25

  return {
    type: 'GRACE_ABUSE',
    score,
    title: 'Türelmi idő visszaélés',
    details: {
      gracePeriodAbuses: abuses,
      pastDueEpisodes: baseline.pastDueEpisodes,
    },
  }
}

// ── 5. Halasztott fizetés visszaélés ─────────────────────────────────────────
// Ismétlődő PAST_DUE epizódok: a felhasználó rendszeresen elmulasztja a fizetést,
// majd csak a felfüggesztés előtt rendez (az előfizetés hozzáférés megszakítása nélkül).
export function detectDeferredAbuse(baseline: BaselineData): DetectorResult {
  const episodes = baseline.pastDueEpisodes
  let score = 0
  if (episodes >= 4) score = 80
  else if (episodes >= 3) score = 60
  else if (episodes >= 2) score = 35
  else if (episodes >= 1) score = 15

  return {
    type: 'DEFERRED_ABUSE',
    score,
    title: 'Ismétlődő fizetési elmaradás',
    details: { pastDueEpisodes: episodes },
  }
}
