import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

const REDIRECT = new Error('NEXT_REDIRECT');
const jar = { set: vi.fn(), get: vi.fn() };
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => jar) }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw REDIRECT;
  }),
}));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { makeTwoStepOptionalAction, requireTwoStepAction, saveLifetimesAction } =
  await import('../actions');
const { getAuthSettings } = await import('../api');
const { parseLifetimesForm } = await import('../forms');
const { staffCaller } = await import('../../session');
const { refresh } = await import('next/cache');
const { redirect } = await import('next/navigation');

const BASE = 'http://api.internal/api/v1';
const IDLE = { status: 'idle' } as const;
const SAVED_AT = '2026-12-29T10:00:00.000Z';

const FILLED = {
  updatedAt: SAVED_AT,
  customerIdle: '30',
  customerIdleUnit: 'days',
  customerAbsolute: '90',
  customerAbsoluteUnit: 'days',
  staffIdle: '12',
  staffIdleUnit: 'hours',
  staffAbsolute: '7',
  staffAbsoluteUnit: 'days',
  emailGrace: '7',
  emailGraceUnit: 'days',
  renew: '30',
  reuse: '30',
};
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};
const parse = (over: Record<string, string> = {}) =>
  parseLifetimesForm(form({ ...FILLED, ...over }));

describe('the lifetimes form', () => {
  it('is sent in the units the API keeps', () => {
    expect(parse()).toEqual({
      ok: true,
      input: {
        accessTokenMinutes: 30,
        customerRefreshIdleMinutes: 43_200,
        customerRefreshAbsoluteMinutes: 129_600,
        staffRefreshIdleMinutes: 720,
        staffRefreshAbsoluteMinutes: 10_080,
        emailVerificationGraceHours: 168,
        refreshReuseGraceSeconds: 30,
        expectedUpdatedAt: SAVED_AT,
      },
    });
  });

  it('says when nothing had ever been saved', () => {
    expect(parse({ updatedAt: '' })).toMatchObject({ input: { expectedUpdatedAt: null } });
  });

  const lifetime = (who: string) =>
    `${who}: enter each time as a whole number of 1 or more, up to 10 years.`;
  const EMAIL =
    'Enter the time to confirm an email address as a whole number, up to 30 days, or 0.';
  const RENEW = 'Enter how often a session is renewed in whole minutes, from 5 to 120.';
  const REUSE = 'Enter the seconds for a session renewed twice as a whole number, from 0 to 120.';

  it.each([
    [{ customerIdle: '' }, lifetime('Customers')],
    [{ customerIdle: '0' }, lifetime('Customers')],
    [{ customerIdle: '1.5' }, lifetime('Customers')],
    [{ customerIdleUnit: 'weeks' }, lifetime('Customers')],
    [{ customerAbsolute: '3651' }, lifetime('Customers')],
    [{ staffIdle: '-1' }, lifetime('Staff')],
    [{ staffAbsolute: 'x' }, lifetime('Staff')],
    [{ emailGrace: '31' }, EMAIL],
    [{ emailGrace: '' }, EMAIL],
    [{ emailGrace: '90', emailGraceUnit: 'minutes' }, EMAIL],
    [{ renew: '4' }, RENEW],
    [{ renew: '121' }, RENEW],
    [{ reuse: '121' }, REUSE],
    [{ reuse: '' }, REUSE],
    [
      { customerIdle: '30', customerIdleUnit: 'minutes' },
      'Customers: the time without use must be longer than the 30 minutes a session is renewed in.',
    ],
    [
      { staffIdle: '2', renew: '120' },
      'Staff: the time without use must be longer than the 120 minutes a session is renewed in.',
    ],
    [
      { staffAbsolute: '11', staffAbsoluteUnit: 'hours' },
      'Staff: the “in any case” time cannot be shorter than the time without use.',
    ],
  ])('refuses %j', (over, message) => {
    expect(parse(over)).toEqual({ ok: false, message });
  });

  it.each([
    { customerAbsolute: '3650' },
    { customerIdle: '31', customerIdleUnit: 'minutes' },
    { staffAbsolute: '12', staffAbsoluteUnit: 'hours' },
    { emailGrace: '0' },
    { emailGrace: '720', emailGraceUnit: 'hours' },
    { renew: '5' },
    { renew: '120' },
    { reuse: '0' },
    { reuse: '120' },
  ])('takes %j, at the edge of what is allowed', (over) => {
    expect(parse(over)).toMatchObject({ ok: true });
  });
});

