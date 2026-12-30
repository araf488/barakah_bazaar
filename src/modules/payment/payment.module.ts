import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import { AdminModule } from '../admin/admin.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationModule } from '../notification/notification.module';
import { OrderRepository } from '../order/order.repository';
import { AdminPaymentController } from './admin-payment.controller';
import { HostedCheckoutController } from './hosted-checkout.controller';
import { HostedCheckoutService } from './hosted-checkout.service';
import { PaymentReconciliationSweeper } from './payment-reconciliation.sweeper';
import { BkashController } from './bkash.controller';
import { createPaymentGateway } from './gateways/payment-gateway.factory';
import { PaymentConstants, PaymentTokens } from './payment.constants';
import { PaymentRepository } from './payment.repository';
import { PaymentService } from './payment.service';
import { SslcommerzController } from './sslcommerz.controller';

/**
 * The money ledger.
 *
 * The gateway defaults to NoopPaymentGateway, which **refuses** every charge rather than
 * reporting success. Cash on delivery is unaffected — it never goes through a gateway — so a
 * fresh clone with no merchant account can still take, record and refund real orders.
 *
 * OrderRepository is provided directly rather than by importing OrderModule, for the same
 * reason as NotificationModule: the order module will eventually read payment state, and
 * importing it back would be a cycle. NotificationModule itself is safe to import: it depends
 * on neither this module nor OrderModule, and a captured online payment sends its CONFIRMED SMS.
 * AdminModule is imported for its AuditLogRepository: resolving a stuck refund claim is audited
 * in the same transaction as the write, and AdminModule imports neither this module nor orders.
 */
@Module({
  imports: [AuthModule, NotificationModule, AdminModule],
  controllers: [
    AdminPaymentController,
    HostedCheckoutController,
    BkashController,
    SslcommerzController,
  ],
  providers: [
    PaymentService,
    HostedCheckoutService,
    PaymentReconciliationSweeper,
    PaymentRepository,
    OrderRepository,
    {
      provide: PaymentTokens.PaymentGateway,
      inject: [ConfigService, PinoLogger],
      useFactory: createPaymentGateway,
    },
  ],
  exports: [PaymentService],
})
export class PaymentModule {
  /** Re-exported so consumers do not import the constants file directly. */
  static readonly constants = PaymentConstants;
}
