'use client'

import { useState } from 'react'

interface Props {
  targetEmail: string
  adminEmail: string
}

export default function ImpersonationBanner({ targetEmail, adminEmail }: Props) {
  const [busy, setBusy] = useState(false)

  async function endSession() {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/auth/end-impersonation', {
        method: 'POST',
        credentials: 'same-origin',
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.redirectUrl) {
        window.location.href = data.redirectUrl
        return
      }
      alert(data?.error || 'Hiba történt a visszaálláskor')
    } catch {
      alert('Hálózati hiba')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="impersonation-banner">
      <div className="impersonation-info">
        <span className="impersonation-tag">IMPERSONATE</span>
        <span>
          Belépve mint <strong>{targetEmail}</strong> — admin:{' '}
          <strong>{adminEmail}</strong>
        </span>
        <span className="impersonation-note">
          (15 perc session, minden művelet audit-ba kerül)
        </span>
      </div>
      <button
        type="button"
        onClick={endSession}
        disabled={busy}
        className="impersonation-end-btn"
      >
        {busy ? '…' : 'Vissza az adminra'}
      </button>
      <style>{`
        .impersonation-banner {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          min-height: 48px;
          z-index: 9999;
          background: linear-gradient(90deg, #ef4444, #dc2626);
          color: #fff;
          padding: 0.45rem 1.25rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          font-size: 0.85rem;
          font-weight: 600;
          box-shadow: 0 2px 8px rgba(239,68,68,0.35);
        }
        .impersonation-info {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
          min-width: 0;
        }
        .impersonation-tag {
          background: rgba(255,255,255,0.2);
          padding: 2px 8px;
          border-radius: 4px;
          font-size: 0.7rem;
          letter-spacing: 0.5px;
        }
        .impersonation-note {
          opacity: 0.85;
          font-size: 0.75rem;
          font-weight: 500;
        }
        .impersonation-end-btn {
          background: #fff;
          color: #dc2626;
          border: none;
          border-radius: 4px;
          padding: 0.4rem 0.9rem;
          font-size: 0.8rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        @media (max-width: 768px) {
          .impersonation-banner {
            padding: 0.5rem 0.75rem;
            font-size: 0.78rem;
            gap: 0.6rem;
          }
          .impersonation-note { display: none; }
        }
        @media (max-width: 480px) {
          .impersonation-banner {
            flex-direction: column;
            align-items: stretch;
            gap: 0.4rem;
            text-align: center;
          }
          .impersonation-info { justify-content: center; font-size: 0.72rem; }
          .impersonation-end-btn { padding: 0.35rem 0.7rem; font-size: 0.75rem; }
        }
      `}</style>
    </div>
  )
}
