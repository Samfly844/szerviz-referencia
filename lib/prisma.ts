import { PrismaClient, Prisma } from '@prisma/client'

// Neon serverless-hez: connection pool limit, hogy ne merüljenek ki a kapcsolatok.
// Megjegyzés: éles környezetben érdemes a Neon *pooled* (-pooler) connection
// stringet használni a DATABASE_URL secretben (PgBouncer + ?pgbouncer=true).
function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL nincs beállítva')
  if (url.includes('connection_limit')) return url
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}connection_limit=5&pool_timeout=10`
}

// Átmeneti kapcsolati hibák, amelyek tipikusan a Neon DB hibernálásból való
// ébredésekor jelennek meg az első lekérdezésnél. Ezeket biztonságos újrapróbálni.
const TRANSIENT_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017'])
const TRANSIENT_MESSAGE = /Can't reach database server|connection|terminating|Closed the connection|ECONNRESET|ETIMEDOUT/i

function isTransient(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientInitializationError) return true
  if (err instanceof Prisma.PrismaClientKnownRequestError && TRANSIENT_CODES.has(err.code)) return true
  const msg = err instanceof Error ? err.message : ''
  return TRANSIENT_MESSAGE.test(msg)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function createPrismaClient() {
  const base = new PrismaClient({
    log: ['error', 'warn'],
    datasources: {
      db: { url: getDatabaseUrl() },
    },
  })

  // Retry kiterjesztés: a Neon ébredésekor fellépő átmeneti kapcsolati hibákat
  // exponenciális backoff-fal újrapróbálja (≈0.2s + 0.4s + 0.8s), így a hibernált
  // adatbázis felébredése nem dob hibát a felhasználó felé. A $allOperations
  // minden modell- ÉS raw-lekérdezésre lefut.
  return base.$extends({
    name: 'neon-retry',
    query: {
      async $allOperations({ args, query }) {
        const MAX_RETRIES = 3
        let lastErr: unknown
        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
          try {
            return await query(args)
          } catch (err) {
            lastErr = err
            if (attempt === MAX_RETRIES || !isTransient(err)) throw err
            await sleep(200 * 2 ** attempt)
          }
        }
        throw lastErr
      },
    },
  })
}

type ExtendedPrismaClient = ReturnType<typeof createPrismaClient>

const globalForPrisma = globalThis as unknown as {
  prisma: ExtendedPrismaClient | undefined
}

const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

export default prisma
