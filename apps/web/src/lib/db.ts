import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { serverEnv } from "@/lib/env";

/**
 * Prisma client for the running application. Uses the pooled DATABASE_URL
 * (on Neon: the "-pooler" host). Migrations use DIRECT_URL via prisma.config.ts.
 *
 * Returns null when no database is configured, so callers can report
 * "not configured" honestly instead of crashing.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function getDb(): PrismaClient | null {
  const url = serverEnv().DATABASE_URL;
  if (!url) return null;
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
    });
  }
  return globalForPrisma.prisma;
}
