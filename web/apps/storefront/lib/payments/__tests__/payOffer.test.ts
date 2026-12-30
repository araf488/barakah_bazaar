import { beforeEach, describe, expect, it, vi } from 'vitest';

import { order } from '../../../test/checkout';

vi.mock('../methods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../methods')>()),
  getPaymentOffer: vi.fn(),
}));

const { payOfferFor } = await import('../payOffer');
const { getPaymentOffer } = await import('../methods');

const RANGE = { minPoysha: 1_000, maxPoysha: 50_000_000 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPaymentOffer).mockResolvedValue({
    methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
    onlineRange: RANGE,
  });
});

describe('payOfferFor', () => {
  it('waits for the money of an online order, without asking what the shop takes', async () => {
    await expect(payOfferFor(order({ paymentMethod: 'SSLCOMMERZ' }))).resolves.toBe('waiting');
    expect(getPaymentOffer).not.toHaveBeenCalled();
  });

  it('lets a cash order be paid online instead', async () => {
    await expect(payOfferFor(order())).resolves.toBe('insteadOfCash');
    await expect(payOfferFor(order({ status: 'PICKING' }))).resolves.toBe('insteadOfCash');
  });

  it('offers nothing once the rider has it, or it is paid or cancelled', async () => {
    await expect(payOfferFor(order({ status: 'DISPATCHED' }))).resolves.toBeNull();
    await expect(payOfferFor(order({ paymentStatus: 'PAID' }))).resolves.toBeNull();
    await expect(payOfferFor(order({ status: 'CANCELLED' }))).resolves.toBeNull();
  });

  it('offers nothing for a cash order while the shop takes cash alone', async () => {
    vi.mocked(getPaymentOffer).mockResolvedValue({
      methods: ['CASH_ON_DELIVERY'],
      onlineRange: null,
    });
    await expect(payOfferFor(order())).resolves.toBeNull();
  });

  it('offers nothing for a cash order the online method is too small or too large for', async () => {
    await expect(payOfferFor(order({ totalPoysha: 999 }))).resolves.toBeNull();
    await expect(payOfferFor(order({ totalPoysha: 50_000_001 }))).resolves.toBeNull();
    await expect(payOfferFor(order({ totalPoysha: 1_000 }))).resolves.toBe('insteadOfCash');
  });
});
