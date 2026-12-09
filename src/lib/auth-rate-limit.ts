import { createHash } from "node:crypto";
import prisma from "@/lib/prisma";

// Older production databases may predate the additive AuthRateLimit migration.
function missingRateLimitTable(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const e = error as {code?: string; meta?: {code?: string}};
  return e.code === "P2010" && e.meta?.code === "42P01";
}

// Serialize initialization across serverless instances. Only the missing-table
// error can trigger this repair; permission, connection and other failures
// still fail closed. No counters or user data are deleted.
async function ensureRateLimitTable() {
  await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('dealcity:auth-rate-limit-schema'))`;
    await tx.$executeRaw`
      CREATE TABLE IF NOT EXISTS "AuthRateLimit" (
        "key" TEXT NOT NULL PRIMARY KEY,
        "attempts" INTEGER NOT NULL,
        "expiresAt" TIMESTAMP(3) NOT NULL
      )
    `;
    await tx.$executeRaw`
      CREATE INDEX IF NOT EXISTS "AuthRateLimit_expiresAt_idx" ON "AuthRateLimit" ("expiresAt")
    `;
  });
  console.info("AuthRateLimit: missing table initialized");
}

async function clearExpiredAttempts() {
  await prisma.$executeRaw`
    DELETE FROM "AuthRateLimit" WHERE "expiresAt" <= CURRENT_TIMESTAMP AND "key" IN
      (SELECT "key" FROM "AuthRateLimit" WHERE "expiresAt" <= CURRENT_TIMESTAMP LIMIT 100)
  `;
}

// Atomic, database-backed fixed windows: restarting or scaling a server does not
// reset the budget. Database failures throw, rather than silently allowing abuse.
export async function consumeAuthAttempt(scope: string, identifier: string, limit: number, windowMs: number) {
  const key = createHash("sha256").update(`${scope}:${identifier.trim().toLowerCase()}`).digest("hex");
  // Bounded cleanup avoids retaining expired identifiers indefinitely.
  try {
    await clearExpiredAttempts();
  } catch (error) {
    if (!missingRateLimitTable(error)) throw error;
    await ensureRateLimitTable();
    await clearExpiredAttempts();
  }
  const rows = await prisma.$queryRaw<{ attempts: number }[]>`
    INSERT INTO "AuthRateLimit" ("key", "attempts", "expiresAt")
    VALUES (${key}, 1, CURRENT_TIMESTAMP + ${windowMs} * INTERVAL '1 millisecond')
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE WHEN "AuthRateLimit"."expiresAt" <= CURRENT_TIMESTAMP
        THEN 1 ELSE LEAST("AuthRateLimit"."attempts" + 1, ${limit + 1}) END,
      "expiresAt" = CASE WHEN "AuthRateLimit"."expiresAt" <= CURRENT_TIMESTAMP
        THEN CURRENT_TIMESTAMP + ${windowMs} * INTERVAL '1 millisecond'
        ELSE "AuthRateLimit"."expiresAt" END
    RETURNING "attempts"
  `;
  return rows.length === 1 && rows[0].attempts <= limit;
}
