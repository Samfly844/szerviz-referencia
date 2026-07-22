import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getAdminEmailWhitelist } from '@/lib/adminAuth'
import { sendSupportEscalationEmail } from '@/lib/email'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { answerSupportQuestion } from '@/packages/ai-core/agents/supportAgent'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

// Eszkalációs címzett: dedikált SUPPORT_EMAIL, vagy az első admin email.
function getEscalationRecipient(): string | null {
  const support = process.env.SUPPORT_EMAIL?.trim()
  if (support) return support
  const [first] = getAdminEmailWhitelist()
  return first ?? null
}

// Support AI-chat végpont. Bejelentkezett felhasználónak válaszol a GYIK-ek alapján.
export async function POST(req: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  // Rate limit: AI-hívás drága — felhasználónként max 15 kérdés / 5 perc.
  const rl = rateLimit(`support:${session.userId}`, 15, 5 * 60_000)
  if (!rl.ok) {
    void audit({
      userId: session.userId, actorEmail: session.email, action: 'RATE_LIMIT_BREACH', entity: 'User',
      details: { endpoint: '/api/automation/support', scope: 'ai-cost' },
      ip: getClientIp(req as unknown as { headers: Headers }), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Túl sok kérdés rövid idő alatt. Kérlek, várj egy kicsit.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    )
  }

  const body = await req.json().catch(() => ({}))
  const message = typeof body.message === 'string' ? body.message : ''
  if (!message.trim()) return NextResponse.json({ error: 'Üres kérdés' }, { status: 400 })
  if (message.length > 1000) return NextResponse.json({ error: 'Túl hosszú kérdés (max 1000 karakter)' }, { status: 400 })

  const faqs = await prisma.faq.findMany({
    orderBy: { sorrend: 'asc' },
    select: { kerdes: true, valasz: true },
  })

  try {
    const answer = await answerSupportQuestion(message, faqs)

    // Eszkaláció: ha az AI nem tudott válaszolni, a kérdés emberi ügyintézőhöz kerül.
    // Hibatűrő: az email-küldés bukása nem blokkolja a felhasználói választ.
    if (answer.escalate) {
      const to = getEscalationRecipient()
      if (to) {
        const user = await prisma.user.findUnique({
          where: { id: session.userId },
          select: { name: true, company: true },
        }).catch(() => null)
        await sendSupportEscalationEmail({
          to,
          userEmail: session.email,
          userName: user?.name,
          workshopName: user?.company,
          question: message,
        }).catch((e) => console.error('[support escalation email]', e))
      }
    }

    return NextResponse.json(answer)
  } catch (err) {
    console.error('[support agent]', err)
    return NextResponse.json({
      reply: 'Technikai hiba miatt most nem tudok válaszolni. Kérlek, próbáld újra később.',
      escalate: true,
    })
  }
}
