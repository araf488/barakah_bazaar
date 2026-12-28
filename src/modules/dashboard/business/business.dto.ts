import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import {
  DashboardBucket,
  DashboardRange,
  DashboardRangeDays,
  DefaultDashboardRange,
} from '../dashboard.constants';

const RANGES = Object.keys(DashboardRangeDays);

export class DashboardRangeQueryDto {
  @ApiPropertyOptional({ enum: RANGES, default: DefaultDashboardRange })
  @IsOptional()
  @IsIn(RANGES)
  range: DashboardRange = DefaultDashboardRange;
}

/** What the numbers cover, so that the portal never works a period out for itself. */
export class PeriodDto {
  @ApiProperty({ enum: RANGES }) range!: DashboardRange;
  @ApiProperty({ enum: ['hour', 'day'], description: 'What one step of a trend stands for.' })
  bucket!: DashboardBucket;
  @ApiProperty({ format: 'date-time' }) from!: string;
  @ApiProperty({ format: 'date-time' }) to!: string;
  @ApiProperty({ format: 'date-time' }) previousFrom!: string;
  @ApiProperty({ format: 'date-time' }) previousTo!: string;
}

/** A number, and the same number for the period before. */
export class MetricDto {
  @ApiProperty() current!: number;
  @ApiProperty() previous!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'To one decimal. Null when the period before was zero.',
  })
  changePercent!: number | null;
}
