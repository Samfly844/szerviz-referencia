import { NextRequest, NextResponse } from 'next/server'
import { randomBytes, createHash } from 'crypto'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { requireAdminApi } from '@/lib/requireAdmin'
import { eraseUser } from '@/lib/gdpr'
import { audit } from '@/lib/audit'
import { getClientIp, rateLimit } from '@/lib/rateLimit'
import { logger } from '@/lib/observability/logger'
import { sendPasswordResetEmail } from '@/lib/email'

const PatchSchema = z.object({
  action: z.enum(['deactivate', 'reactivate', 'reset-password', 'verify-email', 'grant-partner-admin', 'revoke-partner-admin', 'reset-mfa']),
  reason: z.string().max(500).optional(),
})

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  if (!id || typeof id !== 'string' || id.length > 64) {
    return NextResponse.json({ error: 'Érvénytelen azonosító' }, { status: 400 })
  }

  let parsed
  try {
    parsed = PatchSchema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  if (!parsed?.success) {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true, role: true, deactivatedAt: true, emailVerifiedAt: true },
  })
  if (!target) {
    return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })
  }

  // Saját magát nem deaktiválhatja
  if (target.id === guard.userId) {
    return NextResponse.json({ error: 'Saját fiók nem deaktiválható.' }, { status: 400 })
  }
  // SUPERADMIN-t másik SUPERADMIN nem zárhat ki (felülbírálható env edit + DB update + manuális)
  if (target.role === 'SUPERADMIN') {
    return NextResponse.json(
      { error: 'SUPERADMIN fiókot ezen a felületen nem lehet módosítani.' },
      { status: 403 },
    )
  }

  const ip = getClientIp(req)
  const userAgent = req.headers.get('user-agent')

  if (parsed.data.action === 'verify-email') {
    if (target.emailVerifiedAt) {
      return NextResponse.json({ ok: true, alreadyVerified: true })
    }
    await prisma.user.update({
      where: { id },
      data: {
        emailVerifiedAt: new Date(),
        emailVerifyToken: null,
        emailVerifyTokenExpiry: null,
      },
    })
    logger.info('admin.user.email_verified_manually', { adminId: guard.userId, targetId: id })
    await audit({
      userId: guard.userId,
      actorEmail: guard.email,
      action: 'USER_EMAIL_VERIFY_MANUAL',
      entity: 'User',
      entityId: id,
      details: { targetEmail: target.email, reason: parsed.data.reason ?? null },
      ip,
      userAgent,
    })
    return NextResponse.json({ ok: true })
  }

  if (parsed.data.action === 'reset-password') {
    // Admin-kezdeményezett jelszó-reset: ugyanazt a token-flow-t használjuk mint a /forgot-password
    // - 1 órás lejáratú egyszer használatos token
    // - email a felhasználónak
    // - a linket vissza is adjuk az adminnak, hogy ha az email nem érkezik meg, kézzel továbbíthassa
    // - deaktivált fiókra is engedünk reset-et, mert lehet hogy az admin a reaktiválás után szeretne friss jelszót

    // Per-admin rate limit a tömeges reset megakadályozására (email spam védelem)
    const adminLimit = rateLimit(`admin:reset:${guard.userId}`, 20, 60 * 60_000)
    if (!adminLimit.ok) {
      return NextResponse.json(
        { error: 'Túl sok jelszó-reset kérelem. Próbálja újra később.' },
        { status: 429, headers: { 'Retry-After': String(adminLimit.retryAfterSec) } },
      )
    }

    const token = randomBytes(32).toString('hex')
    const tokenHash = createHash('sha256').update(token).digest('hex')
    const expiry = new Date(Date.now() + 60 * 60 * 1000) // 1 óra

    // A DB-be csak a hashet tároljuk — a /api/auth/reset-password is hashre keres.
    await prisma.user.update({
      where: { id },
      data: { passwordResetToken: tokenHash, passwordResetTokenExpiry: expiry },
    })

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    const resetUrl = `${appUrl}/reset-password?token=${token}`

    let emailSent = true
    await sendPasswordResetEmail(target.email, target.name, resetUrl).catch((err) => {
      emailSent = false
      logger.warn('admin.user.reset_password_email_failed', {
        adminId: guard.userId,
        targetId: id,
        error: String(err),
      })
    })

    logger.info('admin.user.reset_password', { adminId: guard.userId, targetId: id, emailSent })
    await audit({
      userId: guard.userId,
      actorEmail: guard.email,
      action: 'USER_PASSWORD_RESET',
      entity: 'User',
      entityId: id,
      details: { targetEmail: target.email, emailSent, expiresAt: expiry.toISOString() },
      ip,
      userAgent,
    })

    return NextResponse.json({
      ok: true,
      emailSent,
      resetUrl,
      expiresAt: expiry.toISOString(),
    })
  }

  if (parsed.data.action === 'reset-mfa') {
    // Felhasználó kizárta magát (elveszett telefon + nincs tartalék kód) → SUPERADMIN-reset.
    // Minden MFA-állapot törlése; a fiók a következő belépéskor MFA nélkül lép be (újra beállíthatja).
    const adminLimit = rateLimit(`admin:reset-mfa:${guard.userId}`, 20, 60 * 60_000)
    if (!adminLimit.ok) {
      void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: guard.email, entityId: id, ip, userAgent, details: { endpoint: '/api/admin/users/[id]', scope: 'reset-mfa', adminId: guard.userId } })
      return NextResponse.json(
        { error: 'Túl sok MFA-visszaállítás. Próbálja újra később.' },
        { status: 429, headers: { 'Retry-After': String(adminLimit.retryAfterSec) } },
      )
    }
    await prisma.user.update({
      where: { id },
      data: {
        totpSecret: null,
        totpEnabledAt: null,
        mfaSmsEnabledAt: null,
        mfaPhone: null,
        mfaPhoneVerifiedAt: null,
        mfaOtpHash: null,
        mfaOtpExpiry: null,
        mfaOtpAttempts: 0,
        mfaOtpLastSentAt: null,
        mfaBackupCodes: [],
        mfaBackupCodesGeneratedAt: null,
      },
    })
    logger.info('admin.user.reset_mfa', { adminId: guard.userId, targetId: id })
    await audit({
      userId: guard.userId,
      actorEmail: guard.email,
      action: 'MFA_DISABLED',
      entity: 'User',
      entityId: id,
      details: { targetEmail: target.email, by: 'admin_reset', reason: parsed.data.reason ?? null },
      ip,
      userAgent,
    })
    return NextResponse.json({ ok: true })
  }

  if (parsed.data.action === 'grant-partner-admin' || parsed.data.action === 'revoke-partner-admin') {
    // Per-admin rate limit — kompromittált admin session ne tudjon tömegesen jogosultságot osztani/visszavonni
    const permLimit = rateLimit(`admin:partner-admin:${guard.userId}`, 30, 60 * 60_000)
    if (!permLimit.ok) {
      void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: guard.email, entityId: id, ip, userAgent, details: { endpoint: '/api/admin/users/[id]', scope: 'partner-admin-grant', adminId: guard.userId } })
      return NextResponse.json(
        { error: 'Túl sok jogosultság-művelet. Próbálja újra később.' },
        { status: 429, headers: { 'Retry-After': String(permLimit.retryAfterSec) } },
      )
    }
  }

  if (parsed.data.action === 'grant-partner-admin') {
    await prisma.user.update({
      where: { id },
      data: {
        partnerAdminGrantedAt: new Date(),
        partnerAdminGrantedBy: guard.email,
        partnerAdminNote: parsed.data.reason?.slice(0, 500) ?? null,
      },
    })
    logger.info('admin.user.grant_partner_admin', { adminId: guard.userId, targetId: id })
    await audit({
      userId: guard.userId,
      actorEmail: guard.email,
      action: 'PERMISSION_CHANGE',
      entity: 'User',
      entityId: id,
      details: { targetEmail: target.email, grant: 'partner_admin', note: parsed.data.reason ?? null },
      ip,
      userAgent,
    })
    return NextResponse.json({ ok: true })
  }

  if (parsed.data.action === 'revoke-partner-admin') {
    // A jog visszavonásakor a szervezet is felbomlik: a csatolt telephelyek
    // leválasztása + a függő/elfogadott meghívók törlése. Így egy későbbi
    // újra-engedélyezés nem hozza vissza automatikusan a régi telephelyeket.
    const [, unlinked] = await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: {
          partnerAdminGrantedAt: null,
          partnerAdminGrantedBy: null,
          partnerAdminNote: null,
        },
      }),
      prisma.user.updateMany({
        where: { parentOrgId: id },
        data: { parentOrgId: null },
      }),
      prisma.orgLinkInvite.deleteMany({ where: { orgHeadId: id } }),
    ])
    logger.info('admin.user.revoke_partner_admin', { adminId: guard.userId, targetId: id, unlinkedLocations: unlinked.count })
    await audit({
      userId: guard.userId,
      actorEmail: guard.email,
      action: 'PERMISSION_CHANGE',
      entity: 'User',
      entityId: id,
      details: { targetEmail: target.email, revoke: 'partner_admin', unlinkedLocations: unlinked.count, note: parsed.data.reason ?? null },
      ip,
      userAgent,
    })
    return NextResponse.json({ ok: true, unlinkedLocations: unlinked.count })
  }

  if (parsed.data.action === 'deactivate') {
    if (target.deactivatedAt) {
      return NextResponse.json({ ok: true, alreadyDeactivated: true })
    }
    await prisma.user.update({
      where: { id },
      data: {
        deactivatedAt: new Date(),
        deactivatedBy: guard.email,
        deactivatedReason: parsed.data.reason?.slice(0, 500) ?? null,
      },
    })
    // Mobil API-tokenek visszavonása, hogy a deaktivált fiók azonnal elveszítse a hozzáférést
    await prisma.apiToken.deleteMany({ where: { userId: id } })
    logger.info('admin.user.deactivate', { adminId: guard.userId, targetId: id })
    await audit({
      userId: guard.userId,
      actorEmail: guard.email,
      action: 'USER_DEACTIVATE',
      entity: 'User',
      entityId: id,
      details: { targetEmail: target.email, reason: parsed.data.reason ?? null },
      ip,
      userAgent,
    })
    return NextResponse.json({ ok: true })
  }

  // reactivate
  if (!target.deactivatedAt) {
    return NextResponse.json({ ok: true, alreadyActive: true })
  }
  await prisma.user.update({
    where: { id },
    data: {
      deactivatedAt: null,
      deactivatedBy: null,
      deactivatedReason: null,
    },
  })
  logger.info('admin.user.reactivate', { adminId: guard.userId, targetId: id })
  await audit({
    userId: guard.userId,
    actorEmail: guard.email,
    action: 'USER_REACTIVATE',
    entity: 'User',
    entityId: id,
    details: { targetEmail: target.email },
    ip,
    userAgent,
  })
  return NextResponse.json({ ok: true })
}

