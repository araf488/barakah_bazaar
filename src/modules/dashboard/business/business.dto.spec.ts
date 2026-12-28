import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DashboardRangeQueryDto } from './business.dto';

const parse = (query: Record<string, unknown>) => {
  const dto = plainToInstance(DashboardRangeQueryDto, query);
  return { range: dto.range, errors: validateSync(dto).map((error) => error.property) };
};

describe('DashboardRangeQueryDto', () => {
  it('covers 30 days when no range is asked for', () => {
    expect(parse({})).toEqual({ range: '30d', errors: [] });
  });

  it.each(['today', '7d', '30d', '90d'])('takes %s', (range) => {
    expect(parse({ range })).toEqual({ range, errors: [] });
  });

  it.each(['', '365d', 'TODAY', ['today', '7d'], 'constructor'])('refuses %j', (range) => {
    expect(parse({ range }).errors).toEqual(['range']);
  });
});
