'use client'

import { useState, useRef, useEffect } from 'react'
import Icon from './Icon'

interface Msg {
  role: 'user' | 'bot'
  text: string
}

const GREETING: Msg = {
  role: 'bot',
  text: 'Szia! Miben segíthetek? Tedd fel a kérdésed a VideoCheck használatával kapcsolatban.',
}

export default function SupportChat() {
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([GREETING])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs, open])

  async function send() {
    const q = input.trim()
    if (!q || loading) return
    setInput('')
    setMsgs((m) => [...m, { role: 'user', text: q }])
    setLoading(true)
    try {
      const res = await fetch('/api/automation/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: q }),
      })
      const data = await res.json()
      setMsgs((m) => [...m, { role: 'bot', text: data.reply || 'Hiba történt a válasz közben.' }])
    } catch {
      setMsgs((m) => [...m, { role: 'bot', text: 'Hálózati hiba. Kérlek, próbáld újra.' }])
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Súgó chat"
        style={{
          position: 'fixed', right: 20, bottom: 20, zIndex: 1000,
          width: 52, height: 52, borderRadius: '50%', border: 'none',
          background: 'var(--accent)', color: '#fff', cursor: 'pointer',
          boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Icon name={open ? 'x-circle' : 'mail'} size={22} />
      </button>

      {open && (
        <div
          style={{
            position: 'fixed', right: 20, bottom: 84, zIndex: 1000,
            width: 'min(360px, calc(100vw - 40px))', height: 'min(480px, calc(100vh - 140px))',
            display: 'flex', flexDirection: 'column',
            background: 'var(--surface)', border: '1px solid var(--border2)',
            borderRadius: 'var(--radius)', boxShadow: '0 8px 32px rgba(0,0,0,0.3)', overflow: 'hidden',
          }}
        >
          <div style={{ padding: '0.875rem 1rem', borderBottom: '1px solid var(--border2)', fontFamily: 'var(--font-display)', fontWeight: 700 }}>
            Súgó asszisztens
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '0.875rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {msgs.map((m, i) => (
              <div
                key={i}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '85%', padding: '0.5rem 0.75rem', borderRadius: 10, fontSize: '0.875rem',
                  background: m.role === 'user' ? 'var(--accent)' : 'var(--bg2)',
                  color: m.role === 'user' ? '#fff' : 'var(--text)', whiteSpace: 'pre-wrap',
                }}
              >
                {m.text}
              </div>
            ))}
            {loading && <div style={{ alignSelf: 'flex-start', fontSize: '0.8125rem', color: 'var(--text2)' }}>Gépel…</div>}
            <div ref={endRef} />
          </div>

          <div style={{ display: 'flex', gap: 6, padding: '0.75rem', borderTop: '1px solid var(--border2)' }}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') send() }}
              placeholder="Írd ide a kérdésed…"
              className="input"
              style={{ flex: 1 }}
              disabled={loading}
            />
            <button onClick={send} disabled={loading || !input.trim()} className="btn btn-primary btn-sm">
              Küld
            </button>
          </div>
        </div>
      )}
    </>
  )
}
