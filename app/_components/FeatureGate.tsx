'use client'

import { type ReactNode } from 'react'
import Link from 'next/link'
import Icon from './Icon'
import { PLAN_DISPLAY_NAME, type Plan } from '@/lib/pricing'

interface Props {
  /** Engedélyezett-e a feature (szerver oldalon isFeatureEnabled-del számolva). */
  enabled: boolean
  /** Melyik csomag kell hozzá — a fallback üzenethez. */
  requiredPlan?: Exclude<Plan, 'TRIAL'>
  /** A funkció neve a fallback üzenetben. */
  title?: string
  children: ReactNode
}

/** Inline upgrade-felhívás, ha egy funkció nincs a csomagban. */
export function UpgradePrompt({ title, requiredPlan }: { title?: string; requiredPlan?: Exclude<Plan, 'TRIAL'> }) {
  const planName = requiredPlan ? PLAN_DISPLAY_NAME[requiredPlan] : 'magasabb'
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
      gap: '0.75rem', padding: '2.5rem 1.5rem',
      background: 'var(--surface)', border: '1px dashed var(--border2)', borderRadius: 'var(--radius)',
    }}>
      <div style={{ color: 'var(--accent)' }}><Icon name="lock" size={36} strokeWidth={1.5} /></div>
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.05rem', color: 'var(--text)' }}>
        {title || 'Ez a funkció a magasabb csomagban érhető el'}
      </div>
      <div style={{ fontSize: '0.875rem', color: 'var(--text2)', maxWidth: 420, lineHeight: 1.6 }}>
        Válts <strong>{planName}</strong> csomagra a funkció feloldásához.
      </div>
      <Link href="/#pricing" className="btn btn-primary btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: '0.25rem' }}>
        Csomagok megtekintése
        <Icon name="arrow-right" size={13} />
      </Link>
    </div>
  )
}

/**
 * Becsomagolja a korlátozott funkciót. REFERENCIA/DEMO buildben a csomag-kapuzás
 * ki van kapcsolva, ezért a tartalmat mindig rendereljük (nincs upgrade-fal).
 */
export default function FeatureGate({ children }: Props) {
  return <>{children}</>
}
