import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { verifyPasswordSafe } from '@/lib/password'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { issueApiToken } from '@/lib/apiTokens'
import { verifyTotpCode } from '@/lib/totp'
import { decryptSecret, encryptSecret, needsRotation } from '@/lib/secretBox'
import { mobileCors } from '@/lib/mobileCors'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

function cors(res: NextResponse, req: NextRequest): NextResponse {
  return mobileCors(res, req.headers.get('origin'), 'POST, OPTIONS')
}

export async function OPTIONS(req: NextRequest) {
  return cors(new NextResponse(null, { status: 204 }), req)
}

export async function POST(req: NextRequest) {
  try {
    // Rate limit — ugyanazok a kulcsok, mint a web login-nál (/api/auth/login),
    // hogy a brute-force ne legyen szétoszthato a web és a mobil végpont között.
    const ip = getClientIp(req)
    const ipLimit = rateLimit(`login:ip:${ip}`, 10, 5 * 60_000)
    if (!ipLimit.ok) {
      void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, details: { endpoint: '/api/mobile/auth/login', scope: 'ip' } })
      return cors(NextResponse.json(
        { hiba: 'Túl sok bejelentkezési kísérlet. Próbálja újra később.' },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } }
      ), req)
    }

    const { email, password, totpCode } = await req.json()

    if (!email || !password) {
      return cors(NextResponse.json({ hiba: 'Email és jelszó kötelező!' }, { status: 400 }), req)
    }

    const normEmail = String(email).toLowerCase()
    const emailLimit = rateLimit(`login:email:${normEmail}`, 8, 15 * 60_000)
    if (!emailLimit.ok) {
      void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: normEmail, ip, details: { endpoint: '/api/mobile/auth/login', scope: 'email' } })
      return cors(NextResponse.json(
        { hiba: 'Túl sok sikertelen kísérlet. Próbálja újra később.' },
        { status: 429, headers: { 'Retry-After': String(emailLimit.retryAfterSec) } }
      ), req)
    }

    const user = await prisma.user.findUnique({ where: { email: normEmail } })

    // Konstans-idejű ellenőrzés (DUMMY_HASH nem létező usernél) — user-enumeráció ellen.
    if (!verifyPasswordSafe(String(password), user?.passwordHash) || !user) {
      return cors(NextResponse.json({ hiba: 'Hibás email cím vagy jelszó.' }, { status: 401 }), req)
    }

    // Deaktivált fiók nem kaphat tokent (a checkUserAccess is tiltaná, de itt korán elvágjuk).
    if (user.deactivatedAt) {
      return cors(NextResponse.json({ hiba: 'A fiók nem elérhető.' }, { status: 403 }), req)
    }

    // SMS-only fiók (TOTP nélkül) mobilon nem támogatott → tiszta üzenettel blokk.
    // FONTOS: nincs MFA-bypass — nem engedjük be token nélkül/MFA megkerülésével.
    if (user.mfaSmsEnabledAt && !user.totpEnabledAt) {
      return cors(NextResponse.json({
        hiba: 'A mobil belépéshez authenticator (TOTP) alapú hitelesítés szükséges. Állítsd be a weboldalon, vagy várd meg a mobil SMS-támogatást.',
      }, { status: 403 }), req)
    }

    // MFA (TOTP) — a mobilon is kötelező, különben a webes MFA itt megkerülhető lenne.
    if (user.totpEnabledAt) {
      if (!totpCode) {
        return cors(NextResponse.json({ mfaRequired: true }, { status: 200 }), req)
      }
      const secret = decryptSecret(user.totpSecret)
      if (!secret || !verifyTotpCode(secret, String(totpCode))) {
        return cors(NextResponse.json({ hiba: 'Érvénytelen hitelesítő kód.' }, { status: 401 }), req)
      }
      // Lazy kulcs-rotáció (mint a webes verifyMfaCode-ban): legacy kulcsú secret átírása.
      if (needsRotation(user.totpSecret)) {
        await prisma.user.update({ where: { id: user.id }, data: { totpSecret: encryptSecret(secret) } })
          .catch(() => { /* best-effort */ })
      }
    }

    // Per-eszköz, hash-elt, lejáró token (H1/H2). A nyers tokent csak most adjuk vissza.
    const deviceId = req.headers.get('x-device-id')
    const rawToken = await issueApiToken(user.id, deviceId, 'mobilapp')

    return cors(NextResponse.json({
      token: rawToken,
      userId: user.id,
      email: user.email,
      nev: user.name ?? '',
    }), req)
  } catch {
    return cors(NextResponse.json({ hiba: 'Szerver hiba' }, { status: 500 }), req)
  }
}
