import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CartModule } from '../cart/cart.module';
import { GeoModule } from '../geo/geo.module';
import { InventoryModule } from '../inventory/inventory.module';
import { UserModule } from '../user/user.module';
import { AdminOrderController } from './admin-order.controller';
import { GuestOrderController } from './guest-order.controller';
import { GuestOrderService } from './guest-order.service';
import { OrderAnnouncer } from './order-announcer';
import { OrderController } from './order.controller';
import { OrderPlacement } from './order-placement';
import { OrderRepository } from './order.repository';
import { DeliveryModule } from '../delivery/delivery.module';
import { NotificationModule } from '../notification/notification.module';
import { PromotionModule } from '../promotion/promotion.module';
import { CheckoutSources } from './checkout-sources';
import { OrderService } from './order.service';
import { PaymentOptions } from './payment-options';
import { ReservationSweeper } from './reservation-sweeper.service';

/**
 * Checkout and order lifecycle.
 *
 * Depends on cart, address and inventory because checkout is where all three are re-proven:
 * the basket re-priced, the address re-proved to be the caller's, and stock re-checked before
 * anything is written.
 */
@Module({
  imports: [
    AuthModule,
    CartModule,
    UserModule,
    InventoryModule,
    GeoModule,
    NotificationModule,
    DeliveryModule,
    PromotionModule,
  ],
  controllers: [OrderController, GuestOrderController, AdminOrderController],
  providers: [
    OrderService,
    GuestOrderService,
    OrderPlacement,
    OrderAnnouncer,
    OrderRepository,
    CheckoutSources,
    PaymentOptions,
    ReservationSweeper,
  ],
  exports: [OrderService],
})
export class OrderModule {}
