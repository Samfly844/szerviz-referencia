import { describe, it, expect } from 'vitest'
import { appointmentToICalEvent, type CalendarAppointment } from '../../lib/calendarFeed'

const base: CalendarAppointment = {
  id: 'a1',
  datum: new Date('2026-06-21T08:00:00.000Z'),
  idotartamPerc: 90,
  rendszam: 'ABC-123',
  ugyfelNev: 'Teszt Elek',
  ugyfelTelefon: '+36301234567',
  megjegyzes: 'Sietős',
  createdAt: new Date('2026-06-20T10:00:00.000Z'),
  updatedAt: new Date('2026-06-20T11:00:00.000Z'),
  serviceType: { nev: 'Olajcsere' },
  lift: { nev: '2-es emelő' },
}

describe('appointmentToICalEvent', () => {
  it('UID, DTEND (idotartamPerc), CREATED/LAST-MODIFIED helyes', () => {
    const ev = appointmentToICalEvent(base)
    expect(ev.uid).toBe('a1@szerviz-videocheck')
    expect(ev.start.getTime()).toBe(base.datum.getTime())
    expect(ev.end.getTime()).toBe(base.datum.getTime() + 90 * 60 * 1000)
    expect(ev.created?.getTime()).toBe(base.createdAt.getTime())
    expect(ev.lastModified?.getTime()).toBe(base.updatedAt.getTime())
  })

  it('SUMMARY = "rendszam – serviceType.nev"', () => {
    expect(appointmentToICalEvent(base).summary).toBe('ABC-123 – Olajcsere')
  })

  it('SUMMARY fallback: nincs rendszam → ugyfelNev', () => {
    const ev = appointmentToICalEvent({ ...base, rendszam: null })
    expect(ev.summary).toBe('Teszt Elek – Olajcsere')
  })

  it('SUMMARY fallback: nincs serviceType → csak az azonosito resz', () => {
    const ev = appointmentToICalEvent({ ...base, serviceType: null })
    expect(ev.summary).toBe('ABC-123')
  })

  it('SUMMARY fallback: se rendszam, se serviceType, se nev → "Időpont"', () => {
    const ev = appointmentToICalEvent({ ...base, rendszam: null, serviceType: null, ugyfelNev: '' })
    expect(ev.summary).toBe('Időpont')
  })

  it('SUMMARY: ures string rendszam eseten ugyfelNev az azonosito', () => {
    const ev = appointmentToICalEvent({ ...base, rendszam: '' })
    expect(ev.summary).toBe('Teszt Elek – Olajcsere')
  })

  it('SUMMARY: csak whitespace ugyfelNev es nincs rendszam/serviceType → "Időpont"', () => {
    const ev = appointmentToICalEvent({ ...base, rendszam: null, serviceType: null, ugyfelNev: '   ' })
    expect(ev.summary).toBe('Időpont')
  })

  it('SUMMARY: ures azonosito de van serviceType → csak a serviceType neve', () => {
    const ev = appointmentToICalEvent({ ...base, rendszam: null, ugyfelNev: '', serviceType: { nev: 'Fékbetét csere' } })
    expect(ev.summary).toBe('Fékbetét csere')
  })

  it('DESCRIPTION csak a kitoltott mezoket tartalmazza', () => {
    const ev = appointmentToICalEvent({ ...base, ugyfelTelefon: null, lift: null })
    expect(ev.description).toContain('Ügyfél: Teszt Elek')
    expect(ev.description).toContain('Megjegyzés: Sietős')
    expect(ev.description).not.toContain('Telefon:')
    expect(ev.description).not.toContain('Emelő:')
  })

  it('DESCRIPTION undefined, ha minden opcionalis mezo ures', () => {
    const ev = appointmentToICalEvent({
      ...base, ugyfelNev: '', ugyfelTelefon: null, lift: null, megjegyzes: null,
    })
    expect(ev.description).toBeUndefined()
  })
})
