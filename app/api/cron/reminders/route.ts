import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import prisma from '@/lib/prisma'
import { logger } from '@/lib/observability/logger'
import { sendAppointmentConfirmationEmail, sendGenericEmail, sendFelvetelFollowupEmail } from '@/lib/email'
import { sendSms, buildAppointmentReminderSms, buildMuszakiReminderSms, buildFelvetelFollowupSms } from '@/lib/sms'
import { requireCronSecret } from '@/lib/cronAuth'
import { tryAcquireCronLock, releaseCronLock, recordCronResult } from '@/lib/cronLock'
import { generateFelvetelToken } from '@/lib/publicToken'
import { canSendWorkshopSms } from '@/lib/smsGate'

/**
 * Reminder cron - naponta egyszer hivando
 *
 *   POST /api/cron/reminders
 *   Authorization: Bearer <CRON_SECRET>
 *
 * Kategoriak:
 *   1. Idopont emlekezteto (24 ora elotti idopontokra)
 *   2. Muszaki lejarat emlekezteto (30 / 14 / 7 nap)
 *   3. Alacsony alkatresz keszlet riasztas (a szerviz tulajdonosanak)
 *
 * SMS kuldes a lib/sms.ts-en keresztul - jelenleg INAKTIV (skipped=true).
 */

async function sendSimpleEmail(kind: string, to: string, subject: string, html: string) {
  try {
    return await sendGenericEmail(kind, to, subject, html)
  } catch (err) {
    logger.error('reminder.email_error', { error: String(err), to })
    return null
  }
}

function dayBoundaries(daysFromNow: number): { start: Date; end: Date } {
  const start = new Date()
  start.setUTCDate(start.getUTCDate() + daysFromNow)
  start.setUTCHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setUTCDate(end.getUTCDate() + 1)
  return { start, end }
}

