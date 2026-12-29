import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

const REDIRECT = new Error('NEXT_REDIRECT');
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw REDIRECT;
  }),
}));
vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { createCustomerAction, setAccountEnabledAction } = await import('../actions');
const { getCustomer, getCustomerOrders, isCustomer, listCustomers } = await import('../api');
const { parseEnabledForm, parseNewCustomerForm } = await import('../forms');
const { customerPath, customersHref, newCustomerHref, parseCustomerQuery, parsePasswordEmail } =
  await import('../query');
const { staffCaller } = await import('../../session');
const { refresh } = await import('next/cache');
const { redirect } = await import('next/navigation');

const BASE = 'http://api.internal/api/v1';
const USERS = `${BASE}/admin/users`;
const IDLE = { status: 'idle' } as const;

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};

describe('the list’s address', () => {
  it('reads the page, the state and the search', () => {
    expect(parseCustomerQuery({ page: '3', show: 'disabled', search: ' Rahim ' })).toEqual({
      page: 3,
      filter: 'disabled',
      search: 'Rahim',
    });
  });

  it('falls back on anything unreadable', () => {
    expect(parseCustomerQuery({ page: '-2', show: 'staff', search: '' })).toEqual({ page: 1 });
    expect(parseCustomerQuery(undefined)).toEqual({ page: 1 });
    expect(parseCustomerQuery({ search: 'x'.repeat(200) }).search).toHaveLength(120);
  });

  it('leaves the defaults out and carries the rest', () => {
    expect(customersHref({ page: 1 })).toBe('/admin/customers');
    expect(customersHref({ page: 2, filter: 'enabled', search: 'a b' })).toBe(
      '/admin/customers?show=enabled&search=a+b&page=2',
    );
  });

  it('puts an id into a customer’s address safely', () => {
    expect(customerPath('c/1')).toBe('/admin/customers/c%2F1');
  });

  it('carries whether a new customer was emailed, and reads it back', () => {
    expect(newCustomerHref('c1', true)).toBe('/admin/customers/c1?email=sent');
    expect(newCustomerHref('c1', false)).toBe('/admin/customers/c1?email=off');
    expect(parsePasswordEmail({ email: 'off' })).toBe('off');
    expect(parsePasswordEmail({ email: 'maybe' })).toBeUndefined();
    expect(parsePasswordEmail(undefined)).toBeUndefined();
  });
});

describe('parseNewCustomerForm', () => {
  const FIELDS = { fullName: ' Aisha Rahman ', email: ' aisha@example.com ', language: 'EN' };
  const NAME = 'Enter the customer’s name, up to 120 characters.';
  const EMAIL = 'Enter an email address, such as name@example.com.';
  const INVALID = 'Something in the form is not right. Reload the page and try again.';

  it('reads the three fields', () => {
    expect(parseNewCustomerForm(form(FIELDS))).toEqual({
      ok: true,
      input: { fullName: 'Aisha Rahman', email: 'aisha@example.com', preferredLanguage: 'EN' },
    });
  });

  it.each([
    ['fullName', '  ', NAME],
    ['fullName', 'x'.repeat(121), NAME],
    ['email', '', EMAIL],
    ['email', 'aisha', EMAIL],
    ['email', `${'x'.repeat(310)}@example.com`, EMAIL],
    ['language', 'AR', INVALID],
    ['language', '', INVALID],
  ])('refuses %s as "%s"', (field, value, message) => {
    expect(parseNewCustomerForm(form({ ...FIELDS, [field]: value }))).toEqual({
      ok: false,
      message,
    });
  });

  it('takes a name of 120 characters', () => {
    expect(parseNewCustomerForm(form({ ...FIELDS, fullName: 'x'.repeat(120) }))).toMatchObject({
      ok: true,
    });
  });
});