// SUPERADMIN: fiók végleges törlése (GDPR erasure-pipeline) — a felhasználó már
// nem tudja saját maga kezdeményezni, csak az admin felületről.
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  if (!id || typeof id !== 'string' || id.length > 64) {
    return NextResponse.json({ error: 'Érvénytelen azonosító' }, { status: 400 })
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true },
  })
  if (!target) {
    return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })
  }
  // Saját magát nem törölheti
  if (target.id === guard.userId) {
    return NextResponse.json({ error: 'Saját fiók nem törölhető.' }, { status: 400 })
  }
  // SUPERADMIN-t ezen a felületen nem lehet törölni
  if (target.role === 'SUPERADMIN') {
    return NextResponse.json({ error: 'SUPERADMIN fiók ezen a felületen nem törölhető.' }, { status: 403 })
  }

  const ip = getClientIp(req)
  // Per-admin rate limit a tömeges törlés ellen
  const delLimit = rateLimit(`admin:delete-user:${guard.userId}`, 20, 60 * 60_000)
  if (!delLimit.ok) {
    return NextResponse.json(
      { error: 'Túl sok törlési művelet. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(delLimit.retryAfterSec) } },
    )
  }

  // Az erasure-pipeline maga ír auditot (USER_DEACTIVATE / GDPR_ERASURE_REQUEST).
  await eraseUser(id, {
    deactivatedBy: guard.email,
    actorEmail: guard.email,
    reason: 'admin_gdpr_erasure',
    ip,
    userAgent: req.headers.get('user-agent'),
  })

  logger.info('admin.user.gdpr_erase', { adminId: guard.userId, targetId: id })
  return NextResponse.json({ ok: true })
}
