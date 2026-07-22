import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { R2_PUBLIC_URL } from '@/lib/r2'

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const key = searchParams.get('key')
  if (!key) return NextResponse.json({ error: 'Hiányzó kulcs' }, { status: 400 })

  // Path traversal védelem (M14): R2 a key-eket literális stringként kezeli, de defense-in-depth
  // miatt elutasítjuk a `..`-ot, backslash-eket, null byte-ot, és require-oljuk a saját prefix-et.
  if (key.includes('..') || key.includes('\\') || key.includes('\0')) {
    return NextResponse.json({ error: 'Érvénytelen kulcs' }, { status: 400 })
  }
  if (!key.startsWith(`uploads/${session.userId}/`)) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const url = `${R2_PUBLIC_URL}/${key}`
  return NextResponse.json({ url })
}
