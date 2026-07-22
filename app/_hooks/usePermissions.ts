'use client'

import { useEffect, useState } from 'react'
import { roleCan, type Action } from '@/lib/rbac'

/**
 * A bejelentkezett felhasználó szerepkör-jogosultságai a frontenden.
 * A backend a tényleges kapu; ez csak UX (a tiltott gombok elrejtése).
 */
export function usePermissions() {
  const [role, setRole] = useState<string | null>(null)
  useEffect(() => {
    fetch('/api/auth/me')
      .then(r => (r.ok ? r.json() : null))
      .then(d => setRole(d?.role ?? null))
      .catch(() => {})
  }, [])
  return {
    role,
    can: (action: Action) => !!role && roleCan(role, action),
  }
}
