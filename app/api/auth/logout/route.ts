import { NextRequest, NextResponse } from 'next/server'
import { revokeRefreshToken } from '@/lib/refreshTokens'
import { SESSION_COOKIE, REFRESH_COOKIE } from '@/lib/session'

async function doLogout(req: NextRequest) {
  // A refresh tokent visszavonjuk a DB-ben (ne lehessen vele újra access-t kérni).
  const raw = req.cookies.get(REFRESH_COOKIE)?.value
  if (raw) await revokeRefreshToken(raw)

  const response = NextResponse.redirect(
    new URL('/', process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000')
  )
  response.cookies.delete(SESSION_COOKIE)
  response.cookies.delete(REFRESH_COOKIE)
  return response
}

export async function POST(req: NextRequest) {
  return doLogout(req)
}

// Also support GET for simple link-based logout
export async function GET(req: NextRequest) {
  return doLogout(req)
}