describe('the settings actions', () => {
  const fetchMock = vi.fn();
  const sent = () =>
    fetchMock.mock.calls.map(([url, init]) => [
      init.method,
      String(url).replace(BASE, ''),
      init.body ? JSON.parse(init.body) : undefined,
    ]);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('WEB_INTERNAL_API_BASE_URL', BASE);
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset().mockImplementation(async () => jsonResponse({}));
    vi.mocked(staffCaller).mockResolvedValue({ deviceId: 'd', accessToken: 'at' });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('reads the settings', async () => {
    await expect(getAuthSettings()).resolves.toEqual({ ok: true, data: {} });
    expect(sent()).toEqual([['GET', '/admin/auth-settings', undefined]]);
  });

  it('saves the lifetimes against the settings they were filled in from', async () => {
    await expect(saveLifetimesAction(IDLE, form(FILLED))).resolves.toMatchObject({
      status: 'done',
    });

    expect(sent()).toEqual([
      ['PATCH', '/admin/auth-settings', expect.objectContaining({ expectedUpdatedAt: SAVED_AT })],
    ]);
    expect(sent()[0]?.[2]).not.toHaveProperty('staffMfaRequired');
    expect(refresh).toHaveBeenCalled();
  });

  it('sends nothing for a form it refuses', async () => {
    await expect(saveLifetimesAction(IDLE, form({ ...FILLED, renew: '1' }))).resolves.toMatchObject(
      { status: 'error' },
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('makes two-step sign-in optional, saying that it was asked about', async () => {
    await expect(
      makeTwoStepOptionalAction(IDLE, form({ updatedAt: SAVED_AT })),
    ).resolves.toMatchObject({ status: 'done' });

    expect(sent()).toEqual([
      [
        'PATCH',
        '/admin/auth-settings',
        { staffMfaRequired: false, confirmDisableStaffMfa: true, expectedUpdatedAt: SAVED_AT },
      ],
    ]);
    expect(jar.set).not.toHaveBeenCalled();
  });

  it('requires two-step sign-in, then goes to sign-in without the ended session', async () => {
    await expect(requireTwoStepAction(IDLE, form({ updatedAt: '' }))).rejects.toBe(REDIRECT);

    expect(sent()).toEqual([
      ['PATCH', '/admin/auth-settings', { staffMfaRequired: true, expectedUpdatedAt: null }],
    ]);
    expect(jar.set.mock.calls.map(([name, value]) => [name, value])).toEqual([
      ['bb_staff_session', ''],
      ['bb_staff_refresh', ''],
      ['bb_staff_challenge', ''],
    ]);
    expect(redirect).toHaveBeenCalledWith(
      '/admin/sign-in?next=%2Fadmin%2Fsign-in-settings&why=two-step-on',
    );
  });

  it.each([
    ['saveLifetimesAction', saveLifetimesAction],
    ['makeTwoStepOptionalAction', makeTwoStepOptionalAction],
    ['requireTwoStepAction', requireTwoStepAction],
  ])('%s says that somebody else got there first', async (_name, action) => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ message: 'The auth settings changed while you were editing.' }, 409),
    );

    await expect(action(IDLE, form(FILLED))).resolves.toMatchObject({
      status: 'error',
      message:
        'Somebody else changed these settings while this page was open. Reload the page to see them, then try again.',
    });
    expect(jar.set).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('keeps the usual words for any other refusal', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({}, 403));

    await expect(saveLifetimesAction(IDLE, form(FILLED))).resolves.toMatchObject({
      message: 'Your role cannot do this.',
    });
  });
});
