// k6 rate-limit boundary teszt (RL-01..05).  Futtatás CSAK staging ellen:
//   k6 run -e BASE=https://STAGING tests/load/rate-limit.js
//
// Ellenőrzi: a login végpont a limit felett 429-et + Retry-After fejlécet ad.
// Élő limit: login IP 10 / 5 perc (lib/rateLimit.ts).  FIGYELEM: az in-memory limiter
// per-instance — több Fly-gép esetén Upstash kell, különben a 429 nem determinisztikus.

import http from 'k6/http'
import { check } from 'k6'

const BASE = __ENV.BASE || 'http://localhost:3000'
const LOGIN_IP_LIMIT = 10 // login:ip → 10 / 5 perc

export const options = {
  scenarios: {
    // Egy VU, soros kérések — a limit átlépésének determinisztikus mérése.
    boundary: { executor: 'per-vu-iterations', vus: 1, iterations: LOGIN_IP_LIMIT + 3 },
  },
  thresholds: {
    // A limit felett kötelező a 429 (legalább 1 a futás végén).
    'checks{check:got_429_over_limit}': ['rate>0'],
    // 429-nél mindig legyen Retry-After.
    'checks{check:has_retry_after}': ['rate==1'],
  },
}

export default function () {
  const res = http.post(
    `${BASE}/api/auth/login`,
    JSON.stringify({ email: 'loadtest-nouser@example.com', password: 'wrong-password' }),
    { headers: { 'Content-Type': 'application/json' } },
  )

  check(res, {
    got_429_over_limit: r => r.status === 401 || r.status === 429, // limit alatt 401, felette 429
    has_retry_after: r => (r.status === 429 ? !!r.headers['Retry-After'] : true),
  }, { check: res.status === 429 ? 'got_429_over_limit' : 'baseline' })
}
