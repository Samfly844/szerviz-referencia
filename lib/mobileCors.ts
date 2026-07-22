// Mobil API CORS — szűkített origin-allowlist (audit M5).
//
// Korábban minden mobil végpont `Access-Control-Allow-Origin: *`-ot adott.
// A natív Capacitor app ismert originjei + az app saját domainje engedélyezett,
// minden más originre a biztonságos default (`https://localhost`) megy vissza.
// Az auth header-alapú (x-api-key), így ez nem CSRF-védelem, de szűkíti a felületet.

import { NextResponse } from 'next/server'

// Capacitor / Ionic natív webview originek (iOS: capacitor://, Android: http(s)://localhost)
const NATIVE_ORIGINS = new Set([
  'capacitor://localhost',
  'ionic://localhost',
  'http://localhost',
  'https://localhost',
])

function resolveAllowedOrigin(origin: string | null): string {
  if (origin) {
    if (NATIVE_ORIGINS.has(origin)) return origin
    const appUrl = process.env.NEXT_PUBLIC_APP_URL
    if (appUrl && origin === appUrl) return origin
  }
  // Ismeretlen origin → biztonságos default (natív kéréseknél az Origin gyakran hiányzik is)
  return 'https://localhost'
}

/**
 * Egységes mobil CORS-fejlécek. Minden mobil route ezt használja a saját `mobilCors(res)`
 * helyett. Az `origin`-t a hívó a `req.headers.get('origin')`-ból adja át.
 */
export function mobileCors(
  res: NextResponse,
  origin: string | null,
  methods = 'GET, POST, PUT, OPTIONS',
): NextResponse {
  res.headers.set('Access-Control-Allow-Origin', resolveAllowedOrigin(origin))
  res.headers.set('Vary', 'Origin')
  res.headers.set('Access-Control-Allow-Methods', methods)
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, X-API-Key, X-Device-Id')
  return res
}
