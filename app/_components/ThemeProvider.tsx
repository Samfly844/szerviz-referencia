'use client'

import { useState, useEffect, useCallback, type ReactNode } from 'react'
import { ThemeContext, type Theme } from '@/app/_context/ThemeContext'

const STORAGE_KEY = 'theme-preference'

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'dark'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function resolve(theme: Theme): 'light' | 'dark' {
  return theme === 'system' ? getSystemTheme() : theme
}

export default function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('dark')

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as Theme | null
    const initial = saved ?? 'system'
    setThemeState(initial)
    document.documentElement.setAttribute('data-theme', resolve(initial))
  }, [])

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next)
    localStorage.setItem(STORAGE_KEY, next)
    document.documentElement.setAttribute('data-theme', resolve(next))
  }, [])

  return (
    <ThemeContext.Provider value={{ theme, setTheme, resolvedTheme: resolve(theme) }}>
      {children}
    </ThemeContext.Provider>
  )
}
