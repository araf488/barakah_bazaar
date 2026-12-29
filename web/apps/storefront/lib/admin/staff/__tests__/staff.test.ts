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

const {
  changeRoleAction,
  inviteStaffAction,
  resendInvitationAction,
  resetTwoStepAction,
  signOutStaffAction,
  withdrawInvitationAction,
} = await import('../actions');
const { getStaffMember, listInvitations, listStaff } = await import('../api');
const { parseIdForm, parseInviteForm, parseRoleForm } = await import('../forms');
const {
  hasJustMoved,
  invitationsHref,
  madeCustomerHref,
  madeStaffHref,
  parseInvitationQuery,
  parseStaffQuery,
  staffHref,
  staffMemberPath,
} = await import('../query');
const { pagesFor } = await import('../rules');
const { staffCaller } = await import('../../session');
const { refresh } = await import('next/cache');
const { redirect } = await import('next/navigation');

const BASE = 'http://api.internal/api/v1';
const USERS = `${BASE}/admin/users`;
const INVITATIONS = `${BASE}/admin/staff/invitations`;
const IDLE = { status: 'idle' } as const;
const INVALID = 'Something in the form is not right. Reload the page and try again.';

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};

describe('the staff list’s address', () => {
  it('reads the page, the role and the search', () => {
    expect(parseStaffQuery({ page: '3', role: 'OPS', search: ' Nadia ' })).toEqual({
      page: 3,
      role: 'OPS',
      search: 'Nadia',
    });
  });

  it('falls back on anything unreadable, a customer’s role included', () => {
    expect(parseStaffQuery({ page: 'x', role: 'CUSTOMER', search: '' })).toEqual({ page: 1 });
    expect(parseStaffQuery(undefined)).toEqual({ page: 1 });
    expect(parseStaffQuery({ search: 'x'.repeat(200) }).search).toHaveLength(120);
  });

  it('leaves the defaults out and carries the rest', () => {
    expect(staffHref({ page: 1 })).toBe('/admin/staff');
    expect(staffHref({ page: 2, role: 'OPS', search: 'a b' })).toBe(
      '/admin/staff?role=OPS&search=a+b&page=2',
    );
    expect(staffMemberPath('u/1')).toBe('/admin/staff/u%2F1');
  });
});

describe('the invitation list’s address', () => {
  it('reads the page and what became of them', () => {
    expect(parseInvitationQuery({ page: '2', show: 'withdrawn' })).toEqual({
      page: 2,
      filter: 'withdrawn',
    });
    expect(parseInvitationQuery({ page: '0', show: 'PENDING' })).toEqual({ page: 1 });
  });

  it('leaves the defaults out and carries the rest', () => {
    expect(invitationsHref({ page: 1 })).toBe('/admin/staff/invitations');
    expect(invitationsHref({ page: 2, filter: 'open' })).toBe(
      '/admin/staff/invitations?show=open&page=2',
    );
  });
});

describe('moving between staff and customers', () => {
  it('goes to the account’s other page, which knows why', () => {
    expect(madeStaffHref('u1')).toBe('/admin/staff/u1?moved=1');
    expect(madeCustomerHref('u1')).toBe('/admin/customers/u1?moved=1');
    expect(hasJustMoved({ moved: '1' })).toBe(true);
    expect(hasJustMoved({ moved: 'yes' })).toBe(false);
    expect(hasJustMoved(undefined)).toBe(false);
  });
});

describe('pagesFor', () => {
  it('names what each role opens besides the overview', () => {
    expect(pagesFor('OPS')).toEqual(['Orders', 'Payments', 'Delivery']);
    expect(pagesFor('SUPPORT')).toEqual(['Customers']);
    expect(pagesFor('SUPER_ADMIN')).toContain('Staff');
    expect(pagesFor('CUSTOMER')).toEqual([]);
  });
});

