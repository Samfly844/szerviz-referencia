'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface Props {
  userId: string
  email: string
  isDeactivated: boolean
  emailVerified: boolean
}

interface ResetResult {
  emailSent: boolean
  resetUrl: string
  expiresAt: string
}

export default function UserRowActions({ userId, email, isDeactivated, emailVerified }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [resetResult, setResetResult] = useState<ResetResult | null>(null)
  const [copied, setCopied] = useState(false)

  async function callApi(
    action: 'deactivate' | 'reactivate' | 'reset-password' | 'verify-email' | 'reset-mfa',
    reason?: string,
  ) {
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action, reason }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data?.error || 'Hiba történt')
        return
      }
      if (action === 'reset-password' && data.resetUrl) {
        setResetResult({
          emailSent: !!data.emailSent,
          resetUrl: data.resetUrl,
          expiresAt: data.expiresAt,
        })
      } else {
        router.refresh()
      }
    } catch {
      alert('Hálózati hiba')
    } finally {
      setBusy(false)
    }
  }

  async function startImpersonation() {
    const ok = confirm(
      `Belépés mint ${email}?\n\n` +
      `• 15 perces speciális session indul\n` +
      `• Minden művelet audit-ba kerül\n` +
      `• A "Vissza az adminra" gombbal állítható le\n\n` +
      `Csak diagnosztikai célra használd. Folytatod?`,
    )
    if (!ok) return
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/impersonate`, {
        method: 'POST',
        credentials: 'same-origin',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data?.error || 'Hiba történt')
        return
      }
      window.location.href = data.redirectUrl || '/dashboard'
    } catch {
      alert('Hálózati hiba')
    } finally {
      setBusy(false)
    }
  }

  async function copyLink() {
    if (!resetResult) return
    try {
      await navigator.clipboard.writeText(resetResult.resetUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      alert('Másolás sikertelen — jelöld ki kézzel.')
    }
  }

  async function deleteAccount() {
    if (
      !confirm(
        `VÉGLEGES fióktörlés: ${email}\n\n` +
        `• A hozzáférés azonnal megszűnik (session-ök visszavonva)\n` +
        `• OWNER esetén a Stripe-előfizetés lemondásra kerül, az adatok a megőrzési szabályzat szerint törlődnek\n` +
        `• Munkatárs esetén a személyes adatok azonnal anonimizálódnak\n` +
        `• A művelet nem vonható vissza\n\n` +
        `Biztosan törlöd?`,
      )
    ) return
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data?.error || 'Hiba történt')
        return
      }
      router.refresh()
    } catch {
      alert('Hálózati hiba')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {!emailVerified && !isDeactivated && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ color: '#22c55e', borderColor: 'rgba(34,197,94,0.25)' }}
            onClick={() => {
              if (
                confirm(
                  `Manuálisan megerősíted a(z) ${email} felhasználó email-címét?\n\n` +
                  `• A művelet pótolja a felhasználó kattintását a verify linkre\n` +
                  `• Csak akkor használd, ha biztosan tudod, hogy az email-cím a felhasználóé\n` +
                  `• A művelet audit-ba kerül\n\n` +
                  `Folytatod?`,
                )
              ) {
                callApi('verify-email')
              }
            }}
            disabled={busy}
            title="Email-cím manuális megerősítése (Resend sandbox / nem érkezett email esetén)"
          >
            Email megerősítés
          </button>
        )}
        {!isDeactivated && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ color: '#a855f7', borderColor: 'rgba(168,85,247,0.25)' }}
            onClick={() => startImpersonation()}
            disabled={busy}
            title="Belépés mint a felhasználó (15 perces korlátozott session, audit-tal)"
          >
            Belépés mint…
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ color: 'var(--accent)', borderColor: 'rgba(45,212,191,0.25)' }}
          onClick={() => {
            if (
              confirm(
                `Jelszó-visszaállító linket küldünk a(z) ${email} felhasználónak.\n\nA link 1 óráig érvényes. Folytatod?`,
              )
            ) {
              callApi('reset-password')
            }
          }}
          disabled={busy}
        >
          Jelszó reset
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ color: '#eab308', borderColor: 'rgba(234,179,8,0.25)' }}
          onClick={() => {
            if (
              confirm(
                `MFA (kétfaktoros hitelesítés) visszaállítása: ${email}\n\n` +
                `• Törli az összes MFA-módszert (authenticator, SMS) és a tartalék kódokat\n` +
                `• A felhasználó a következő belépéskor MFA nélkül lép be, majd újra beállíthatja\n` +
                `• Csak akkor használd, ha a felhasználó kizárta magát\n` +
                `• A művelet audit-ba kerül\n\n` +
                `Folytatod?`,
              )
            ) {
              callApi('reset-mfa')
            }
          }}
          disabled={busy}
          title="Kétfaktoros hitelesítés visszaállítása (kizárt felhasználó esetén)"
        >
          MFA visszaállítása
        </button>

        {isDeactivated ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (confirm(`Újraaktiválja a(z) ${email} felhasználót?`)) callApi('reactivate')
            }}
            disabled={busy}
          >
            Újraaktiválás
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ color: '#ef4444', borderColor: 'rgba(239,68,68,0.25)' }}
            onClick={() => {
              const reason = prompt(
                `Deaktiválás indoka? (${email})\n\nA fiók azonnal lezárul, a felhasználó nem tud belépni.`,
              )
              if (reason === null) return
              if (
                !confirm(
                  `Biztosan deaktiválod a(z) ${email} felhasználót?\n\n` +
                  `• A fiók azonnal lezárul\n` +
                  `• A felhasználó nem tud többé belépni\n` +
                  `• Az indok: ${reason.trim() || '(nincs megadva)'}\n\n` +
                  `Folytatod?`,
                )
              ) return
              callApi('deactivate', reason.trim() || undefined)
            }}
            disabled={busy}
          >
            Deaktiválás
          </button>
        )}

        <a
          href={`/api/admin/users/${encodeURIComponent(userId)}/export`}
          className="btn btn-ghost btn-sm"
          style={{ color: 'var(--accent)', borderColor: 'rgba(45,212,191,0.25)' }}
          title="A felhasználó összes személyes adata — GDPR-export (JSON)"
        >
          Adatexport (JSON)
        </a>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ color: '#ef4444', borderColor: 'rgba(239,68,68,0.35)' }}
          onClick={deleteAccount}
          disabled={busy}
          title="Fiók végleges törlése (GDPR erasure-pipeline)"
        >
          Fiók törlése
        </button>
      </div>

      {resetResult && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
          onClick={() => {
            setResetResult(null)
            router.refresh()
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 560,
              width: '100%',
              padding: '1.5rem',
              textAlign: 'left',
            }}
          >
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem', fontFamily: 'var(--font-display)' }}>
              Jelszó-reset link létrehozva
            </h3>
            <p style={{ margin: '0 0 1rem', color: 'var(--text2)', fontSize: '0.85rem' }}>
              Felhasználó: <strong>{email}</strong>
              <br />
              Lejárat:{' '}
              <strong>
                {new Date(resetResult.expiresAt).toLocaleString('hu-HU')}
              </strong>
            </p>

            <div
              style={{
                padding: '0.6rem 0.8rem',
                background: resetResult.emailSent ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.12)',
                color: resetResult.emailSent ? '#22c55e' : '#f59e0b',
                borderRadius: 6,
                fontSize: '0.8rem',
                marginBottom: '1rem',
              }}
            >
              {resetResult.emailSent
                ? '✓ Email elküldve a felhasználónak.'
                : '⚠ Email küldés sikertelen. Továbbítsd a linket kézzel.'}
            </div>

            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text2)', marginBottom: 4 }}>
              Reset link
            </label>
            <textarea
              readOnly
              value={resetResult.resetUrl}
              onClick={(e) => (e.target as HTMLTextAreaElement).select()}
              style={{
                width: '100%',
                minHeight: 70,
                padding: '0.55rem 0.7rem',
                fontFamily: 'monospace',
                fontSize: '0.75rem',
                background: 'var(--surface2)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                color: 'var(--text)',
                resize: 'none',
                wordBreak: 'break-all',
              }}
            />

            <div style={{ display: 'flex', gap: 8, marginTop: '1rem', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setResetResult(null)
                  router.refresh()
                }}
              >
                Bezár
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={copyLink}
              >
                {copied ? '✓ Vágólapra másolva' : 'Link másolása'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
