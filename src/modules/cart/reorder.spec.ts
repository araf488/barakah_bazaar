import { OrderedLine } from './cart.repository';
import { planReorder } from './reorder';

const NOW = new Date('2026-12-31T06:00:00.000Z');

const ordered = (
  variantId: string,
  quantity: number,
  {
    isActive = true,
    productActive = true,
    publishedAt = new Date('2026-01-01'),
  }: { isActive?: boolean; productActive?: boolean; publishedAt?: Date | null } = {},
): OrderedLine => ({
  variantId,
  quantity,
  productNameEn: `Product ${variantId}`,
  productNameBn: `পণ্য ${variantId}`,
  variantNameEn: '1 kg',
  variant: { isActive, pricePoysha: 125000n, product: { isActive: productActive, publishedAt } },
});

const plan = (
  lines: OrderedLine[],
  held: [string, number][] = [],
  available: [string, number][] = [['v1', 50]],
) => planReorder(lines, { held: new Map(held), available: new Map(available), now: NOW });

describe('planReorder', () => {
  it('adds what the order held, at today’s price', () => {
    expect(plan([ordered('v1', 3)])).toEqual({
      additions: [{ variantId: 'v1', quantity: 3, unitPricePoysha: 125000n }],
      shortfalls: [],
    });
  });

  it('tops up what is already there, so asking twice does not double it', () => {
    expect(plan([ordered('v1', 3)], [['v1', 1]]).additions).toEqual([
      { variantId: 'v1', quantity: 2, unitPricePoysha: 125000n },
    ]);
    expect(plan([ordered('v1', 3)], [['v1', 3]])).toEqual({ additions: [], shortfalls: [] });
    expect(plan([ordered('v1', 3)], [['v1', 8]])).toEqual({ additions: [], shortfalls: [] });
  });

  it('adds what is left when there is less than last time, and says how many', () => {
    expect(plan([ordered('v1', 5)], [], [['v1', 2]])).toEqual({
      additions: [{ variantId: 'v1', quantity: 2, unitPricePoysha: 125000n }],
      shortfalls: [
        {
          productNameEn: 'Product v1',
          productNameBn: 'পণ্য v1',
          variantNameEn: '1 kg',
          orderedQuantity: 5,
          basketQuantity: 2,
        },
      ],
    });
  });

  it.each([
    ['its size is off sale', { isActive: false }],
    ['its product is off sale', { productActive: false }],
    ['it was unpublished', { publishedAt: null }],
    ['it is not published yet', { publishedAt: new Date('2027-01-01') }],
  ])('leaves a line out when %s, and reports it', (_why, state) => {
    const { additions, shortfalls } = plan([ordered('v1', 2, state)]);

    expect(additions).toEqual([]);
    expect(shortfalls).toMatchObject([{ orderedQuantity: 2, basketQuantity: 0 }]);
  });

  it('reports a line nobody has stock of', () => {
    expect(plan([ordered('v9', 1)]).shortfalls).toMatchObject([
      { productNameEn: 'Product v9', basketQuantity: 0 },
    ]);
  });

  it('stops at the basket’s 100 lines, but still tops up what is in it', () => {
    const full = Array.from({ length: 99 }, (_, i): [string, number] => [`old-${i}`, 1]);
    const { additions, shortfalls } = plan(
      [ordered('v1', 1), ordered('v2', 1), ordered('old-3', 2)],
      full,
      [
        ['v1', 9],
        ['v2', 9],
        ['old-3', 9],
      ],
    );

    expect(additions.map(({ variantId, quantity }) => [variantId, quantity])).toEqual([
      ['v1', 1],
      ['old-3', 1],
    ]);
    expect(shortfalls.map((line) => line.productNameEn)).toEqual(['Product v2']);
  });
});
