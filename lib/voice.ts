import { timingSafeEqual } from 'crypto'
import prisma from '@/lib/prisma'
import { getDayAvailability } from '@/lib/booking'

/** "09:00" → "9 óra", "09:30" → "9 óra 30" — természetes felolvasáshoz. */
function slotToSpokenHu(slot: string): string {
  const [h, m] = slot.split(':').map(Number)
  return m === 0 ? `${h} óra` : `${h} óra ${m}`
}

// ============================================================================
// VideoCheck Voice AI (Enterprise inbound) — webhook segédréteg.
// Tiszta, tesztelhető függvények; a route ezeket orchestrálja.
// ============================================================================

/**
 * x-vapi-secret constant-time összevetése (projektkonvenció: timingSafeEqual).
 * A hossz-guard ELŐSZÖR fut, mert a timingSafeEqual eltérő hossznál kivételt dob.
 */
export function verifyVapiSecret(received: string | null | undefined, expected: string | undefined): boolean {
  if (!received || !expected) return false
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** A Vapi tool-arguments lehet JSON-string vagy objektum — egységesítjük. */
export function parseToolArgs(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as Record<string, unknown>
    } catch {
      return {}
    }
  }
  return (raw as Record<string, unknown>) ?? {}
}

/**
 * Tenant-feloldás: a Vapi phoneNumberId → workshop owner (VoiceConfig).
 * A bejövő hívás nem session-alapú, ezért az ownert a hívott számból kötjük.
 * null = ismeretlen szám vagy kikapcsolt config → nem szolgálunk ki.
 */
export async function resolveVoiceConfig(phoneNumberId: string | undefined) {
  if (!phoneNumberId) return null
  const cfg = await prisma.voiceConfig.findUnique({ where: { vapiPhoneNumberId: phoneNumberId } })
  if (!cfg || !cfg.enabled) return null
  return cfg
}

/**
 * Élő hívás közbeni tool-call kiszolgálása — owner-scope, a MEGLÉVŐ Appointment
 * rendszerrel. Gyors, indexelt query-k (a Vapi szinkron <1s választ vár).
 */
export async function handleVoiceTool(
  name: string | undefined,
  args: Record<string, unknown>,
  ownerId: string,
  vapiCallId: string | undefined,
): Promise<string> {
  switch (name) {
    case 'checkAvailability': {
      const day = String(args.date ?? '').slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 'Melyik napra szeretne időpontot?'
      // A valódi nyitvatartás + emelő-kapacitás + lemondott-kizárás logikáját a
      // meglévő getDayAvailability() adja (ugyanaz, amit a publikus foglaló és a
      // dashboard slot-grid is használ) — nem hardcode-olt sávlista.
      const av = await getDayAvailability(ownerId, day)
      if (!av.open) return 'Aznap zárva vagyunk. Egyeztessünk másik napot?'
      return av.freeSlots.length
        ? `Szabad időpont ${day}: ${av.freeSlots.slice(0, 6).map(slotToSpokenHu).join(', ')}.`
        : 'Aznap sajnos telt. Egyeztessünk másik napot?'
    }

    case 'bookAppointment': {
      const datum = new Date(String(args.datetime ?? ''))
      if (Number.isNaN(datum.getTime())) return 'Melyik napra és órára foglaljam az időpontot?'

      // Idempotencia + owner-scope védelem: a Vapi újraküldheti a tool-calls
      // eseményt (timeout/hálózati hiba) — ugyanarra a hívásra ne foglaljunk
      // duplán, és ne írjunk felül egy másik owner-hez tartozó hívásnaplót.
      if (vapiCallId) {
        const existing = await prisma.voiceCall.findUnique({
          where: { vapiCallId },
          select: { userId: true, appointmentId: true },
        })
        if (existing && existing.userId !== ownerId) {
          console.error('[voice] bookAppointment vapiCallId owner mismatch', vapiCallId)
          return 'Sajnos technikai hiba történt, kollégáink hamarosan visszahívják.'
        }
        if (existing?.appointmentId) {
          return 'Ezt az időpontot már lefoglaltam, küldünk megerősítőt is.'
        }
      }

      const appt = await prisma.appointment.create({
        data: {
          userId: ownerId, // owner-scope (getWorkshopUserId minta)
          ugyfelNev: String(args.name ?? 'Telefonos ügyfél'),
          ugyfelTelefon: args.phone ? String(args.phone) : null,
          datum,
          idotartamPerc: 60,
          statusz: 'foglalt',
          forrasPublic: true, // gép/külső forrás, mint a publikus foglaló
          createdByName: 'Voice AI', // attribúció-snapshot
        },
      })
      if (vapiCallId) {
        // upsert, mert a tool-calls esemény jellemzően megelőzi az end-of-call-report-ot,
        // tehát ekkor még nem biztos, hogy létezik VoiceCall sor erre a hívásra.
        await prisma.voiceCall.upsert({
          where: { vapiCallId },
          update: { appointmentId: appt.id },
          create: { userId: ownerId, vapiCallId, direction: 'inbound', appointmentId: appt.id },
        })
      }
      return 'Az időpontot lefoglaltam, küldünk megerősítőt is.'
    }

    case 'logCallback': {
      // A visszahívást a hívásnaplóból látja a workshop nyitáskor; külön rögzítés
      // a structuredData-ban (end-of-call-report) történik.
      return 'Rendben, a nyitás utáni első órákban visszahívjuk.'
    }

    case 'lookupKnowledge': {
      const cfg = await prisma.voiceConfig.findUnique({ where: { userId: ownerId } })
      const kb = (cfg?.knowledgeBase ?? {}) as Record<string, string>
      const q = String(args.query ?? '').toLowerCase()
      // Egyszerű kulcsszavas lookup; éles RAG-hoz vektor-keresés illeszthető ide.
      const hit = Object.entries(kb).find(([k]) => q.includes(k.toLowerCase()))
      return hit ? hit[1] : 'Ezt pontosan megnézetem, és visszahívással pontosítjuk.'
    }

    default:
      return 'Rendben.'
  }
}
