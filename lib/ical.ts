// Dependency nélküli iCalendar (RFC 5545) generátor. Tisztán szöveg → unit-tesztelhető.

export interface ICalEvent {
  uid: string
  start: Date
  end: Date
  summary: string
  description?: string
  location?: string
  status?: string        // alapértelmezett: 'CONFIRMED'
  dtstamp?: Date         // alapértelmezett: most
  created?: Date
  lastModified?: Date
}

const CRLF = '\r\n'

/** RFC 5545 TEXT escaping: backslash ELŐSZÖR, majd ; , és újsor. */
export function escapeICalText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/** Date → UTC alapú "YYYYMMDDTHHMMSSZ". */
export function formatICalUtc(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}` +
    `T${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`
  )
}

/**
 * Content-line folding: ha egy sor > 75 oktet (UTF-8), CRLF + egy szóköz
 * folytatással törjük. Karakterenként számolunk, hogy ne vágjunk ketté
 * többbájtos karaktert. A folytatás vezető szóköze 1 oktetnek számít.
 */
export function foldICalLine(line: string): string {
  const MAX = 75
  let result = ''
  let octets = 0
  for (const ch of line) {
    const chOctets = Buffer.byteLength(ch, 'utf8')
    if (octets + chOctets > MAX) {
      result += `${CRLF} `
      octets = 1 // a vezető szóköz
    }
    result += ch
    octets += chOctets
  }
  return result
}

function contentLine(name: string, value: string): string {
  return foldICalLine(`${name}:${value}`)
}

export function buildICalendar(events: ICalEvent[], calendarName: string): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//szerviz-videocheck//calendar//HU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    contentLine('X-WR-CALNAME', escapeICalText(calendarName)),
  ]

  for (const ev of events) {
    lines.push(foldICalLine('BEGIN:VEVENT'))
    lines.push(contentLine('UID', ev.uid))
    lines.push(contentLine('DTSTAMP', formatICalUtc(ev.dtstamp ?? new Date())))
    if (ev.created) lines.push(contentLine('CREATED', formatICalUtc(ev.created)))
    if (ev.lastModified) lines.push(contentLine('LAST-MODIFIED', formatICalUtc(ev.lastModified)))
    lines.push(contentLine('DTSTART', formatICalUtc(ev.start)))
    lines.push(contentLine('DTEND', formatICalUtc(ev.end)))
    lines.push(contentLine('SUMMARY', escapeICalText(ev.summary)))
    if (ev.description) lines.push(contentLine('DESCRIPTION', escapeICalText(ev.description)))
    if (ev.location) lines.push(contentLine('LOCATION', escapeICalText(ev.location)))
    lines.push(contentLine('STATUS', ev.status || 'CONFIRMED'))
    lines.push(foldICalLine('END:VEVENT'))
  }

  lines.push('END:VCALENDAR')
  return lines.join(CRLF) + CRLF
}
