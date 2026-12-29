import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));
vi.mock('../api', () => ({
  staffStockApi: {
    setLowLevel: vi.fn(),
    setBatchCost: vi.fn(),
    receive: vi.fn(),
    adjust: vi.fn(),
    writeOff: vi.fn(),
  },
}));

const {
  adjustStockAction,
  receiveStockAction,
  setBatchCostAction,
  setLowLevelAction,
  writeOffBatchAction,
} = await import('../actions');
const { staffCaller } = await import('../../session');
const { staffStockApi: api } = await import('../api');
const { refresh } = await import('next/cache');

const CALLER = { deviceId: 'd', accessToken: 'at' };
const IDLE = { status: 'idle' } as const;
const UNREACHABLE = 'The server cannot be reached right now. Try again in a moment.';
/** For what would count twice if it were sent twice. */
const UNCONFIRMED =
  'We could not tell whether this was saved. Check the product’s history before you try again.';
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

describe.each([
  {
    name: 'setLowLevelAction',
    action: setLowLevelAction,
    call: api.setLowLevel,
    good: { warehouseId: 'h1', variantId: 'v1', level: '12' },
    sent: ['h1', 'v1', 12],
    bad: { warehouseId: 'h1', variantId: 'v1', level: '-1' },
    problem: 'Enter a whole number from 0 to 1,000,000, or leave it empty for the default.',
    fault: UNREACHABLE,
  },
  {
    name: 'setBatchCostAction',
    action: setBatchCostAction,
    call: api.setBatchCost,
    good: { batchId: 'b1', cost: '450.50' },
    sent: ['b1', 45050],
    bad: { batchId: 'b1', cost: 'abc' },
    problem: 'Enter the cost in taka, up to 1,000,000, such as 450 or 450.50, or leave it empty.',
    fault: UNREACHABLE,
  },
  {
    name: 'receiveStockAction',
    action: receiveStockAction,
    call: api.receive,
    good: { warehouseId: 'h1', variantId: 'v1', quantity: '40', expiry: '2099-01-01' },
    sent: [
      {
        warehouseId: 'h1',
        variantId: 'v1',
        quantity: 40,
        expiresAt: '2099-01-01T17:59:59.999Z',
        batchCode: null,
        unitCostPoysha: null,
        note: null,
      },
    ],
    bad: { warehouseId: '', variantId: 'v1', quantity: '40' },
    problem: 'Choose the hub.',
    fault: UNCONFIRMED,
  },
  {
    name: 'adjustStockAction',
    action: adjustStockAction,
    call: api.adjust,
    good: { warehouseId: 'h1', variantId: 'v1', change: 'fewer', quantity: '3', note: 'Recount' },
    sent: [
      { warehouseId: 'h1', variantId: 'v1', delta: -3, reason: 'ADJUSTMENT', note: 'Recount' },
    ],
    bad: { warehouseId: 'h1', variantId: 'v1', change: 'fewer', quantity: '3', note: '' },
    problem: 'Say why the count is changing.',
    fault: UNCONFIRMED,
  },
  {
    name: 'writeOffBatchAction',
    action: writeOffBatchAction,
    call: api.writeOff,
    good: { batchId: 'b1', reason: 'EXPIRY', all: '1' },
    sent: ['b1', { reason: 'EXPIRY', note: null }],
    bad: { batchId: 'b1', reason: 'EXPIRY', quantity: '0' },
    problem: 'Enter how many as a whole number from 1 to 1,000,000.',
    fault: UNCONFIRMED,
  },
])('$name', ({ action, call, good, sent, bad, problem, fault }) => {
  const mocked = vi.mocked(call as (...args: unknown[]) => Promise<unknown>);

  it('saves what was typed and redraws the page', async () => {
    mocked.mockResolvedValue(OK);

    await expect(action(IDLE, form(good))).resolves.toMatchObject({ status: 'done' });
    expect(mocked).toHaveBeenCalledWith(CALLER, ...sent);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('names the problem without calling the API', async () => {
    await expect(action(IDLE, form(bad))).resolves.toMatchObject({
      status: 'error',
      message: problem,
    });
    expect(mocked).not.toHaveBeenCalled();
  });

  it('asks to sign in again when the session has ended', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(action(IDLE, form(good))).resolves.toMatchObject({
      message: 'Your session has ended. Sign in again to continue.',
    });
    expect(mocked).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'Say why.', 'Say why.'],
    [403, 'secret', 'Your role cannot do this.'],
    [404, null, 'This record no longer exists. Reload the page.'],
    [409, 'Only 2 left.', 'Only 2 left.'],
    [429, null, 'Too many attempts. Wait a minute and try again.'],
  ])('explains a %i and leaves the page as it is', async (status, message, shown) => {
    mocked.mockResolvedValue({ ok: false, status, message });

    await expect(action(IDLE, form(good))).resolves.toMatchObject({
      status: 'error',
      message: shown,
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([0, 500, 503])('says what a fault (%i) means for a second try', async (status) => {
    mocked.mockResolvedValue({ ok: false, status, message: 'secret' });

    await expect(action(IDLE, form(good))).resolves.toMatchObject({ message: fault });
    expect(refresh).not.toHaveBeenCalled();
  });
});
