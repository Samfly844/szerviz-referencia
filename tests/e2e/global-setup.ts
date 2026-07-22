/**
 * E2E Global Setup
 *
 * 1. .env.local betöltése (Prisma + Stripe kulcsok)
 * 2. Stripe CLI elindítása (stripe listen --forward-to ...)
 *    Ha nincs Stripe CLI → SKIP_STRIPE_E2E=true, a spec-ek skip-elnek
 * 3. Test user-ek létrehozása Prisma-val:
 *    - E2E_TRIAL:   TRIAL user    → T4.1.1 (checkout flow)
 *    - E2E_STARTER: ACTIVE VIDEOCHECK, Stripe subscription → T4.1.2 (upgrade flow)
 */

import { ChildProcess, execFile, spawn } from 'child_process'
import { createReadStream } from 'fs'
import { readFile } from 'fs/promises'
import path from 'path'
import { PrismaClient } from '@prisma/client'
import Stripe from 'stripe'
import { hashPassword } from '../../lib/password'

// ─── .env.local betöltése ────────────────────────────────────────────────────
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
      // strip surrounding quotes
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1)
      }
      if (!process.env[key]) process.env[key] = val
    }
  } catch {}
}

// ─── Stripe CLI ──────────────────────────────────────────────────────────────
let stripeProcess: ChildProcess | null = null

async function startStripeListen(): Promise<void> {
  return new Promise(resolve => {
    const webhookTarget = `http://localhost:3000/api/stripe/webhook`

    const check = spawn('stripe', ['--version'], { shell: true, stdio: 'pipe' })
    check.on('error', () => {
      console.warn('\n⚠️  Stripe CLI nem található — Stripe E2E tesztek ki lesznek hagyva.')
      console.warn('   Telepítés: winget install Stripe.StripeCLI')
      console.warn('   Majd: stripe login\n')
      process.env.SKIP_STRIPE_E2E = 'true'
      resolve()
    })
    check.on('close', code => {
      if (code !== 0) {
        process.env.SKIP_STRIPE_E2E = 'true'
        return resolve()
      }

      console.log('[E2E] Stripe CLI elindítása…')
      stripeProcess = spawn('stripe', [
        'listen',
        '--forward-to', webhookTarget,
        '--api-key', process.env.STRIPE_SECRET_KEY ?? '',
      ], { shell: true, stdio: ['ignore', 'pipe', 'pipe'] })

      let resolved = false
      const tryResolve = (output: string) => {
        if (resolved) return
        // Stripe CLI 2.x → "Ready!" szöveg stdout-on
        // A `whsec_*` token is megjelenik
        const secretMatch = output.match(/whsec_[A-Za-z0-9]+/)
        if (secretMatch) {
          process.env.STRIPE_WEBHOOK_SECRET = secretMatch[0]
          console.log(`[E2E] Stripe CLI webhook secret: ${secretMatch[0].slice(0, 12)}…`)
        }
        if (output.includes('Ready!') || output.includes('Listening')) {
          resolved = true
          console.log('[E2E] Stripe CLI kész, webhook forwarding aktív')
          resolve()
        }
      }

      stripeProcess.stdout?.on('data', (d: Buffer) => tryResolve(d.toString()))
      stripeProcess.stderr?.on('data', (d: Buffer) => tryResolve(d.toString()))

      // 20 mp timeout — ha addig nem indul, folytatjuk (próbálkozás Stripe nélkül)
      setTimeout(() => {
        if (!resolved) {
          console.warn('[E2E] Stripe CLI timeout — webhookok esetleg nem érkeznek meg')
          resolved = true
          resolve()
        }
      }, 20_000)
    })
  })
}

