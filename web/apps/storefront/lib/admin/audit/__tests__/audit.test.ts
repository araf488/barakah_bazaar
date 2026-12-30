import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';
import { ACTIVITY_LABELS } from '../../dashboard/copy';

vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { getAuditNames, listAudit } = await import('../api');
const { auditApiQuery, auditHref, isBackwards, parseAuditQuery } = await import('../query');
const { isAction, isWhat, WHAT_GROUPS } = await import('../what');
const { staffCaller } = await import('../../session');

const API = 'http://api.internal/api/v1/admin';
const WHO = '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11';

describe('the audit log’s address', () => {
  it('reads every filter', () => {
    expect(
      parseAuditQuery({
        who: WHO,
        what: 'product.updated',
        record: ' singleton ',
        from: '2026-12-01',
        to: '2026-12-29',
        page: '3',
      }),
    ).toEqual({
      page: 3,
      who: WHO,
      what: 'product.updated',
      record: 'singleton',
      from: '2026-12-01',
      to: '2026-12-29',
    });
  });

  it.each([
    { who: 'nadia' },
    { who: `${WHO}0` },
    { what: 'product.exploded' },
    { what: 'order.confirmed' },
    { record: 'x'.repeat(65) },
    { from: '2026-02-31' },
    { from: '2026-13-01' },
    { from: '2026-12' },
    { to: '29-12-2026' },
    { to: '' },
    { page: '-1' },
  ])('leaves out what it cannot read: %j', (params) => {
    expect(parseAuditQuery(params)).toEqual({ page: 1 });
  });

  it('takes a record id as long as the API does', () => {
    const record = 'x'.repeat(64);

    expect(parseAuditQuery({ record })).toEqual({ page: 1, record });
  });

  it('takes the first of a repeated filter, and no filters at all', () => {
    expect(parseAuditQuery({ what: ['Product', 'Category'] })).toEqual({
      page: 1,
      what: 'Product',
    });
    expect(parseAuditQuery(undefined)).toEqual({ page: 1 });
  });

  it('carries the filters, and leaves the defaults out', () => {
    expect(auditHref({ page: 1 })).toBe('/admin/audit-log');
    expect(auditHref({ page: 2, who: WHO, what: 'Product', from: '2026-12-01' })).toBe(
      `/admin/audit-log?who=${WHO}&what=Product&from=2026-12-01&page=2`,
    );
  });

  it.each([
    [{ from: '2026-12-02', to: '2026-12-01' }, true],
    [{ from: '2026-12-01', to: '2026-12-01' }, false],
    [{ from: '2026-12-02' }, false],
    [{ to: '2026-12-01' }, false],
  ])('knows whether %j ends before it starts: %s', (days, expected) => {
    expect(isBackwards({ page: 1, ...days })).toBe(expected);
  });
});

describe('what the API is asked', () => {
  const asked = (query: Parameters<typeof auditApiQuery>[0]) =>
    Object.fromEntries(new URLSearchParams(auditApiQuery(query)));

  it('is a page of twenty', () => {
    expect(asked({ page: 2 })).toEqual({ page: '2', limit: '20' });
  });

  it('covers both days whole, by the clock in Dhaka', () => {
    expect(asked({ page: 1, from: '2026-12-01', to: '2026-12-29' })).toMatchObject({
      from: '2026-11-30T18:00:00.000Z',
      until: '2026-12-29T18:00:00.000Z',
    });
  });

  it('names a person, a record, and either an action or a kind of record', () => {
    expect(asked({ page: 1, who: WHO, record: 'r-1', what: 'stock.cost_changed' })).toEqual({
      page: '1',
      limit: '20',
      actorId: WHO,
      entityId: 'r-1',
      action: 'stock.cost_changed',
    });
    expect(asked({ page: 1, what: 'Warehouse' })).toEqual({
      page: '1',
      limit: '20',
      entityType: 'Warehouse',
    });
  });
});

