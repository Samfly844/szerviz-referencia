'use client'

import { useRouter } from 'next/navigation'
import Icon from './Icon'

/**
 * Vissza gomb, amely mindig az előző oldalra navigál (böngésző-history),
 * így mindig oda visz vissza, ahonnan a felhasználó érkezett. Ha nincs
 * előzmény (pl. közvetlen link megnyitása), a `fallback` útvonalra lép.
 */
export default function BackButton({
  fallback = '/dashboard',
  href,
  label = 'Vissza',
  className = 'btn btn-ghost btn-sm',
}: {
  fallback?: string
  href?: string
  label?: string
  className?: string
}) {
  const router = useRouter()

  function goBack() {
    if (href) {
      router.push(href)
      return
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back()
    } else {
      router.push(fallback)
    }
  }

  return (
    <button
      type="button"
      onClick={goBack}
      className={className}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
    >
      <Icon name="arrow-left" size={14} />
      {label}
    </button>
  )
}
