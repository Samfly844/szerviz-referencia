import prisma from '@/lib/prisma';

type HealthStatus = 'HEALTHY' | 'CRITICAL';
type DependencyState = 'OK' | 'DOWN';

type SystemHealth = {
  status: HealthStatus;
  database: DependencyState;
  memoryMB: number;
  uptimeSec: number;
  timestamp: string;
};

const DEFAULT_MEMORY_CRITICAL_MB = 500;

/**
 * Skill: Rendszer eroforrasok es adatbazis kapcsolat ellenorzese.
 */
export async function getSystemHealth(memoryLimitMb = DEFAULT_MEMORY_CRITICAL_MB): Promise<SystemHealth> {
  let dbStatus: DependencyState = 'DOWN';
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = 'OK';
  } catch {
    dbStatus = 'DOWN';
  }

  const memoryUsageMb = process.memoryUsage().heapUsed / 1024 / 1024;
  const isHealthy = dbStatus === 'OK' && memoryUsageMb < memoryLimitMb;

  return {
    status: isHealthy ? 'HEALTHY' : 'CRITICAL',
    database: dbStatus,
    memoryMB: Math.round(memoryUsageMb),
    uptimeSec: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  };
}
