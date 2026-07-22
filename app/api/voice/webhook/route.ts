import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { verifyVapiSecret, parseToolArgs, resolveVoiceConfig, handleVoiceTool } from '@/lib/voice'
import { audit } from '@/lib/audit'

// ============================================================================
// VideoCheck Voice AI (Enterprise inbound) — Vapi webhook (natív Next.js, n8n nélkül).
// Sorrend (biztonság előbb): secret-verify → tenant-feloldás → plan-gate → esemény.
// ============================================================================

export async function POST(req: NextRequest) {
  // 1) Webhook-aláírás constant-time ellenőrzése — bármilyen DB-művelet ELŐTT.
  if (!verifyVapiSecret(req.headers.get('x-vapi-secret'), process.env.VOICE_VAPI_SERVER_SECRET)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const payload = await req.json().catch(() => null)
  const message = payload?.message
  if (!message) return NextResponse.json({ error: 'invalid payload' }, { status: 400 })

  const type: string = message.type ?? 'unknown'
  const call = message.call ?? {}
  const phoneNumberId: string | undefined = message.phoneNumber?.id ?? call.phoneNumberId
  const vapiCallId: string | undefined = call.id

  // 2) Tenant-feloldás (owner) a Vapi számból — a hívás nem session-alapú.
  const cfg = await resolveVoiceConfig(phoneNumberId)
  if (!cfg) return NextResponse.json(null, { status: 204 }) // ismeretlen/kikapcsolt szám
  const ownerId = cfg.userId

  // 3) Enterprise plan-gate: az ai_modules feature PREMIUM (=Enterprise).
  const sub = await getSubscription(ownerId)
  if (!isFeatureEnabled(sub, 'ai_modules')) return NextResponse.json(null, { status: 204 })

  try {
    switch (type) {
      case 'status-update': {
        if (vapiCallId) {
          // userId is a where-ben: defense-in-depth — ne írjunk felül egy másik
          // owner-hez tartozó hívásnaplót pusztán a globális vapiCallId alapján.
          await prisma.voiceCall.updateMany({
            where: { vapiCallId, userId: ownerId },
            data: { status: String(message.status ?? call.status ?? 'in-progress') },
          })
        }
        return NextResponse.json({ ok: true })
      }

      case 'end-of-call-report': {
        if (vapiCallId) {
          const existing = await prisma.voiceCall.findUnique({
            where: { vapiCallId },
            select: { userId: true },
          })
          if (existing && existing.userId !== ownerId) {
            console.error('[voice/webhook] end-of-call-report vapiCallId owner mismatch', vapiCallId)
            // TIV-3 (ws2-coverage-audit.md, MEDIUM): a megosztott Vapi-secret birtokában
            // más tenant hívásnaplójának felülírási kísérlete eddig csak console.error-ba
            // ment (nem AuditLog) — a securityMonitor.ts detektora nem látta.
            void audit({
              action: 'TENANT_ISOLATION_VIOLATION',
              entity: 'SecurityEvent',
              userId: existing.userId,
              entityId: vapiCallId,
              details: { attemptedAction: 'voice_webhook:end_of_call_report', attemptedOwnerId: ownerId, actualOwnerId: existing.userId },
            })
            return NextResponse.json({ ok: false }, { status: 200 })
          }
          const data = {
            status: 'ended',
            phoneNumber: call.customer?.number ?? null,
            startedAt: message.startedAt ? new Date(message.startedAt) : null,
            endedAt: message.endedAt ? new Date(message.endedAt) : null,
            endedReason: message.endedReason ?? null,
            transcript: message.transcript ?? null,
            summary: message.summary ?? null,
            recordingUrl: message.recordingUrl ?? null,
            structuredData: message.analysis?.structuredData ?? {},
            cost: message.cost ?? null,
          }
          // Idempotens: a Vapi újraküldheti az eseményt → vapiCallId unique kulcsra upsert.
          // (data szándékosan NEM tartalmaz appointmentId-t, hogy a bookAppointment
          // tool-call által korábban beírt érték ne íródjon felül.)
          await prisma.voiceCall.upsert({
            where: { vapiCallId },
            update: data,
            create: { userId: ownerId, vapiCallId, direction: 'inbound', ...data },
          })
        }
        return NextResponse.json({ ok: true })
      }

      case 'tool-calls': {
        // Élő hívás: SZINKRON válasz a results[]-ben, a megfelelő toolCallId-vel.
        const toolCall = (message.toolCallList ?? message.toolCalls ?? [])[0]
        const name: string | undefined = toolCall?.function?.name ?? toolCall?.name
        const args = parseToolArgs(toolCall?.function?.arguments ?? toolCall?.arguments)
        const result = await handleVoiceTool(name, args, ownerId, vapiCallId)
        return NextResponse.json({ results: [{ toolCallId: toolCall?.id, result }] })
      }

      default:
        return NextResponse.json({ ok: true })
    }
  } catch (err) {
    // Nincs csendes elnyelés: naplózunk, de 200-at adunk, hogy a Vapi ne ismételjen végtelenül.
    console.error('[voice/webhook]', type, (err as Error).message)
    return NextResponse.json({ ok: false }, { status: 200 })
  }
}
