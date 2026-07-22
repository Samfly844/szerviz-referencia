const enc = new TextEncoder()

function b64url(buf: ArrayBuffer): string {
  let binary = ''
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function strToB64url(str: string): string {
  return b64url(enc.encode(str).buffer as ArrayBuffer)
}

function fromB64url(str: string): string {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/')
  const pad = (4 - (padded.length % 4)) % 4
  return atob(padded + '='.repeat(pad))
}

async function getKey(): Promise<CryptoKey> {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET környezeti változó nincs beállítva')
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

export interface JWTPayload {
  userId: string
  email: string
  // OWNER | MECHANIC | RECEPTIONIST
  role: string
  // MECHANIC/RECEPTIONIST esetén a tulajdonos User id-ja, OWNER esetén null
  workshopId: string | null
  // Tenant scope (= workshopId ?? userId). Opcionális: a régi tokenekben még nincs.
  tenantId?: string
  // Access token egyedi azonosítója (audit / jövőbeli denylist). Opcionális (régi tokenek).
  jti?: string
  iat: number
  exp: number
  // Csak impersonate session-eken: az admin id-ja, aki belépett mint a user.
  // Ha kitöltött, a session impersonate-állapotban van — banner és audit kötelező.
  impersonatedBy?: string
  impersonatedByEmail?: string
}

// Rövid életű access token (1. réteg). 24 óra — a middleware refresh-redirectje
// max. naponta egyszer fut, így alacsony a lockout-kockázat, de az ülés már nem 7 napos.
export const ACCESS_TTL_SEC = 24 * 3600

export async function signAccessToken(
  p: {
    userId: string
    email: string
    role: string
    workshopId: string | null
    impersonatedBy?: string
    impersonatedByEmail?: string
  },
  expiresIn = ACCESS_TTL_SEC,
): Promise<string> {
  return signToken(
    { ...p, tenantId: p.workshopId ?? p.userId, jti: crypto.randomUUID() },
    expiresIn,
  )
}

export async function signToken(
  payload: Omit<JWTPayload, 'iat' | 'exp'>,
  expiresIn = 7 * 24 * 3600
): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const header = strToB64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = strToB64url(JSON.stringify({ ...payload, iat: now, exp: now + expiresIn }))
  const msg = `${header}.${body}`
  const key = await getKey()
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg))
  return `${msg}.${b64url(sig)}`
}

export type JwtFailureReason = 'algorithm_tamper' | 'expired' | 'invalid' | 'malformed'

/**
 * Token meghibásodás okát adja vissza ellenőrzés NÉLKÜL.
 * Csak a header/payload base64 decode-ra támaszkodik — aláírást nem ellenőriz.
 * Célja: audit logging döntéshozatal getSession()-ben.
 * Visszaad null-t ha a token szintaktikailag érvényes és nem járt le.
 */
export function classifyTokenFailure(token: string): JwtFailureReason | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return 'malformed'
    const [header, body] = parts
    let hdr: { alg?: string }
    try { hdr = JSON.parse(fromB64url(header)) } catch { return 'malformed' }
    if (hdr.alg !== 'HS256') return 'algorithm_tamper'
    let payload: { exp?: number }
    try { payload = JSON.parse(fromB64url(body)) } catch { return 'malformed' }
    if (typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000)) return 'expired'
    return 'invalid'
  } catch {
    return 'malformed'
  }
}

export async function verifyToken(token: string): Promise<JWTPayload | null> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [header, body, sig] = parts

    // Algoritmus-pinning: csak HS256 elfogadott. Defense-in-depth — a verify() amúgy is
    // HMAC-ot futtat, de ha a header `none`/`RS256` algot deklarál, azonnal elutasítjuk.
    let hdr: { alg?: string; typ?: string }
    try {
      hdr = JSON.parse(fromB64url(header))
    } catch {
      return null
    }
    if (hdr.alg !== 'HS256') return null
    if (hdr.typ && hdr.typ !== 'JWT') return null

    const msg = `${header}.${body}`
    const key = await getKey()
    const sigDecoded = fromB64url(sig)
    const sigBytes = new Uint8Array(sigDecoded.length)
    for (let i = 0; i < sigDecoded.length; i++) sigBytes[i] = sigDecoded.charCodeAt(i)
    const valid = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(msg))
    if (!valid) return null
    const payload = JSON.parse(fromB64url(body)) as JWTPayload
    if (payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}
