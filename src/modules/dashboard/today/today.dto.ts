import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderStatus } from '../../../infra/prisma/prisma-client';

/** One delivery window running today, at one hub. Minutes are from Dhaka midnight. */
export class SlotTodayDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() label!: string;
  @ApiProperty() warehouse!: string;
  @ApiProperty() startMinute!: number;
  @ApiProperty() endMinute!: number;
  @ApiProperty({ description: 'Orders holding a place. Cancelled and refunded ones do not.' })
  booked!: number;
  @ApiProperty() capacity!: number;
  @ApiProperty({ description: 'Orders still to be sent out, unpaid online ones aside.' })
  open!: number;
  @ApiProperty({ description: 'Minutes left to order into it. Zero or less once closed.' })
  minutesToCutoff!: number;
  @ApiProperty({ description: 'Starts within the hour, or has started, with orders still open.' })
  atRisk!: boolean;
}

/** An order to send. Carries no customer name, phone or address: the warehouse reads it too. */
export class QueueItemDto {
  @ApiProperty({ format: 'uuid' }) orderId!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty({ enum: OrderStatus }) status!: OrderStatus;
  @ApiProperty({ description: 'Units to pick, across every line.' }) itemCount!: number;
  @ApiProperty({ description: 'The upazila or thana it goes to.' }) area!: string;
  @ApiProperty({ type: String, nullable: true }) slotLabel!: string | null;
  @ApiProperty({ description: 'Its delivery date has passed.' }) overdue!: boolean;
  @ApiProperty({ format: 'date-time' }) placedAt!: string;
}

export class QueueDto {
  @ApiProperty({ description: 'Every order waiting, not only those listed.' }) total!: number;
  @ApiProperty({ type: [QueueItemDto] }) items!: QueueItemDto[];
}

export class TodayDto {
  @ApiProperty({ format: 'date-time' }) generatedAt!: string;
  @ApiProperty({ type: [SlotTodayDto] }) slots!: SlotTodayDto[];
  @ApiProperty({ type: QueueDto }) queue!: QueueDto;
}

/** How many things are stuck. The payment counts are absent, not zero, for SUPPORT. */
export class ProblemsDto {
  @ApiProperty() unconfirmed!: number;
  @ApiProperty() pickingTooLong!: number;
  @ApiProperty() dispatchedTooLong!: number;
  @ApiProperty() failedMessages!: number;
  @ApiPropertyOptional() unpaidOnline?: number;
  @ApiPropertyOptional() heldPayments?: number;
  @ApiPropertyOptional() stuckRefunds?: number;
}

class StockLineDto {
  @ApiProperty({ format: 'uuid' }) productId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() variant!: string;
  @ApiProperty() warehouse!: string;
}

export class StockLevelDto extends StockLineDto {
  @ApiProperty({ description: 'On the shelf less what is reserved. Can be below zero.' })
  available!: number;
}

export class ExpiringBatchDto extends StockLineDto {
  @ApiProperty() quantity!: number;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
  @ApiProperty({ description: 'Expires within three days, or already has.' }) urgent!: boolean;
}

export class StockLevelListDto {
  @ApiProperty() total!: number;
  @ApiProperty({ type: [StockLevelDto] }) items!: StockLevelDto[];
}

export class ExpiringBatchListDto {
  @ApiProperty() total!: number;
  @ApiProperty({ type: [ExpiringBatchDto] }) items!: ExpiringBatchDto[];
}

export class StockAlertsDto {
  @ApiProperty({ type: StockLevelListDto }) outOfStock!: StockLevelListDto;
  @ApiProperty({ type: StockLevelListDto }) low!: StockLevelListDto;
  @ApiProperty({ type: ExpiringBatchListDto }) expiring!: ExpiringBatchListDto;
}

export class WaitingReviewsDto {
  @ApiProperty() waiting!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  oldestCreatedAt!: string | null;
}
