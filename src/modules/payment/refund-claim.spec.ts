import {
  PaymentDirection,
  PaymentMethod,
  PaymentTransactionStatus,
} from '../../infra/prisma/prisma-client';
import {
  isRefundFollowed,
  refundProgressOf,
  refundProgressWhere,
  stuckRefundCutoffs,
  stuckRefundWhere,
} from './refund-claim';

const NOW = Date.parse('2026-10-17T10:00:00.000Z');

describe('stuckRefundCutoffs', () => {
  it('gives an unanswered refund two minutes and an accepted one fourteen days', () => {
    expect(stuckRefundCutoffs(NOW)).toEqual({
      unansweredBefore: new Date('2026-10-17T09:58:00.000Z'),
      acceptedBefore: new Date('2026-10-03T10:00:00.000Z'),
    });
  });
});

describe('isRefundFollowed', () => {
  const accepted = {
    gatewayTransactionId: 'REF-7',
    failureReason: null,
    createdAt: new Date('2026-10-03T10:00:00.000Z'),
  };

  it.each([
    ['accepted, up to the fourteenth day', {}, true],
    ['overdue', { createdAt: new Date('2026-10-03T09:59:59.999Z') }, false],
    ['turned down', { failureReason: 'cancelled there' }, false],
    ['never answered', { gatewayTransactionId: null }, false],
  ])('one %s', (_case, overrides, followed) => {
    expect(isRefundFollowed({ ...accepted, ...overrides }, NOW)).toBe(followed);
  });
});

describe('refundProgressOf', () => {
  const pending = {
    method: PaymentMethod.SSLCOMMERZ,
    direction: PaymentDirection.REFUND,
    status: PaymentTransactionStatus.PENDING,
    gatewayTransactionId: 'REF-7' as string | null,
    failureReason: null as string | null,
    createdAt: new Date('2026-10-03T10:00:00.000Z'),
  };

  it.each([
    ['accepted, up to the fourteenth day', {}, 'ON_ITS_WAY'],
    ['by bKash too', { method: PaymentMethod.BKASH }, 'ON_ITS_WAY'],
    ['overdue', { createdAt: new Date('2026-10-03T09:59:59.999Z') }, 'NEEDS_CHECK'],
    ['turned down', { failureReason: 'cancelled there' }, 'NEEDS_CHECK'],
    [
      'asked for two minutes ago and not answered yet',
      { gatewayTransactionId: null, createdAt: new Date('2026-10-17T09:58:00.000Z') },
      'ON_ITS_WAY',
    ],
    [
      'never answered',
      { gatewayTransactionId: null, createdAt: new Date('2026-10-17T09:57:59.999Z') },
      'NEEDS_CHECK',
    ],
    ['finished', { status: PaymentTransactionStatus.CAPTURED }, null],
    ['paid back in cash', { method: PaymentMethod.CASH_ON_DELIVERY }, null],
    ['not a refund', { direction: PaymentDirection.CHARGE }, null],
  ])('one %s', (_case, overrides, progress) => {
    expect(refundProgressOf({ ...pending, ...overrides }, NOW)).toBe(progress);
  });
});

describe('refundProgressWhere', () => {
  const online = {
    method: { in: ['BKASH', 'SSLCOMMERZ'] },
    direction: 'REFUND',
    status: 'PENDING',
  };
  const stuck = [
    { gatewayTransactionId: null, createdAt: { lt: new Date('2026-10-17T09:58:00.000Z') } },
    {
      gatewayTransactionId: { not: null },
      createdAt: { lt: new Date('2026-10-03T10:00:00.000Z') },
    },
    { failureReason: { not: null } },
  ];

  it('asks for the refunds a person must finish, as the dashboard counts them', () => {
    expect(refundProgressWhere('NEEDS_CHECK', NOW)).toEqual({ ...online, OR: stuck });
    expect(stuckRefundWhere(stuckRefundCutoffs(NOW))).toEqual({ ...online, OR: stuck });
  });

  it('asks for every other unfinished refund as on its way', () => {
    expect(refundProgressWhere('ON_ITS_WAY', NOW)).toEqual({ ...online, NOT: { OR: stuck } });
  });
});
