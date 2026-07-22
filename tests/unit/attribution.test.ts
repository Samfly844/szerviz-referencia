import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({ findUnique: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ default: { user: { findUnique: mocks.findUnique } } }))

import { creatorStamp } from '../../lib/attribution'

beforeEach(() => { vi.clearAllMocks() })

describe('creatorStamp', () => {
  test('a user nevét adja vissza, ha van', async () => {
    mocks.findUnique.mockResolvedValue({ name: 'Kovács János', email: 'k@x.hu' })
    const s = await creatorStamp('u1', 'fallback@x.hu')
    expect(s).toEqual({ createdById: 'u1', createdByName: 'Kovács János' })
  })
  test('email-re esik vissza, ha nincs név', async () => {
    mocks.findUnique.mockResolvedValue({ name: null, email: 'k@x.hu' })
    const s = await creatorStamp('u1')
    expect(s.createdByName).toBe('k@x.hu')
  })
  test('fallback, ha a user nem található', async () => {
    mocks.findUnique.mockResolvedValue(null)
    const s = await creatorStamp('u1', 'fb@x.hu')
    expect(s.createdByName).toBe('fb@x.hu')
  })
  test('„Ismeretlen", ha semmi nincs', async () => {
    mocks.findUnique.mockResolvedValue(null)
    const s = await creatorStamp('u1')
    expect(s.createdByName).toBe('Ismeretlen')
  })
})
