import { describe, it, expect } from 'vitest'
import { escapeICalText, formatICalUtc, foldICalLine, buildICalendar, type ICalEvent } from '../../lib/ical'

describe('escapeICalText', () => {
  it('escape-eli a backslash, pontosvesszo, vesszo es ujsor karaktereket', () => {
    expect(escapeICalText('a\\b;c,d\ne')).toBe('a\\\\b\\;c\\,d\\ne')
  })
  it('a CRLF ujsort egyetlen \\n escape-szekvenciara convertalja', () => {
    expect(escapeICalText('x\r\ny')).toBe('x\\ny')
  })
  it('valtozatlanul hagyja a normal szoveget (ekezettel)', () => {
    expect(escapeICalText('Árajánlat kész')).toBe('Árajánlat kész')
  })
})

describe('formatICalUtc', () => {
  it('UTC YYYYMMDDTHHMMSSZ formatumot ad', () => {
    expect(formatICalUtc(new Date('2026-06-21T08:05:09.000Z'))).toBe('20260621T080509Z')
  })
  it('nullara paddingol', () => {
    expect(formatICalUtc(new Date('2026-01-02T03:04:05.000Z'))).toBe('20260102T030405Z')
  })
})

describe('foldICalLine', () => {
  it('75 oktet alatt nem tor', () => {
    const s = 'SUMMARY:rovid'
    expect(foldICalLine(s)).toBe(s)
  })
  it('75 oktet folott CRLF + szokoz folytatassal tor', () => {
    const long = 'DESCRIPTION:' + 'a'.repeat(200)
    const folded = foldICalLine(long)
    expect(folded).toContain('\r\n ')
    // minden fizikai sor <= 75 oktet
    for (const physical of folded.split('\r\n')) {
      expect(Buffer.byteLength(physical, 'utf8')).toBeLessThanOrEqual(75)
    }
  })
  it('nem tor ketto kozott egy tobbbajtos UTF-8 karaktert', () => {
    const long = 'X:' + 'é'.repeat(80) // 2 bajt/karakter
    const folded = foldICalLine(long)
    // ha rosszul torne, a Buffer roundtrip elromolna; itt a tartalom ekezetes marad
    expect(folded.replace(/\r\n /g, '')).toBe(long)
  })
})

describe('buildICalendar', () => {
  const ev: ICalEvent = {
    uid: 'appt-1@szerviz-videocheck',
    start: new Date('2026-06-21T08:00:00.000Z'),
    end: new Date('2026-06-21T09:00:00.000Z'),
    summary: 'ABC-123 – Olajcsere',
    description: 'Ügyfél: Teszt Elek',
    dtstamp: new Date('2026-06-20T10:00:00.000Z'),
  }

  it('ervenyies, esemeny nelkuli VCALENDAR ures listara', () => {
    const out = buildICalendar([], 'Teszt Szerviz – Időpontok')
    expect(out.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(out).toContain('VERSION:2.0')
    expect(out).toContain('END:VCALENDAR\r\n')
    expect(out).not.toContain('BEGIN:VEVENT')
  })

  it('VEVENT-et general az esemenyekhez, CRLF sorvegekkel', () => {
    const out = buildICalendar([ev], 'Teszt')
    expect(out).toContain('BEGIN:VEVENT\r\n')
    expect(out).toContain('UID:appt-1@szerviz-videocheck')
    expect(out).toContain('DTSTART:20260621T080000Z')
    expect(out).toContain('DTEND:20260621T090000Z')
    expect(out).toContain('DTSTAMP:20260620T100000Z')
    expect(out).toContain('SUMMARY:ABC-123 – Olajcsere')
    expect(out).toContain('DESCRIPTION:Ügyfél: Teszt Elek')
    expect(out).toContain('STATUS:CONFIRMED')
    expect(out).toContain('END:VEVENT\r\n')
  })

  it('ures string status eseten is STATUS:CONFIRMED', () => {
    const out = buildICalendar([{ ...ev, status: '' }], 'Teszt')
    expect(out).toContain('STATUS:CONFIRMED')
  })

  it('a description escapelendo karaktereit a kimenetben escapeli', () => {
    const out = buildICalendar([{ ...ev, description: 'A; B, C\\D' }], 'Teszt')
    expect(out).toContain('DESCRIPTION:A\\; B\\, C\\\\D')
  })

  it('pontosan 75 oktetig nem tor, 76-nal igen', () => {
    const at75 = 'X'.repeat(75)        // 75 oktet, nincs torespont
    expect(foldICalLine(at75)).toBe(at75)
    const at76 = 'X'.repeat(76)        // 76 oktet -> torik
    expect(foldICalLine(at76)).toContain('\r\n ')
  })
})
