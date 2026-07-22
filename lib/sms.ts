/**
 * SMS kuldes - PROVIDER-VEZERELT (env-fuggo)
 * ============================================================================
 * A Twilio kuldesi ut KESZ es AKTIV (a `twilio` csomag telepitve). A kuldest
 * kizarolag az env kapcsolja:
 *
 *   SMS_ENABLED   = true | false   (default: false -> sendSms() no-op, skipped:true)
 *   SMS_PROVIDER  = twilio | smsapi | none   (default: none)
 *   TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER
 *
 * Eles bekapcsolas (Twilio):
 *   fly secrets set SMS_ENABLED=true SMS_PROVIDER=twilio \
 *     TWILIO_ACCOUNT_SID=ACxxx TWILIO_AUTH_TOKEN=xxx TWILIO_FROM_NUMBER=+3620xxxxxxx
 *
 * Amig SMS_ENABLED!=true VAGY SMS_PROVIDER=none, a fuggvenyek biztonsagosan
 * lefutnak es NEM kuldenek semmit (skipped:true).
 *
 * Megjegyzes: az smsapi (magyar szolgaltato) ut meg kommentben van
 * (`// SMS-DISABLED:`) - csak akkor kell aktivalni, ha Twilio helyett azt valasztod.
 * ============================================================================
 */

import { logger } from './observability/logger'

export interface SmsResult {
  success: boolean
  provider: string
  messageId?: string
  error?: string
  skipped?: boolean
}

interface SendSmsParams {
  to: string
  message: string
  critical?: boolean
}

export function normalizeHungarianPhone(phone: string): string | null {
  const cleaned = phone.replace(/[\s\-()]/g, '')
  if (cleaned.startsWith('+36')) return cleaned
  if (cleaned.startsWith('06')) return '+36' + cleaned.slice(2)
  if (cleaned.startsWith('36')) return '+' + cleaned
  if (/^[0-9]{9}$/.test(cleaned)) return '+36' + cleaned
  return null
}

/** Konfigurálva van-e élő SMS-küldés (provider beállítva ÉS engedélyezve). */
export function isSmsConfigured(): boolean {
  return process.env.SMS_ENABLED === 'true' && (process.env.SMS_PROVIDER || 'none').toLowerCase() !== 'none'
}

export async function sendSms(params: SendSmsParams): Promise<SmsResult> {
  const { to, message, critical = false } = params
  const phone = normalizeHungarianPhone(to)

  if (!phone) {
    const err = 'Invalid phone number format: ' + to
    if (critical) logger.error('sms.invalid_phone', { phone: to })
    else logger.info('sms.invalid_phone', { phone: to })
    return { success: false, provider: 'none', error: err }
  }

  const enabled = process.env.SMS_ENABLED === 'true'
  const provider = (process.env.SMS_PROVIDER || 'none').toLowerCase()

  if (!enabled || provider === 'none') {
    logger.info('sms.skipped', {
      reason: !enabled ? 'SMS_ENABLED=false' : 'SMS_PROVIDER=none',
      to: phone.slice(0, 6) + '***',
      messageLength: message.length,
    })
    return { success: true, provider: 'none', skipped: true }
  }

  if (provider === 'twilio') {
    try {
      const twilio = (await import('twilio')).default
      const sid = process.env.TWILIO_ACCOUNT_SID
      const token = process.env.TWILIO_AUTH_TOKEN
      const from = process.env.TWILIO_FROM_NUMBER
      if (!sid || !token || !from) {
        return { success: false, provider: 'twilio', error: 'missing Twilio env vars' }
      }
      const client = twilio(sid, token)
      const result = await client.messages.create({ body: message, from, to: phone })
      logger.info('sms.sent', { provider: 'twilio', messageId: result.sid })
      return { success: true, provider: 'twilio', messageId: result.sid }
    } catch (err) {
      logger.error('sms.twilio_error', { error: String(err) })
      return { success: false, provider: 'twilio', error: String(err) }
    }
  }

  if (provider === 'smsapi') {
    try {
      // SMS-DISABLED: const token = process.env.SMSAPI_TOKEN
      // SMS-DISABLED: const from = process.env.SMSAPI_FROM || 'Info'
      // SMS-DISABLED: if (!token) {
      // SMS-DISABLED:   return { success: false, provider: 'smsapi', error: 'missing SMSAPI_TOKEN' }
      // SMS-DISABLED: }
      // SMS-DISABLED: const url = 'https://api.smsapi.com/sms.do?format=json'
      // SMS-DISABLED: const body = new URLSearchParams({
      // SMS-DISABLED:   to: phone.replace('+', ''),
      // SMS-DISABLED:   message,
      // SMS-DISABLED:   from,
      // SMS-DISABLED:   encoding: 'utf-8',
      // SMS-DISABLED: })
      // SMS-DISABLED: const res = await fetch(url, {
      // SMS-DISABLED:   method: 'POST',
      // SMS-DISABLED:   headers: {
      // SMS-DISABLED:     'Authorization': `Bearer ${token}`,
      // SMS-DISABLED:     'Content-Type': 'application/x-www-form-urlencoded',
      // SMS-DISABLED:   },
      // SMS-DISABLED:   body: body.toString(),
      // SMS-DISABLED: })
      // SMS-DISABLED: if (!res.ok) {
      // SMS-DISABLED:   const text = await res.text()
      // SMS-DISABLED:   return { success: false, provider: 'smsapi', error: text }
      // SMS-DISABLED: }
      // SMS-DISABLED: const data = await res.json() as { list?: Array<{ id: string }> }
      // SMS-DISABLED: const messageId = data.list?.[0]?.id
      // SMS-DISABLED: logger.info('sms.sent', { provider: 'smsapi', messageId })
      // SMS-DISABLED: return { success: true, provider: 'smsapi', messageId }
      return { success: true, provider: 'smsapi', skipped: true }
    } catch (err) {
      logger.error('sms.smsapi_error', { error: String(err) })
      return { success: false, provider: 'smsapi', error: String(err) }
    }
  }

  return { success: false, provider, error: `unknown provider: ${provider}` }
}

