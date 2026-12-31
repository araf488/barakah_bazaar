import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));
vi.mock('../api', () => ({
  staffPromotionApi: { create: vi.fn(), update: vi.fn() },
}));

const actions = await import('../actions');
const { staffCaller } = await import('../../session');
const { staffPromotionApi: api } = await import('../api');
const { refresh } = await import('next/cache');

const CALLER = { deviceId: 'd', accessToken: 'at' };
const IDLE = { status: 'idle' } as const;
const OK = { ok: true, data: { id: 'new-1' } as never } as const;
const SIGNED_OUT = 'Your session has ended. Sign in again to continue.';
const INVALID = 'Something in the form is not right. Reload the page and try again.';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

const PROMOTION = {
  type: 'PERCENTAGE',
  code: 'eid25',
  nameEn: 'Eid sale',
  percent: '25',
  startsAt: '2026-12-20T09:00',
};
const PROMOTION_INPUT = {
  code: 'EID25',
  nameEn: 'Eid sale',
  nameBn: null,
  type: 'PERCENTAGE',
  value: 25,
  minSubtotalPoysha: 0,
  maxDiscountPoysha: null,
  startsAt: '2026-12-20T03:00:00.000Z',
  endsAt: null,
  usageLimit: null,
  perCustomerLimit: null,
  isActive: false,
  isPublic: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(staffCaller).mockResolvedValue(CALLER);
});

describe('createPromotionAction', () => {
  it('creates the code and opens it', async () => {
    vi.mocked(api.create).mockResolvedValue(OK);

    await expect(actions.createPromotionAction(IDLE, form(PROMOTION))).rejects.toThrow(
      'REDIRECT:/admin/promotions/new-1',
    );
    expect(api.create).toHaveBeenCalledWith(CALLER, PROMOTION_INPUT);
  });

  it('names the first form problem without calling the API', async () => {
    await expect(
      actions.createPromotionAction(IDLE, form({ ...PROMOTION, nameEn: '' })),
    ).resolves.toMatchObject({ status: 'error', message: 'Enter the English name.' });
    expect(api.create).not.toHaveBeenCalled();
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(actions.createPromotionAction(IDLE, form(PROMOTION))).resolves.toMatchObject({
      message: SIGNED_OUT,
    });
    expect(api.create).not.toHaveBeenCalled();
  });

  it('shows the API’s reason for a 409', async () => {
    vi.mocked(api.create).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'That code is already used.',
    });

    await expect(actions.createPromotionAction(IDLE, form(PROMOTION))).resolves.toMatchObject({
      status: 'error',
      message: 'That code is already used.',
    });
  });

  it('gives a fixed sentence for a 403', async () => {
    vi.mocked(api.create).mockResolvedValue({ ok: false, status: 403, message: 'secret' });

    await expect(actions.createPromotionAction(IDLE, form(PROMOTION))).resolves.toMatchObject({
      message: 'Your role cannot do this.',
    });
  });
});

describe('updatePromotionAction', () => {
  it('saves the terms, refreshes and reports done', async () => {
    vi.mocked(api.update).mockResolvedValue(OK);

    await expect(
      actions.updatePromotionAction(IDLE, form({ ...PROMOTION, promotionId: 'p1' })),
    ).resolves.toMatchObject({ status: 'done' });
    expect(api.update).toHaveBeenCalledWith(CALLER, 'p1', PROMOTION_INPUT);
    expect(refresh).toHaveBeenCalled();
  });

  it('refuses a missing promotion id, but names a form problem first', async () => {
    await expect(actions.updatePromotionAction(IDLE, form(PROMOTION))).resolves.toMatchObject({
      message: INVALID,
    });
    await expect(
      actions.updatePromotionAction(IDLE, form({ ...PROMOTION, code: '' })),
    ).resolves.toMatchObject({ message: 'Enter the promo code.' });
    expect(api.update).not.toHaveBeenCalled();
  });

  it('says the session ended without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(
      actions.updatePromotionAction(IDLE, form({ ...PROMOTION, promotionId: 'p1' })),
    ).resolves.toMatchObject({ message: SIGNED_OUT });
    expect(api.update).not.toHaveBeenCalled();
  });

  it('shows the API’s reason for a 400 and does not refresh', async () => {
    vi.mocked(api.update).mockResolvedValue({
      ok: false,
      status: 400,
      message: 'The end date must be after the start date.',
    });

    await expect(
      actions.updatePromotionAction(IDLE, form({ ...PROMOTION, promotionId: 'p1' })),
    ).resolves.toMatchObject({
      status: 'error',
      message: 'The end date must be after the start date.',
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('gives a fixed sentence for a 404', async () => {
    vi.mocked(api.update).mockResolvedValue({ ok: false, status: 404, message: 'secret' });

    await expect(
      actions.updatePromotionAction(IDLE, form({ ...PROMOTION, promotionId: 'p1' })),
    ).resolves.toMatchObject({ message: 'This record no longer exists. Reload the page.' });
  });
});
