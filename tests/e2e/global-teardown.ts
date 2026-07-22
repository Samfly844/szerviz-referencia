import path from 'path'
import { stripeProcess } from './global-setup'

function loadEnvFile(filePath: string) {
  try {
    const raw = require('fs').readFileSync(filePath, 'utf-8') as string
    for (const line of raw.split('\n')) {
      const t = line.trim()
      if (!t || t.startsWith('#')) continue
      const eq = t.indexOf('=')
      if (eq === -1) continue
      const key = t.slice(0, eq).trim()
      let val = t.slice(eq + 1).trim()
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1)
      }
      if (!process.env[key]) process.env[key] = val
    }
  } catch {}
}

export default async function globalTeardown() {
  loadEnvFile(path.resolve('.env.local'))
  loadEnvFile(path.resolve('.env'))

  // ── Stripe CLI leállítása ─────────────────────────────────────────────────
  if (stripeProcess && !stripeProcess.killed) {
    stripeProcess.kill('SIGTERM')
    console.log('[E2E Teardown] Stripe CLI leállítva')
  }

  // ── Test user-ek törlése DB-ből ───────────────────────────────────────────
  const { PrismaClient } = await import('@prisma/client')
  const prisma = new PrismaClient()

  try {
    const emails = [
      process.env.E2E_TRIAL_EMAIL,
      process.env.E2E_STARTER_EMAIL,
    ].filter(Boolean) as string[]

    if (emails.length) {
      await prisma.user.deleteMany({ where: { email: { in: emails } } })
      console.log(`[E2E Teardown] Test user-ek törölve: ${emails.join(', ')}`)
    }
  } finally {
    await prisma.$disconnect()
  }

  // ── Stripe test subscription lemondása ────────────────────────────────────
  const stripeKey = process.env.STRIPE_SECRET_KEY
  const subId = process.env.E2E_STARTER_STRIPE_SUB_ID
  const customerId = process.env.E2E_STARTER_STRIPE_CUSTOMER_ID

  if (stripeKey && (subId || customerId)) {
    const Stripe = (await import('stripe')).default
    const stripe = new Stripe(stripeKey, { apiVersion: '2026-04-22.dahlia' as any })

    if (subId) {
      await stripe.subscriptions.cancel(subId).catch(() => {})
      console.log(`[E2E Teardown] Stripe sub törölve: ${subId}`)
    }
    if (customerId) {
      await stripe.customers.del(customerId).catch(() => {})
      console.log(`[E2E Teardown] Stripe customer törölve: ${customerId}`)
    }
  }

  console.log('[E2E Teardown] Kész')
}
