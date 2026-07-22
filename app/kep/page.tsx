import { notFound } from 'next/navigation'
import prisma from '@/lib/prisma'
import BackButton from './BackButton'
import Icon from '@/app/_components/Icon'
import { verifyFelvetelToken } from '@/lib/publicToken'

async function verifyToken(felvetelId: string, token: string): Promise<boolean> {
  const f = await prisma.felvetel.findUnique({
    where: { id: felvetelId },
    select: { userId: true },
  })
  if (!f) return false
  return verifyFelvetelToken(token, f.userId, felvetelId)
}

function isVideo(url: string) {
  return /\.(mp4|mov|avi|webm|mkv)(\?|$)/i.test(url)
}

// Whitelist alapú URL validáció — csak R2 vagy saját app host
function isSafeMediaUrl(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
    const allowedHosts: string[] = []
    if (process.env.R2_PUBLIC_URL) allowedHosts.push(new URL(process.env.R2_PUBLIC_URL).host)
    if (process.env.NEXT_PUBLIC_APP_URL) allowedHosts.push(new URL(process.env.NEXT_PUBLIC_APP_URL).host)
    return allowedHosts.includes(u.host)
  } catch {
    return false
  }
}

export default async function KepViewerPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; token?: string; url?: string }>
}) {
  const { id, token, url } = await searchParams

  if (!id || !token || !url || !isSafeMediaUrl(url) || !(await verifyToken(id, token))) {
    notFound()
  }

  const video = isVideo(url)

  return (
    <div data-theme="light" style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <style>{`
        .viewer-wrap {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 1rem;
          box-sizing: border-box;
        }
        .viewer-card {
          width: 100%;
          max-width: 900px;
        }
        .viewer-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 0.75rem;
          padding: 0 0.25rem;
        }
        .viewer-media {
          width: 100%;
          max-height: 80vh;
          border-radius: 12px;
          display: block;
          object-fit: contain;
          background: #0f172a;
          box-shadow: var(--shadow);
        }
        .viewer-footer {
          margin-top: 1rem;
          text-align: center;
        }
        @media (max-width: 600px) {
          .viewer-wrap { padding: 0.5rem; }
          .viewer-media { border-radius: 8px; max-height: 70vh; }
        }
      `}</style>

      <div className="viewer-wrap">
        <div className="viewer-card">
          <div className="viewer-header">
            <span style={{
              fontFamily: 'var(--font-display)',
              color: 'var(--text2)',
              fontSize: '0.8rem',
              letterSpacing: '0.1em',
              fontWeight: 700,
            }}>
              SZERVIZ VIDEOCHECK
            </span>
            <BackButton />
          </div>

          {video ? (
            <video
              src={url}
              controls
              style={{
                width: '100%',
                maxHeight: '80vh',
                borderRadius: '12px',
                background: '#0f172a',
                display: 'block',
                boxShadow: 'var(--shadow)',
              }}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- R2 presigned URL (lejáró aláírt URL); next/image optimizer inkompatibilis presigned/expiring URL-ekkel
            <img
              src={url}
              alt="Felvétel"
              className="viewer-media"
            />
          )}

          <div className="viewer-footer">
            <a
              href={url}
              download
              style={{
                color: 'var(--accent)',
                fontSize: '0.85rem',
                fontWeight: 600,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <Icon name="download" size={13} />
              Letöltés
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
