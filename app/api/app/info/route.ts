import { NextResponse } from 'next/server'
import { promises as fs } from 'fs'
import path from 'path'

const APK_PATH = path.join(process.cwd(), 'public', 'apk', 'videocheck.apk')
const META_PATH = path.join(process.cwd(), 'public', 'apk', 'version.json')

export async function GET() {
  try {
    const stat = await fs.stat(APK_PATH)

    let version = '1.0.0'
    let releasedAt: string | null = null
    try {
      const meta = JSON.parse(await fs.readFile(META_PATH, 'utf8'))
      if (meta?.version) version = String(meta.version)
      if (meta?.releasedAt) releasedAt = String(meta.releasedAt)
    } catch {}

    return NextResponse.json({
      available: true,
      version,
      sizeBytes: stat.size,
      sizeMB: Math.round((stat.size / (1024 * 1024)) * 10) / 10,
      releasedAt: releasedAt ?? stat.mtime.toISOString(),
      filename: 'videocheck.apk',
      downloadUrl: '/api/app/download',
    })
  } catch {
    return NextResponse.json({ available: false })
  }
}
