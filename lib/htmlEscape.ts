// Egyszerű HTML escape a user-controlled stringeknek (név, megjegyzés, rendszám stb.)
// amelyek email-template-be vagy más HTML kontextusba kerülnek.
//
// Korábban a `lib/email.ts` változó-interpolációi (welcome, verify, reset, appointment,
// felvetel, reminder, limit-warning, kpi-report) NEM voltak escape-elve — egy regisztrált
// user a `name`-be HTML-tagot tehetett, amely az emailben végrehajtódott (brand spoof,
// link injection, képinjekció).

const REPLACEMENTS: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export function escapeHtml(input: unknown): string {
  if (input === null || input === undefined) return ''
  return String(input).replace(/[&<>"']/g, (c) => REPLACEMENTS[c] ?? c)
}

// Attribútum-kontextusra (`href="..."`, `src="..."`) — strikt URL ellenőrzéssel.
// Csak http(s) és relatív URL-eket enged át; minden mást a `#` sentinel-re cserél.
export function safeUrl(input: unknown): string {
  const raw = input === null || input === undefined ? '' : String(input).trim()
  if (!raw) return '#'
  if (raw.startsWith('/')) return escapeHtml(raw)
  try {
    const u = new URL(raw)
    if (u.protocol !== 'http:' && u.protocol !== 'https:' && u.protocol !== 'mailto:' && u.protocol !== 'tel:') {
      return '#'
    }
    return escapeHtml(raw)
  } catch {
    return '#'
  }
}
