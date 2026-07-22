import prisma from './prisma'
import { getSubscription, isFeatureEnabled } from './plan'

/**
 * Kuldhet-e a szerviz (userId = a TULAJDONOS id-ja) ugyfel fele automata SMS-t?
 * Ket feltetel: (1) a csomag tartalmazza az sms_communication feature-t (Pro+),
 * (2) a szerviz bekapcsolta a beallitasokban. Az MFA SMS NEM ezen az uton megy
 * (lib/mfaOtp.ts kozvetlenul hivja a sendSms-t) -> erintetlen marad.
 */
export async function canSendWorkshopSms(userId: string): Promise<boolean> {
  const [sub, user] = await Promise.all([
    getSubscription(userId),
    prisma.user.findUnique({
      where: { id: userId },
      select: { smsNotificationsEnabled: true },
    }),
  ])
  return isFeatureEnabled(sub, 'sms_communication') && !!user?.smsNotificationsEnabled
}
