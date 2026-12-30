import { describe, expect, it } from 'vitest';

import type { Snapshot } from '../api';
import { changesOf, summaryOf } from '../changes';
import { valueText } from '../values';

const NAMES = { 'h-1': 'Mirpur Hub', 'h-2': 'Uttara Hub', 'c-1': 'Rice', 'u-1': 'Nadia Islam' };

const diff = (before: Snapshot, after: Snapshot, targetLabel: string | null = 'Miniket Rice') =>
  changesOf({ before, after, targetLabel, entityId: 'record-1' }, NAMES);
/** "Price: ৳450.00 > ৳480.00" for each change, to read a whole entry at once. */
const lines = (...args: Parameters<typeof diff>) =>
  diff(...args).map(({ label, before = '-', after = '-', fact }) =>
    fact === undefined ? `${label}: ${before} > ${after}` : `${label} = ${fact}`,
  );
const read = (field: string, value: unknown, side: Record<string, unknown> = {}) =>
  valueText(field, value, side, NAMES);

describe('what an entry changed', () => {
  it('lists only the fields that differ, in the words of the forms', () => {
    const before = {
      id: 'v-1',
      productId: 'p-1',
      nameEn: '5 kg',
      pricePoysha: 45_000,
      compareAtPricePoysha: null,
      isActive: true,
      ratingSum: 9,
      ratingCount: 2,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const after = {
      ...before,
      pricePoysha: 48_000,
      compareAtPricePoysha: 50_000,
      isActive: false,
      ratingSum: 14,
      ratingCount: 3,
      updatedAt: '2026-12-29T00:00:00.000Z',
    };

    expect(lines(before, after)).toEqual([
      'Price: ৳450.00 > ৳480.00',
      'Original price: Empty > ৳500.00',
      'Switched on: Yes > No',
    ]);
  });

  it('lists all that something new held, but not what was left empty', () => {
    const after = {
      id: 'z-1',
      nameEn: 'Gulshan',
      nameBn: null,
      feePoysha: 6_000,
      isDefault: false,
      rules: [{ id: 'r', division: 'Dhaka', district: 'Dhaka', unit: 'Gulshan' }],
    };

    expect(diff(null, after)).toEqual([
      { field: 'nameEn', label: 'Name in English', after: 'Gulshan' },
      { field: 'feePoysha', label: 'Delivery fee', after: '৳60.00' },
      { field: 'isDefault', label: 'Default', after: 'No' },
      { field: 'rules', label: 'Places', after: 'Gulshan, Dhaka' },
    ]);
  });

  it('lists what something removed had held', () => {
    expect(diff({ url: 'https://x/1.webp', productId: 'p-1' }, null)).toEqual([
      { field: 'url', label: 'Picture', before: 'https://x/1.webp' },
    ]);
  });

  it('tells what changed from what was only noted with it', () => {
    expect(
      lines({ orderPaymentStatus: 'PENDING' }, { orderPaymentStatus: 'PAID', amountPoysha: 9_000 }),
    ).toEqual(['Payment of the order: Awaiting payment > Paid', 'Amount = ৳90.00']);
    expect(lines({ status: 'PENDING' }, { orderRefunded: true })).toEqual([
      'Status: Pending > -',
      'Order refunded = Yes',
    ]);
  });

  it('gives values that could not be used once: their name says they were before', () => {
    expect(
      lines(
        { healedFrom: { staffRefreshIdleMinutes: 0 } },
        { healedFallbacks: ['staffRefreshIdleMinutes'] },
      ),
    ).toEqual([
      'Unusable values before = Staff signed out after no use for: 0 minutes',
      'Unusable values replaced = Staff signed out after no use for',
    ]);
  });

  it('names the hub of a change even though the hub did not change', () => {
    expect(
      diff({ warehouseId: 'h-1', reorderLevel: 5 }, { warehouseId: 'h-1', reorderLevel: null }),
    ).toEqual([
      { field: 'warehouseId', label: 'Hub', fact: 'Mirpur Hub' },
      { field: 'reorderLevel', label: 'Low-stock level', before: '5', after: 'Empty' },
    ]);
    expect(lines({ warehouseId: 'h-1' }, { warehouseId: 'h-2' })).toEqual([
      'Hub: Mirpur Hub > Uttara Hub',
    ]);
  });

  it('counts a list in another order as the same list', () => {
    expect(lines({ daysOfWeek: [1, 5] }, { daysOfWeek: [5, 1] })).toEqual([]);
    expect(lines({ storageTypes: ['AMBIENT'] }, { storageTypes: ['CHILLED', 'AMBIENT'] })).toEqual([
      'What it can store: Room temperature > Chilled, Room temperature',
    ]);
  });

  it('counts empty, missing and null as the same nothing', () => {
    expect(lines({ brand: null, area: '' }, { brand: '', slug: 'rice' })).toEqual([
      'Web address = rice',
    ]);
  });

  it('says which places a zone gained and lost, not all it has', () => {
    const place = (unit: string, id: string) => ({
      id,
      division: 'Dhaka',
      district: 'Dhaka',
      unit,
    });

    expect(
      diff(
        { rules: [place('Gulshan', '1'), place('Savar', '2')] },
        { rules: [place('Gulshan', '3'), place('Banani', '4')] },
      ),
    ).toEqual([
      { field: 'placesAdded', label: 'Places added', fact: 'Banani, Dhaka' },
      { field: 'placesRemoved', label: 'Places taken out', fact: 'Savar, Dhaka' },
    ]);
    expect(diff({ rules: [place('Savar', '1')] }, { rules: [place('Savar', '2')] })).toEqual([]);
  });

  it('shows the ids of what the entry could not name', () => {
    const after = { orderId: 'o-1', orderNumber: 'BB-1', amountPoysha: 100 };

    expect(lines(null, after, null)).toEqual([
      'Order id: - > o-1',
      'Order number: - > BB-1',
      'Amount: - > ৳1.00',
    ]);
    expect(lines(null, after, 'BB-1')).toEqual(['Amount: - > ৳1.00']);
  });

  it('puts ids nobody knows last, and leaves out the one the entry shows already', () => {
    expect(
      lines(null, { deviceId: 'd-1', sessionId: 'record-1', ipAddress: '103.4.145.0' }, null),
    ).toEqual(['Network address: - > 103.4.145.0', 'Device id: - > d-1']);
    expect(lines(null, { sessionId: 's-1', userAgent: 'Firefox' }, null)).toEqual([
      'Browser: - > Firefox',
      'Session id: - > s-1',
    ]);
  });

  it('reads an imported product and its packs as one record', () => {
    expect(
      lines(null, {
        product: { id: 'p-1', nameEn: 'Miniket Rice', categoryId: 'c-1' },
        variants: [
          { nameEn: '5 kg', sku: 'RICE-5', pricePoysha: 45_000 },
          { nameEn: '10 kg', sku: 'RICE-10', pricePoysha: 88_000 },
        ],
      } as Snapshot),
    ).toEqual([
      'Name in English: - > Miniket Rice',
      'Category: - > Rice',
      'Packs: - > 5 kg (RICE-5): ৳450.00; 10 kg (RICE-10): ৳880.00',
    ]);
  });

  it.each([null, ['x'], 'text'])('has nothing to list for %j', (side) => {
    expect(diff(side as Snapshot, null)).toEqual([]);
  });
});

describe('how a value reads', () => {
  it.each([
    ['startsAt', '2026-12-29T10:00:00.000Z', '29 Dec 2026, 4:00 pm'],
    ['startsAt', 'not a date', 'not a date'],
    ['staffRefreshIdleMinutes', 720, '12 hours'],
    ['cutoffMinutes', 90, '90 minutes'],
    ['emailVerificationGraceHours', 168, '7 days'],
    ['shelfLifeHours', 36, '36 hours'],
    ['refreshReuseGraceSeconds', 30, '30 seconds'],
    ['startMinute', 600, '10 am'],
    ['endMinute', 1440, '12 am'],
    ['daysOfWeek', [5, 6], 'Fri, Sat'],
    ['role', 'OPS', 'Operations'],
    ['role', 'CUSTOMER', 'Customer (no staff access)'],
    ['storageType', 'CHILLED', 'Chilled'],
    ['pricingMode', 'WEIGHT', 'By weight'],
    ['method', 'BKASH', 'bKash'],
    ['method', 'SSLCOMMERZ', 'SSLCommerz'],
    ['status', 'PUBLISHED', 'Published'],
    ['outcome', 'not-refunded', 'Not refunded'],
    ['reason', 'device_mismatch', 'Used from another device'],
    ['reason', 'something_new', 'Something new'],
    ['invitedBy', 'u-1', 'Nadia Islam'],
    ['invitedBy', 'u-9', 'u-9'],
    ['parentId', 'c-1', 'Rice'],
    ['sku', 'RICE_5', 'RICE_5'],
    ['capacity', 0, '0'],
    ['isActive', false, 'No'],
    ['nameBn', '', 'Empty'],
    ['storageTypes', [], 'Empty'],
    ['healedFallbacks', ['staffRefreshIdleMinutes'], 'Staff signed out after no use for'],
    [
      'healedFrom',
      { staffRefreshIdleMinutes: 0, accessTokenMinutes: null },
      'Staff signed out after no use for: 0 minutes; Session renewed every: Empty',
    ],
  ])('reads %s of %j as "%s"', (field, value, text) => {
    expect(read(field, value)).toBe(text);
  });

  it('reads a discount by the type of its code', () => {
    expect(read('value', 10, { type: 'PERCENTAGE' })).toBe('10%');
    expect(read('value', 10_000, { type: 'FIXED_AMOUNT' })).toBe('৳100.00');
    expect(read('value', 0, { type: 'FREE_DELIVERY' })).toBe('0');
  });

  it('names a field nobody gave a label by its own name', () => {
    expect(lines({}, { bagFeeWaived: true })).toEqual(['Bag fee waived = Yes']);
  });
});

describe('what an entry’s fold says', () => {
  const summary = (before: Snapshot, after: Snapshot) => summaryOf(diff(before, after));

  it('names up to three changed fields', () => {
    expect(summary({ sku: 'a' }, { sku: 'b' })).toBe('Changed: SKU');
    expect(summary({ sku: 'a', slug: 'a', area: 'a' }, { sku: 'b', slug: 'b', area: 'b' })).toBe(
      'Changed: SKU, Web address, Area',
    );
    expect(
      summary(
        { sku: 'a', slug: 'a', area: 'a', brand: 'a' },
        { sku: 'b', slug: 'b', area: 'b', brand: 'b' },
      ),
    ).toBe('Changed: SKU, Web address, Area and 1 more');
  });

  it('leaves out what was only noted with the change', () => {
    expect(
      summary(
        { orderPaymentStatus: 'PENDING' },
        { orderPaymentStatus: 'PAID', method: 'CASH_ON_DELIVERY', amountPoysha: 100 },
      ),
    ).toBe('Changed: Payment of the order');
    expect(summary({ status: 'PENDING', amountPoysha: 100 }, { orderRefunded: true })).toBe(
      'Details',
    );
  });

  it('names the places a zone gained and lost', () => {
    const rules = (unit: string) => [{ id: unit, division: 'Dhaka', district: 'Dhaka', unit }];

    expect(summary({ rules: rules('Savar') }, { rules: rules('Gulshan') })).toBe(
      'Changed: Places added, Places taken out',
    );
  });

  it('leaves out the hub that only says where', () => {
    expect(
      summary({ warehouseId: 'h-1', reorderLevel: 1 }, { warehouseId: 'h-1', reorderLevel: 2 }),
    ).toBe('Changed: Low-stock level');
  });

  it('says only that there is more for a whole record, or when nothing differs', () => {
    expect(summary(null, { sku: 'a' })).toBe('Details');
    expect(summary({ sku: 'a' }, null)).toBe('Details');
    expect(summary({ sku: 'a' }, { sku: 'a' })).toBe('Details');
  });
});
