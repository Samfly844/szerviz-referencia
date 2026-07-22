import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'

export interface LogoCrop {
  x: number  // % from left
  y: number  // % from top
  w: number  // % width
  h: number  // % height
}

export interface WorkshopConfig {
  cim: string
  adoszam: string
  szamlaszam: string
  web: string
  defaultChecklistId: string | null
  labljegyzet: string
  printFields: {
    evjarat: boolean
    km_ora: boolean
    alvaz: boolean
    uzemanyag: boolean
    szin: boolean
  }
  logoUrl?: string       // közvetlen logó kép URL (manuális feltöltés)
  logoScanUrl?: string   // szkennelt lap R2 URL (CSS-alapú vágáshoz)
  logoCrop?: LogoCrop    // logó régió a szkennelt képen, %-ban
}

const DEFAULT_CONFIG: WorkshopConfig = {
  cim: '',
  adoszam: '',
  szamlaszam: '',
  web: '',
  defaultChecklistId: null,
  labljegyzet: '',
  printFields: {
    evjarat: true,
    km_ora: true,
    alvaz: true,
    uzemanyag: false,
    szin: false,
  },
}

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const user = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { workshopConfig: true },
  })

  let config = DEFAULT_CONFIG
  if (user?.workshopConfig) {
    try { config = { ...DEFAULT_CONFIG, ...JSON.parse(user.workshopConfig) } } catch { /* */ }
  }

  return NextResponse.json(config)
}

export async function PUT(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  if (session.role !== 'OWNER') return NextResponse.json({ error: 'Csak a tulajdonos módosíthatja' }, { status: 403 })

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Érvénytelen adat' }, { status: 400 })

  // logoUrl és logoScanUrl: csak az R2 public domain-ről fogadunk el URL-t
  const r2PublicHost = (process.env.R2_PUBLIC_URL ?? '').replace(/\/$/, '')
  function safeLogoUrl(val: unknown): string | undefined {
    if (!val || typeof val !== 'string') return undefined
    if (!r2PublicHost) return val  // ha nincs R2 beállítva, engedélyezzük
    try {
      const u = new URL(val)
      const r2Host = new URL(r2PublicHost).host
      return u.host === r2Host ? val : undefined
    } catch { return undefined }
  }

  const config: WorkshopConfig = {
    cim: String(body.cim ?? '').slice(0, 300),
    adoszam: String(body.adoszam ?? '').slice(0, 50),
    szamlaszam: String(body.szamlaszam ?? '').slice(0, 50),
    web: String(body.web ?? '').slice(0, 200),
    defaultChecklistId: body.defaultChecklistId ?? null,
    labljegyzet: String(body.labljegyzet ?? '').slice(0, 500),
    printFields: {
      evjarat: Boolean(body.printFields?.evjarat ?? true),
      km_ora: Boolean(body.printFields?.km_ora ?? true),
      alvaz: Boolean(body.printFields?.alvaz ?? true),
      uzemanyag: Boolean(body.printFields?.uzemanyag ?? false),
      szin: Boolean(body.printFields?.szin ?? false),
    },
    logoUrl: safeLogoUrl(body.logoUrl),
    logoScanUrl: safeLogoUrl(body.logoScanUrl),
    logoCrop: body.logoCrop && typeof body.logoCrop === 'object'
      ? {
          x: Math.max(0, Math.min(100, Number(body.logoCrop.x) || 0)),
          y: Math.max(0, Math.min(100, Number(body.logoCrop.y) || 0)),
          w: Math.max(1, Math.min(100, Number(body.logoCrop.w) || 20)),
          h: Math.max(1, Math.min(100, Number(body.logoCrop.h) || 20)),
        }
      : undefined,
  }

  await prisma.user.update({
    where: { id: session.userId },
    data: { workshopConfig: JSON.stringify(config) },
  })

  return NextResponse.json({ ok: true })
}
