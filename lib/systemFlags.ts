import prisma from './prisma'

// Globális rendszer-beállítások — kulcs típusú flagek.
// Cache-elve in-memory, mert minden requestnél olvasásra kerülnek (regisztráció check, banner, stb.)
// 30s TTL elég ahhoz, hogy admin által végzett változtatás kis késéssel élesedjen.

export type SystemFlagKey =
  | 'REGISTRATION_DISABLED'
  | 'MAINTENANCE_MODE'
  | 'BANNER_MESSAGE'

export const KNOWN_FLAGS: { key: SystemFlagKey; type: 'bool' | 'string'; label: string; description: string }[] = [
  {
    key: 'REGISTRATION_DISABLED',
    type: 'bool',
    label: 'Új regisztráció letiltva',
    description: 'Ha be van kapcsolva, új fiók létrehozása nem lehetséges.',
  },
  {
    key: 'MAINTENANCE_MODE',
    type: 'bool',
    label: 'Karbantartás mód',
    description: 'Piros figyelmeztető banner jelenik meg minden dashboard oldal tetején (a funkciók továbbra is működnek).',
  },
  {
    key: 'BANNER_MESSAGE',
    type: 'string',
    label: 'Globális banner üzenet',
    description: 'Ha ki van töltve, minden dashboard oldal tetején megjelenik. Üresen hagyva nem mutat semmit.',
  },
]

const globalForFlagCache = globalThis as typeof globalThis & {
  __systemFlagCache?: Map<string, { value: string; cachedAt: number }>
}
const cache = globalForFlagCache.__systemFlagCache ?? new Map<string, { value: string; cachedAt: number }>()
globalForFlagCache.__systemFlagCache = cache

const CACHE_TTL_MS = 30_000

export async function getFlag(key: SystemFlagKey): Promise<string | null> {
  const now = Date.now()
  const cached = cache.get(key)
  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    return cached.value || null
  }
  const row = await prisma.systemFlag.findUnique({ where: { key } }).catch(() => null)
  const value = row?.value ?? ''
  cache.set(key, { value, cachedAt: now })
  return value || null
}

export async function getBoolFlag(key: SystemFlagKey): Promise<boolean> {
  const v = await getFlag(key)
  return v === '1' || v === 'true'
}

export async function getAllFlags(): Promise<Record<string, string>> {
  const rows = await prisma.systemFlag.findMany()
  const map: Record<string, string> = {}
  for (const r of rows) map[r.key] = r.value
  return map
}

export async function setFlag(key: SystemFlagKey, value: string, updatedBy: string): Promise<void> {
  await prisma.systemFlag.upsert({
    where: { key },
    create: { key, value, updatedBy },
    update: { value, updatedBy },
  })
  cache.delete(key)
}

export function invalidateFlagCache(key?: SystemFlagKey): void {
  if (key) cache.delete(key)
  else cache.clear()
}