describe('what the log can be narrowed to', () => {
  const options = WHAT_GROUPS.flatMap((group) => group.options);
  const labelOf = (value: string) => options.find((option) => option.value === value)?.label;

  /** Kept in the orders' and the stock's own histories, not in the audit log. */
  const ELSEWHERE =
    /^(order\.|stock\.(receipt|adjustment|damage|expiry|return|transfer_in|transfer_out)$)/;

  it('offers every action the log can hold, each once', () => {
    const actions = options.map(({ value }) => value).filter(isAction);

    expect([...actions].sort()).toEqual(
      Object.keys(ACTIVITY_LABELS)
        .filter((action) => !ELSEWHERE.test(action))
        .sort(),
    );
    expect(new Set(options.map(({ label }) => label)).size).toBe(options.length);
  });

  it('leads each kind of record with everything on it', () => {
    expect(WHAT_GROUPS.map(({ options: [all] }) => all)).toEqual([
      { value: 'Product', label: 'All product changes' },
      { value: 'ProductVariant', label: 'All pack changes' },
      { value: 'ProductImage', label: 'All photo changes' },
      { value: 'Category', label: 'All category changes' },
      { value: 'Warehouse', label: 'All hub changes' },
      { value: 'Promotion', label: 'All promo code changes' },
      { value: 'Review', label: 'All review decisions' },
      { value: 'PaymentTransaction', label: 'All payments' },
      { value: 'DeliveryZone', label: 'All zone changes' },
      { value: 'DeliverySlot', label: 'All slot changes' },
      { value: 'User', label: 'All account changes' },
      { value: 'StaffInvitation', label: 'All invitations' },
      { value: 'Session', label: 'All sign-in activity' },
      { value: 'AuthSettings', label: 'All sign-in settings changes' },
    ]);
  });

  it.each([
    ['product.updated', 'Edited a product'],
    ['variant.created', 'Added the pack'],
    ['stock.cost_changed', 'Changed what a pack cost to buy'],
    ['staff.signed_out', 'Signed a staff member out everywhere'],
    ['customer.disabled', 'Disabled the account of a customer'],
    ['staff.invited', 'Invited someone'],
    ['staff.profile_updated', 'Changed their own name or phone'],
    ['payment.refunded', 'Recorded a refund on an order'],
    ['payment.approved', 'Approved the payment for an order'],
    ['auth.login_failed', 'Had a failed sign-in'],
  ])('says %s as "%s"', (action, label) => {
    expect(labelOf(action)).toBe(label);
  });

  it('knows its own choices only', () => {
    expect(isWhat('Product')).toBe(true);
    expect(isWhat('product.updated')).toBe(true);
    expect(isWhat('Order')).toBe(false);
  });
});

describe('reading the log', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv('WEB_INTERNAL_API_BASE_URL', 'http://api.internal/api/v1');
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(staffCaller).mockResolvedValue({ deviceId: 'd', accessToken: 't' } as never);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    fetchMock.mockReset();
  });

  const answer = (answers: Record<string, unknown>) =>
    fetchMock.mockImplementation((url: string) => {
      const found = Object.entries(answers).find(([path]) => String(url).startsWith(API + path));
      return Promise.resolve(found ? jsonResponse(found[1]) : jsonResponse({}, 503));
    });

  it('asks for the page the filters describe', async () => {
    answer({ '/audit-log': { items: [], meta: {} } });

    await expect(listAudit({ page: 1, what: 'Product' })).resolves.toMatchObject({ ok: true });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `${API}/audit-log?page=1&limit=20&entityType=Product`,
    );
  });

  it('names people, hubs and categories by their ids', async () => {
    answer({
      '/users?group=staff&limit=100': {
        items: [
          { id: 'u-1', fullName: 'Nadia Islam', email: 'nadia@example.com' },
          { id: 'u-2', fullName: null, email: 'rafiq@example.com' },
        ],
      },
      '/inventory/warehouses?includeInactive=true': [{ id: 'h-1', nameEn: 'Mirpur Hub' }],
      '/catalog/categories': [{ id: 'c-1', nameEn: 'Rice' }],
    });

    await expect(getAuditNames()).resolves.toEqual({
      people: [
        { id: 'u-1', name: 'Nadia Islam' },
        { id: 'u-2', name: 'rafiq@example.com' },
      ],
      byId: {
        'u-1': 'Nadia Islam',
        'u-2': 'rafiq@example.com',
        'h-1': 'Mirpur Hub',
        'c-1': 'Rice',
      },
    });
  });

  it('does without the names it could not load', async () => {
    answer({ '/catalog/categories': [{ id: 'c-1', nameEn: 'Rice' }] });

    await expect(getAuditNames()).resolves.toEqual({ people: [], byId: { 'c-1': 'Rice' } });
  });
});
