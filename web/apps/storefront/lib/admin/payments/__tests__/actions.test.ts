import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));
vi.mock('../api', () => ({
  staffPaymentsApi: {
    approve: vi.fn(),
    collectCash: vi.fn(),
    refund: vi.fn(),
    resolveClaim: vi.fn(),
  },
}));

const { approvePaymentAction, collectCashAction, refundOrderAction, resolveClaimAction } =
  await import('../actions');
const { staffCaller } = await import('../../session');
const { staffPaymentsApi } = await import('../api');
const { refresh } = await import('next/cache');

const CALLER = { deviceId: 'd', accessToken: 'at' };
const IDLE = { status: 'idle' } as const;
const OK = { ok: true, data: {} as never } as const;
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(staffCaller).mockResolvedValue(CALLER);
});

describe('collectCashAction', () => {
  it('records the amount typed in taka as poysha, with the note', async () => {
    vi.mocked(staffPaymentsApi.collectCash).mockResolvedValue(OK);

    await expect(
      collectCashAction(IDLE, form({ orderId: 'o1', amount: '1250.50', note: ' Rider Karim ' })),
    ).resolves.toMatchObject({ status: 'done' });
    expect(staffPaymentsApi.collectCash).toHaveBeenCalledWith(CALLER, 'o1', 125050, 'Rider Karim');
    expect(refresh).toHaveBeenCalled();
  });

  it('leaves an empty amount to the API, which takes the whole balance', async () => {
    vi.mocked(staffPaymentsApi.collectCash).mockResolvedValue(OK);

    await collectCashAction(IDLE, form({ orderId: 'o1', amount: '', note: '' }));

    expect(staffPaymentsApi.collectCash).toHaveBeenCalledWith(CALLER, 'o1', null, null);
  });

  it.each(['0', '-10', '12,50', 'ten'])(
    'refuses the amount %j without calling the API',
    async (amount) => {
      await expect(collectCashAction(IDLE, form({ orderId: 'o1', amount }))).resolves.toMatchObject(
        {
          message: 'Enter an amount in taka, such as 1250 or 1250.50.',
        },
      );
      expect(staffPaymentsApi.collectCash).not.toHaveBeenCalled();
    },
  );

  it('refuses a note over 200 characters', async () => {
    await expect(
      collectCashAction(IDLE, form({ orderId: 'o1', amount: '10', note: 'x'.repeat(201) })),
    ).resolves.toMatchObject({ message: 'Keep it to 200 characters.' });
  });
});

describe('approvePaymentAction', () => {
  it('approves the order’s payment and draws the page again', async () => {
    vi.mocked(staffPaymentsApi.approve).mockResolvedValue(OK);

    await expect(approvePaymentAction(IDLE, form({ orderId: 'o1' }))).resolves.toMatchObject({
      status: 'done',
    });
    expect(staffPaymentsApi.approve).toHaveBeenCalledWith(CALLER, 'o1');
    expect(refresh).toHaveBeenCalled();
  });

  it('shows the API’s reason when refused, and does not redraw', async () => {
    const message = 'The payment for this order is not waiting for approval. Reload the order.';
    vi.mocked(staffPaymentsApi.approve).mockResolvedValue({ ok: false, status: 409, message });

    await expect(approvePaymentAction(IDLE, form({ orderId: 'o1' }))).resolves.toMatchObject({
      status: 'error',
      message,
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('calls nothing without an order or a staff session', async () => {
    await expect(approvePaymentAction(IDLE, form({}))).resolves.toMatchObject({
      message: 'Something in the form is not right. Reload the page and try again.',
    });
    vi.mocked(staffCaller).mockResolvedValue(null);
    await expect(approvePaymentAction(IDLE, form({ orderId: 'o1' }))).resolves.toMatchObject({
      message: 'Your session has ended. Sign in again to continue.',
    });
    expect(staffPaymentsApi.approve).not.toHaveBeenCalled();
  });
});

describe('refundOrderAction', () => {
  it('refunds with the reason, and shows the API’s reason when refused', async () => {
    vi.mocked(staffPaymentsApi.refund).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'This order has no captured payment to refund.',
    });

    await expect(
      refundOrderAction(IDLE, form({ orderId: 'o1', amount: '', reason: 'Spoiled' })),
    ).resolves.toMatchObject({
      status: 'error',
      message: 'This order has no captured payment to refund.',
    });
    expect(staffPaymentsApi.refund).toHaveBeenCalledWith(CALLER, 'o1', null, 'Spoiled');
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    [
      'PENDING',
      'The provider accepted the refund and it is on its way. It is marked completed here once the money has gone back.',
    ],
    ['CAPTURED', undefined],
  ])('after a %s refund, adds: %s', async (status, message) => {
    vi.mocked(staffPaymentsApi.refund).mockResolvedValue({
      ok: true,
      data: { status } as never,
    });

    const state = await refundOrderAction(IDLE, form({ orderId: 'o1', amount: '', reason: '' }));

    expect(state).toEqual({ status: 'done', at: expect.any(Number), message });
    expect(refresh).toHaveBeenCalled();
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(
      refundOrderAction(IDLE, form({ orderId: 'o1', amount: '5' })),
    ).resolves.toMatchObject({
      message: 'Your session has ended. Sign in again to continue.',
    });
  });
});

describe('resolveClaimAction', () => {
  it('settles a refunded claim with the provider’s refund id', async () => {
    vi.mocked(staffPaymentsApi.resolveClaim).mockResolvedValue(OK);

    await expect(
      resolveClaimAction(
        IDLE,
        form({ claimId: 'c1', outcome: 'refunded', refundTransactionId: ' TRX9 ' }),
      ),
    ).resolves.toMatchObject({ status: 'done' });
    expect(staffPaymentsApi.resolveClaim).toHaveBeenCalledWith(CALLER, 'c1', 'refunded', 'TRX9');
  });

  it.each([
    [
      { claimId: 'c1', outcome: 'maybe' },
      'Something in the form is not right. Reload the page and try again.',
    ],
    [
      { claimId: 'c1', outcome: 'not-refunded', refundTransactionId: 'TRX9' },
      'Give a refund transaction ID only when the refund was made.',
    ],
    [
      { claimId: 'c1', outcome: 'refunded', refundTransactionId: 'x'.repeat(65) },
      'A refund transaction ID is at most 64 characters.',
    ],
  ])('refuses %o without calling the API', async (fields, message) => {
    await expect(resolveClaimAction(IDLE, form(fields))).resolves.toMatchObject({ message });
    expect(staffPaymentsApi.resolveClaim).not.toHaveBeenCalled();
  });

  it('answers a role that may not settle claims with a fixed sentence', async () => {
    vi.mocked(staffPaymentsApi.resolveClaim).mockResolvedValue({
      ok: false,
      status: 403,
      message: 'Forbidden',
    });

    await expect(
      resolveClaimAction(IDLE, form({ claimId: 'c1', outcome: 'not-refunded' })),
    ).resolves.toMatchObject({ message: 'Your role cannot do this.' });
  });
});
