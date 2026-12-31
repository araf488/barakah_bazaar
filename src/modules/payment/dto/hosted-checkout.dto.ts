import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '../../../infra/prisma/prisma-client';

/** Where to send the customer to pay, and how long the attempt stays open. */
export class CheckoutStartedDto {
  @ApiProperty({
    description: "The provider's hosted payment page. Send the customer's browser here.",
  })
  redirectUrl!: string;

  @ApiProperty({ description: 'Seconds the customer has to finish paying.' })
  expiresInSeconds!: number;
}

/** The smallest and largest order, both included, that may be paid online. */
export class OnlineAmountRangeDto {
  @ApiProperty({ example: 1_000 }) minPoysha!: number;
  @ApiProperty({ example: 50_000_000 }) maxPoysha!: number;
}

/**
 * The payment methods checkout may offer right now. Cash on delivery is always there; an online one
 * only when its provider is configured, since the noop gateway refuses every start.
 */
export class PaymentMethodsDto {
  @ApiProperty({ enum: PaymentMethod, isArray: true, example: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'] })
  methods!: PaymentMethod[];

  @ApiPropertyOptional({
    description:
      'What the online method takes. An order outside it is placed with cash on delivery only. ' +
      'Absent when there is no limit, or no online method.',
  })
  onlineAmountRange?: OnlineAmountRangeDto;

  @ApiPropertyOptional({
    description:
      "True while the online method runs on the provider's test site, where no real money moves. " +
      'Absent otherwise.',
  })
  testMode?: boolean;
}

/** Said to a provider's server once its notification was genuine and has been acted on. */
export class NotificationReceivedDto {
  @ApiProperty({ example: true }) received!: boolean;
}
