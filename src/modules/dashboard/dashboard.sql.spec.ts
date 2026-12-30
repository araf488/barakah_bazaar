import { Prisma } from '../../infra/prisma/prisma-client';
import { countedOrder, dhakaBucket, refundedPoysha, within } from './dashboard.sql';

const PLACED_AT = Prisma.sql`o.placed_at`;

// What these fragments select is proved against Postgres in test/dashboard-sql.e2e-spec.ts.
describe('dashboard SQL fragments', () => {
  it.each([
    ['day', "to_char(o.placed_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD')"],
    ['hour', "to_char(o.placed_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dhaka', 'HH24')"],
  ] as const)('buckets by Dhaka %s', (bucket, text) => {
    expect(dhakaBucket(PLACED_AT, bucket).sql).toBe(text);
  });

  it('puts no parameter in a bucket, so SELECT and GROUP BY hold the same expression', () => {
    expect(dhakaBucket(PLACED_AT, 'day').values).toEqual([]);
    expect(dhakaBucket(PLACED_AT, 'hour').values).toEqual([]);
  });

  it('sends every value as a parameter', () => {
    const from = new Date('2026-12-27T18:00:00.000Z');
    const to = new Date('2026-12-28T02:00:00.000Z');

    expect(within(PLACED_AT, from, to).values).toEqual([from, to]);
    expect(countedOrder().values).toEqual([
      'CANCELLED',
      'REFUNDED',
      'REFUNDED',
      'BKASH',
      'SSLCOMMERZ',
      'PENDING',
      'FAILED',
    ]);
    expect(refundedPoysha().values).toEqual(['REFUND', 'CAPTURED']);
  });
});
