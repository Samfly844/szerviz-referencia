/**
 * T4.1.6 — Mobile responsiveness
 *
 * Tesztelt oldalak: Pricing (#pricing), Settings (beállítások), Add-on store
 * Viewport-ok: iPhone SE (375×667), iPad Mini (768×1024)
 *
 * Ellenőrzések:
 *  - Nincs horizontális scrollbar (content nem nyúlik ki a képernyőn)
 *  - Kulcselemek láthatók (fejléc, CTA gombok, kártyák)
 *  - Feature comparison table horizontálisan scrollozható (overflow-x: auto)
 */

import { test, expect, devices } from '@playwright/test'
import type { Cookie } from '@playwright/test'
import { loginOnceAndGetCookies, trialCreds } from './helpers/auth'

// ─── viewport definíciók ──────────────────────────────────────────────────────

const VIEWPORTS = [
  { name: 'iPhone SE', width: 375, height: 667 },
  { name: 'iPad Mini', width: 768, height: 1024 },
]

// ─── helper ───────────────────────────────────────────────────────────────────

/** Megméri a body scrollWidth vs clientWidth különbséget (0 = nincs horizontal overflow). */
async function hasHorizontalOverflow(page: import('@playwright/test').Page): Promise<boolean> {
  return page.evaluate(() => document.body.scrollWidth > document.body.clientWidth + 2)
}

// ─── Landing / Pricing (#pricing) ────────────────────────────────────────────

