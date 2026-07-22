import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  isFeatureEnabled: vi.fn(),
  userFindUnique: vi.fn(),
}))

vi.mock('@/lib/plan', () => ({
  getSubscription: mocks.getSubscription,
  isFeatureEnabled: mocks.isFeatureEnabled,
}))
vi.mock('@/lib/prisma', () => ({
  default: { user: { findUnique: mocks.userFindUnique } },
}))

import { canSendWorkshopSms } from '../../lib/smsGate'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSubscription.mockResolvedValue({ isActive: true, plan: 'PROFESSIONAL' })
})

describe('canSendWorkshopSms', () => {
  test('Pro + kapcsolo ON -> true, a sms_communication feature-t nezi', async () => {
    mocks.isFeatureEnabled.mockReturnValue(true)
    mocks.userFindUnique.mockResolvedValue({ smsNotificationsEnabled: true })
    expect(await canSendWorkshopSms('u1')).toBe(true)
    expect(mocks.isFeatureEnabled).toHaveBeenCalledWith(
      expect.anything(), 'sms_communication',
    )
  })

  test('Pro + kapcsolo OFF -> false', async () => {
    mocks.isFeatureEnabled.mockReturnValue(true)
    mocks.userFindUnique.mockResolvedValue({ smsNotificationsEnabled: false })
    expect(await canSendWorkshopSms('u1')).toBe(false)
  })

  test('nem-Pro (feature tiltott) + kapcsolo ON -> false', async () => {
    mocks.isFeatureEnabled.mockReturnValue(false)
    mocks.userFindUnique.mockResolvedValue({ smsNotificationsEnabled: true })
    expect(await canSendWorkshopSms('u1')).toBe(false)
  })

  test('nincs user sor -> false', async () => {
    mocks.isFeatureEnabled.mockReturnValue(true)
    mocks.userFindUnique.mockResolvedValue(null)
    expect(await canSendWorkshopSms('u1')).toBe(false)
  })
})
