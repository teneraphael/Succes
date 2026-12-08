-- Additive recovery: production databases may have had the commerce models
-- removed via schema synchronization after the earlier migration.
CREATE TABLE IF NOT EXISTS "ProductAttribute" (
  "id" TEXT PRIMARY KEY,
  "postId" TEXT NOT NULL REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "values" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]
);
CREATE TABLE IF NOT EXISTS "ProductVariant" (
  "id" TEXT PRIMARY KEY,
  "postId" TEXT NOT NULL REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "combinations" JSONB NOT NULL,
  "price" INTEGER,
  "stock" INTEGER NOT NULL DEFAULT 0,
  "sku" TEXT
);
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "variantId" TEXT;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'OrderItem_variantId_fkey'
      AND conrelid = '"OrderItem"'::regclass
  ) THEN
    ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_variantId_fkey"
      FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