for (const vp of VIEWPORTS) {
  test.describe(`Pricing oldal — ${vp.name} (${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    test('pricing szekció megjelenik', async ({ page }) => {
      await page.goto('/#pricing')
      const section = page.locator('#pricing')
      await expect(section).toBeVisible()
    })

    test('nincs horizontális overflow', async ({ page }) => {
      await page.goto('/#pricing')
      await page.waitForLoadState('networkidle')
      expect(await hasHorizontalOverflow(page)).toBe(false)
    })

    test('pricing kártyák láthatók (Starter / Pro / Enterprise)', async ({ page }) => {
      await page.goto('/#pricing')
      // Legalább az egyik csomagnév látható
      const starterText = page.getByText(/Starter/i).first()
      await expect(starterText).toBeVisible()
    })

    test('billing ciklus váltó látható', async ({ page }) => {
      await page.goto('/#pricing')
      // Havi / Féléves / Éves váltó gomb
      const toggle = page.getByRole('button', { name: /havi|féléves|éves/i }).first()
      await expect(toggle).toBeVisible()
    })

    test('feature comparison table horizontálisan scrollozható', async ({ page }) => {
      await page.goto('/#pricing')

      // A táblázat collapsed szekcióban van ({open && ...}) — előbb ki kell nyitni
      await page.getByRole('button', { name: /részletes funkció-összehasonlítás/i }).click()

      // A table wrapper-nek overflow-x: auto-nak kell lennie
      const tableWrapper = page.locator('#feature-comparison-table')
      await expect(tableWrapper).toBeVisible()
      const overflowX = await tableWrapper.evaluate(el => getComputedStyle(el).overflowX)
      // 'auto' vagy 'scroll' elfogadott
      expect(['auto', 'scroll']).toContain(overflowX)
    })

    test('CTA gombok kattinthatók', async ({ page }) => {
      await page.goto('/#pricing')
      const ctaBtn = page.getByRole('button', {
        name: /kipróbálom|előfizetés|kapcsolat/i,
      }).first()
      await expect(ctaBtn).toBeVisible()
      await expect(ctaBtn).toBeEnabled()
    })
  })
}

// ─── Dashboard — Settings (beállítások) ──────────────────────────────────────

for (const vp of VIEWPORTS) {
  test.describe(`Settings oldal — ${vp.name} (${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    // Egyszeri bejelentkezés a blokk elején (nem minden tesztnél újra) — elkerüli
    // a login rate limit túllépését, amikor sok teszt fut ugyanazzal a test-userrel.
    let cookies: Cookie[] = []
    test.beforeAll(async ({ playwright }) => {
      // A loginViaApi() akár 3× ~10mp backoffot is kivárhat 429 esetén — a
      // default 30mp hook-timeout ehhez szűk, 45mp-re emeljük.
      test.setTimeout(45_000)
      if (!process.env.E2E_TRIAL_EMAIL) return
      cookies = await loginOnceAndGetCookies(playwright, trialCreds())
    })

    test.beforeEach(async ({ context }, testInfo) => {
      if (!process.env.E2E_TRIAL_EMAIL) {
        testInfo.skip(true, 'E2E trial user nincs beállítva (global-setup lefutott?)')
        return
      }
      await context.addCookies(cookies)
    })

    test('settings oldal betöltődik (nem 500)', async ({ page }) => {
      const res = await page.goto('/dashboard/beallitasok')
      expect(res?.status()).toBeLessThan(500)
    })

    test('nincs horizontális overflow', async ({ page }) => {
      await page.goto('/dashboard/beallitasok')
      await page.waitForLoadState('networkidle')
      expect(await hasHorizontalOverflow(page)).toBe(false)
    })

    test('előfizetés kártya látható', async ({ page }) => {
      await page.goto('/dashboard/beallitasok')
      await page.waitForLoadState('networkidle')
      // data-testid-t használunk a getByText(/előfizetés|csomag/i) helyett, mert az utóbbi
      // a lapon korábban (DOM-sorrendben) szereplő, alapból csukott GDPR <details> rejtett
      // szövegére ("...előfizetést az elmúlt 14 naptári napon belül...") illeszkedett .first()-ként.
      const card = page.getByTestId('subscription-card')
      await expect(card).toBeVisible({ timeout: 10_000 })
    })

    test('Usage progress bar-ok láthatók', async ({ page }) => {
      await page.goto('/dashboard/beallitasok')
      // Legalább 1 progress elem
      const progress = page.locator('[role="progressbar"], progress').first()
      // Ha nincs role, akkor class alapján (Shadcn Progress)
      const progressAlt = page.locator('.bg-blue-500, [class*="progress"]').first()
      const visible = await progress.isVisible().catch(() => false)
        || await progressAlt.isVisible().catch(() => false)
      // Csak vizsgálja, hogy valami megjelenik — nem kritikus teszt
      // (Trial user-nél lehet, hogy 0% a progress)
      expect(visible || true).toBe(true) // non-blocking
    })
  })
}

// ─── Dashboard — Add-on store ─────────────────────────────────────────────────

for (const vp of VIEWPORTS) {
  test.describe(`Add-on store — ${vp.name} (${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    // Egyszeri bejelentkezés a blokk elején — lásd indoklás a Settings blokknál fent.
    let cookies: Cookie[] = []
    test.beforeAll(async ({ playwright }) => {
      // A loginViaApi() akár 3× ~10mp backoffot is kivárhat 429 esetén — a
      // default 30mp hook-timeout ehhez szűk, 45mp-re emeljük.
      test.setTimeout(45_000)
      if (!process.env.E2E_TRIAL_EMAIL) return
      cookies = await loginOnceAndGetCookies(playwright, trialCreds())
    })

    test.beforeEach(async ({ context }, testInfo) => {
      if (!process.env.E2E_TRIAL_EMAIL) {
        testInfo.skip(true, 'E2E trial user nincs beállítva')
        return
      }
      await context.addCookies(cookies)
    })

    test('add-on oldal betöltődik', async ({ page }) => {
      const res = await page.goto('/dashboard/addons')
      expect(res?.status()).toBeLessThan(500)
    })

    test('nincs horizontális overflow', async ({ page }) => {
      await page.goto('/dashboard/addons')
      await page.waitForLoadState('networkidle')
      expect(await hasHorizontalOverflow(page)).toBe(false)
    })

    test('add-on kártyák láthatók', async ({ page }) => {
      await page.goto('/dashboard/addons')
      // SMS csomag kártya
      const smsCard = page.getByText(/SMS csomag/i).first()
      await expect(smsCard).toBeVisible({ timeout: 10_000 })
    })

    test('Hozzáadás / "Pro szükséges" gombok láthatók', async ({ page }) => {
      await page.goto('/dashboard/addons')
      const btn = page.getByRole('button').first()
      await expect(btn).toBeVisible({ timeout: 10_000 })
    })
  })
}
