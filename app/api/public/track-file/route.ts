import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { verifyFelvetelToken } from '@/lib/publicToken'

// Csak az R2 public host(ok) engedélyezettek — open redirect / SSRF védelem.
function isAllowedFileUrl(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
    const r2Public = process.env.R2_PUBLIC_URL
    if (r2Public) {
      const allowedHost = new URL(r2Public).host
      if (u.host === allowedHost) return true
    }
    // Saját app belső URL is OK (NEXT_PUBLIC_APP_URL host-on)
    const appUrl = process.env.NEXT_PUBLIC_APP_URL
    if (appUrl) {
      const appHost = new URL(appUrl).host
      if (u.host === appHost) return true
    }
    return false
  } catch {
    return false
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const token = searchParams.get('token')
  const url = searchParams.get('url')

  if (!id || !token || !url) {
    return NextResponse.json({ error: 'Hiányzó paraméterek' }, { status: 400 })
  }

  const appBase = process.env.NEXT_PUBLIC_APP_URL || `${req.nextUrl.protocol}//${req.nextUrl.host}`
  const absoluteUrl = url.startsWith('http') ? url : `${appBase}${url}`

  // Open-redirect / SSRF védelem: csak whitelistelt host engedélyezett
  if (!isAllowedFileUrl(absoluteUrl)) {
    return NextResponse.json({ error: 'Nem engedélyezett URL' }, { status: 400 })
  }

  const f = await prisma.felvetel.findUnique({
    where: { id },
    select: { userId: true, megtekintetteDatum: true },
  })

  if (f && verifyFelvetelToken(token, f.userId, id) && !f.megtekintetteDatum) {
    await prisma.felvetel.update({
      where: { id },
      data: { megtekintetteDatum: new Date() },
    })
  }

  const viewerUrl = `${appBase}/kep?id=${id}&token=${token}&url=${encodeURIComponent(absoluteUrl)}`
  return NextResponse.redirect(viewerUrl)
}
