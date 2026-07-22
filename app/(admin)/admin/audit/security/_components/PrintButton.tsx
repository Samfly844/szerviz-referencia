'use client'

export default function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6,
        padding: '0.45rem 0.85rem', borderRadius: 7,
        background: 'var(--card)', border: '1px solid var(--border)',
        fontSize: '0.78rem', fontWeight: 600, color: 'var(--text)', cursor: 'pointer',
      }}
      title="Nyomtatás (Ctrl+P)"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="6 9 6 2 18 2 18 9" />
        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
        <rect width="12" height="8" x="6" y="14" />
      </svg>
      Nyomtatás
    </button>
  )
}
