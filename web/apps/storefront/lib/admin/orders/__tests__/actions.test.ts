import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));
vi.mock('../api', () => ({ staffOrdersApi: { transition: vi.fn() } }));

const { transitionOrderAction } = await import('../actions');
const { staffCaller } = await import('../../session');
const { staffOrdersApi } = await import('../api');
const { refresh } = await import('next/cache');

const CALLER = { deviceId: 'd', accessToken: 'at' };
const IDLE = { status: 'idle' } as const;
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(staffCaller).mockResolvedValue(CALLER);
});

describe('transitionOrderAction', () => {
  it('moves the order with the trimmed note and draws the page again', async () => {
    vi.mocked(staffOrdersApi.transition).mockResolvedValue({ ok: true, data: {} as never });

    await expect(
      transitionOrderAction(IDLE, form({ orderId: 'o1', status: 'PICKING', note: ' Packed ' })),
    ).resolves.toMatchObject({ status: 'done' });
    expect(staffOrdersApi.transition).toHaveBeenCalledWith(
      CALLER,
      'o1',
      'PICKING',
      'Packed',
      false,
    );
    expect(refresh).toHaveBeenCalled();
  });

  it('sends no note when the field is empty', async () => {
    vi.mocked(staffOrdersApi.transition).mockResolvedValue({ ok: true, data: {} as never });

    await transitionOrderAction(IDLE, form({ orderId: 'o1', status: 'CONFIRMED', note: '  ' }));

    expect(staffOrdersApi.transition).toHaveBeenCalledWith(CALLER, 'o1', 'CONFIRMED', null, false);
  });

  it.each([
    ['CONFIRMED', true],
    ['CANCELLED', false],
  ])('moving to %s with the call ticked says the customer was called: %s', async (status, says) => {
    vi.mocked(staffOrdersApi.transition).mockResolvedValue({ ok: true, data: {} as never });

    await transitionOrderAction(IDLE, form({ orderId: 'o1', status, calledCustomer: 'on' }));

    expect(staffOrdersApi.transition).toHaveBeenCalledWith(CALLER, 'o1', status, null, says);
  });

  it.each([
    [
      { orderId: '', status: 'PICKING' },
      'Something in the form is not right. Reload the page and try again.',
    ],
    [
      { orderId: 'o1', status: 'LOST' },
      'Something in the form is not right. Reload the page and try again.',
    ],
    [
      { orderId: 'o1', status: 'PICKING', note: 'x'.repeat(501) },
      'Keep the note to 500 characters.',
    ],
  ])('refuses %o without calling the API', async (fields, message) => {
    await expect(transitionOrderAction(IDLE, form(fields))).resolves.toMatchObject({
      status: 'error',
      message,
    });
    expect(staffOrdersApi.transition).not.toHaveBeenCalled();
  });

  it('shows the API’s reason for an illegal move, and does not redraw', async () => {
    vi.mocked(staffOrdersApi.transition).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'This order changed while you were working on it. Reload it and try again.',
    });

    await expect(
      transitionOrderAction(IDLE, form({ orderId: 'o1', status: 'PICKING' })),
    ).resolves.toMatchObject({
      status: 'error',
      message: 'This order changed while you were working on it. Reload it and try again.',
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says the session ended when there is no staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(
      transitionOrderAction(IDLE, form({ orderId: 'o1', status: 'PICKING' })),
    ).resolves.toMatchObject({ message: 'Your session has ended. Sign in again to continue.' });
  });
});