// ─── Prisma + bcrypt ─────────────────────────────────────────────────────────
async function setupTestUsers() {
  const prisma = new PrismaClient()

  try {
    // ── Cleanup előző teszt-futás maradékaiból ────────────────────────────────
    const testEmails = [
      process.env.E2E_TRIAL_EMAIL ?? 'e2e-trial@test.szerviz.local',
      process.env.E2E_STARTER_EMAIL ?? 'e2e-starter@test.szerviz.local',
    ]
    await prisma.user.deleteMany({ where: { email: { in: testEmails } } })

    // ── TRIAL user (T4.1.1 — checkout flow) ──────────────────────────────────
    const trialEmail = testEmails[0]
    const trialPass = 'TestE2E!Pass99'

    const trialUser = await prisma.user.create({
      data: {
        email: trialEmail,
        passwordHash: hashPassword(trialPass),
        name: 'E2E Trial User',
        company: 'E2E Test Szerviz',
        emailVerifiedAt: new Date(),
        subscription: {
          create: {
            plan: 'TRIAL',
            status: 'TRIAL',
            trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        },
      },
    })
    process.env.E2E_TRIAL_EMAIL = trialEmail
    process.env.E2E_TRIAL_PASS = trialPass
    process.env.E2E_TRIAL_USER_ID = trialUser.id
    console.log(`[E2E] Trial user létrehozva: ${trialEmail}`)

    // ── STARTER user Stripe subscription-nel (T4.1.2 — upgrade flow) ─────────
    const starterEmail = testEmails[1]
    const starterPass = 'TestE2E!Pass99'
    const stripeKey = process.env.STRIPE_SECRET_KEY
    const starterPriceId = process.env.STRIPE_PRICE_VIDEOCHECK

    if (!stripeKey || !starterPriceId || process.env.SKIP_STRIPE_E2E === 'true') {
      console.warn('[E2E] STRIPE_SECRET_KEY / STRIPE_PRICE_VIDEOCHECK hiányzik → upgrade test skip')
      process.env.SKIP_UPGRADE_E2E = 'true'
    } else {
      const stripe = new Stripe(stripeKey, { apiVersion: '2026-04-22.dahlia' as any })

      // Stripe customer + subscription (test mode)
      const customer = await stripe.customers.create({
        email: starterEmail,
        metadata: { e2e: 'true' },
      })

      // Stripe test subscription — immediate, no trial
      const stripeSub = await stripe.subscriptions.create({
        customer: customer.id,
        items: [{ price: starterPriceId }],
        metadata: { e2e: 'true' },
      })

      const starterUser = await prisma.user.create({
        data: {
          email: starterEmail,
          passwordHash: hashPassword(starterPass),
          name: 'E2E Starter User',
          company: 'E2E Test Szerviz 2',
          emailVerifiedAt: new Date(),
          subscription: {
            create: {
              plan: 'VIDEOCHECK',
              status: 'ACTIVE',
              trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
              stripeCustomerId: customer.id,
              stripeSubscriptionId: stripeSub.id,
              stripePriceId: starterPriceId,
              billingInterval: 'monthly',
              setupFeePaid: true,
              currentPeriodEnd: new Date((stripeSub as any).current_period_end * 1000),
            },
          },
        },
      })

      process.env.E2E_STARTER_EMAIL = starterEmail
      process.env.E2E_STARTER_PASS = starterPass
      process.env.E2E_STARTER_USER_ID = starterUser.id
      process.env.E2E_STARTER_STRIPE_SUB_ID = stripeSub.id
      process.env.E2E_STARTER_STRIPE_CUSTOMER_ID = customer.id
      console.log(`[E2E] Starter user létrehozva: ${starterEmail} (stripeSub: ${stripeSub.id})`)
    }
  } finally {
    await prisma.$disconnect()
  }
}

// ─── Export ──────────────────────────────────────────────────────────────────
export default async function globalSetup() {
  loadEnvFile(path.resolve('.env.local'))
  loadEnvFile(path.resolve('.env'))

  await startStripeListen()

  // Best-effort, a Stripe CLI-indításhoz hasonlóan: ha nincs elérhető teszt-adatbázis
  // (pl. CI-ben DATABASE_URL nélkül futó e2e lépés), NE bukjon el az egész globalSetup —
  // a specek úgyis test.skip()-elnek, ha az E2E_TRIAL_EMAIL/E2E_STARTER_EMAIL nincs beállítva.
  try {
    await setupTestUsers()
  } catch (err) {
    console.warn('[E2E] Teszt-userek létrehozása sikertelen (nincs elérhető DB?) — a DB-függő tesztek skip-elnek:', err)
  }

  console.log('[E2E] Global setup kész')
}

export { stripeProcess }
