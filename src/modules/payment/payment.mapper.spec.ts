import { PaymentTransaction } from '../../infra/prisma/prisma-client';
import { PaymentMapper } from './payment.mapper';

const NOW = new Date('2026-10-17T10:00:00.000Z');

const refund = (overrides: Partial<PaymentTransaction> = {}): PaymentTransaction => ({
  id: 'pay-1',
  orderId: 'ord-1',
  method: 'SSLCOMMERZ',
  direction: 'REFUND',
  status: 'PENDING',
  amountPoysha: 256000n,
  gatewayReference: 'REF-7',
  gatewayTransactionId: 'REF-7',
  collectedBy: 'staff-1',
  failureReason: null,
  capturedAt: null,
  createdAt: new Date('2026-10-16T10:00:00.000Z'),
  updatedAt: new Date('2026-10-16T10:00:00.000Z'),
  ...overrides,
});

describe('PaymentMapper.toDto', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW }));
  afterEach(() => jest.useRealTimers());

  it('says where an unfinished online refund stands, and never who took the money', () => {
    expect(PaymentMapper.toDto(refund())).toEqual({
      id: 'pay-1',
      orderId: 'ord-1',
      method: 'SSLCOMMERZ',
      direction: 'REFUND',
      status: 'PENDING',
      amountPoysha: 256000,
      gatewayReference: 'REF-7',
      gatewayTransactionId: 'REF-7',
      failureReason: null,
      refundProgress: 'ON_ITS_WAY',
      capturedAt: null,
      createdAt: '2026-10-16T10:00:00.000Z',
    });
    expect(PaymentMapper.toDto(refund({ failureReason: 'cancelled' })).refundProgress).toBe(
      'NEEDS_CHECK',
    );
  });

  it('says nothing about a refund that is finished', () => {
    const done = refund({ status: 'CAPTURED', capturedAt: NOW });

    expect(PaymentMapper.toDto(done)).toMatchObject({
      refundProgress: null,
      capturedAt: '2026-10-17T10:00:00.000Z',
    });
  });
});