export async function POST(req: NextRequest) {
  const denied = requireCronSecret(req)
  if (denied) return denied
  if (!await tryAcquireCronLock('reminders')) return NextResponse.json({ skipped: true })

  const start = Date.now()
  let jobStatus: 'ok' | 'error' = 'ok'

  try {
  const summary = {
    appointmentReminders: 0,
    muszakiReminders: 0,
    stockAlerts: 0,
    offerFollowups: 0,
    smsAttempted: 0,
    errors: 0,
  }

  // Request-scoped memo: owner-enkent egyszer ertekeljuk a per-szerviz SMS-gate-et
  // (Pro+ csomag ES bekapcsolt kapcsolo) -> nincs N+1 a customer-loopban.
  const smsAllowedMemo = new Map<string, boolean>()
  const smsAllowed = async (uid: string): Promise<boolean> => {
    const cached = smsAllowedMemo.get(uid)
    if (cached !== undefined) return cached
    const ok = await canSendWorkshopSms(uid)
    smsAllowedMemo.set(uid, ok)
    return ok
  }

  // ── 1. Holnapi idopontok emlekeztetoje ─────────────────────────────────────
  try {
    const { start, end } = dayBoundaries(1)
    const appts = await prisma.appointment.findMany({
      where: {
        datum: { gte: start, lt: end },
        statusz: 'foglalt',
        reminderKikulve: false,
      },
      include: {
        user: { select: { name: true, company: true, phone: true } },
      },
    })

    const appBase = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')

    for (const a of appts) {
      const szervizNev = a.user.company || a.user.name || 'Szerviz'

      // Kezelő token lazy generálása a megerősít/lemond linkhez
      let kezelToken = a.kezelToken
      if (!kezelToken) {
        kezelToken = randomUUID()
        try { await prisma.appointment.update({ where: { id: a.id }, data: { kezelToken } }) }
        catch { kezelToken = a.kezelToken }
      }

      // Dedup flag ELŐSZÖR — ha a küldés sikertelen, nem retryolunk (jobb mint dupla emlékeztető).
      // Ha a DB-update dob, a catch blokk kezeli és küldés sem történik.
      await prisma.appointment.update({ where: { id: a.id }, data: { reminderKikulve: true } })

      if (a.ugyfelEmail) {
        await sendAppointmentConfirmationEmail({
          to: a.ugyfelEmail,
          ugyfelNev: a.ugyfelNev,
          datum: a.datum,
          rendszam: a.rendszam || undefined,
          megjegyzes: a.megjegyzes || undefined,
          szervizNev,
          szervizTelefon: a.user.phone || undefined,
          kezelUrl: appBase && kezelToken ? `${appBase}/idopont/${kezelToken}` : undefined,
        }).catch(err => {
          summary.errors++
          logger.error('reminder.appt_email_error', { error: String(err), id: a.id })
        })
      }

      if (a.ugyfelTelefon && await smsAllowed(a.userId)) {
        summary.smsAttempted++
        await sendSms({
          to: a.ugyfelTelefon,
          message: buildAppointmentReminderSms({
            ugyfelNev: a.ugyfelNev,
            datum: a.datum,
            szervizNev,
          }),
        })
      }

      summary.appointmentReminders++
    }
  } catch (err) {
    summary.errors++
    logger.error('reminder.appt_loop_error', { error: String(err) })
  }

  // ── 2. Muszaki lejarat emlekezteto (30 / 14 / 7 nap) ──────────────────────
  try {
    for (const days of [30, 14, 7]) {
      const { start, end } = dayBoundaries(days)
      const autok = await prisma.auto.findMany({
        where: {
          muszakiLejarat: { gte: start, lt: end },
          ugyfelEmail: { not: null },
        },
        include: {
          user: { select: { name: true, company: true, phone: true } },
        },
      })

      for (const auto of autok) {
        const szervizNev = auto.user.company || auto.user.name || 'Szerviz'
        const ugyfelNev = auto.ugyfelNev || 'Kedves Ugyfel'

        if (auto.ugyfelEmail) {
          const html = `
            <p>Kedves ${ugyfelNev},</p>
            <p>A <strong>${auto.rendszam}</strong> (${auto.marka} ${auto.tipus}) jarmu muszaki vizsgaja
            <strong>${days} nap</strong> mulva lejar (${auto.muszakiLejarat?.toLocaleDateString('hu-HU')}).</p>
            <p>Idoben foglaljon idopontot a szervizben.</p>
            <p><strong>${szervizNev}</strong>${auto.user.phone ? ` · ${auto.user.phone}` : ''}</p>
          `
          await sendSimpleEmail(
            'muszaki_reminder',
            auto.ugyfelEmail,
            `Muszaki vizsga lejarat - ${auto.rendszam} (${days} nap)`,
            html
          )
        }

        if (auto.ugyfelTelefon && await smsAllowed(auto.userId)) {
          summary.smsAttempted++
          await sendSms({
            to: auto.ugyfelTelefon,
            message: buildMuszakiReminderSms({
              ugyfelNev,
              rendszam: auto.rendszam,
              napHatra: days,
              szervizNev,
            }),
          })
        }

        summary.muszakiReminders++
      }
    }
  } catch (err) {
    summary.errors++
    logger.error('reminder.muszaki_loop_error', { error: String(err) })
  }

  // ── 3. Alacsony alkatresz keszlet riasztas (tulajdonosnak) ────────────────
  try {
    const alkatreszek = await prisma.$queryRaw<Array<{
      id: string
      userId: string
      nev: string
      keszlet: number
      minimumKeszlet: number
      egyseg: string
      email: string
      name: string | null
    }>>`
      SELECT a."id", a."userId", a."nev", a."keszlet", a."minimumKeszlet", a."egyseg",
             u."email", u."name"
      FROM "Alkatresz" a
      JOIN "User" u ON u."id" = a."userId"
      WHERE a."minimumKeszlet" > 0 AND a."keszlet" <= a."minimumKeszlet"
      ORDER BY a."userId", a."nev"
    `

    const byUser = new Map<string, typeof alkatreszek>()
    for (const a of alkatreszek) {
      const list = byUser.get(a.userId) || []
      list.push(a)
      byUser.set(a.userId, list)
    }

    for (const [, items] of byUser) {
      const first = items[0]
      const rows = items.map(it => `
        <tr>
          <td style="padding:6px 12px;border-bottom:1px solid #e2e8f0;">${it.nev}</td>
          <td style="padding:6px 12px;border-bottom:1px solid #e2e8f0;text-align:right;color:#b91c1c;font-weight:600;">${it.keszlet} ${it.egyseg}</td>
          <td style="padding:6px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">${it.minimumKeszlet} ${it.egyseg}</td>
        </tr>
      `).join('')

      const html = `
        <p>Kedves ${first.name || 'Felhasznalo'},</p>
        <p><strong>${items.length}</strong> alkatresz keszlete a minimum szint ala esett:</p>
        <table style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:14px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:8px 12px;text-align:left;">Alkatresz</th>
              <th style="padding:8px 12px;text-align:right;">Keszlet</th>
              <th style="padding:8px 12px;text-align:right;">Minimum</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <p style="margin-top:16px;">A keszlet rendezeset a Dashboardon teheti meg.</p>
      `
      await sendSimpleEmail('stock_alert', first.email, `Alacsony keszlet riasztas - ${items.length} alkatresz`, html)
      summary.stockAlerts++
    }
  } catch (err) {
    summary.errors++
    logger.error('reminder.stock_loop_error', { error: String(err) })
  }

  // ── 4. Ajanlat-kovetes (kikuldve, meg nincs dontes) ───────────────────────
  // Cadence: 1. emlekezteto 2 nap, 2. (utolso) 5 nap utan. Max 2 kovetes.
  // "Meg sem nyitotta" (megtekintetteDatum null) => bizalom-fokusz uzenet,
  // "megnyitotta, de nem dontott" => dontes-fokusz uzenet.
  try {
    const now = new Date()
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
    const appBase = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')

    const pending = await prisma.felvetel.findMany({
      where: {
        statusz: 'kikulve',
        kuldesDatum: { lte: twoDaysAgo }, // legalabb 2 napja kikuldve (a null-okat is kizarja)
        kovetesSzamlalo: { lt: 2 },
        ugyfelEmail: { not: null },
      },
      include: { user: { select: { name: true, company: true, email: true, phone: true } } },
    })

    for (const f of pending) {
      if (!f.kuldesDatum) continue
      const daysSince = (now.getTime() - f.kuldesDatum.getTime()) / (24 * 60 * 60 * 1000)
      const counter = f.kovetesSzamlalo

      let lepes: 1 | 2 | null = null
      if (counter === 0 && daysSince >= 2) lepes = 1
      else if (counter === 1 && daysSince >= 5) lepes = 2
      if (!lepes) continue

      // Lejart ajanlatot mar ne kovessuk
      if (f.ajanlat) {
        try {
          const aj = JSON.parse(f.ajanlat) as { ervenyesig?: string }
          if (aj.ervenyesig && new Date(aj.ervenyesig) < now) continue
        } catch { /* ignore */ }
      }

      const szervizNev = f.user.company || f.user.name || 'Szerviz'
      const token = generateFelvetelToken(f.userId, f.id)
      const elfogadUrl = `${appBase}/felvetel/${f.id}/valasz?token=${token}&valasz=elfogadva`
      const elutasitUrl = `${appBase}/felvetel/${f.id}/valasz?token=${token}&valasz=elutasitva`

      let viewUrl: string | undefined
      try {
        const fajlok = f.fajlok ? (JSON.parse(f.fajlok) as Array<{ url: string }>) : []
        if (fajlok[0]?.url) {
          viewUrl = `${appBase}/api/public/track-file?id=${f.id}&token=${token}&url=${encodeURIComponent(fajlok[0].url)}`
        }
      } catch { /* ignore */ }

      const opened = f.megtekintetteDatum != null

      // Számlálót frissítjük ELŐSZÖR — ha küldés sikertelen, nem küld dupla follow-up emailt.
      await prisma.felvetel.update({
        where: { id: f.id },
        data: { kovetesSzamlalo: counter + 1, utolsoKovetesDatum: now },
      })

      if (f.ugyfelEmail) {
        await sendFelvetelFollowupEmail({
          to: f.ugyfelEmail,
          rendszam: f.rendszam,
          ugyfelNev: f.ugyfelNev,
          szervizNev,
          keszito: { name: f.user.name ?? f.user.company ?? undefined, email: f.user.email, phone: f.user.phone },
          elfogadUrl, elutasitUrl, viewUrl, opened, lepes,
        }).catch(err => {
          summary.errors++
          logger.error('reminder.followup_email_error', { error: String(err), id: f.id })
        })
      }

      if (f.ugyfelTelefon && await smsAllowed(f.userId)) {
        summary.smsAttempted++
        await sendSms({
          to: f.ugyfelTelefon,
          message: buildFelvetelFollowupSms({
            ugyfelNev: f.ugyfelNev, publicUrl: viewUrl || elfogadUrl, szervizNev, rendszam: f.rendszam, opened,
          }),
        })
      }

      summary.offerFollowups++
    }
  } catch (err) {
    summary.errors++
    logger.error('reminder.followup_loop_error', { error: String(err) })
  }

  logger.info('cron.reminders.done', summary)
  return NextResponse.json(summary)
  } catch (err) {
    jobStatus = 'error'
    throw err
  } finally {
    await recordCronResult('reminders', jobStatus, Date.now() - start)
    await releaseCronLock('reminders')
  }
}
