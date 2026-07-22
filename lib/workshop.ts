import type { JWTPayload } from './jwt'

export type UserRole = 'OWNER' | 'MECHANIC' | 'RECEPTIONIST'

/**
 * Visszaadja azt a userId-t, amellyel az adott session-nek lekérdezési joga van.
 * OWNER esetén saját id, MECHANIC/RECEPTIONIST esetén a tulaj id-ja.
 */
export function getWorkshopUserId(session: JWTPayload): string {
  if (session.role === 'OWNER') return session.userId
  return session.workshopId ?? session.userId
}

export function isOwner(session: JWTPayload): boolean {
  return session.role === 'OWNER'
}

export function canManageBilling(session: JWTPayload): boolean {
  return session.role === 'OWNER'
}

export function canManageEmployees(session: JWTPayload): boolean {
  return session.role === 'OWNER'
}

export function canManageSettings(session: JWTPayload): boolean {
  return session.role === 'OWNER'
}