describe('reading the forms', () => {
  it('reads a role change', () => {
    expect(parseRoleForm(form({ id: 'u1', role: 'CUSTOMER', from: 'OPS' }))).toEqual({
      ok: true,
      input: { id: 'u1', role: 'CUSTOMER', from: 'OPS' },
    });
  });

  it.each([
    { id: '', role: 'OPS', from: 'SUPPORT' },
    { id: 'u1', role: '', from: 'SUPPORT' },
    { id: 'u1', role: 'OWNER', from: 'SUPPORT' },
    { id: 'u1', role: 'OPS', from: 'OWNER' },
  ])('refuses the role change %j', (fields) => {
    expect(parseRoleForm(form(fields))).toEqual({ ok: false, message: INVALID });
  });

  it('needs an id', () => {
    expect(parseIdForm(form({ id: 'u1' }))).toEqual({ ok: true, input: { id: 'u1' } });
    expect(parseIdForm(form({ id: ' ' }))).toEqual({ ok: false, message: INVALID });
  });

  it('reads an invitation', () => {
    expect(parseInviteForm(form({ email: ' new@example.com ', role: 'WAREHOUSE' }))).toEqual({
      ok: true,
      input: { email: 'new@example.com', role: 'WAREHOUSE' },
    });
  });

  it.each([
    ['', 'OPS', 'Enter an email address, such as name@example.com.'],
    ['new', 'OPS', 'Enter an email address, such as name@example.com.'],
    [`${'x'.repeat(310)}@example.com`, 'OPS', 'Enter an email address, such as name@example.com.'],
    ['new@example.com', '', 'Choose a role.'],
    ['new@example.com', 'CUSTOMER', 'Choose a role.'],
  ])('refuses to invite %j as %j', (email, role, message) => {
    expect(parseInviteForm(form({ email, role }))).toEqual({ ok: false, message });
  });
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

  it('lists staff only, twenty at a time, with the filters', async () => {
    await listStaff({ page: 1 });
    await listStaff({ page: 2, role: 'OPS', search: 'na dia' });

    expect(sent().map(([url]) => url)).toEqual([
      `${USERS}?group=staff&page=1&limit=20`,
      `${USERS}?group=staff&page=2&limit=20&role=OPS&search=na+dia`,
    ]);
  });

  it('reads one staff account, and no customer’s', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      jsonResponse({ id: 'x', role: url.endsWith('/staff-1') ? 'OPS' : 'CUSTOMER' }),
    );

    await expect(getStaffMember('staff-1')).resolves.toEqual({
      ok: true,
      data: { id: 'x', role: 'OPS' },
    });
    await expect(getStaffMember('customer-1')).resolves.toEqual({ ok: false, status: 404 });
  });

  it('passes on why an account could not be read', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({}, 503));
    await expect(getStaffMember('staff-2')).resolves.toEqual({ ok: false, status: 503 });
  });

  it.each([
    [45, 1, 3, true],
    [45, 3, 3, false],
    [40, 2, 2, false],
    [0, 1, 0, false],
  ])(
    'counts the pages of %i invitations, on page %i',
    async (total, page, totalPages, hasNextPage) => {
      fetchMock.mockImplementation(async () =>
        jsonResponse({ items: [], total, page, pageSize: 20 }),
      );

      await expect(listInvitations({ page })).resolves.toEqual({
        ok: true,
        data: { items: [], meta: { page, limit: 20, totalItems: total, totalPages, hasNextPage } },
      });
    },
  );

  it.each([
    ['open', 'PENDING'],
    ['accepted', 'ACCEPTED'],
    ['withdrawn', 'REVOKED'],
  ] as const)('asks for %s invitations as %s', async (filter, status) => {
    await listInvitations({ page: 1, filter });
    expect(sent()[0]![0]).toBe(`${INVITATIONS}?page=1&pageSize=20&status=${status}`);
  });

  it('asks nothing without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(listStaff({ page: 9 })).resolves.toEqual({ ok: false, status: 401 });
    await expect(getStaffMember('u9')).resolves.toEqual({ ok: false, status: 401 });
    await expect(listInvitations({ page: 9 })).resolves.toEqual({ ok: false, status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('changing a role', () => {
    it('sends only the role, and stays when they are staff before and after', async () => {
      fetchMock.mockImplementation(async () => jsonResponse({ id: 'u1', role: 'OPS' }));

      await expect(
        changeRoleAction(IDLE, form({ id: 'u1', role: 'OPS', from: 'SUPPORT' })),
      ).resolves.toMatchObject({ status: 'done' });

      expect(sent()).toEqual([[`${USERS}/u1/role`, 'PATCH', { role: 'OPS' }]]);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(redirect).not.toHaveBeenCalled();
    });

    it.each([
      ['CUSTOMER', 'OPS', '/admin/staff/u1?moved=1'],
      ['OPS', 'CUSTOMER', '/admin/customers/u1?moved=1'],
    ])('follows the account from %s to %s', async (from, role, address) => {
      fetchMock.mockImplementation(async () => jsonResponse({ id: 'u1', role }));

      await expect(changeRoleAction(IDLE, form({ id: 'u1', role, from }))).rejects.toBe(REDIRECT);

      expect(redirect).toHaveBeenCalledWith(address);
    });

    it('stays with the reason when it is refused', async () => {
      const message =
        'This is the only super admin. Promote someone else before changing this account.';
      fetchMock.mockImplementation(async () => jsonResponse({ message }, 409));

      await expect(
        changeRoleAction(IDLE, form({ id: 'u1', role: 'CUSTOMER', from: 'SUPER_ADMIN' })),
      ).resolves.toMatchObject({ status: 'error', message });
      expect(redirect).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['signs out', signOutStaffAction, 'POST', `${USERS}/u%2F1/sign-out`],
    ['resets two-step', resetTwoStepAction, 'POST', `${USERS}/u%2F1/two-step/reset`],
    ['withdraws', withdrawInvitationAction, 'DELETE', `${INVITATIONS}/u%2F1`],
  ])('%s and redraws the page', async (_what, action, method, url) => {
    await expect(action(IDLE, form({ id: 'u/1' }))).resolves.toMatchObject({ status: 'done' });

    expect(sent()).toEqual([[url, method, undefined]]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  describe('sending an invitation', () => {
    const invitation = {
      id: 'i1',
      email: 'new@example.com',
      role: 'OPS',
      status: 'PENDING',
      expiresAt: '2027-01-05T06:00:00.000Z',
    };
    const invite = () => inviteStaffAction(IDLE, form({ email: 'new@example.com', role: 'OPS' }));
    const answer = (body: object) =>
      fetchMock.mockImplementation(async () => jsonResponse({ invitation, ...body }));

    it('hands the link over while email is off', async () => {
      answer({ emailSent: false, token: 'raw-token' });

      await expect(invite()).resolves.toEqual({
        status: 'link',
        at: expect.any(Number),
        link: {
          token: 'raw-token',
          invitation: {
            id: 'i1',
            email: 'new@example.com',
            role: 'OPS',
            expiresAt: '2027-01-05T06:00:00.000Z',
          },
        },
      });
      expect(sent()).toEqual([[INVITATIONS, 'POST', { email: 'new@example.com', role: 'OPS' }]]);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('is done once it was emailed', async () => {
      answer({ emailSent: true, token: null });
      await expect(invite()).resolves.toMatchObject({ status: 'done' });
    });

    it('says when it was saved but not emailed, showing it in the list all the same', async () => {
      answer({ emailSent: false, token: null });

      await expect(invite()).resolves.toMatchObject({
        status: 'error',
        message:
          'The invitation is saved, but the email could not be sent. Wait a few minutes, then press “Send a new link” beside it.',
      });
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('sends a new link for an open one', async () => {
      answer({ emailSent: false, token: 'second' });

      await expect(resendInvitationAction(IDLE, form({ id: 'i/1' }))).resolves.toMatchObject({
        status: 'link',
        link: { token: 'second' },
      });
      expect(sent()).toEqual([[`${INVITATIONS}/i%2F1/resend`, 'POST', undefined]]);
    });

    it('stays with the reason when it is refused', async () => {
      const message = 'That email already has an account. Change its role instead of inviting it.';
      fetchMock.mockImplementation(async () => jsonResponse({ message }, 409));

      await expect(invite()).resolves.toMatchObject({ status: 'error', message });
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  it('sends nothing for a form it cannot read', async () => {
    for (const action of [
      changeRoleAction,
      signOutStaffAction,
      resetTwoStepAction,
      withdrawInvitationAction,
    ]) {
      await expect(action(IDLE, form({}))).resolves.toMatchObject({ status: 'error' });
    }
    for (const action of [inviteStaffAction, resendInvitationAction]) {
      await expect(action(IDLE, form({}))).resolves.toMatchObject({ status: 'error' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
