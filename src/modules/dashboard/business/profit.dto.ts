import { ApiProperty } from '@nestjs/swagger';
import { PeriodDto } from './business.dto';

/** An estimate of gross profit, not accounts: see `coveragePercent` before trusting it. */
export class ProfitDto {
  @ApiProperty({ type: PeriodDto }) period!: PeriodDto;
  @ApiProperty({ description: 'Items on the orders delivered, less discounts and refunds.' })
  revenuePoysha!: number;
  @ApiProperty({ description: 'What those units cost to buy, where that is known.' })
  costPoysha!: number;
  @ApiProperty({ description: 'Revenue less cost. Too high while coverage is under 100.' })
  profitPoysha!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Percent of units delivered whose purchase cost is known. 0 only when none is, 100 only ' +
      'when all are, null when nothing was delivered.',
  })
  coveragePercent!: number | null;
}
