// k6 kapacitás-/szűkkeresztmetszet-teszt — WS4.2 (Hovány-csoport profil).
// CÉL: mekkora egyidejű, MÁR BEJELENTKEZETT felhasználói terhelésnél kezd
// degradálni az 1× shared-cpu-1x/1024MB Fly gép (= a jelenlegi prod pontos
// mérete) — NEM biztonsági rate-limit boundary teszt (az a
// tests/load/rate-limit.js).
//
// FONTOS módszertani döntés: a login IP-rate-limit (10/5min, lib/rateLimit.ts)
// miatt NEM lehet minden VU-t saját külön login-nal indítani — a k6 összes VU-ja
// egyetlen forrás-IP-ről érkezik, így egy naiv "minden iterációban login"
// forgatókönyv a limitert mérné, nem a valós kapacitást. Ezért a setup()
// fázisban a limit ALATT (2 kérés) egyszer bejelentkezünk mindkét tenanttal,
// és a megkapott session-sütiket osztjuk szét az összes VU között — így a
// mérés a valós olvasási-útvonal (SSR dashboard) kapacitáshatárát méri.
//
// Futtatás KIZÁRÓLAG staging ellen:
//   k6 run -e BASE=https://szerviz-videocheck-staging.fly.dev tests/load/hovany-capacity.js
//
// A staging 2-tenant seedje (prisma/seed-loadtest.ts) fixture-fiókjait használja.

import http from 'k6/http'
import { check, sleep } from 'k6'
import { Trend } from 'k6/metrics'

const BASE = __ENV.BASE || 'http://localhost:3000'
const LOADTEST_PASSWORD = 'LoadtestHovany#2026'
const SESSION_COOKIE = 'szerviz_session'

const TENANTS = [
  { email: 'ownera@hovany-loadtest.internal', label: 'tenantA_starter' },
  { email: 'ownerb@hovany-loadtest.internal', label: 'tenantB_pro' },
]

const dashboardDuration = new Trend('dashboard_duration')

export const options = {
  scenarios: {
    capacity_ramp: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 5 },
        { duration: '30s', target: 15 },
        { duration: '30s', target: 30 },
        { duration: '30s', target: 50 },
        { duration: '20s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<2000'],
    http_req_failed: ['rate<0.05'],
  },
}

// setup() egyszer fut, a teszt indulása előtt — itt a login IP-limit alatt vagyunk (2 kérés).
export function setup() {
  const sessions = TENANTS.map(t => {
    const res = http.post(
      `${BASE}/api/auth/login`,
      JSON.stringify({ email: t.email, password: LOADTEST_PASSWORD }),
      { headers: { 'Content-Type': 'application/json' }, tags: { name: 'setup_login' } },
    )
    if (res.status !== 200) {
      throw new Error(`Setup login failed for ${t.email}: ${res.status} ${res.body}`)
    }
    const cookieJar = http.cookieJar()
    const cookies = cookieJar.cookiesForURL(BASE)
    const sessionValue = cookies[SESSION_COOKIE] && cookies[SESSION_COOKIE][0]
    if (!sessionValue) {
      throw new Error(`No ${SESSION_COOKIE} cookie returned for ${t.email}`)
    }
    return { label: t.label, sessionValue }
  })
  return { sessions }
}

export default function (data) {
  const session = data.sessions[Math.floor(Math.random() * data.sessions.length)]
  const cookies = { [SESSION_COOKIE]: session.sessionValue }

  // "Nehéz" útvonal: authenticated dashboard SSR, valós DB-lekérdezéssel.
  const dashRes = http.get(`${BASE}/dashboard`, { cookies, tags: { name: 'dashboard' } })
  dashboardDuration.add(dashRes.timings.duration)
  check(dashRes, { 'dashboard 200': r => r.status === 200 })

  // "Könnyű" útvonal referenciaként (nincs DB-hívás).
  http.get(`${BASE}/api/health`, { tags: { name: 'health' } })

  sleep(1)
}
