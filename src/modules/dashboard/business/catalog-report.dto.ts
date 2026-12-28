import { ApiProperty } from '@nestjs/swagger';
import { MetricDto, PeriodDto } from './business.dto';

const BEFORE_DISCOUNTS = 'Before order-level discounts and partial refunds.';

export class TopProductDto {
  @ApiProperty({ format: 'uuid' }) productId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: MetricDto }) units!: MetricDto;
  @ApiProperty({ type: MetricDto, description: BEFORE_DISCOUNTS }) salesPoysha!: MetricDto;
}

export class CategorySalesDto {
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: BEFORE_DISCOUNTS }) salesPoysha!: number;
}

export class NotSellingDto {
  @ApiProperty({ format: 'uuid' }) productId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'Units free to sell, across every hub.' }) available!: number;
}

export class NotSellingListDto {
  @ApiProperty() total!: number;
  @ApiProperty({ type: [NotSellingDto] }) items!: NotSellingDto[];
}

export class LowRatingDto {
  @ApiProperty({ format: 'uuid' }) reviewId!: string;
  @ApiProperty() productName!: string;
  @ApiProperty() rating!: number;
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
}

export class RatingsDto {
  @ApiProperty({ type: Number, nullable: true, description: 'To one decimal. Null without any.' })
  average!: number | null;
  @ApiProperty() count!: number;
  @ApiProperty({ type: [LowRatingDto], description: 'The newest of two stars or fewer.' })
  low!: LowRatingDto[];
}

export class CatalogReportDto {
  @ApiProperty({ type: PeriodDto }) period!: PeriodDto;
  @ApiProperty({ type: [TopProductDto], description: 'By sales, best first.' })
  topProducts!: TopProductDto[];
  @ApiProperty({ type: [CategorySalesDto], description: 'By sales, best first.' })
  categories!: CategorySalesDto[];
  @ApiProperty({
    type: NotSellingListDto,
    description: 'On sale and in stock, none sold in the last 30 days. Whatever the range.',
  })
  notSelling!: NotSellingListDto;
  @ApiProperty({ type: RatingsDto, description: 'Published reviews written in the period.' })
  ratings!: RatingsDto;
}
