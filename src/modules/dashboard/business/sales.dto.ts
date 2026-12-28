import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '../../../infra/prisma/prisma-client';
import { MetricDto, PeriodDto } from './business.dto';

const MONEY_ROLES_ONLY = 'In poysha. Absent for a role that may not see money.';

/** One step of the trend, beside the matching step of the period before. */
export class SalesTrendPointDto {
  @ApiProperty({ description: 'The Dhaka day, `YYYY-MM-DD`, or hour, `HH`.' }) key!: string;
  @ApiProperty() previousKey!: string;
  @ApiProperty() orders!: number;
  @ApiProperty() previousOrders!: number;
  @ApiPropertyOptional({ description: MONEY_ROLES_ONLY }) salesPoysha?: number;
  @ApiPropertyOptional({ description: MONEY_ROLES_ONLY }) previousSalesPoysha?: number;
}

export class PaymentShareDto {
  @ApiProperty({ enum: PaymentMethod }) method!: PaymentMethod;
  @ApiProperty() orders!: number;
  @ApiPropertyOptional({ description: MONEY_ROLES_ONLY }) salesPoysha?: number;
}

export class SalesAreaDto {
  @ApiProperty() district!: string;
  @ApiProperty() upazila!: string;
  @ApiProperty() orders!: number;
}

/**
 * How selling is going. The money fields are absent, not zero, for operations: they run the
 * orders and are not shown what the shop earns.
 */
export class SalesDto {
  @ApiProperty({ type: PeriodDto }) period!: PeriodDto;
  @ApiProperty({ type: MetricDto }) orders!: MetricDto;
  @ApiProperty({
    type: MetricDto,
    description: 'Percent of the orders placed that were since cancelled or refunded.',
  })
  cancellationRate!: MetricDto;
  @ApiProperty({ type: [SalesTrendPointDto] }) trend!: SalesTrendPointDto[];
  @ApiProperty({ type: [PaymentShareDto] }) payments!: PaymentShareDto[];
  @ApiProperty({ type: [Number], description: 'Orders by Dhaka hour of the day, 0 to 23.' })
  hours!: number[];
  @ApiProperty({ type: [SalesAreaDto] }) areas!: SalesAreaDto[];
  @ApiPropertyOptional({ type: MetricDto, description: MONEY_ROLES_ONLY }) salesPoysha?: MetricDto;
  @ApiPropertyOptional({ type: MetricDto, description: `${MONEY_ROLES_ONLY} Zero without orders.` })
  averageOrderPoysha?: MetricDto;
  @ApiPropertyOptional({ type: MetricDto, description: 'Absent for operations.' })
  newCustomers?: MetricDto;
}
