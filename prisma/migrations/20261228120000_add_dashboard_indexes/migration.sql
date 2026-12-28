-- Reads behind the staff dashboard: orders by day, and staff activity newest first.
-- CreateIndex
CREATE INDEX "orders_placed_at_idx" ON "orders"("placed_at");

-- CreateIndex
CREATE INDEX "orders_delivered_at_idx" ON "orders"("delivered_at");

-- CreateIndex
CREATE INDEX "orders_delivery_date_idx" ON "orders"("delivery_date");

-- CreateIndex
CREATE INDEX "order_events_actor_id_created_at_idx" ON "order_events"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "order_events_created_at_idx" ON "order_events"("created_at");

-- CreateIndex
CREATE INDEX "stock_movements_actor_id_created_at_idx" ON "stock_movements"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "promotion_redemptions_created_at_idx" ON "promotion_redemptions"("created_at");
