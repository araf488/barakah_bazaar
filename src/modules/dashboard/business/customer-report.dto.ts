import { ApiProperty } from '@nestjs/swagger';
import { PeriodDto } from './business.dto';

export class AbandonedCartsDto {
  @ApiProperty() count!: number;
  @ApiProperty({ description: 'At the price each item had when it was added.' })
  valuePoysha!: number;
}

export class CustomerReportDto {
  @ApiProperty({ type: PeriodDto }) period!: PeriodDto;
  @ApiProperty({ description: 'Ordered in the period and never before it.' }) firstTime!: number;
  @ApiProperty({ description: 'Ordered in the period and before it too.' }) returning!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Returning customers in percent of all who ordered. Null when nobody did.',
  })
  repeatRate!: number | null;
  @ApiProperty({
    type: AbandonedCartsDto,
    description: 'Baskets untouched for a day to a week, no order since. Whatever the range.',
  })
  abandonedCarts!: AbandonedCartsDto;
}

/** A new account. Whether it can be reached, never how: this carries no email or phone. */
export class NewCustomerDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) fullName!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty() emailVerified!: boolean;
  @ApiProperty() phoneVerified!: boolean;
}

export class NewCustomersDto {
  @ApiProperty({ type: [NewCustomerDto] }) items!: NewCustomerDto[];
}
