import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeJar } from '../../../../test/cookieJar';
import { jsonResponse } from '../../../../test/fixtures';

const REDIRECT = new Error('NEXT_REDIRECT');
const jar = { current: fakeJar() };
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => jar.current) }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw REDIRECT;
  }),
}));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { changeStaffPasswordAction, endDeviceAction, endEveryDeviceAction, saveProfileAction } =
  await import('../actions');
const { getStaffDevices } = await import('../api');
const { parseProfileForm, typedPhone } = await import('../forms');
const { staffCaller } = await import('../../session');
const { refresh } = await import('next/cache');
const { redirect } = await import('next/navigation');

const BASE = 'http://api.internal/api/v1';
const IDLE = { status: 'idle' } as const;
const SIGNED_OUT = 'Your session has ended. Sign in again to continue.';
const NAME = 'Enter your name, up to 120 characters.';
const PHONE = 'Enter a Bangladeshi mobile number, such as 01712345678, or leave it empty.';

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};
const answers = (status: number, body: unknown = {}) =>
  vi.mocked(fetch).mockResolvedValue(jsonResponse(body, status));
const refused = (status: number, message: string) =>
  answers(status, { statusCode: status, message });
const called = () => {
  const [url, init] = vi.mocked(fetch).mock.calls[0]!;
  return {
    url: String(url),
    method: init?.method,
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('WEB_INTERNAL_API_BASE_URL', BASE);
  vi.stubGlobal('fetch', vi.fn());
  vi.mocked(staffCaller).mockResolvedValue({ deviceId: 'd', accessToken: 'staff-token' });
  jar.current = fakeJar({ bb_device: 'd', bb_staff_session: 'at', bb_staff_refresh: 'rt' });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('a stored phone number', () => {
  it('is shown the way people here write it', () => {
    expect(typedPhone('+8801712345678')).toBe('01712345678');
    expect(typedPhone('01712345678')).toBe('01712345678');
    expect(typedPhone(null)).toBe('');
    expect(typedPhone(undefined)).toBe('');
  });
});

describe('the profile form', () => {
  it('trims the name and takes a number written with spaces', () => {
    expect(parseProfileForm(form({ fullName: ' Rahim Uddin ', phone: '01712 345 678' }))).toEqual({
      ok: true,
      input: { fullName: 'Rahim Uddin', phone: '01712345678' },
    });
  });

  it('sends no number as none, so an old one goes', () => {
    expect(parseProfileForm(form({ fullName: 'Rahim', phone: '  ' }))).toEqual({
      ok: true,
      input: { fullName: 'Rahim', phone: null },
    });
  });

  it.each([
    [{ fullName: '  ', phone: '' }, NAME],
    [{ fullName: 'x'.repeat(121), phone: '' }, NAME],
    [{ fullName: 'Rahim', phone: '01212345678' }, PHONE],
    [{ fullName: 'Rahim', phone: '0171234567' }, PHONE],
    [{ fullName: 'Rahim', phone: 'none' }, PHONE],
    [{ fullName: '', phone: 'none' }, NAME],
  ])('refuses %j', (fields, message) => {
    expect(parseProfileForm(form(fields))).toEqual({ ok: false, message });
  });

  it('takes a name of exactly 120 characters', () => {
    expect(parseProfileForm(form({ fullName: 'x'.repeat(120), phone: '' }))).toMatchObject({
      ok: true,
    });
  });
});

describe('saveProfileAction', () => {
  const FILLED = { fullName: 'Rahim Uddin', phone: '01712345678' };

  it('saves to the caller’s own account and redraws the portal', async () => {
    answers(200, { id: 'u1' });

    expect(await saveProfileAction(IDLE, form(FILLED))).toMatchObject({ status: 'done' });
    expect(called()).toEqual({
      url: `${BASE}/admin/me`,
      method: 'PUT',
      body: { fullName: 'Rahim Uddin', phone: '01712345678' },
    });
    expect(refresh).toHaveBeenCalled();
  });

  it('gives the API’s reason when the number belongs to somebody else', async () => {
    refused(409, 'That phone number is already used by another account.');

    expect(await saveProfileAction(IDLE, form(FILLED))).toMatchObject({
      status: 'error',
      message: 'That phone number is already used by another account.',
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('asks for a new sign-in once the session has ended', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    expect(await saveProfileAction(IDLE, form(FILLED))).toMatchObject({ message: SIGNED_OUT });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('changeStaffPasswordAction', () => {
  const PASSWORDS = {
    currentPassword: ' Old-password-1 ',
    newPassword: 'Mango-season-2026 ',
    confirmPassword: 'Mango-season-2026 ',
  };

  it('is sent with the staff session, the passwords as typed', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));

    expect(await changeStaffPasswordAction(IDLE, form(PASSWORDS))).toMatchObject({
      status: 'changed',
    });
    expect(called()).toEqual({
      url: `${BASE}/auth/password`,
      method: 'PATCH',
      body: { currentPassword: ' Old-password-1 ', newPassword: 'Mango-season-2026 ' },
    });
    const headers = new Headers(vi.mocked(fetch).mock.calls[0]![1]?.headers);
    expect(headers.get('authorization')).toBe('Bearer staff-token');
  });

  it('says the session ended without one', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    expect(await changeStaffPasswordAction(IDLE, form(PASSWORDS))).toMatchObject({
      status: 'error',
      error: 'signedOut',
    });
  });
});

describe('getStaffDevices', () => {
  const device = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    deviceId: id,
    userAgent: null,
    ipAddress: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    lastUsedAt: null,
    current: false,
    ...over,
  });

  it('puts this device first, then the last used', async () => {
    answers(200, [
      device('old'),
      device('recent', { lastUsedAt: '2026-12-20T00:00:00.000Z' }),
      device('this', { current: true }),
    ]);

    const result = await getStaffDevices();

    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.sessions.map(({ id }) => id)).toEqual(['this', 'recent', 'old']);
  });

  it('is a failure the page can show, with no session or no answer', async () => {
    answers(503);
    expect(await getStaffDevices()).toEqual({ ok: false });
    vi.mocked(staffCaller).mockResolvedValue(null);
    expect(await getStaffDevices()).toEqual({ ok: false });
  });
});

describe('endDeviceAction', () => {
  it('signs the one device out', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));

    expect(await endDeviceAction(IDLE, form({ id: 's2' }))).toMatchObject({ status: 'done' });
    expect(called()).toMatchObject({ url: `${BASE}/auth/sessions/s2`, method: 'DELETE' });
    expect(refresh).toHaveBeenCalled();
  });

  it('counts one that had already gone as done', async () => {
    refused(404, 'gone');

    expect(await endDeviceAction(IDLE, form({ id: 's2' }))).toMatchObject({ status: 'done' });
  });

  it('says so when the server cannot do it', async () => {
    answers(503);

    expect(await endDeviceAction(IDLE, form({ id: 's2' }))).toMatchObject({
      status: 'error',
      message: 'The server cannot be reached right now. Try again in a moment.',
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('sends nothing without a device', async () => {
    expect(await endDeviceAction(IDLE, form({}))).toMatchObject({ status: 'error' });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('endEveryDeviceAction', () => {
  const staffCookies = () =>
    ['bb_staff_session', 'bb_staff_refresh'].map((n) => jar.current.get(n));

  it.each([
    ['ends them all', 200],
    ['takes an ended session as done', 401],
  ])('%s, and goes to sign-in without a session', async (_what, status) => {
    answers(status, { revoked: 3 });

    await expect(endEveryDeviceAction()).rejects.toBe(REDIRECT);

    expect(called()).toMatchObject({ url: `${BASE}/auth/logout-all`, method: 'POST' });
    expect(staffCookies().some((cookie) => cookie?.value)).toBe(false);
    expect(redirect).toHaveBeenCalledWith('/admin/sign-in');
  });

  it('stays signed in when the server cannot do it', async () => {
    answers(503);

    expect(await endEveryDeviceAction()).toMatchObject({ status: 'error' });
    expect(staffCookies().every((cookie) => cookie?.value)).toBe(true);
    expect(redirect).not.toHaveBeenCalled();
  });
});