describe('parseEnabledForm', () => {
  it('reads which way to switch', () => {
    expect(parseEnabledForm(form({ id: 'c1', enabled: 'true' }))).toEqual({
      ok: true,
      input: { id: 'c1', enabled: true },
    });
    expect(parseEnabledForm(form({ id: 'c1', enabled: 'false' }))).toMatchObject({
      input: { enabled: false },
    });
  });

  it.each([{ id: '', enabled: 'true' }, { id: 'c1' }, { id: 'c1', enabled: 'yes' }])(
    'refuses %j rather than guess',
    (fields) => {
      expect(parseEnabledForm(form(fields as Record<string, string>)).ok).toBe(false);
    },
  );
});

describe('calls', () => {
  const fetchMock = vi.fn();
  const sent = () =>
    fetchMock.mock.calls.map(([url, init]) => [
      url,
      init.method,
      init.body === undefined ? undefined : JSON.parse(init.body as string),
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

  it('lists customers only, twenty at a time, with the filters', async () => {
    await listCustomers({ page: 1 });
    await listCustomers({ page: 2, filter: 'disabled', search: '01712 345678' });
    await listCustomers({ page: 1, filter: 'enabled' });

    expect(sent().map(([url]) => url)).toEqual([
      `${USERS}?group=customer&page=1&limit=20`,
      `${USERS}?group=customer&page=2&limit=20&isActive=false&search=01712+345678`,
      `${USERS}?group=customer&page=1&limit=20&isActive=true`,
    ]);
    expect(fetchMock.mock.calls[0]![1].headers).toMatchObject({ Authorization: 'Bearer at' });
  });

  it('reads one account and its orders', async () => {
    await getCustomer('c/1');
    await getCustomerOrders('c/1');

    expect(sent().map(([url]) => url)).toEqual([`${USERS}/c%2F1`, `${USERS}/c%2F1/orders`]);
  });

  it('asks nothing without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(listCustomers({ page: 9 })).resolves.toEqual({ ok: false, status: 401 });
    await expect(getCustomer('c9')).resolves.toEqual({ ok: false, status: 401 });
    await expect(getCustomerOrders('c9')).resolves.toEqual({ ok: false, status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tells a customer from staff', () => {
    expect(isCustomer({ role: 'CUSTOMER' })).toBe(true);
    expect(isCustomer({ role: 'OPS' })).toBe(false);
  });

  const NEW = { fullName: 'Aisha Rahman', email: 'aisha@example.com', language: 'BN' };

  it.each([
    [true, '/admin/customers/c9?email=sent'],
    [false, '/admin/customers/c9?email=off'],
  ])('makes an account and opens its page, emailed: %s', async (queued, address) => {
    fetchMock.mockResolvedValue(
      jsonResponse({ user: { id: 'c9' }, passwordSetupEmailQueued: queued }, 201),
    );

    await expect(createCustomerAction(IDLE, form(NEW))).rejects.toBe(REDIRECT);

    expect(sent()).toEqual([
      [
        USERS,
        'POST',
        { email: 'aisha@example.com', fullName: 'Aisha Rahman', preferredLanguage: 'BN' },
      ],
    ]);
    expect(redirect).toHaveBeenCalledWith(address);
  });

  it('says that the address is taken, staying on the form', async () => {
    const message = 'An account already exists for that email address.';
    fetchMock.mockResolvedValue(jsonResponse({ message }, 409));

    await expect(createCustomerAction(IDLE, form(NEW))).resolves.toMatchObject({
      status: 'error',
      message,
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    ['false', 'disable'],
    ['true', 'enable'],
  ])('switches the account, enabled: %s, and redraws the page', async (enabled, verb) => {
    await expect(
      setAccountEnabledAction(IDLE, form({ id: 'c/1', enabled })),
    ).resolves.toMatchObject({ status: 'done' });

    expect(sent()).toEqual([[`${USERS}/c%2F1/${verb}`, 'PATCH', undefined]]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for a form it cannot read', async () => {
    await expect(createCustomerAction(IDLE, form({}))).resolves.toMatchObject({ status: 'error' });
    await expect(setAccountEnabledAction(IDLE, form({}))).resolves.toMatchObject({
      status: 'error',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
