import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import {
  PaymentDirection,
  PaymentMethod,
  PaymentTransactionStatus,
} from '../../../infra/prisma/prisma-client';
import { TrimString } from '../../../common/dto/trim.decorator';
import { PaymentConstants, RefundClaimOutcome, RefundClaimOutcomes } from '../payment.constants';
import { RefundProgress } from '../refund-claim';

export class CollectCashDto {
  @ApiPropertyOptional({
    description:
      'Amount actually collected, in poysha. Omit to collect the full outstanding balance.',
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountPoysha?: number;

  @ApiPropertyOptional({ description: 'Free-text note, e.g. a receipt book number.' })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class RefundOrderDto {
  @ApiPropertyOptional({
    description: 'Amount to refund, in poysha. Omit to refund everything still captured.',
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountPoysha?: number;

  @ApiPropertyOptional({ description: 'Why the money is going back.' })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class PaymentQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pageSize?: number;

  @ApiPropertyOptional({
    enum: PaymentTransactionStatus,
    description: 'With `direction=REFUND`, `PENDING` lists online refunds that are not finished.',
  })
  @IsOptional()
  @IsEnum(PaymentTransactionStatus)
  status?: PaymentTransactionStatus;

  @ApiPropertyOptional({ enum: PaymentDirection })
  @IsOptional()
  @IsEnum(PaymentDirection)
  direction?: PaymentDirection;

  @ApiPropertyOptional({
    enum: Object.values(RefundProgress),
    description:
      'Online refunds that are not finished: `NEEDS_CHECK` for the ones only a person can finish, ' +
      '`ON_ITS_WAY` for the rest.',
  })
  @IsOptional()
  @IsIn(Object.values(RefundProgress))
  refundProgress?: RefundProgress;
}

export class ResolveRefundClaimDto {
  @ApiProperty({
    enum: Object.values(RefundClaimOutcomes),
    description:
      "What the provider's merchant portal shows for the charge: `refunded` completes the claim, " +
      '`not-refunded` releases it so the reconciliation sweep refunds it again.',
  })
  @IsIn(Object.values(RefundClaimOutcomes))
  outcome!: RefundClaimOutcome;

  @ApiPropertyOptional({
    description: "The provider's refund id from its merchant portal. Only with `refunded`.",
    maxLength: PaymentConstants.MaxRefundTransactionIdLength,
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(PaymentConstants.MaxRefundTransactionIdLength)
  refundTransactionId?: string;
}

export class RefundClaimResolutionDto {
  @ApiProperty() claimId!: string;
  @ApiProperty() orderId!: string;
  @ApiProperty({ enum: Object.values(RefundClaimOutcomes) }) outcome!: RefundClaimOutcome;
  @ApiProperty({ description: "Whether this resolution marked the order's payment REFUNDED." })
  orderRefunded!: boolean;
}

export class PaymentTransactionDto {
  @ApiProperty() id!: string;
  @ApiProperty() orderId!: string;
  @ApiProperty({ enum: PaymentMethod }) method!: PaymentMethod;
  @ApiProperty({ enum: PaymentDirection }) direction!: PaymentDirection;
  @ApiProperty({ enum: PaymentTransactionStatus }) status!: PaymentTransactionStatus;
  @ApiProperty({ description: 'Always positive. The direction says which way it went.' })
  amountPoysha!: number;
  @ApiPropertyOptional({ nullable: true }) gatewayReference!: string | null;
  @ApiPropertyOptional({
    nullable: true,
    description:
      "The provider's own id: the payment's on a CHARGE, the refund's on a REFUND. What staff search " +
      "the provider's merchant portal by.",
  })
  gatewayTransactionId!: string | null;
  @ApiPropertyOptional({ nullable: true }) failureReason!: string | null;
  @ApiProperty({
    enum: Object.values(RefundProgress),
    nullable: true,
    description:
      'Set only on an online refund that is not finished. `NEEDS_CHECK` is one the resolve route ' +
      'settles; the sweep is still seeing an `ON_ITS_WAY` one through.',
  })
  refundProgress!: RefundProgress | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  capturedAt!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class OrderPaymentSummaryDto {
  @ApiProperty() orderId!: string;
  @ApiProperty() totalPoysha!: number;
  @ApiProperty() capturedPoysha!: number;
  @ApiProperty() refundedPoysha!: number;
  @ApiProperty({ description: 'What is still owed: total minus captured, plus refunds.' })
  outstandingPoysha!: number;
  @ApiProperty({ type: [PaymentTransactionDto] }) transactions!: PaymentTransactionDto[];
}

export class PaymentListDto {
  @ApiProperty({ type: [PaymentTransactionDto] }) items!: PaymentTransactionDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
