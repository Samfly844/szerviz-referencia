import { redirect } from 'next/navigation'
import { NextResponse } from 'next/server'
import { getAdminSession, type AdminSessionPayload } from './adminSession'

/**
 * Server component / page guard — redirect /admin/login-ra, ha nincs érvényes admin session.
 * Használat: const session = await requireAdminPage()
 */
export async function requireAdminPage(): Promise<AdminSessionPayload> {
  const session = await getAdminSession()
  if (!session) redirect('/admin/login')
  return session
}

/**
 * API route guard — visszaadja vagy a session-t, vagy egy 401-es választ.
 * Használat:
 *   const guard = await requireAdminApi()
 *   if (guard instanceof NextResponse) return guard
 *   // ... guard.userId, guard.email
 */
export async function requireAdminApi(): Promise<AdminSessionPayload | NextResponse> {
  const session = await getAdminSession()
  if (!session) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 401 })
  }
  return session
}
