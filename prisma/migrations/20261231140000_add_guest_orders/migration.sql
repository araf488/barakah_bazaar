-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "guest_email" TEXT,
ADD COLUMN     "guest_key" UUID,
ADD COLUMN     "guest_language" "Language",
ALTER COLUMN "user_id" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "orders_guest_key_key" ON "orders"("guest_key");

-- CreateIndex
CREATE INDEX "orders_phone_status_idx" ON "orders"("phone", "status");

