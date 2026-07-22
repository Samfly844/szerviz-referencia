import { Decimal } from '@prisma/client/runtime/library'
import prisma from '../prisma'
import type { BaselineData } from './types'

export async function getOrCreateBaseline(userId: string): Promise<BaselineData> {
  const row = await prisma.transactionBaseline.upsert({
    where: { userId },
    create: { userId },
    update: {},
  })
  return {
    sampleCount: row.sampleCount,
    avgAmount: Number(row.avgAmount),
    stdAmount: Number(row.stdAmount),
    avgDaysBetween: row.avgDaysBetween,
    lastPaymentAt: row.lastPaymentAt,
    monthlyTxAvg: row.monthlyTxAvg,
    gracePeriodAbuses: row.gracePeriodAbuses,
    pastDueEpisodes: row.pastDueEpisodes,
  }
}

// Welford online algoritmus: egymenetes átlag + szórás frissítés
// Minden sikeres fizetéskor hívódik, MIUTÁN a detektorok lefutottak (ne számítsuk be duplán)
export async function updateBaselineOnPayment(
  userId: string,
  amount: number,
  paidAt: Date,
): Promise<void> {
  const row = await prisma.transactionBaseline.upsert({
    where: { userId },
    create: { userId },
    update: {},
  })

  const n = row.sampleCount
  const prevAvg = Number(row.avgAmount)
  const prevStd = Number(row.stdAmount)

  const newN = n + 1
  const delta = amount - prevAvg
  const newAvg = prevAvg + delta / newN
  const delta2 = amount - newAvg
  // M2 = variance * n; new variance = M2 / n
  const prevM2 = prevStd * prevStd * n
  const newM2 = prevM2 + delta * delta2
  const newStd = newN > 1 ? Math.sqrt(newM2 / newN) : 0

  let newDaysBetween = row.avgDaysBetween
  if (row.lastPaymentAt) {
    const daysDiff = (paidAt.getTime() - row.lastPaymentAt.getTime()) / 86_400_000
    newDaysBetween = n === 0 ? daysDiff : (row.avgDaysBetween * n + daysDiff) / newN
  }

  const txIn90Days = await prisma.simplePayOrder.count({
    where: {
      userId,
      status: 'SUCCESS',
      createdAt: { gte: new Date(Date.now() - 90 * 86_400_000) },
    },
  })

  await prisma.transactionBaseline.update({
    where: { userId },
    data: {
      sampleCount: newN,
      avgAmount: new Decimal(newAvg.toFixed(2)),
      stdAmount: new Decimal(newStd.toFixed(2)),
      avgDaysBetween: newDaysBetween,
      lastPaymentAt: paidAt,
      monthlyTxAvg: txIn90Days / 3,
    },
  })
}

export async function incrementGraceAbuse(userId: string): Promise<void> {
  await prisma.transactionBaseline.upsert({
    where: { userId },
    create: { userId, gracePeriodAbuses: 1 },
    update: { gracePeriodAbuses: { increment: 1 } },
  })
}

export async function incrementPastDue(userId: string): Promise<void> {
  await prisma.transactionBaseline.upsert({
    where: { userId },
    create: { userId, pastDueEpisodes: 1 },
    update: { pastDueEpisodes: { increment: 1 } },
  })
}