export function buildAppointmentReminderSms(params: {
  ugyfelNev: string
  datum: Date
  szervizNev: string
}): string {
  const { ugyfelNev, datum, szervizNev } = params
  const date = datum.toLocaleDateString('hu-HU', {
    timeZone: 'UTC', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
  return `Kedves ${ugyfelNev}! Emlekeztetes a holnapi idopontjara: ${date}. ${szervizNev}`
}

export function buildMuszakiReminderSms(params: {
  ugyfelNev: string
  rendszam: string
  napHatra: number
  szervizNev: string
}): string {
  const { ugyfelNev, rendszam, napHatra, szervizNev } = params
  return `Kedves ${ugyfelNev}! A ${rendszam} muszaki vizsgaja ${napHatra} nap mulva lejar. Foglaljon idopontot! ${szervizNev}`
}

export function buildFelvetelReadySms(params: {
  ugyfelNev: string
  rendszam: string
  szervizNev: string
}): string {
  const { ugyfelNev, rendszam, szervizNev } = params
  return `Kedves ${ugyfelNev}! A ${rendszam} rendszamu jarmuve elkeszult, atveheto. ${szervizNev}`
}

export function buildAjanlatSms(params: {
  ugyfelNev: string
  publicUrl: string
  // Bizalmi elemek: a szerviz neve (kitol jon) + rendszam (csak valodi szerviz tudja).
  // Ezek nelkul a "penz + link" uzenet adathalaszatnak tunik.
  szervizNev?: string
  rendszam?: string
}): string {
  const { ugyfelNev, publicUrl, szervizNev, rendszam } = params
  const auto = rendszam ? ` (${rendszam})` : ''
  const bevezeto = szervizNev
    ? `Kedves ${ugyfelNev}! A(z) ${szervizNev} elkeszitette a jarmuve${auto} videos atvizsgalasat es arajanlatat.`
    : `Kedves ${ugyfelNev}! Elkeszult a jarmuve${auto} videos atvizsgalasa es arajanlata.`
  return `${bevezeto} Megtekintes es donts: ${publicUrl}`
}

export function buildFelvetelSms(params: {
  ugyfelNev?: string | null
  rendszam: string
  publicUrl: string
  szervizNev?: string
  vanAjanlat: boolean
}): string {
  const { ugyfelNev, rendszam, publicUrl, szervizNev, vanAjanlat } = params
  const nev = ugyfelNev || 'Ugyfelunk'
  const targy = vanAjanlat ? 'videos atvizsgalasat es arajanlatat' : 'videos atvizsgalasat'
  const bevezeto = szervizNev
    ? `Kedves ${nev}! A(z) ${szervizNev} elkeszitette a ${rendszam} jarmu ${targy}.`
    : `Kedves ${nev}! Elkeszult a ${rendszam} jarmu ${targy}.`
  return `${bevezeto} Megtekintes: ${publicUrl}`
}

export function buildFelvetelFollowupSms(params: {
  ugyfelNev?: string | null
  publicUrl: string
  szervizNev?: string
  rendszam?: string
  // true = mar megnyitotta (dontes-fokusz), false = meg nem (bizalom-fokusz)
  opened: boolean
}): string {
  const { ugyfelNev, publicUrl, szervizNev, rendszam, opened } = params
  const nev = ugyfelNev || 'Kedves Ugyfel'
  const prefix = szervizNev ? `${szervizNev}: ` : ''
  const auto = rendszam ? ` (${rendszam})` : ''
  const torzs = opened
    ? `${nev}, van kerdese a jarmuve${auto} atvizsgalasarol? Dontes itt: ${publicUrl}`
    : `${nev}, nehany napja kuldtunk egy videos atvizsgalast a jarmuverol${auto}. Valodi uzenet tolunk. Megnezem: ${publicUrl}`
  return `${prefix}${torzs}`
}
