import { ApiProperty } from '@nestjs/swagger';
import { PeriodDto } from './business.dto';

export class TopPromotionDto {
  @ApiProperty({ format: 'uuid' }) promotionId!: string;
  @ApiProperty() code!: string;
  @ApiProperty({ description: 'Orders it was used on, less those cancelled or refunded.' })
  redemptions!: number;
  @ApiProperty() discountPoysha!: number;
  @ApiProperty({ description: 'What those orders are worth, less refunds.' }) salesPoysha!: number;
}

export class PromotionReportDto {
  @ApiProperty({ type: PeriodDto }) period!: PeriodDto;
  @ApiProperty({ description: 'Codes customers can use now. Whatever the range.' })
  running!: number;
  @ApiProperty({ description: 'Of those, how many stop within seven days.' }) endingSoon!: number;
  @ApiProperty({ type: [TopPromotionDto], description: 'Most used in the period first.' })
  top!: TopPromotionDto[];
}
