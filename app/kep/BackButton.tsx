'use client'

import Icon from '@/app/_components/Icon'

export default function BackButton() {
  function handleBack() {
    if (window.history.length > 1) {
      window.history.back()
    } else {
      window.close()
    }
  }

  return (
    <button
      onClick={handleBack}
      style={{
        background: 'none',
        border: '1px solid var(--border2)',
        color: 'var(--text2)',
        fontSize: '0.8rem',
        cursor: 'pointer',
        padding: '6px 10px',
        borderRadius: 8,
        fontFamily: 'inherit',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
      }}
    >
      <Icon name="arrow-left" size={12} />
      Vissza
    </button>
  )
}
