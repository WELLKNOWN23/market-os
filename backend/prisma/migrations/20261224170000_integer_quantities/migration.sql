-- Restore whole-number stock and sale quantities.
-- Fractional records were checked and removed before this migration.

ALTER TABLE "Product"
  ALTER COLUMN "stock" SET DEFAULT 0,
  ALTER COLUMN "stock" TYPE INTEGER USING "stock"::INTEGER;

ALTER TABLE "SaleItem"
  ALTER COLUMN "quantity" TYPE INTEGER USING "quantity"::INTEGER;
