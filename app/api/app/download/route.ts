import { NextResponse } from 'next/server'
import { promises as fs } from 'fs'
import path from 'path'

const APK_PATH = path.join(process.cwd(), 'public', 'apk', 'videocheck.apk')
const META_PATH = path.join(process.cwd(), 'public', 'apk', 'version.json')

export async function GET() {
  try {
    const [stat, file] = await Promise.all([
      fs.stat(APK_PATH),
      fs.readFile(APK_PATH),
    ])

    let version = '1.0.0'
    try {
      const meta = JSON.parse(await fs.readFile(META_PATH, 'utf8'))
      if (meta?.version) version = String(meta.version)
    } catch {}

    return new NextResponse(new Uint8Array(file), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': `attachment; filename="videocheck.apk"`,
        'Content-Length': String(stat.size),
        'X-App-Version': version,
        'Cache-Control': 'public, max-age=300',
      },
    })
  } catch {
    return NextResponse.json(
      { hiba: 'Az APK még nem érhető el. Kérjük próbálja később.' },
      { status: 404 }
    )
  }
}

export async function HEAD() {
  try {
    const stat = await fs.stat(APK_PATH)
    return new NextResponse(null, {
      status: 200,
      headers: {
        'Content-Length': String(stat.size),
        'Last-Modified': stat.mtime.toUTCString(),
      },
    })
  } catch {
    return new NextResponse(null, { status: 404 })
  }
}
