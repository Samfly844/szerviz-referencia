import type { ICalEvent } from './ical'

/** A feedhez szükséges Appointment-részhalmaz (prisma select/include eredménye). */
export interface CalendarAppointment {
  id: string
  datum: Date
  idotartamPerc: number
  rendszam: string | null
  ugyfelNev: string
  ugyfelTelefon: string | null
  megjegyzes: string | null
  createdAt: Date
  updatedAt: Date
  serviceType: { nev: string } | null
  lift: { nev: string } | null
}

function buildSummary(appt: CalendarAppointment): string {
  // Azonosító rész: rendszám, ha van; különben ügyfélnév.
  const ident = appt.rendszam?.trim() || appt.ugyfelNev?.trim() || ''
  const service = appt.serviceType?.nev?.trim() || ''
  if (ident && service) return `${ident} – ${service}`
  if (ident) return ident
  if (service) return service
  return 'Időpont'
}

function buildDescription(appt: CalendarAppointment): string | undefined {
  const rows: string[] = []
  if (appt.ugyfelNev?.trim()) rows.push(`Ügyfél: ${appt.ugyfelNev.trim()}`)
  if (appt.ugyfelTelefon?.trim()) rows.push(`Telefon: ${appt.ugyfelTelefon.trim()}`)
  if (appt.lift?.nev?.trim()) rows.push(`Emelő: ${appt.lift.nev.trim()}`)
  if (appt.megjegyzes?.trim()) rows.push(`Megjegyzés: ${appt.megjegyzes.trim()}`)
  return rows.length ? rows.join('\n') : undefined
}

export function appointmentToICalEvent(appt: CalendarAppointment): ICalEvent {
  const start = appt.datum
  const end = new Date(appt.datum.getTime() + appt.idotartamPerc * 60 * 1000)
  return {
    uid: `${appt.id}@szerviz-videocheck`,
    start,
    end,
    summary: buildSummary(appt),
    description: buildDescription(appt),
    status: 'CONFIRMED',
    created: appt.createdAt,
    lastModified: appt.updatedAt,
  }
}
