-- The price column is already in the Prisma schema; ensure migration-based databases have it.
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "price" INTEGER NOT NULL DEFAULT 0;
