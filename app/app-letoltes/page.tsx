import Link from 'next/link'
import { promises as fs } from 'fs'
import path from 'path'

export const metadata = {
  title: 'VideoCheck mobilapp letöltése',
  description: 'Android applikáció telepítése',
}

async function getApkInfo() {
  const apkPath = path.join(process.cwd(), 'public', 'apk', 'videocheck.apk')
  const metaPath = path.join(process.cwd(), 'public', 'apk', 'version.json')
  try {
    const stat = await fs.stat(apkPath)
    let version = '1.0.0'
    try {
      const meta = JSON.parse(await fs.readFile(metaPath, 'utf8'))
      if (meta?.version) version = String(meta.version)
    } catch {}
    return {
      available: true,
      version,
      sizeMB: Math.round((stat.size / (1024 * 1024)) * 10) / 10,
    }
  } catch {
    return { available: false, version: '', sizeMB: 0 }
  }
}

export default async function AppLetoltesPage() {
  const info = await getApkInfo()

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #0f172a, #1e293b)',
      color: '#f1f5f9',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '1.5rem',
      fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      <div style={{
        maxWidth: 420,
        width: '100%',
        background: 'rgba(15, 23, 42, 0.6)',
        border: '1px solid rgba(59, 130, 246, 0.4)',
        borderRadius: 16,
        padding: '2rem 1.5rem',
        textAlign: 'center',
        boxShadow: '0 20px 60px rgba(0,0,0,0.4)',
      }}>
        <div style={{
          width: 72, height: 72, margin: '0 auto 1rem',
          borderRadius: 16,
          background: 'var(--accent)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 36,
        }}>📱</div>

        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.5rem' }}>
          VideoCheck
        </h1>
        <div style={{ fontSize: '0.875rem', color: '#94a3b8', marginBottom: '1.5rem' }}>
          Mobil applikáció Android telefonokra és tabletekre
        </div>

        {info.available ? (
          <>
            <a
              href="/api/app/download"
              style={{
                display: 'block',
                background: 'var(--accent)',
                color: 'white',
                padding: '0.875rem 1.5rem',
                borderRadius: 10,
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: '1rem',
                marginBottom: '1rem',
              }}
            >
              ⬇ APK letöltése
            </a>

            <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: '1.5rem' }}>
              Verzió: <strong>{info.version}</strong> · Méret: <strong>{info.sizeMB} MB</strong>
            </div>

            <div style={{
              textAlign: 'left',
              padding: '1rem',
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px solid rgba(59, 130, 246, 0.2)',
              borderRadius: 10,
              fontSize: '0.8125rem',
              lineHeight: 1.6,
            }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Telepítés Androidon:</div>
              <ol style={{ margin: 0, paddingLeft: '1.25rem' }}>
                <li>Töltsd le az APK fájlt a fenti gombbal.</li>
                <li>Nyisd meg a letöltött fájlt (Letöltések mappa).</li>
                <li>Engedélyezd: „Ismeretlen forrásból származó alkalmazások telepítése”.</li>
                <li>Telepítés gomb → az ikon megjelenik a kezdőképernyőn.</li>
              </ol>
            </div>
          </>
        ) : (
          <div style={{
            padding: '1rem',
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: 10,
            fontSize: '0.875rem',
          }}>
            Az APK fájl még nem érhető el. Kérjük próbálja később.
          </div>
        )}

        <Link href="/dashboard" style={{
          display: 'inline-block',
          marginTop: '1.5rem',
          color: '#94a3b8',
          fontSize: '0.8125rem',
          textDecoration: 'none',
        }}>
          ← Vissza a dashboardra
        </Link>
      </div>
    </div>
  )
}
