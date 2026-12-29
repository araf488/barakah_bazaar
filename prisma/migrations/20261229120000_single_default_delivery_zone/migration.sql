-- At most one default delivery zone. The default prices every address no other zone covers, so
-- two of them would leave that fee to row order.

-- Changes nothing unless two zones are already default: then the one switched on, and made
-- first, stays the default.
UPDATE "delivery_zones"
SET "is_default" = false, "updated_at" = now()
WHERE "is_default" AND "id" <> (
    SELECT "id" FROM "delivery_zones"
    WHERE "is_default"
    ORDER BY "is_active" DESC, "created_at", "id"
    LIMIT 1
);

-- CreateIndex
-- Partial, which schema.prisma cannot express. IF NOT EXISTS because a database first set up by
-- hand already has it under this name.
CREATE UNIQUE INDEX IF NOT EXISTS "delivery_zones_single_default" ON "delivery_zones"(("is_default")) WHERE "is_default";
