'use client'

import { useTheme, type Theme } from '@/app/_context/ThemeContext'
import Icon from './Icon'

const ORDER: Theme[] = ['light', 'dark', 'system']
const LABEL: Record<Theme, string> = {
  light: 'Világos mód',
  dark: 'Sötét mód',
  system: 'Rendszer szerint',
}

/**
 * Gyors téma-váltó a topbaron — a teljes beállítási felület (3 opciós választó)
 * a Beállítások oldalon marad, ez csak egy egykattintásos ciklikus váltó
 * (light → dark → system → …) ugyanazon ThemeContext-en keresztül.
 */
export default function ThemeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme()

  function cycle() {
    const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length]
    setTheme(next)
  }

  return (
    <button
      type="button"
      onClick={cycle}
      className="topbar-action-btn theme-toggle-btn"
      title={`Téma: ${LABEL[theme]} — kattints a váltáshoz`}
      aria-label={`Téma váltása (jelenlegi: ${LABEL[theme]})`}
    >
      <Icon name={resolvedTheme === 'dark' ? 'moon' : 'sun'} size={15} />
      {theme === 'system' && <span className="theme-toggle-auto-dot" aria-hidden="true" />}
    </button>
  )
}
