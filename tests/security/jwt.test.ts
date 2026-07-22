import { describe, test, expect, beforeAll } from 'vitest'

// A JWT secret a getKey()-ben futásidőben olvasódik — elég a tesztek előtt beállítani.
beforeAll(() => {
  process.env.JWT_SECRET = 'test-secret-please-change-32chars-minimum-xxxxx'
})

import { signToken, verifyToken, signAccessToken } from '../../lib/jwt'

const b64url = (s: string) => Buffer.from(s).toString('base64url')
const basePayload = { userId: 'u1', email: 'e@x.hu', role: 'OWNER', workshopId: null as string | null }

describe('JWT — token manipuláció elleni védelem', () => {
  test('JWT-01: érvényes token visszafejthető', async () => {
    const t = await signToken(basePayload)
    const p = await verifyToken(t)
    expect(p?.userId).toBe('u1')
  })

  test('JWT-02: lejárt token → null', async () => {
    const t = await signToken(basePayload, -10) // exp a múltban
    expect(await verifyToken(t)).toBeNull()
  })

  test('JWT-03: alg:none támadás → null', async () => {
    const header = b64url(JSON.stringify({ alg: 'none', typ: 'JWT' }))
    const now = Math.floor(Date.now() / 1000)
    const body = b64url(JSON.stringify({ ...basePayload, iat: now, exp: now + 3600 }))
    const token = `${header}.${body}.` // üres aláírás
    expect(await verifyToken(token)).toBeNull()
  })

  test('JWT-04: algorithm-confusion (RS256 header) → null', async () => {
    const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
    const now = Math.floor(Date.now() / 1000)
    const body = b64url(JSON.stringify({ ...basePayload, iat: now, exp: now + 3600 }))
    expect(await verifyToken(`${header}.${body}.deadbeef`)).toBeNull()
  })

  test('JWT-05: payload-tamper (aláírás-mismatch) → null', async () => {
    const valid = await signToken(basePayload)
    const [h, b, s] = valid.split('.')
    // a payload egy bájtjának megváltoztatása érvénytelen aláírást ad
    const tampered = `${h}.${b.slice(0, -2)}${b.slice(-2) === 'AA' ? 'BB' : 'AA'}.${s}`
    expect(await verifyToken(tampered)).toBeNull()
  })

  test('signAccessToken: tenantId + jti claim (workshopId null → tenantId=userId)', async () => {
    const t = await signAccessToken({ userId: 'u1', email: 'e@x.hu', role: 'OWNER', workshopId: null })
    const body = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString())
    expect(body.tenantId).toBe('u1')
    expect(typeof body.jti).toBe('string')
    expect(body.jti.length).toBeGreaterThan(10)
  })

  test('signAccessToken: tenantId = workshopId, ha kitöltött', async () => {
    const t = await signAccessToken({ userId: 'emp', email: 'e@x.hu', role: 'MECHANIC', workshopId: 'owner1' })
    const body = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString())
    expect(body.tenantId).toBe('owner1')
  })
})
